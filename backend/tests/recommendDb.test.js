const db = require("../src/database");
const { reset } = require("../src/seed");
const { suggestAlternative } = require("../src/recommendDb");

beforeEach(() => {
  reset();
});

test("suggests the open service with the shortest wait", () => {
  const result = suggestAlternative(db, 1);
  expect(result.service).toBe("Driver License Renewal");
  expect(result.suggestion.id).toBe(4);
  expect(result.suggestion.estimatedWait).toBeLessThan(result.estimatedWait);
});

test("suggests nothing when the service already has the shortest wait", () => {
  const result = suggestAlternative(db, 4);
  expect(result.suggestion).toBeNull();
});

test("skips closed services", () => {
  db.prepare("UPDATE Service SET is_open = 0 WHERE id = 4").run();
  const result = suggestAlternative(db, 1);
  expect(result.suggestion.id).toBe(5);
});

test("suggests nothing when every better service is closed", () => {
  db.prepare("UPDATE Service SET is_open = 0 WHERE id IN (4, 5)").run();
  const result = suggestAlternative(db, 3);
  expect(result.suggestion).toBeNull();
});

test("rejects a service that does not exist", () => {
  expect(() => suggestAlternative(db, 999)).toThrow("does not exist");
});

test("rejects a missing database or service id", () => {
  expect(() => suggestAlternative(null, 1)).toThrow("required");
  expect(() => suggestAlternative(db, "1")).toThrow("required");
});