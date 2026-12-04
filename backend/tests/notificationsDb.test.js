const db = require("../src/database");
const { reset } = require("../src/seed");
const { addNotification, getUserNotifications, notifyJoined, notifyLeft, notifyServed, notifyAlmostReady, markNotificationRead, markAllNotificationsRead } = require("../src/notificationsDb");

// before every test: put the starting records back (one notification already exists for visitor@example.com)
beforeEach(() => {
  reset();
});

const goodRecord = {
  userEmail: "visitor2@example.com",
  type: "queue update",
  message: "You joined the queue for ID Replacement."
};

test("saves a notification in the database with the next id and unread", () => {
  const saved = addNotification(db, goodRecord);
  expect(saved.id).toBe(2);
  expect(saved.read).toBe(false);
  const count = db.prepare("SELECT COUNT(*) AS n FROM Notification").get().n;
  expect(count).toBe(2);
});



test("rejects a user that does not exist", () => {  expect(() => addNotification(db, { ...goodRecord, userEmail: "nobody@example.com" })).toThrow("does not exist");
});

test("returns only that user's notifications, newest first", () => {

    
  addNotification(db, { ...goodRecord, time: "2026-11-01 09:00" });
  addNotification(db, { ...goodRecord, time: "2026-11-02 09:00" });
  const mine = getUserNotifications(db, "visitor2@example.com");
  expect(mine.length).toBe(2);
  expect(mine[0].time).toBe("2026-11-02 09:00");
  expect(getUserNotifications(db, "visitor3@example.com")).toEqual([]);

});

test("the database itself refuses a message over 200 characters", () => {
  const badInsert = db.prepare("INSERT INTO Notification (user_id, type, message) VALUES (1, 'queue update', ?)");
  expect(() => badInsert.run("x".repeat(201))).toThrow("CHECK constraint failed");
});
describe("marking notifications as read", () => {
  const alex = "visitor@example.com";

  test("marks one notification as read and saves it", () => {
    expect(getUserNotifications(db, alex)[0].read).toBe(false);
    const marked = markNotificationRead(db, alex, 1);
    expect(marked.read).toBe(true);
    expect(db.prepare("SELECT status FROM Notification WHERE id = 1").get().status).toBe("viewed");
  });

  test("a visitor cannot mark someone else's notification", () => {
    expect(() => markNotificationRead(db, "visitor2@example.com", 1)).toThrow("does not exist");
    expect(() => markNotificationRead(db, alex, 99)).toThrow("does not exist");
    expect(getUserNotifications(db, alex)[0].read).toBe(false);
  });

  test("rejects bad input", () => {
    expect(() => markNotificationRead(null, alex, 1)).toThrow("database");
    expect(() => markNotificationRead(db, "", 1)).toThrow("email");
    expect(() => markNotificationRead(db, alex, NaN)).toThrow("whole number");
    expect(() => markAllNotificationsRead(null, alex)).toThrow("database");
    expect(() => markAllNotificationsRead(db, "")).toThrow("email");
  });

  test("marks all of one visitor's notifications as read, leaving others alone", () => {
    notifyJoined(db, alex, "ID Replacement");
    notifyJoined(db, "visitor2@example.com", "ID Replacement");
    expect(markAllNotificationsRead(db, alex)).toEqual({ marked: 2 });
    expect(getUserNotifications(db, alex).every((n) => n.read)).toBe(true);
    expect(getUserNotifications(db, "visitor2@example.com")[0].read).toBe(false);
    expect(markAllNotificationsRead(db, alex)).toEqual({ marked: 0 });
  });
});

test("notifyLeft saves a 'you left' notification", () => {
  const saved = notifyLeft(db, "visitor2@example.com", "ID Replacement");
  expect(saved.type).toBe("queue update");
  expect(saved.message).toBe("You left the queue for ID Replacement.");
  expect(() => notifyLeft(db, "visitor2@example.com", "")).toThrow("Service name is required");
});

test("notifyServed saves a 'you have been served' notification", () => {
  const saved = notifyServed(db, "visitor2@example.com", "ID Replacement");
  expect(saved.type).toBe("status change");
  expect(saved.message).toBe("You have been served for ID Replacement.");
  expect(() => notifyServed(db, "visitor2@example.com", "")).toThrow("Service name is required");
});
