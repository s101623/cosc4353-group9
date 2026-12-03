// Smart feature: priority-based queue handling (rules-based).
//
// Rule 1 - priority points: a visitor can say they have a priority need when they join.
//          Each need is worth points. More points = served sooner.
// Rule 2 - first come, first served among equals: same points -> whoever joined first
//          goes first (same time -> lower id first).
// Rule 3 - fairness cap: a visitor can be passed by higher-priority visitors at most
//          MAX_TIMES_PASSED times. After that, nobody new can move ahead of them,
//          so people with no priority need are never stuck at the back forever.

const PRIORITY_RULES = {
  none: { label: "No priority need", points: 0 },
  senior: { label: "Senior (65 or older)", points: 2 },
  disability: { label: "Disability or mobility need", points: 2 },
  pregnant: { label: "Pregnant or with an infant", points: 2 },
  veteran: { label: "Veteran", points: 1 }
};

const MAX_TIMES_PASSED = 3;

// entries saved before this feature have no priority, so they count as "none"
function getPriorityCategory(entry) {
  return entry && entry.priority ? entry.priority : "none";
}

function isValidPriority(category) {
  return Object.prototype.hasOwnProperty.call(PRIORITY_RULES, category);
}

function getPriorityPoints(category) {
  if (!isValidPriority(category)) {
    throw new Error("Priority must be one of the listed types");
  }
  return PRIORITY_RULES[category].points;
}

function getPriorityLabel(category) {
  if (!isValidPriority(category)) {
    throw new Error("Priority must be one of the listed types");
  }
  return PRIORITY_RULES[category].label;
}

// the rules as a list, for the join screen's dropdown
function listPriorityRules() {
  return Object.keys(PRIORITY_RULES).map(function (key) {
    return { value: key, label: PRIORITY_RULES[key].label, points: PRIORITY_RULES[key].points };
  });
}

function joinedFirst(a, b) {
  if (a.joinedAt < b.joinedAt) return -1;
  if (a.joinedAt > b.joinedAt) return 1;
  return a.id - b.id;
}

// Puts one service's waiting entries in the order they will be served.
// Visitors are placed one at a time in the order they joined. Each newcomer moves
// ahead of the people at the back who have fewer points, but stops at anyone with
// the same or more points, or anyone who has already been passed MAX_TIMES_PASSED times.
function orderQueue(entries) {
  if (!Array.isArray(entries)) {
    throw new Error("A list of queue entries is required");
  }

  const byJoinTime = entries.slice().sort(joinedFirst);
  const order = [];
  const timesPassed = new Map();

  byJoinTime.forEach(function (entry) {
    const points = getPriorityPoints(getPriorityCategory(entry));
    let index = order.length;

    while (index > 0) {
      const ahead = order[index - 1];
      const aheadPoints = getPriorityPoints(getPriorityCategory(ahead));
      const aheadPassed = timesPassed.get(ahead) || 0;
      if (aheadPoints >= points || aheadPassed >= MAX_TIMES_PASSED) {
        break;
      }
      index--;
    }

    // everyone this visitor moved ahead of has now been passed one more time
    for (let i = index; i < order.length; i++) {
      timesPassed.set(order[i], (timesPassed.get(order[i]) || 0) + 1);
    }
    order.splice(index, 0, entry);
  });

  return order;
}

// the waiting entries for one service, in serving order
function getServiceQueue(queueEntries, serviceId) {
  if (!Array.isArray(queueEntries)) {
    throw new Error("A list of queue entries is required");
  }
  return orderQueue(queueEntries.filter(function (e) {
    return e.serviceId === serviceId && e.status !== "served";
  }));
}

module.exports = {
  PRIORITY_RULES,
  MAX_TIMES_PASSED,
  getPriorityCategory,
  isValidPriority,
  getPriorityPoints,
  getPriorityLabel,
  listPriorityRules,
  orderQueue,
  getServiceQueue
};
