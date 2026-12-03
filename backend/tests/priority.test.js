const {
  MAX_TIMES_PASSED,
  getPriorityCategory,
  isValidPriority,
  getPriorityPoints,
  getPriorityLabel,
  listPriorityRules,
  orderQueue,
  getServiceQueue
} = require("../src/priority");

// helper: a waiting visitor for service 1 who joined at 09:<minute>
function visitor(id, minute, priority) {
  const entry = { id: id, serviceId: 1, joinedAt: "2026-10-01 09:" + String(minute).padStart(2, "0"), status: "waiting" };
  if (priority) {
    entry.priority = priority;
  }
  return entry;
}

function ids(entries) {
  return entries.map(function (e) { return e.id; });
}

describe("priority rules", () => {
  test("each need has points", () => {
    expect(getPriorityPoints("none")).toBe(0);
    expect(getPriorityPoints("senior")).toBe(2);
    expect(getPriorityPoints("disability")).toBe(2);
    expect(getPriorityPoints("pregnant")).toBe(2);
    expect(getPriorityPoints("veteran")).toBe(1);
  });

  test("each need has a label", () => {
    expect(getPriorityLabel("veteran")).toBe("Veteran");
  });

  test("unknown needs are rejected", () => {
    expect(isValidPriority("vip")).toBe(false);
    expect(isValidPriority("toString")).toBe(false);
    expect(() => getPriorityPoints("vip")).toThrow("listed types");
    expect(() => getPriorityLabel("vip")).toThrow("listed types");
  });

  test("an entry with no priority counts as none", () => {
    expect(getPriorityCategory({ id: 1 })).toBe("none");
    expect(getPriorityCategory({ id: 1, priority: "senior" })).toBe("senior");
  });

  test("lists every rule for the join screen", () => {
    const rules = listPriorityRules();
    expect(rules.length).toBe(5);
    expect(rules[0]).toEqual({ value: "none", label: "No priority need", points: 0 });
  });
});

describe("orderQueue", () => {
  test("with no priority needs it is first come, first served", () => {
    expect(ids(orderQueue([visitor(3, 30), visitor(1, 10), visitor(2, 20)]))).toEqual([1, 2, 3]);
  });

  test("a priority visitor moves ahead of visitors with no need", () => {
    const order = orderQueue([visitor(1, 10), visitor(2, 20), visitor(3, 30, "senior")]);
    expect(ids(order)).toEqual([3, 1, 2]);
  });

  test("visitors with the same points keep their join order", () => {
    const order = orderQueue([visitor(1, 10), visitor(2, 20, "senior"), visitor(3, 30, "disability")]);
    expect(ids(order)).toEqual([2, 3, 1]);
  });

  test("more points go ahead of fewer points", () => {
    const order = orderQueue([visitor(1, 10), visitor(2, 20, "veteran"), visitor(3, 30, "senior")]);
    expect(ids(order)).toEqual([3, 2, 1]);
  });

  test("fairness cap: nobody is passed more than MAX_TIMES_PASSED times", () => {
    const entries = [visitor(1, 10)];
    for (let i = 0; i < MAX_TIMES_PASSED + 1; i++) {
      entries.push(visitor(i + 2, 20 + i, "senior"));
    }
    const order = orderQueue(entries);
    // visitor 1 is passed by the first three seniors, then the fourth has to wait behind them
    expect(ids(order)).toEqual([2, 3, 4, 1, 5]);
  });

  test("does not change the list it was given", () => {
    const entries = [visitor(1, 10), visitor(2, 20, "senior")];
    orderQueue(entries);
    expect(ids(entries)).toEqual([1, 2]);
  });

  test("rejects bad input", () => {
    expect(() => orderQueue(null)).toThrow("required");
  });
});

describe("getServiceQueue", () => {
  test("keeps only waiting visitors for that service", () => {
    const entries = [
      visitor(1, 10),
      Object.assign(visitor(2, 20, "senior"), { status: "served" }),
      Object.assign(visitor(3, 30), { serviceId: 2 }),
      visitor(4, 40, "veteran")
    ];
    expect(ids(getServiceQueue(entries, 1))).toEqual([4, 1]);
  });

  test("rejects bad input", () => {
    expect(() => getServiceQueue(null, 1)).toThrow("required");
  });
});
