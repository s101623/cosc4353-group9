// CSV export for the admin reports. Each report type is a list of [heading, key] columns.
const { getUserParticipation, getServiceActivity, getUsageStats } = require("./reportsDb");

const REPORTS = {
  stats: [
    ["Registered Visitors", "totalUsers"],
    ["Total Queue Joins", "totalJoined"],
    ["Waiting Now", "waitingNow"],
    ["Visitors Served", "usersServed"],
    ["Average Wait (min)", "averageWaitMinutes"]
  ],
  services: [
    ["Service", "serviceName"],
    ["Priority", "priority"],
    ["Minutes per Visitor", "duration"],
    ["Joined", "totalJoined"],
    ["Waiting", "waiting"],
    ["Served", "served"],
    ["Canceled", "canceled"]
  ],
  users: [
    ["Email", "userEmail"],
    ["Name", "fullName"],
    ["Date", "date"],
    ["Service", "serviceName"],
    ["Outcome", "outcome"]
  ]
};

// one CSV cell: quotes around anything with a comma, quote or line break, and a leading ' so
// spreadsheets do not run text that starts with = + - or @ as a formula
function csvCell(value) {
  if (value === null || value === undefined) {
    return "";
  }
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@]/.test(text)) {
    text = "'" + text;
  }
  if (/[",\r\n]/.test(text)) {
    text = '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

function toCsv(columns, rows) {
  const lines = [columns.map(function (c) { return csvCell(c[0]); }).join(",")];
  rows.forEach(function (row) {
    lines.push(columns.map(function (c) { return csvCell(row[c[1]]); }).join(","));
  });
  return lines.join("\r\n") + "\r\n";
}

function buildReportCsv(db, type) {
  if (!db) {
    throw new Error("A database is required");
  }
  if (!Object.prototype.hasOwnProperty.call(REPORTS, type)) {
    throw new Error("Report type must be stats, services or users");
  }
  let rows;
  if (type === "stats") {
    const stats = getUsageStats(db);
    if (stats.averageWaitMinutes === null) {
      stats.averageWaitMinutes = 0;
    }
    rows = [stats];
  } else if (type === "services") {
    rows = getServiceActivity(db);
  } else {
    rows = getUserParticipation(db);
  }
  return toCsv(REPORTS[type], rows);
}

module.exports = { csvCell, toCsv, buildReportCsv };
