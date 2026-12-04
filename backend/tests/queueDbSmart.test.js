const os = require("os");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const db = require("../src/database");
const { reset } = require("../src/seed");
const { joinQueue, getQueueList, getQueueStatus, previewPosition, serveNext, getQueuePosition } = require("../src/queueDb");

beforeEach(() => {
  reset();
});

function addUser(email, name) {
  const info = db.prepare("INSERT INTO UserCredentials (email, password_hash, role) VALUES (?, 'x', 'user')").run(email);
  db.prepare("INSERT INTO UserProfile (user_id, full_name) VALUES (?, ?)").run(info.lastInsertRowid, name);
}

test("a senior joins ahead of people with no priority need", () => {
  addUser("pat@example.com", "Pat Senior");
  const result = joinQueue(db, { userEmail: "pat@example.com", serviceId: 1, priority: "senior" });
  expect(result.position).toBe(1);
  expect(result.entry.priority).toBe("senior");
  const list = getQueueList(db, 1);
  expect(list[0].visitorName).toBe("Pat Senior");
  expect(list[0].priorityLabel).toBe("Senior (65 or older)");
  expect(list.map((e) => e.position)).toEqual([1, 2, 3, 4]);
});

test("the priority is saved in the database", () => {
  addUser("pat@example.com", "Pat Senior");
  joinQueue(db, { userEmail: "pat@example.com", serviceId: 1, priority: "veteran" });
  const row = db.prepare("SELECT priority FROM QueueEntry ORDER BY id DESC").get();
  expect(row.priority).toBe("veteran");
});

test("rejects an unknown priority and the database refuses one too", () => {
  addUser("pat@example.com", "Pat Senior");
  expect(() => joinQueue(db, { userEmail: "pat@example.com", serviceId: 1, priority: "vip" })).toThrow("Priority");
  expect(() => db.prepare("UPDATE QueueEntry SET priority = 'vip' WHERE id = 1").run()).toThrow("CHECK constraint failed");
});

test("position follows the serving order", () => {
  addUser("pat@example.com", "Pat Senior");
  const result = joinQueue(db, { userEmail: "pat@example.com", serviceId: 1, priority: "senior" });
  expect(getQueuePosition(db, result.entry.id)).toBe(1);
  expect(getQueuePosition(db, 1)).toBe(2);
});

test("status shows the service, position, wait and priority", () => {
  expect(getQueueStatus(db, "visitor3@example.com")).toEqual({
    serviceName: "Driver License Renewal",
    position: 3,
    estimatedWait: 45,
    status: "waiting",
    priorityLabel: "No priority need"
  });
  expect(() => getQueueStatus(db, "nobody@example.com")).toThrow("not in a queue");
  expect(() => getQueueStatus(db, "")).toThrow("required");
  expect(() => getQueueStatus(null, "a@b.com")).toThrow("required");
});

test("preview shows where a visitor would land", () => {
  expect(previewPosition(db, 1)).toEqual({ position: 4, peopleWaiting: 3, estimatedWait: 60 });
  expect(previewPosition(db, 1, "senior")).toEqual({ position: 1, peopleWaiting: 3, estimatedWait: 15 });
  expect(() => previewPosition(db, 999)).toThrow("does not exist");
  expect(() => previewPosition(db, 1, "vip")).toThrow("Priority");
  expect(() => previewPosition(null, 1)).toThrow("required");
});

test("serve next serves the first visitor and writes their history", () => {
  const served = serveNext(db, 1);
  expect(served.userEmail).toBe("visitor@example.com");
  expect(served.status).toBe("served");
  const history = db.prepare("SELECT outcome FROM History WHERE service_name = 'Driver License Renewal' ORDER BY id DESC").get();
  expect(history.outcome).toBe("served");
  expect(getQueueList(db, 1).length).toBe(2);
});

test("serve next serves the priority visitor first", () => {
  addUser("pat@example.com", "Pat Senior");
  joinQueue(db, { userEmail: "pat@example.com", serviceId: 1, priority: "senior" });
  expect(serveNext(db, 1).userEmail).toBe("pat@example.com");
});

test("serve next rejects an empty queue, an unknown service and no database", () => {
  expect(() => serveNext(db, 4)).toThrow("No users are waiting");
  expect(() => serveNext(db, 999)).toThrow("does not exist");
  expect(() => serveNext(null, 1)).toThrow("required");
});

describe("data persists in the database file", () => {
  const file = path.join(os.tmpdir(), "queuesmart-test-" + process.pid + ".db");

  afterEach(() => {
    jest.resetModules();
    process.env.DB_FILE = ":memory:";
    [file, file + "-wal", file + "-shm"].forEach((f) => { if (fs.existsSync(f)) fs.unlinkSync(f); });
  });

  test("a queue entry is still there after the database is reopened", () => {
    jest.resetModules();
    process.env.DB_FILE = file;
    const first = require("../src/database");
    require("../src/seed").seed();
    const fresh = require("../src/queueDb");
    expect(fresh.getQueueList(first, 1).length).toBe(3);
    first.close();

    jest.resetModules();
    process.env.DB_FILE = file;
    const second = require("../src/database");
    expect(require("../src/seed").seed()).toBe(false);
    expect(require("../src/queueDb").getQueueList(second, 1).length).toBe(3);
    second.close();
  });

  test("an old database file without the priority column gets it added", () => {
    const old = new Database(file);
    old.exec("CREATE TABLE QueueEntry (id INTEGER PRIMARY KEY, queue_id INTEGER, user_id INTEGER, position INTEGER, join_time TEXT, status TEXT)");
    old.close();

    jest.resetModules();
    process.env.DB_FILE = file;
    const upgraded = require("../src/database");
    const columns = upgraded.prepare("PRAGMA table_info(QueueEntry)").all().map((c) => c.name);
    expect(columns).toContain("priority");
    upgraded.close();
  });
});
