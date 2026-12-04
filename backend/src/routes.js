// API routes. Each handler calls a module function and turns its result (or thrown Error)
// into an HTTP response. Business rules live in the module files, not here.
const express = require("express");
const database = require("./database");
const { joinQueue, leaveQueue, getQueueList, getQueueStatus, previewPosition, serveNext } = require("./queueDb");
const { getUserHistory } = require("./historyDb");
const { getUserNotifications, notifyJoined, notifyLeft, notifyServed, markNotificationRead, markAllNotificationsRead } = require("./notificationsDb");
const { listServices, getService, createService, updateService } = require("./servicesDb");
const { registerUser } = require("./authDb");
const { loginUser } = require("./loginDb");
const { getUserParticipation, getServiceActivity, getUsageStats } = require("./reportsDb");
const { buildReportCsv } = require("./reportsCsv");
const { listPriorityRules, MAX_TIMES_PASSED } = require("./priority");

const router = express.Router();

// Module functions throw plain Errors. "Not found" style messages become 404, everything else 400.
function sendError(res, err) {
  const notFound = /does not exist|not in a queue|not found/i.test(err.message);
  res.status(notFound ? 404 : 400).json({ error: err.message });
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
  res.json(listServices(database));
});

router.post("/services", function (req, res) {
    try {
        const service = createService(database, req.body);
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
            database,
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
  const service = getService(database, Number(req.params.serviceId));
  if (!service) {
    return res.status(404).json({ error: "That service does not exist" });
  }
  res.json({ service: service, entries: getQueueList(database, service.id) });
});

// Smart feature: where a visitor would land if they joined now with this priority need,
// so the join screen can show the real wait before they commit
router.get("/queues/:serviceId/preview", function (req, res) {
  try {
    res.json(previewPosition(database, Number(req.params.serviceId), req.query.priority));
  } catch (err) {
    sendError(res, err);
  }
});

// Smart feature: the priority rules, so the join screen can list them
router.get("/priority-rules", function (req, res) {
  res.json({ rules: listPriorityRules(), maxTimesPassed: MAX_TIMES_PASSED });
});

router.post("/queues/:serviceId/serve-next", function (req, res) {
  try {
    const serviceId = Number(req.params.serviceId);
    if (!Number.isInteger(serviceId)) {
      return res.status(400).json({ error: "Service id must be a number" });
    }
    const served = serveNext(database, serviceId);
    notifyServed(database, served.userEmail, getService(database, serviceId).name);
    res.json(served);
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
    const result = leaveQueue(database, req.body.userEmail);
    notifyLeft(database, result.removedEntry.userEmail, result.historyRecord.serviceName);
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// What the Queue Status screen shows for one visitor
router.get("/queues/status/:email", function (req, res) {
  try {
    res.json(getQueueStatus(database, req.params.email));
  } catch (err) {
    sendError(res, err);
  }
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

// a visitor marks one notification, or all of them, as read
router.post("/notifications/:email/read-all", function (req, res) {
  try {
    res.json(markAllNotificationsRead(database, req.params.email));
  } catch (err) {
    sendError(res, err);
  }
});

router.post("/notifications/:email/:id/read", function (req, res) {
  try {
    res.json(markNotificationRead(database, req.params.email, Number(req.params.id)));
  } catch (err) {
    sendError(res, err);
  }
});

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

// Download a report as a CSV file (type is stats, services or users)
router.get("/reports/export", function (req, res) {
  try {
    const csv = buildReportCsv(database, req.query.type);
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", 'attachment; filename="queuesmart-' + req.query.type + '-report.csv"');
    res.send(csv);
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
