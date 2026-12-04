const request = require("supertest");
const app = require("../server");
const database = require("../src/database");
const { reset, SEED_PASSWORD } = require("../src/seed");

beforeEach(() => {
  reset();
});

// visitors must have an account before they can join a queue
function addUser(email, name) {
  const info = database.prepare("INSERT INTO UserCredentials (email, password_hash, role) VALUES (?, 'x', 'user')").run(email);
  database.prepare("INSERT INTO UserProfile (user_id, full_name) VALUES (?, ?)").run(info.lastInsertRowid, name);
}

function countRows(sql) {
  return database.prepare(sql).get().n;
}

function countWaiting() {
  return database.prepare("SELECT COUNT(*) AS n FROM QueueEntry WHERE status = 'waiting'").get().n;
}

test("GET /api/health answers ok", async () => {
  const res = await request(app).get("/api/health");
  expect(res.status).toBe(200);
  expect(res.body.status).toBe("ok");
});

test("GET /api/services lists the seeded services", async () => {
  const res = await request(app).get("/api/services");
  expect(res.status).toBe(200);
  expect(res.body.length).toBe(5);
  expect(res.body[0].name).toBe("Driver License Renewal");
});

test("POST /api/services creates a service", async () => {
  const body = {
    name: "New Service",
    description: "Test service",
    duration: 20,
    priority: "medium"
  };

  const res = await request(app).post("/api/services").send(body);

  expect(res.status).toBe(201);
  expect(res.body.name).toBe("New Service");
  const list = await request(app).get("/api/services");
  expect(list.body.length).toBe(6);
});

test("PUT /api/services/:id updates a service", async () => {
  const res = await request(app).put("/api/services/1").send({
    duration: 25,
    priority: "high"
  });

  expect(res.status).toBe(200);
  expect(res.body.duration).toBe(25);
  expect(res.body.priority).toBe("high");
});

test("POST /api/services rejects invalid service data", async () => {
  const res = await request(app).post("/api/services").send({
    name: "",
    description: "Bad service",
    duration: 10,
    priority: "low"
  });

  expect(res.status).toBe(400);
});

test("GET /api/queues/:serviceId returns the queue in order with positions", async () => {
  const res = await request(app).get("/api/queues/1");
  expect(res.status).toBe(200);
  expect(res.body.entries.map((e) => e.position)).toEqual([1, 2, 3]);
  expect(res.body.entries[0].visitorName).toBe("Alex Visitor");
});

test("POST /api/queues/:serviceId/serve-next serves the first visitor", async () => {
  const res = await request(app).post("/api/queues/1/serve-next");

  expect(res.status).toBe(200);
  expect(res.body.visitorName).toBe("Alex Visitor");
  expect(res.body.status).toBe("served");
});

test("GET /api/queues/:serviceId is 404 for an unknown service", async () => {
  const res = await request(app).get("/api/queues/99");
  expect(res.status).toBe(404);
  expect(res.body.error).toMatch(/does not exist/);
});

test("GET /api/queues/status/:email shows position, wait and status", async () => {
  const res = await request(app).get("/api/queues/status/visitor3@example.com");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ serviceName: "Driver License Renewal", position: 3, estimatedWait: 45, status: "waiting", priorityLabel: "No priority need" });
});

test("GET /api/queues/status/:email is 404 when the visitor is not in a queue", async () => {
  const res = await request(app).get("/api/queues/status/nobody@example.com");
  expect(res.status).toBe(404);
});

test("POST /api/queues/join adds a visitor and answers 201", async () => {
  addUser("new@example.com", "New Visitor");
  const body = { userEmail: "new@example.com", serviceId: 4 };
  const res = await request(app).post("/api/queues/join").send(body);
  expect(res.status).toBe(201);
  expect(res.body.position).toBe(1);
  expect(res.body.estimatedWait).toBe(10);
  expect(countWaiting()).toBe(4);
});

test("POST /api/queues/join rejects bad input with 400", async () => {
  const res = await request(app).post("/api/queues/join").send({ userEmail: "", serviceId: 1 });
  expect(res.status).toBe(400);
  expect(res.body.error).toMatch(/email/);
});

test("POST /api/queues/leave removes the visitor and writes history", async () => {
  const res = await request(app).post("/api/queues/leave").send({ userEmail: "visitor2@example.com" });
  expect(res.status).toBe(200);
  expect(res.body.historyRecord.outcome).toBe("left queue");
  expect(countWaiting()).toBe(2);
});

test("POST /api/queues/leave is 404 when not in a queue", async () => {
  const res = await request(app).post("/api/queues/leave").send({ userEmail: "nobody@example.com" });
  expect(res.status).toBe(404);
});

test("GET /api/history/:email returns that visitor's records", async () => {
  const res = await request(app).get("/api/history/visitor@example.com");
  expect(res.status).toBe(200);
  expect(res.body.length).toBe(1);
  expect(res.body[0].outcome).toBe("served");
});

describe("priority-based queue handling (smart feature)", () => {
  test("GET /api/priority-rules lists the rules", async () => {
    const res = await request(app).get("/api/priority-rules");
    expect(res.status).toBe(200);
    expect(res.body.maxTimesPassed).toBe(3);
    const senior = res.body.rules.find((r) => r.value === "senior");
    expect(senior.points).toBe(2);
  });

  beforeEach(() => {
    addUser("senior@example.com", "Pat Senior");
    addUser("vet@example.com", "Lee Veteran");
    addUser("x@example.com", "X Visitor");
  });

  test("a senior who joins moves ahead of visitors with no priority need", async () => {
    const res = await request(app).post("/api/queues/join").send({
      userEmail: "senior@example.com", serviceId: 1, priority: "senior"
    });
    expect(res.status).toBe(201);
    expect(res.body.position).toBe(1);

    const queue = await request(app).get("/api/queues/1");
    expect(queue.body.entries[0].visitorName).toBe("Pat Senior");
    expect(queue.body.entries[0].priorityLabel).toBe("Senior (65 or older)");
    expect(queue.body.entries[1].priorityLabel).toBe("No priority need");
  });

  test("serve next serves the priority visitor first", async () => {
    await request(app).post("/api/queues/join").send({
      userEmail: "senior@example.com", serviceId: 1, priority: "senior"
    });
    const res = await request(app).post("/api/queues/1/serve-next");
    expect(res.status).toBe(200);
    expect(res.body.userEmail).toBe("senior@example.com");
  });

  test("status shows the visitor priority", async () => {
    await request(app).post("/api/queues/join").send({
      userEmail: "vet@example.com", serviceId: 1, priority: "veteran"
    });
    const res = await request(app).get("/api/queues/status/vet@example.com");
    expect(res.body.position).toBe(1);
    expect(res.body.priorityLabel).toBe("Veteran");
  });

  test("preview shows where a visitor would land for each priority", async () => {
    const normal = await request(app).get("/api/queues/1/preview");
    expect(normal.status).toBe(200);
    expect(normal.body).toEqual({ position: 4, peopleWaiting: 3, estimatedWait: 60 });

    const senior = await request(app).get("/api/queues/1/preview?priority=senior");
    expect(senior.body.position).toBe(1);
    expect(senior.body.estimatedWait).toBe(15);
  });

  test("preview rejects a bad service or priority", async () => {
    expect((await request(app).get("/api/queues/999/preview")).status).toBe(404);
    expect((await request(app).get("/api/queues/1/preview?priority=vip")).status).toBe(400);
  });

  test("rejects an unknown priority with 400", async () => {
    const res = await request(app).post("/api/queues/join").send({
      userEmail: "x@example.com", serviceId: 1, priority: "vip"
    });
    expect(res.status).toBe(400);
  });
});

describe("accounts", () => {
  const newAccount = {
    firstName: "Riley", middleName: "", lastName: "Tester", dob: "1990-05-05",
    license: "12345678", email: "Riley@Example.com", password: "Secret12!"
  };

  test("POST /api/login logs in a seeded account by email", async () => {
    const res = await request(app).post("/api/login").send({ loginId: "admin@queuesmart.gov", password: SEED_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ email: "admin@queuesmart.gov", name: "Dana Staff", role: "admin" });
  });

  test("POST /api/login answers 401 for a wrong password", async () => {
    const res = await request(app).post("/api/login").send({ loginId: "visitor@example.com", password: "nope1234!" });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Incorrect login or password/);
  });

  test("POST /api/register saves the account so it can log in by email or license", async () => {
    const res = await request(app).post("/api/register").send(newAccount);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: "riley@example.com", name: "Riley Tester", role: "user" });

    const byEmail = await request(app).post("/api/login").send({ loginId: "riley@example.com", password: "Secret12!" });
    expect(byEmail.status).toBe(200);
    const byLicense = await request(app).post("/api/login").send({ loginId: "12345678", password: "Secret12!" });
    expect(byLicense.body.email).toBe("riley@example.com");
  });

  test("POST /api/register rejects a duplicate email with 400", async () => {
    await request(app).post("/api/register").send(newAccount);
    const res = await request(app).post("/api/register").send(Object.assign({}, newAccount, { license: "999" }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/email already exists/);
  });

  test("a newly registered visitor can join a queue", async () => {
    await request(app).post("/api/register").send(newAccount);
    const res = await request(app).post("/api/queues/join").send({ userEmail: "riley@example.com", serviceId: 2 });
    expect(res.status).toBe(201);
    expect(res.body.entry.visitorName).toBe("Riley Tester");
  });
});

describe("everything is saved in the database", () => {
  test("a created service gets its own queue and can be joined", async () => {
    const created = await request(app).post("/api/services").send({
      name: "Title Transfer", description: "Transfer a vehicle title", duration: 12, priority: "low"
    });
    expect(created.body.isOpen).toBe(true);
    expect(countRows("SELECT COUNT(*) AS n FROM Queue WHERE service_id = " + created.body.id)).toBe(1);

    const joined = await request(app).post("/api/queues/join").send({ userEmail: "admin@queuesmart.gov", serviceId: created.body.id });
    expect(joined.body.estimatedWait).toBe(12);
  });

  test("service names must be unique", async () => {
    const res = await request(app).post("/api/services").send({
      name: "passport application", description: "Duplicate", duration: 10, priority: "low"
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already exists/);
  });

  test("PUT /api/services/:id is 404 for an unknown service and 400 for a bad id", async () => {
    expect((await request(app).put("/api/services/99").send({ duration: 5 })).status).toBe(404);
    expect((await request(app).put("/api/services/abc").send({ duration: 5 })).status).toBe(400);
  });

  test("serve next saves the served status and a history record", async () => {
    await request(app).post("/api/queues/1/serve-next");
    const status = database.prepare("SELECT status FROM QueueEntry WHERE id = 1").get().status;
    expect(status).toBe("served");
    const history = await request(app).get("/api/history/visitor@example.com");
    expect(history.body[0].outcome).toBe("served");
  });

  test("serve next renumbers the stored positions of the people still waiting", async () => {
    await request(app).post("/api/queues/1/serve-next");
    const positions = database.prepare("SELECT position FROM QueueEntry WHERE status = 'waiting' ORDER BY id").all();
    expect(positions.map((p) => p.position)).toEqual([1, 2]);
  });

  test("serve next answers 400 for an empty queue, 404 for an unknown service, 400 for a bad id", async () => {
    expect((await request(app).post("/api/queues/2/serve-next")).status).toBe(400);
    expect((await request(app).post("/api/queues/99/serve-next")).status).toBe(404);
    expect((await request(app).post("/api/queues/abc/serve-next")).status).toBe(400);
  });

  test("joining saves a notification", async () => {
    await request(app).post("/api/queues/join").send({ userEmail: "admin@queuesmart.gov", serviceId: 3 });
    const res = await request(app).get("/api/notifications/admin@queuesmart.gov");
    expect(res.status).toBe(200);
    expect(res.body[0].message).toBe("You joined the queue for Passport Renewal or Replacement.");
    expect(res.body[0].read).toBe(false);
  });

  test("the priority need is stored with the queue entry", async () => {
    await request(app).post("/api/queues/join").send({ userEmail: "admin@queuesmart.gov", serviceId: 1, priority: "disability" });
    const row = database.prepare("SELECT priority, position FROM QueueEntry WHERE id = 4").get();
    expect(row).toEqual({ priority: "disability", position: 1 });
  });
});

describe("reports read live data", () => {
  test("GET /api/reports/stats reflects people joining and being served", async () => {
    await request(app).post("/api/queues/1/serve-next");
    const res = await request(app).get("/api/reports/stats");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ totalUsers: 3, totalJoined: 3, waitingNow: 2, usersServed: 2, averageWaitMinutes: 22.5 });
  });

  test("GET /api/reports/services counts each service's queue activity", async () => {
    await request(app).post("/api/queues/leave").send({ userEmail: "visitor3@example.com" });
    const res = await request(app).get("/api/reports/services");
    const license = res.body.find((s) => s.serviceName === "Driver License Renewal");
    expect(license).toMatchObject({ totalJoined: 3, waiting: 2, served: 0, canceled: 1 });
  });

  test("GET /api/reports/users lists each visitor's history", async () => {
    await request(app).post("/api/queues/leave").send({ userEmail: "visitor2@example.com" });
    const res = await request(app).get("/api/reports/users");
    expect(res.body.map((r) => r.userEmail)).toEqual(["visitor2@example.com", "visitor@example.com"]);
    expect(res.body[0]).toMatchObject({ fullName: "Jordan Visitor", outcome: "left queue" });
  });
});

describe("marking notifications as read", () => {
  test("POST /api/notifications/:email/:id/read marks one as read", async () => {
    const res = await request(app).post("/api/notifications/visitor@example.com/1/read");
    expect(res.status).toBe(200);
    expect(res.body.read).toBe(true);
    const list = await request(app).get("/api/notifications/visitor@example.com");
    expect(list.body[0].read).toBe(true);
  });

  test("marking someone else's or a missing notification is 404", async () => {
    expect((await request(app).post("/api/notifications/visitor2@example.com/1/read")).status).toBe(404);
    expect((await request(app).post("/api/notifications/visitor@example.com/99/read")).status).toBe(404);
  });

  test("POST /api/notifications/:email/read-all marks them all", async () => {
    const res = await request(app).post("/api/notifications/visitor@example.com/read-all");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ marked: 1 });
  });
});

test("leaving a queue sends the visitor a notification", async () => {
  await request(app).post("/api/queues/leave").send({ userEmail: "visitor2@example.com" });
  const res = await request(app).get("/api/notifications/visitor2@example.com");
  expect(res.body[0].message).toBe("You left the queue for Driver License Renewal.");
  expect(res.body[0].read).toBe(false);
});

test("being served sends the visitor a notification", async () => {
  await request(app).post("/api/queues/1/serve-next");
  const res = await request(app).get("/api/notifications/visitor@example.com");
  expect(res.body[0].message).toBe("You have been served for Driver License Renewal.");
  expect(res.body[0].read).toBe(false);
});
