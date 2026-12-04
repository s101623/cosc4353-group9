// API routes. Each handler calls a module function and turns its result (or thrown Error)
// into an HTTP response. Business rules live in the module files, not here.
const express = require("express");
const db = require("./data");
const { joinQueue, leaveQueue } = require("./queue");
const { calculateWaitTime, getPosition } = require("./waitTime");
const { getUserHistory } = require("./history");
const { getUserNotifications, notifyJoined } = require("./notifications");
const { createService, updateService } = require("./services");
const { serveNextUser } = require("./adminQueue");
const database = require("./database");
const { registerUser } = require("./authDb");
const { loginUser } = require("./loginDb");
const { getUserParticipation, getServiceActivity, getUsageStats } = require("./reportsDb");
const { listPriorityRules, getServiceQueue, getPriorityCategory, getPriorityLabel, isValidPriority, MAX_TIMES_PASSED } = require("./priority");




const router = express.Router();

// Module functions throw plain Errors. "Not found" style messages become 404, everything else 400.
function sendError(res, err) {
  const notFound = /does not exist|not in a queue|not found/i.test(err.message);
  res.status(notFound ? 404 : 400).json({ error: err.message });
}

function findService(serviceId) {
  return db.services.find(function (s) { return s.id === serviceId; }) || null;
}

router.get("/health", function (req, res) {
  res.json({ status: "ok" });
});

// Accounts live in the database (login accepts email or driver's license number)
router.post("/login", function (req, res) {
  try {
    res.json(loginUser(database, req.body.loginId, req.body.password));
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

router.post("/register", function (req, res) {
  try {
    res.status(201).json(registerUser(database, req.body));
  } catch (err) {
    sendError(res, err);
  }
});

// Services create/update belong to the service management module
router.get("/services", function (req, res) {
  res.json(db.services);
});

router.post("/services", function (req, res) {
    try {
        const service = createService(db.services, req.body);
        res.status(201).json(service);
    } catch (err) {
        sendError(res, err);
    }
});

router.put("/services/:id", function (req, res) {
    try {
        const serviceId = Number(req.params.id);

        if (!Number.isInteger(serviceId)) {
            return res.status(400).json({
                error: "Service id must be a number"
            });
        }

        const service = updateService(
            db.services,
            serviceId,
            req.body
        );

        res.json(service);
    } catch (err) {
        sendError(res, err);
    }
});

// Current queue for one service, in serving order, with each person's position
router.get("/queues/:serviceId", function (req, res) {
  const serviceId = Number(req.params.serviceId);
  const service = findService(serviceId);
  if (!service) {
    return res.status(404).json({ error: "That service does not exist" });
  }
  // serving order comes from the priority rules (priority.js)
  const waiting = getServiceQueue(db.queueEntries, serviceId).map(function (e, index) {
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
  const service = findService(Number(req.params.serviceId));
  if (!service) {
    return res.status(404).json({ error: "That service does not exist" });
  }
  const priority = req.query.priority || "none";
  if (!isValidPriority(priority)) {
    return res.status(400).json({ error: "Priority must be one of the listed types" });
  }
  const pretendEntry = {
    id: Number.MAX_SAFE_INTEGER,
    serviceId: service.id,
    joinedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
    status: "waiting",
    priority: priority
  };
  const position = getPosition(db.queueEntries, pretendEntry);
  res.json({
    position: position,
    peopleWaiting: getServiceQueue(db.queueEntries, service.id).length,
    estimatedWait: calculateWaitTime(position, service.duration)
  });
});

// Smart feature: the priority rules, so the join screen can list them
router.get("/priority-rules", function (req, res) {
  res.json({ rules: listPriorityRules(), maxTimesPassed: MAX_TIMES_PASSED });
});

router.post("/queues/:serviceId/serve-next", function (req, res) {
    try {
        const serviceId = Number(req.params.serviceId);

        if (!Number.isInteger(serviceId)) {
            return res.status(400).json({
                error: "Service id must be a number"
            });
        }

       const servedUser = serveNextUser(
    db.queueEntries,
    db.services,
    db.history,
    serviceId
);
        res.json(servedUser);
    } catch (err) {
        sendError(res, err);
    }
});

router.post("/queues/join", function (req, res) {
  try {
    const result = joinQueue(db.queueEntries, db.services, req.body);
    const service = findService(result.entry.serviceId);
    notifyJoined(db.notifications, result.entry.userEmail, service.name);
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});

router.post("/queues/leave", function (req, res) {
  try {
    const result = leaveQueue(db.queueEntries, db.services, db.history, req.body.userEmail);
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// What the Queue Status screen shows for one visitor
router.get("/queues/status/:email", function (req, res) {
  const entry = db.queueEntries.find(function (e) {
    return e.userEmail === req.params.email && e.status !== "served";
  });
  if (!entry) {
    return res.status(404).json({ error: "You are not in a queue right now" });
  }
  const service = findService(entry.serviceId);
  const position = getPosition(db.queueEntries, entry);
  res.json({
    serviceName: service ? service.name : "Unknown service",
    position: position,
    estimatedWait: service ? calculateWaitTime(position, service.duration) : null,
    status: entry.status,
    priorityLabel: getPriorityLabel(getPriorityCategory(entry))
  });
});

router.get("/history/:email", function (req, res) {
  try {
    res.json(getUserHistory(db.history, req.params.email));
  } catch (err) {
    sendError(res, err);
  }
});

router.get("/notifications/:email", function (req, res) {
  try {
    res.json(getUserNotifications(db.notifications, req.params.email));
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
// Admin reports, read from the database
router.get("/reports/users", function (req, res) {
  res.json(getUserParticipation(database));
});

router.get("/reports/services", function (req, res) {
  res.json(getServiceActivity(database));
});

router.get("/reports/stats", function (req, res) {
  res.json(getUsageStats(database));
});
