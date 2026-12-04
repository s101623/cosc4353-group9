// Queue module (join, leave, serve next, and reading the queue).
// Serving order follows the priority rules in priority.js, the same as the in-memory version.
const { calculateWaitTime, getPosition } = require("./waitTime");
const { addHistoryRecord } = require("./historyDb");
const { findUserId } = require("./dbHelpers");
const { getServiceQueue, isValidPriority } = require("./priority");

function getNow() {
  return new Date().toISOString().slice(0, 16).replace("T", " ");
}

// every column priority.js and the screens need, in the same shape as the in-memory entries
const SELECT_ENTRY =
  "SELECT qe.id, q.service_id AS serviceId, coalesce(p.full_name, u.email) AS visitorName, " +
  "u.email AS userEmail, qe.join_time AS joinedAt, qe.status, qe.priority " +
  "FROM QueueEntry qe JOIN Queue q ON q.id = qe.queue_id " +
  "JOIN UserCredentials u ON u.id = qe.user_id " +
  "LEFT JOIN UserProfile p ON p.user_id = u.id ";

// everyone waiting for one service, in serving order
function getWaitingEntries(db, serviceId) {
  if (!db) {
    throw new Error("A database is required");
  }
  const rows = db.prepare(SELECT_ENTRY + "WHERE q.service_id = ? AND qe.status = 'waiting'").all(serviceId);
  return getServiceQueue(rows, serviceId);
}

// a person's current queue entry, or null if they are not waiting anywhere
function getActiveEntry(db, userEmail) {
  if (!db) {
    throw new Error("A database is required");
  }
  const row = db.prepare(SELECT_ENTRY + "WHERE lower(u.email) = lower(?) AND qe.status = 'waiting'").get(userEmail);
  return row === undefined ? null : row;
}

// place in the serving order (1 = next to be served)
function getQueuePosition(db, entryId) {
  const entry = db.prepare(SELECT_ENTRY + "WHERE qe.id = ?").get(entryId);
  if (entry === undefined) {
    throw new Error("That queue entry does not exist");
  }
  const others = db
    .prepare(SELECT_ENTRY + "WHERE q.service_id = ? AND qe.status = 'waiting' AND qe.id != ?")
    .all(entry.serviceId, entry.id);
  return getPosition(others.concat([entry]), entry);
}

// keeps the stored position column in step with the serving order (the reports read it)
function renumberQueue(db, serviceId) {
  const update = db.prepare("UPDATE QueueEntry SET position = ? WHERE id = ?");
  getWaitingEntries(db, serviceId).forEach(function (entry, index) {
    update.run(index + 1, entry.id);
  });
}

function joinQueue(db, request) {
  if (!db || !request) {
    throw new Error("A database and a request are required");
  }
  if (typeof request.userEmail !== "string" || request.userEmail.trim() === "") {
    throw new Error("User email is required");
  }
  if (request.userEmail.length > 254) {
    throw new Error("User email must be 254 characters or less");
  }
  if (typeof request.serviceId !== "number") {
    throw new Error("Service id must be a number");
  }
  // priority need is optional; leaving it out means "none"
  const priority = request.priority === undefined ? "none" : request.priority;
  if (!isValidPriority(priority)) {
    throw new Error("Priority must be one of the listed types");
  }

  const service = db.prepare("SELECT id, name, duration, is_open FROM Service WHERE id = ?").get(request.serviceId);
  if (service === undefined) {
    throw new Error("That service does not exist");
  }
  if (service.is_open === 0) {
    throw new Error("That service is closed");
  }

  const userId = findUserId(db, request.userEmail);
  if (userId === null) {
    throw new Error("That user does not exist");
  }
  if (getActiveEntry(db, request.userEmail) !== null) {
    throw new Error("You are already in a queue");
  }

  const join = db.transaction(function () {
    // use the service's open queue, or open one if it does not have one yet
    let queue = db.prepare("SELECT id FROM Queue WHERE service_id = ? AND status = 'open'").get(service.id);
    if (queue === undefined) {
      const made = db.prepare("INSERT INTO Queue (service_id) VALUES (?)").run(service.id);
      queue = { id: Number(made.lastInsertRowid) };
    }

    const waitingNow = db
      .prepare("SELECT COUNT(*) AS n FROM QueueEntry WHERE queue_id = ? AND status = 'waiting'")
      .get(queue.id).n;
    const info = db
      .prepare("INSERT INTO QueueEntry (queue_id, user_id, position, join_time, priority) VALUES (?, ?, ?, ?, ?)")
      .run(queue.id, userId, waitingNow + 1, getNow(), priority);
    renumberQueue(db, service.id);
    return Number(info.lastInsertRowid);
  });
  const entryId = join();

  const entry = db.prepare(SELECT_ENTRY + "WHERE qe.id = ?").get(entryId);
  const position = getQueuePosition(db, entryId);
  return { entry: entry, position: position, estimatedWait: calculateWaitTime(position, service.duration) };
}

function leaveQueue(db, userEmail) {
  if (!db) {
    throw new Error("A database is required");
  }
  if (typeof userEmail !== "string" || userEmail.trim() === "") {
    throw new Error("User email is required");
  }

  const entry = getActiveEntry(db, userEmail);
  if (entry === null) {
    throw new Error("You are not in a queue");
  }

  const service = db.prepare("SELECT name FROM Service WHERE id = ?").get(entry.serviceId);
  const serviceName = service === undefined ? "Unknown service" : service.name;

  // all changes happen together, or none happen
  const leave = db.transaction(function () {
    db.prepare("UPDATE QueueEntry SET status = 'canceled' WHERE id = ?").run(entry.id);
    renumberQueue(db, entry.serviceId);
    return addHistoryRecord(db, {
      userEmail: entry.userEmail,
      date: getNow().slice(0, 10),
      serviceName: serviceName,
      outcome: "left queue"
    });
  });
  const record = leave();

  const removedEntry = Object.assign({}, entry, { status: "canceled" });
  return { removedEntry: removedEntry, historyRecord: record };
}

// admin: serve whoever is first in the serving order
function serveNextUser(db, serviceId) {
  if (!db) {
    throw new Error("A database is required");
  }
  const service = db.prepare("SELECT id, name FROM Service WHERE id = ?").get(serviceId);
  if (service === undefined) {
    throw new Error("That service does not exist");
  }

  const waiting = getWaitingEntries(db, serviceId);
  if (waiting.length === 0) {
    throw new Error("No users are waiting in this queue.");
  }
  const nextUser = waiting[0];

  const serve = db.transaction(function () {
    db.prepare("UPDATE QueueEntry SET status = 'served' WHERE id = ?").run(nextUser.id);
    renumberQueue(db, serviceId);
    addHistoryRecord(db, {
      userEmail: nextUser.userEmail,
      date: getNow().slice(0, 10),
      serviceName: service.name,
      outcome: "served"
    });
  });
  serve();

  return Object.assign({}, nextUser, { status: "served" });
}

module.exports = {
  joinQueue,
  leaveQueue,
  serveNextUser,
  getQueuePosition,
  getWaitingEntries,
  getActiveEntry
};
