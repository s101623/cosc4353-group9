const db = require("../src/database");
const { reset } = require("../src/seed");
const { listServices, createService, updateService } = require("../src/servicesDb");

beforeEach(() => {
  reset();
});

const newService = {
  name: "Notary Services",
  description: "Get a document notarized",
  duration: 20,
  priority: "medium"
};

test("lists the 5 seeded services in id order", () => {
  const services = listServices(db);
  expect(services.length).toBe(5);
  expect(services[0].name).toBe("Driver License Renewal");
  expect(services[0].isOpen).toBe(true);
});

test("creates a service and gives it a queue", () => {
  const created = createService(db, newService);
  expect(created.id).toBe(6);
  expect(created.name).toBe("Notary Services");
  expect(listServices(db).length).toBe(6);
  const queue = db.prepare("SELECT id FROM Queue WHERE service_id = ?").get(created.id);
  expect(queue).toBeDefined();
});

test("trims spaces around the name and description", () => {
  const created = createService(db, { ...newService, name: "  Notary  ", description: "  Stamp  " });
  expect(created.name).toBe("Notary");
  expect(created.description).toBe("Stamp");
});

test("rejects bad service data", () => {
  expect(() => createService(db, { ...newService, name: "" })).toThrow("name is required");
  expect(() => createService(db, { ...newService, duration: 0 })).toThrow("positive number");
  expect(() => createService(db, { ...newService, priority: "urgent" })).toThrow("Priority");
  expect(() => createService(db, { ...newService, name: "a".repeat(101) })).toThrow("100 characters");
});

test("rejects a duplicate service name, even in a different case", () => {
  expect(() => createService(db, { ...newService, name: "passport application" })).toThrow("already exists");
  expect(listServices(db).length).toBe(5);
});

test("updates a service", () => {
  const updated = updateService(db, 1, { duration: 25, priority: "high" });
  expect(updated.duration).toBe(25);
  expect(updated.priority).toBe("high");
  expect(updated.name).toBe("Driver License Renewal");
  expect(listServices(db)[0].duration).toBe(25);
});

test("rejects updating a service that does not exist or with bad data", () => {
  expect(() => updateService(db, 999, { duration: 5 })).toThrow("does not exist");
  expect(() => updateService(db, 1, { duration: -5 })).toThrow("positive number");
  expect(() => updateService(db, 1, { name: "ID Replacement" })).toThrow("already exists");
});

test("rejects a missing database or details", () => {
  expect(() => listServices(null)).toThrow("required");
  expect(() => createService(null, newService)).toThrow("required");
  expect(() => updateService(db, 1)).toThrow("required");
});
