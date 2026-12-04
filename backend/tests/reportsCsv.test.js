const request = require("supertest");
const app = require("../server");
const db = require("../src/database");
const { reset } = require("../src/seed");
const { csvCell, toCsv, buildReportCsv } = require("../src/reportsCsv");

beforeEach(() => {
  reset();
});

test("a cell with a comma, quote or line break is wrapped in quotes", () => {
  expect(csvCell("plain")).toBe("plain");
  expect(csvCell("Smith, Jo")).toBe('"Smith, Jo"');
  expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  expect(csvCell("two\nlines")).toBe('"two\nlines"');
});

test("empty values become empty cells and numbers stay as they are", () => {
  expect(csvCell(null)).toBe("");
  expect(csvCell(undefined)).toBe("");
  expect(csvCell(0)).toBe("0");
  expect(csvCell(-5)).toBe("-5");
});

test("text that starts like a spreadsheet formula is made safe", () => {
  expect(csvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
  expect(csvCell("@cmd")).toBe("'@cmd");
});

test("toCsv writes a heading row and one line per row", () => {
  const csv = toCsv([["Name", "name"], ["Count", "count"]], [{ name: "A", count: 1 }, { name: "B", count: 2 }]);
  expect(csv).toBe("Name,Count\r\nA,1\r\nB,2\r\n");
});

test("the services report lists every service with its counts", () => {
  const lines = buildReportCsv(db, "services").trim().split("\r\n");
  expect(lines[0]).toBe("Service,Priority,Minutes per Visitor,Joined,Waiting,Served,Canceled");
  expect(lines.length).toBe(6);
  expect(lines).toContain("Driver License Renewal,medium,15,3,3,0,0");
});

test("the stats report is one row of totals", () => {
  const lines = buildReportCsv(db, "stats").trim().split("\r\n");
  expect(lines[0]).toBe("Registered Visitors,Total Queue Joins,Waiting Now,Visitors Served,Average Wait (min)");
  expect(lines[1]).toBe("3,3,3,1,30");
});

test("the users report lists each history record", () => {
  const lines = buildReportCsv(db, "users").trim().split("\r\n");
  expect(lines[0]).toBe("Email,Name,Date,Service,Outcome");
  expect(lines[1]).toBe("visitor@example.com,Alex Visitor,2026-09-24,Driver License Renewal,served");
});

test("an unknown report type or a missing database is rejected", () => {
  expect(() => buildReportCsv(db, "secrets")).toThrow("Report type");
  expect(() => buildReportCsv(db, undefined)).toThrow("Report type");
  expect(() => buildReportCsv(null, "stats")).toThrow("required");
});

test("GET /api/reports/export downloads a CSV file", async () => {
  const res = await request(app).get("/api/reports/export?type=services");
  expect(res.status).toBe(200);
  expect(res.headers["content-type"]).toMatch(/text\/csv/);
  expect(res.headers["content-disposition"]).toBe('attachment; filename="queuesmart-services-report.csv"');
  expect(res.text).toContain("Driver License Renewal");
});

test("GET /api/reports/export rejects an unknown type with 400", async () => {
  const res = await request(app).get("/api/reports/export?type=nope");
  expect(res.status).toBe(400);
});
