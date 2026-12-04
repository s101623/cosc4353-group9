const db = require("../src/database");
const { reset } = require("../src/seed");
const { getUserParticipation, getServiceActivity, getUsageStats } = require("../src/reportsDb");
const { joinQueue, serveNext } = require("../src/queueDb");

beforeEach(() => {
  reset();
});

test("usage stats count users, joins, waiting and served", () => {
  expect(getUsageStats(db)).toEqual({ totalUsers: 3, totalJoined: 3, waitingNow: 3, usersServed: 1, averageWaitMinutes: 30 });
});

test("usage stats change after someone is served", () => {
  serveNext(db, 1);
  const stats = getUsageStats(db);
  expect(stats.waitingNow).toBe(2);
  expect(stats.usersServed).toBe(2);
});

test("service activity lists every service with its counts", () => {
  const rows = getServiceActivity(db);
  expect(rows.length).toBe(5);
  const license = rows.find((r) => r.serviceName === "Driver License Renewal");
  expect(license).toMatchObject({ totalJoined: 3, waiting: 3, served: 0, canceled: 0 });
  joinQueue(db, { userEmail: "admin@queuesmart.gov", serviceId: 2 });
  const passport = getServiceActivity(db).find((r) => r.serviceName === "Passport Application");
  expect(passport.totalJoined).toBe(1);
});

test("user participation lists the history records", () => {
  const rows = getUserParticipation(db);
  expect(rows.length).toBe(1);
  expect(rows[0]).toMatchObject({ userEmail: "visitor@example.com", fullName: "Alex Visitor", outcome: "served" });
});

test("every report needs a database", () => {
  expect(() => getUsageStats(null)).toThrow("required");
  expect(() => getServiceActivity(null)).toThrow("required");
  expect(() => getUserParticipation(null)).toThrow("required");
});
