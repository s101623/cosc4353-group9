// Estimated wait = position in line x service duration (minutes)
function calculateWaitTime(position, duration) {
  if (typeof position !== "number" || typeof duration !== "number") {
    throw new Error("Position and duration must be numbers");
  }
  if (!Number.isInteger(position) || position < 1) {
    throw new Error("Position must be a whole number of 1 or more");
  }
  if (!Number.isInteger(duration) || duration < 1) {
    throw new Error("Duration must be a whole number of 1 or more");
  }
  return position * duration;
}

const { orderQueue } = require("./priority");

// Position = place in the service's serving order (1 = next to be served).
// The order follows the priority rules in priority.js. With no priority needs it is
// simply first come, first served (same time -> lower id first).
function getPosition(queueEntries, entry) {
  if (!Array.isArray(queueEntries) || !entry) {
    throw new Error("A list of queue entries and an entry are required");
  }
  const sameServiceWaiting = queueEntries.filter(function (other) {
    return other !== entry && other.serviceId === entry.serviceId && other.status !== "served";
  });
  sameServiceWaiting.push(entry);
  return orderQueue(sameServiceWaiting).indexOf(entry) + 1;
}

module.exports = { calculateWaitTime, getPosition };