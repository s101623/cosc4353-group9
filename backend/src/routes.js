// API routes. Each handler calls a module function and turns its result (or thrown Error)
// into an HTTP response. Business rules live in the module files, not here.
// All data is read from and saved to the SQLite database (database.js).
const express = require("express");
const database = require("./database");
const { calculateWaitTime, getPosition } = require("./waitTime");
const { loginUser } = require("./loginDb");
const { registerUser } = require("./authDb");
const { listServices, getService, createService, updateService } = require("./servicesDb");
const { joinQueue, leaveQueue, serveNextUser, getQueuePosition, getWaitingEntries, getActiveEntry } = require("./queueDb");
const { getUserHistory } = require("./historyDb");
const { getUserNotifications, notifyJoined } = require("./notificationsDb");
const { getUserParticipation, getServiceActivity, getUsageStats } = require("./reportsDb");
const { listPriorityRules, getPriorityCategory, getPriorityLabel, isValidPriority, MAX_TIMES_PASSED } = require("./priority");

const router = express.Router();

// Module functions throw plain Errors. "Not found" style messages become 404,
// a failed login becomes 401, everything else 400.
function sendError(res, err) {
  let status = 400;
  if (/does not exist|not in a queue|not found/i.test(err.message)) {
    status = 404;
  } else if (/incorrect login/i.test(err.message)) {
    status = 401;
  }
  res.status(status).json({ error: err.message });
}

// turns a route's :id into a whole number, or null if it is not one
function readId(value) {
  const id = Number(value);
  return Number.isInteger(id) ? id : null;
}

router.get("/health", function (req, res) {
  res.json({ status: "ok" });
});

// Accounts
router.post("/login", function (req, res) {
  try {
    res.json(loginUser(database, req.body.loginId, req.body.password));
  } catch (err) {
    sendError(res, err);
  }
});

router.post("/register", function (req, res) {
  try {
    const user = registerUser(database, req.body);
    res.status(201).json({ email: user.email, name: user.name, role: "user" });
  } catch (err) {
    sendError(res, err);
  }
});

// Services
router.get("/services", function (req, res) {
  res.json(listServices(database));
});

router.post("/services", function (req, res) {
  try {
    res.status(201).json(createService(database, req.body));
  } catch (err) {
    sendError(res, err);
  }
});

router.put("/services/:id", function (req, res) {
  const serviceId = readId(req.params.id);
  if (serviceId === null) {
    return res.status(400).json({ error: "Service id must be a number" });
  }
  try {
    res.json(updateService(database, serviceId, req.body));
  } catch (err) {
    sendError(res, err);
  }
});

// Current queue for one service, in serving order, with each person's position
router.get("/queues/:serviceId", function (req, res) {
  const service = getService(database, readId(req.params.serviceId));
  if (!service) {
    return res.status(404).json({ error: "That service does not exist" });
  }
  // serving order comes from the priority rules (priority.js)
  const waiting = getWaitingEntries(database, service.id).map(function (e, index) {
    const priority = getPriorityCategory(e);
    return Object.assign({}, e, {
      position: index + 1,
      priority: priority,
      priorityLabel: getPriorityLabel(priority)
    });
  });
  res.json({ service: service, entries: waiting });
});

// Smart feature: where a visitor would land if they joined now with this priority need,
// so the join screen can show the real wait before they commit
router.get("/queues/:serviceId/preview", function (req, res) {
  const service = getService(database, readId(req.params.serviceId));
  if (!service) {
    return res.status(404).json({ error: "That service does not exist" });
  }
  const priority = req.query.priority || "none";
  if (!isValidPriority(priority)) {
    return res.status(400).json({ error: "Priority must be one of the listed types" });
  }
  const waiting = getWaitingEntries(database, service.id);
  const pretendEntry = {
    id: Number.MAX_SAFE_INTEGER,
    serviceId: service.id,
    joinedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
    status: "waiting",
    priority: priority
  };
  const position = getPosition(waiting, pretendEntry);
  res.json({
    position: position,
    peopleWaiting: waiting.length,
    estimatedWait: calculateWaitTime(position, service.duration)
  });
});

// Smart feature: the priority rules, so the join screen can list them
router.get("/priority-rules", function (req, res) {
  res.json({ rules: listPriorityRules(), maxTimesPassed: MAX_TIMES_PASSED });
});

router.post("/queues/:serviceId/serve-next", function (req, res) {
  const serviceId = readId(req.params.serviceId);
  if (serviceId === null) {
    return res.status(400).json({ error: "Service id must be a number" });
  }
  try {
    res.json(serveNextUser(database, serviceId));
  } catch (err) {
    sendError(res, err);
  }
});

router.post("/queues/join", function (req, res) {
  try {
    const result = joinQueue(database, req.body);
    const service = getService(database, result.entry.serviceId);
    notifyJoined(database, result.entry.userEmail, service.name);
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});

router.post("/queues/leave", function (req, res) {
  try {
    res.json(leaveQueue(database, req.body.userEmail));
  } catch (err) {
    sendError(res, err);
  }
});

// What the Queue Status screen shows for one visitor
router.get("/queues/status/:email", function (req, res) {
  const entry = getActiveEntry(database, req.params.email);
  if (!entry) {
    return res.status(404).json({ error: "You are not in a queue right now" });
  }
  const service = getService(database, entry.serviceId);
  const position = getQueuePosition(database, entry.id);
  res.json({
    serviceName: service.name,
    position: position,
    estimatedWait: calculateWaitTime(position, service.duration),
    status: entry.status,
    priorityLabel: getPriorityLabel(getPriorityCategory(entry))
  });
});

router.get("/history/:email", function (req, res) {
  try {
    res.json(getUserHistory(database, req.params.email));
  } catch (err) {
    sendError(res, err);
  }
});

router.get("/notifications/:email", function (req, res) {
  try {
    res.json(getUserNotifications(database, req.params.email));
  } catch (err) {
    sendError(res, err);
  }
});

// Admin reports
router.get("/reports/users", function (req, res) {
  res.json(getUserParticipation(database));
});

router.get("/reports/services", function (req, res) {
  res.json(getServiceActivity(database));
});

router.get("/reports/stats", function (req, res) {
  res.json(getUsageStats(database));
});

module.exports = router;
