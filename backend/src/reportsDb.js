// every user's history, for the admin participation report
function getUserParticipation(db) {
  if (!db) {
    throw new Error("A database is required");
  }
  

  return db
    .prepare(
      "SELECT h.id, u.email AS userEmail, p.full_name AS fullName, h.date, h.service_name AS serviceName, h.outcome " + 
      "FROM History h JOIN UserCredentials u ON u.id = h.user_id JOIN UserProfile p ON p.user_id = u.id " + 
      "ORDER BY u.email, h.date DESC"
    )
    .all();
}




// each service with how many people joined, are waiting, were served, or canceled
function getServiceActivity(db) {
  if (!db) {
    throw new Error("A database is required");
  }
  

  return db
    .prepare(
      "SELECT s.name AS serviceName, s.duration, s.priority, COUNT(e.id) AS totalJoined, " +
"COUNT(CASE WHEN e.status = 'waiting' THEN 1 END) AS waiting, " +
"COUNT(CASE WHEN e.status = 'served' THEN 1 END) AS served, " +
"COUNT(CASE WHEN e.status = 'canceled' THEN 1 END) AS canceled " +
"FROM Service s LEFT JOIN Queue q ON q.service_id = s.id " +
"LEFT JOIN QueueEntry e ON e.queue_id = q.id " +
"GROUP BY s.id ORDER BY s.name"
    )
    .all();
}




// totals for the whole system: users, joins, people waiting, served, average wait
function getUsageStats(db) {
  if (!db) {
    throw new Error("A database is required");
  }
  

  return db
    .prepare(
      "SELECT (SELECT COUNT(*) FROM UserCredentials WHERE role = 'user') AS totalUsers, " +
"(SELECT COUNT(*) FROM QueueEntry) AS totalJoined, " +
"(SELECT COUNT(*) FROM QueueEntry WHERE status = 'waiting') AS waitingNow, " +
"(SELECT COUNT(*) FROM History WHERE outcome = 'served') AS usersServed, " +
"(SELECT ROUND(AVG(e.position * s.duration), 1) FROM QueueEntry e " +
"JOIN Queue q ON q.id = e.queue_id JOIN Service s ON s.id = q.service_id " +
"WHERE e.status = 'waiting') AS averageWaitMinutes"
    )
    .get();
}

module.exports = { getUserParticipation, getServiceActivity, getUsageStats };