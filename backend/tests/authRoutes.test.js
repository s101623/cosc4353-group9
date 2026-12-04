const request = require("supertest");
const app = require("../server");
const { reset, SEED_PASSWORD } = require("../src/seed");

beforeEach(() => {
  reset();
});

const newUser = {
  firstName: "Sam",
  middleName: "",
  lastName: "Rivera",
  dob: "2000-01-31",
  license: "12345678",
  email: "sam.rivera@example.com",
  password: "Passw0rd!"
};

test("POST /api/login accepts a seeded account by email", async () => {
  const res = await request(app).post("/api/login").send({ loginId: "visitor@example.com", password: SEED_PASSWORD });
  expect(res.status).toBe(200);
  expect(res.body.role).toBe("user");
  expect(res.body.password_hash).toBeUndefined();
});

test("POST /api/login rejects a wrong password", async () => {
  const res = await request(app).post("/api/login").send({ loginId: "visitor@example.com", password: "wrong" });
  expect(res.status).toBe(401);
  expect(res.body.error).toBe("Incorrect login or password");
});

test("POST /api/register creates an account that can then log in", async () => {
  const created = await request(app).post("/api/register").send(newUser);
  expect(created.status).toBe(201);
  expect(created.body.name).toBe("Sam Rivera");

  const login = await request(app).post("/api/login").send({ loginId: "12345678", password: newUser.password });
  expect(login.status).toBe(200);
  expect(login.body.email).toBe("sam.rivera@example.com");
});

test("POST /api/register rejects a duplicate email", async () => {
  await request(app).post("/api/register").send(newUser);
  const again = await request(app).post("/api/register").send({ ...newUser, license: "87654321" });
  expect(again.status).toBe(400);
  expect(again.body.error).toMatch(/already exists/);
});

test("POST /api/register rejects a weak password", async () => {
  const res = await request(app).post("/api/register").send({ ...newUser, password: "abc" });
  expect(res.status).toBe(400);
});
