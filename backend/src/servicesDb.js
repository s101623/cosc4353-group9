// Service management module.
// Same rules as services.js, but the services are stored in the Service table.
const { validateService } = require("./services");

const SELECT_SERVICE =
  "SELECT id, name, description, duration, priority, is_open FROM Service";

// turns a Service row into the shape the front end uses
function toService(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    duration: row.duration,
    priority: row.priority,
    isOpen: row.is_open === 1
  };
}

function listServices(db) {
  if (!db) {
    throw new Error("A database is required");
  }
  return db.prepare(SELECT_SERVICE + " ORDER BY id").all().map(toService);
}

// one service, or null if there is no service with that id
function getService(db, serviceId) {
  if (!db) {
    throw new Error("A database is required");
  }
  const row = db.prepare(SELECT_SERVICE + " WHERE id = ?").get(serviceId);
  return row === undefined ? null : toService(row);
}

function nameTaken(db, name, exceptId) {
  const row = db.prepare("SELECT id FROM Service WHERE lower(name) = lower(?) AND id != ?").get(name, exceptId);
  return row !== undefined;
}

function createService(db, service) {
  if (!db || !service) {
    throw new Error("A database and service details are required");
  }
  validateService(service);
  const name = service.name.trim();
  if (nameTaken(db, name, 0)) {
    throw new Error("A service with that name already exists.");
  }

  // the service and its queue are saved together, or neither is
  const save = db.transaction(function () {
    const info = db
      .prepare("INSERT INTO Service (name, description, duration, priority) VALUES (?, ?, ?, ?)")
      .run(name, service.description.trim(), service.duration, service.priority);
    db.prepare("INSERT INTO Queue (service_id) VALUES (?)").run(info.lastInsertRowid);
    return Number(info.lastInsertRowid);
  });
  return getService(db, save());
}

function updateService(db, serviceId, updates) {
  if (!db || !updates) {
    throw new Error("A database and updates are required");
  }
  const service = getService(db, serviceId);
  if (service === null) {
    throw new Error("That service does not exist");
  }

  const updated = Object.assign({}, service, updates);
  validateService(updated);
  const name = updated.name.trim();
  if (nameTaken(db, name, serviceId)) {
    throw new Error("A service with that name already exists.");
  }

  db.prepare("UPDATE Service SET name = ?, description = ?, duration = ?, priority = ? WHERE id = ?")
    .run(name, updated.description.trim(), updated.duration, updated.priority, serviceId);
  return getService(db, serviceId);
}

module.exports = { listServices, getService, createService, updateService };
