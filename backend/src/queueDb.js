// Queue module (join, leave, status, serve next).
const { calculateWaitTime } = require("./waitTime");
const { addHistoryRecord } = require("./historyDb");
const { findUserId } = require("./dbHelpers");
const { isValidPriority, orderQueue, getPriorityCategory, getPriorityLabel } = require("./priority");

function getNow() {
  return new Date().toISOString().slice(0, 16).replace("T", " ");
}

// a person's current queue entry, or null if they are not waiting anywhere
function findActiveEntry(db, userId) {
  const row = db
    .prepare(
      "SELECT qe.id, qe.queue_id, qe.join_time, qe.status, qe.priority, q.service_id " +
      "FROM QueueEntry qe JOIN Queue q ON q.id = qe.queue_id " +
      "WHERE qe.user_id = ? AND qe.status = 'waiting'"
    )
    .get(userId);
  return row === undefined ? null : row;
}

// everyone waiting for one service, in the order they will be served (priority rules, then join time)
function getServiceQueue(db, serviceId) {
  const rows = db
    .prepare(
      "SELECT qe.id, q.service_id AS serviceId, COALESCE(up.full_name, u.email) AS visitorName, " +
      "u.email AS userEmail, qe.join_time AS joinedAt, qe.status, qe.priority " +
      "FROM QueueEntry qe " +
      "JOIN Queue q ON q.id = qe.queue_id " +
      "JOIN UserCredentials u ON u.id = qe.user_id " +
      "LEFT JOIN UserProfile up ON up.user_id = u.id " +
      "WHERE q.service_id = ? AND qe.status = 'waiting'"
    )
    .all(serviceId);
  return orderQueue(rows);
}

// keeps the stored position column in step with the serving order (the reports read it)
function renumberQueue(db, serviceId) {
  const update = db.prepare("UPDATE QueueEntry SET position = ? WHERE id = ?");
  getServiceQueue(db, serviceId).forEach(function (entry, index) {
    update.run(index + 1, entry.id);
  });
}

// the same list with each person's position and priority label, for the admin queue screen
function getQueueList(db, serviceId) {
  return getServiceQueue(db, serviceId).map(function (entry, index) {
    const priority = getPriorityCategory(entry);
    return Object.assign({}, entry, {
      position: index + 1,
      priority: priority,
      priorityLabel: getPriorityLabel(priority)
    });
  });
}

// position in line = place in the serving order
function getQueuePosition(db, entryId) {
  const entry = db
    .prepare("SELECT qe.id, q.service_id FROM QueueEntry qe JOIN Queue q ON q.id = qe.queue_id WHERE qe.id = ?")
    .get(entryId);
  if (entry === undefined) {
    throw new Error("That queue entry does not exist");
  }
  const order = getServiceQueue(db, entry.service_id);
  for (let i = 0; i < order.length; i++) {
    if (order[i].id === entryId) {
      return i + 1;
    }
  }
  throw new Error("That queue entry is not waiting");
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
  if (findActiveEntry(db, userId) !== null) {
    throw new Error("You are already in a queue");
  }

  // use the service's open queue, or open one if it does not have one yet
  let queue = db.prepare("SELECT id FROM Queue WHERE service_id = ? AND status = 'open'").get(service.id);
  if (queue === undefined) {
    const made = db.prepare("INSERT INTO Queue (service_id) VALUES (?)").run(service.id);
    queue = { id: Number(made.lastInsertRowid) };
  }

  const waitingNow = db
    .prepare("SELECT COUNT(*) AS n FROM QueueEntry WHERE queue_id = ? AND status = 'waiting'")
    .get(queue.id).n;
  const joinedAt = getNow();
  const info = db
    .prepare("INSERT INTO QueueEntry (queue_id, user_id, position, join_time, priority) VALUES (?, ?, ?, ?, ?)")
    .run(queue.id, userId, waitingNow + 1, joinedAt, priority);
  const entryId = Number(info.lastInsertRowid);
  renumberQueue(db, service.id);

  const position = getQueuePosition(db, entryId);
  const profile = db.prepare("SELECT full_name FROM UserProfile WHERE user_id = ?").get(userId);

  const entry = {
    id: entryId,
    serviceId: service.id,
    visitorName: profile === undefined ? request.userEmail : profile.full_name,
    userEmail: request.userEmail,
    joinedAt: joinedAt,
    status: "waiting",
    priority: priority
  };
  return { entry: entry, position: position, estimatedWait: calculateWaitTime(position, service.duration) };
}

function leaveQueue(db, userEmail) {
  if (!db) {
    throw new Error("A database is required");
  }
  if (typeof userEmail !== "string" || userEmail.trim() === "") {
    throw new Error("User email is required");
  }

  const userId = findUserId(db, userEmail);
  const entry = userId === null ? null : findActiveEntry(db, userId);
  if (entry === null) {
    throw new Error("You are not in a queue");
  }

  const service = db.prepare("SELECT name FROM Service WHERE id = ?").get(entry.service_id);
  const serviceName = service === undefined ? "Unknown service" : service.name;

  // both changes happen together, or neither happens
  const leave = db.transaction(function () {
    db.prepare("UPDATE QueueEntry SET status = 'canceled' WHERE id = ?").run(entry.id);
    renumberQueue(db, entry.service_id);
    return addHistoryRecord(db, {
      userEmail: userEmail,
      date: getNow().slice(0, 10),
      serviceName: serviceName,
      outcome: "left queue"
    });
  });
  const record = leave();

  const removedEntry = {
    id: entry.id,
    serviceId: entry.service_id,
    userEmail: userEmail,
    joinedAt: entry.join_time,
    status: "canceled",
    priority: entry.priority
  };
  return { removedEntry: removedEntry, historyRecord: record };
}

// what the Queue Status screen shows for one visitor
function getQueueStatus(db, userEmail) {
  if (!db) {
    throw new Error("A database is required");
  }
  if (typeof userEmail !== "string" || userEmail.trim() === "") {
    throw new Error("User email is required");
  }
  const userId = findUserId(db, userEmail);
  const entry = userId === null ? null : findActiveEntry(db, userId);
  if (entry === null) {
    throw new Error("You are not in a queue right now");
  }
  const service = db.prepare("SELECT name, duration FROM Service WHERE id = ?").get(entry.service_id);
  const position = getQueuePosition(db, entry.id);
  return {
    serviceName: service.name,
    position: position,
    estimatedWait: calculateWaitTime(position, service.duration),
    status: entry.status,
    priorityLabel: getPriorityLabel(getPriorityCategory(entry))
  };
}

// where a visitor would land if they joined now with this priority need
function previewPosition(db, serviceId, priority) {
  if (!db) {
    throw new Error("A database is required");
  }
  const service = db.prepare("SELECT id, duration FROM Service WHERE id = ?").get(serviceId);
  if (service === undefined) {
    throw new Error("That service does not exist");
  }
  const category = priority === undefined ? "none" : priority;
  if (!isValidPriority(category)) {
    throw new Error("Priority must be one of the listed types");
  }
  const waiting = getServiceQueue(db, service.id);
  const pretend = { id: Number.MAX_SAFE_INTEGER, joinedAt: getNow(), status: "waiting", priority: category };
  const order = orderQueue(waiting.concat([pretend]));
  const position = order.indexOf(pretend) + 1;
  return {
    position: position,
    peopleWaiting: waiting.length,
    estimatedWait: calculateWaitTime(position, service.duration)
  };
}

// admin: serve the first visitor in the serving order and record it in their history
function serveNext(db, serviceId) {
  if (!db) {
    throw new Error("A database is required");
  }
  const service = db.prepare("SELECT id, name FROM Service WHERE id = ?").get(serviceId);
  if (service === undefined) {
    throw new Error("That service does not exist");
  }
  const waiting = getServiceQueue(db, service.id);
  if (waiting.length === 0) {
    throw new Error("No users are waiting in this queue.");
  }
  const next = waiting[0];

  // both changes happen together, or neither happens
  const serve = db.transaction(function () {
    db.prepare("UPDATE QueueEntry SET status = 'served' WHERE id = ?").run(next.id);
    renumberQueue(db, service.id);
    addHistoryRecord(db, {
      userEmail: next.userEmail,
      date: getNow().slice(0, 10),
      serviceName: service.name,
      outcome: "served"
    });
  });
  serve();

  return Object.assign({}, next, { status: "served" });
}

module.exports = {
  joinQueue,
  leaveQueue,
  getQueuePosition,
  getServiceQueue,
  getQueueList,
  getQueueStatus,
  previewPosition,
  serveNext
};
