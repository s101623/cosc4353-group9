// Service module, database version. Same rules as services.js, but saved in the Service table.
const { validateService } = require("./services");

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
  return db.prepare("SELECT * FROM Service ORDER BY id").all().map(toService);
}

function getService(db, serviceId) {
  const row = db.prepare("SELECT * FROM Service WHERE id = ?").get(serviceId);
  return row === undefined ? null : toService(row);
}

function createService(db, service) {
  if (!db || !service) {
    throw new Error("A database and a service are required");
  }
  validateService(service);

  const name = service.name.trim();
  if (db.prepare("SELECT id FROM Service WHERE lower(name) = lower(?)").get(name) !== undefined) {
    throw new Error("A service with this name already exists.");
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
    throw new Error("A database and the updates are required");
  }
  const current = getService(db, serviceId);
  if (current === null) {
    throw new Error("That service does not exist");
  }

  const merged = Object.assign({}, current, updates);
  validateService(merged);

  const name = merged.name.trim();
  const clash = db.prepare("SELECT id FROM Service WHERE lower(name) = lower(?) AND id != ?").get(name, serviceId);
  if (clash !== undefined) {
    throw new Error("A service with this name already exists.");
  }

  db.prepare("UPDATE Service SET name = ?, description = ?, duration = ?, priority = ? WHERE id = ?")
    .run(name, merged.description.trim(), merged.duration, merged.priority, serviceId);
  return getService(db, serviceId);
}

module.exports = { listServices, getService, createService, updateService };
