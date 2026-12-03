function suggestAlternative(db, serviceId) {
  if (!db || !Number.isInteger(serviceId)) {
    throw new Error("A database and a service id are required");
  }

  const rows = db
    .prepare(
      `SELECT s.id, s.name, s.duration, s.is_open,
        (SELECT COUNT(*) FROM QueueEntry e
         JOIN Queue q ON q.id = e.queue_id
         WHERE q.service_id = s.id AND e.status = 'waiting') AS waiting
       FROM Service s`
    )
    .all();

  const services = rows.map(function (r) {
    return {
      id: r.id,
      name: r.name,
      isOpen: r.is_open === 1,
      waiting: r.waiting,
      estimatedWait: (r.waiting + 1) * r.duration,
    };
  });

  const chosen = services.find(function (s) { return s.id === serviceId; });
  if (!chosen) {
    throw new Error("That service does not exist");
  }

  const better = services
    .filter(function (s) {
      return s.isOpen && s.id !== serviceId && s.estimatedWait < chosen.estimatedWait;
    })
    .sort(function (a, b) { return a.estimatedWait - b.estimatedWait; });

  return {
    service: chosen.name,
    estimatedWait: chosen.estimatedWait,
    suggestion: better.length > 0 ? better[0] : null,
  };
}

module.exports = { suggestAlternative };