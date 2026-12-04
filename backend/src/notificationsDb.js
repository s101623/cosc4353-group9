	// Notification module.
// Same rules as notifications.js, but the records are stored in the Notification table.
const { validateNotification, getNow } = require("./notifications");
const { findUserId } = require("./dbHelpers");

function addNotification(db, record) {
  if (!db || !record) {
    throw new Error("A database and a record are required");
  }
  validateNotification(record);

  const userId = findUserId(db, record.userEmail);
  if (userId === null) {
    throw new Error("That user does not exist");
  }

  const time = record.time || getNow();
  const result = db
    .prepare("INSERT INTO Notification (user_id, type, message, time) VALUES (?, ?, ?, ?)")
    .run(userId, record.type, record.message, time);

  return {
    id: Number(result.lastInsertRowid),
    userEmail: record.userEmail,
    type: record.type,
    message: record.message,
    time: time,
    read: false
  };
}

// newest first
function getUserNotifications(db, userEmail) {
  if (!db) {
    throw new Error("A database is required");
  }
  if (typeof userEmail !== "string" || userEmail.trim() === "") {
    throw new Error("User email is required");
  }

  return db
    .prepare(
      "SELECT n.id, u.email AS userEmail, n.type, n.message, n.time, n.status " +
      "FROM Notification n JOIN UserCredentials u ON u.id = n.user_id " +
      "WHERE u.email = ? ORDER BY n.time DESC, n.id DESC"
    )
    .all(userEmail)
    .map(function (row) {
      return Object.assign({}, row, { read: row.status === "viewed" });
    });
}
function notifyJoined(db, userEmail, serviceName) {
  if (typeof serviceName !== "string" || serviceName.trim() === "") {
    throw new Error("Service name is required");
  }
  return addNotification(db, {
    userEmail: userEmail,
    type: "queue update",
    message: "You joined the queue for " + serviceName + "."
  });
}

function notifyLeft(db, userEmail, serviceName) {
  if (typeof serviceName !== "string" || serviceName.trim() === "") {
    throw new Error("Service name is required");
  }
  return addNotification(db, {
    userEmail: userEmail,
    type: "queue update",
    message: "You left the queue for " + serviceName + "."
  });
}

function notifyServed(db, userEmail, serviceName) {
  if (typeof serviceName !== "string" || serviceName.trim() === "") {
    throw new Error("Service name is required");
  }
  return addNotification(db, {
    userEmail: userEmail,
    type: "status change",
    message: "You have been served for " + serviceName + "."
  });
}

function notifyAlmostReady(db, userEmail, serviceName) {
  if (typeof serviceName !== "string" || serviceName.trim() === "") {
    throw new Error("Service name is required");
  }
  return addNotification(db, {
    userEmail: userEmail,
    type: "status change",
    message: "Almost ready. You are next for " + serviceName + "."
  });
}
// marks one of this visitor's notifications as read (the Notification.status column becomes 'viewed')
function markNotificationRead(db, userEmail, notificationId) {
  if (!db) {
    throw new Error("A database is required");
  }
  if (typeof userEmail !== "string" || userEmail.trim() === "") {
    throw new Error("User email is required");
  }
  if (!Number.isInteger(notificationId)) {
    throw new Error("Notification id must be a whole number");
  }

  // only the visitor the notification belongs to can mark it
  const userId = findUserId(db, userEmail);
  const result = db
    .prepare("UPDATE Notification SET status = 'viewed' WHERE id = ? AND user_id = ?")
    .run(notificationId, userId);
  if (result.changes === 0) {
    throw new Error("That notification does not exist");
  }

  return getUserNotifications(db, userEmail).find(function (n) { return n.id === notificationId; });
}

// marks every one of this visitor's notifications as read, and says how many changed
function markAllNotificationsRead(db, userEmail) {
  if (!db) {
    throw new Error("A database is required");
  }
  if (typeof userEmail !== "string" || userEmail.trim() === "") {
    throw new Error("User email is required");
  }
  const result = db
    .prepare("UPDATE Notification SET status = 'viewed' WHERE status = 'sent' AND user_id = ?")
    .run(findUserId(db, userEmail));
  return { marked: result.changes };
}

module.exports = {
  addNotification,
  getUserNotifications,
  notifyJoined,
  notifyLeft,
  notifyServed,
  notifyAlmostReady,
  markNotificationRead,
  markAllNotificationsRead
};