// Handles the queue management screen with backend API data

const serviceSelect = document.getElementById("queue-service");
const queueList = document.getElementById("queue-list");
const queueSummary = document.getElementById("queue-summary");
const serveNextButton = document.getElementById("serve-next");

// value of the "All Services" choice in the dropdown
const ALL_SERVICES = "all";

// the services from the last load, used by the All Services view
let allServices = [];

async function loadServices() {
    const response = await fetch("/api/services");
    const services = await response.json();

    allServices = services;
    serviceSelect.innerHTML = "";

    const allOption = document.createElement("option");
    allOption.value = ALL_SERVICES;
    allOption.textContent = "All Services";
    serviceSelect.appendChild(allOption);

    services.forEach(function (service) {
        const option = document.createElement("option");
        option.value = service.id;
        option.textContent = service.name;
        serviceSelect.appendChild(option);
    });

    // the dashboard's Manage Queue button links here with ?service=<id>
    const requestedId = new URLSearchParams(window.location.search).get("service");
    if (services.some(function (service) { return String(service.id) === requestedId; })) {
        serviceSelect.value = requestedId;
    }

    await displayQueue();
}

// one visitor's card. headingTag is h3 for a single queue, h4 inside a service group
function makeVisitorCard(entry, headingTag) {
    const visitorCard = document.createElement("div");
    visitorCard.className = "queue-card";

    const visitorName = document.createElement(headingTag);
    visitorName.textContent = entry.visitorName;

    const position = document.createElement("p");
    position.textContent = "Position: " + entry.position;

    const status = document.createElement("p");
    status.textContent = "Status: " + entry.status;

    // smart feature: show the priority need that decided this visitor's place
    const priority = document.createElement("p");
    priority.textContent = "Priority: ";
    const badge = document.createElement("span");
    badge.className = entry.priority === "none" ? "badge badge-low" : "badge badge-high";
    badge.textContent = entry.priorityLabel;
    priority.appendChild(badge);

    visitorCard.appendChild(visitorName);
    visitorCard.appendChild(position);
    visitorCard.appendChild(status);
    visitorCard.appendChild(priority);
    return visitorCard;
}

async function serveNext(serviceId) {
    const response = await fetch(
        "/api/queues/" + serviceId + "/serve-next",
        {
            method: "POST"
        }
    );

    if (!response.ok) {
        const error = await response.json();
        alert(error.error);
        return;
    }

    await displayQueue();
}

// every service's queue on one screen, grouped by service, each with its own Serve Next
async function displayAllQueues() {
    queueList.innerHTML = "";
    // the shared button can't know which queue to serve, so each group has its own
    serveNextButton.hidden = true;

    const queues = await Promise.all(allServices.map(async function (service) {
        const response = await fetch("/api/queues/" + service.id);
        const data = await response.json();
        return { service: service, entries: response.ok ? data.entries : [] };
    }));

    let total = 0;
    queues.forEach(function (queue) {
        total += queue.entries.length;
    });
    queueSummary.textContent = total + " visitor(s) currently in queue across all services";

    if (queues.length === 0) {
        const message = document.createElement("p");
        message.textContent = "No services have been created yet.";
        queueList.appendChild(message);
        return;
    }

    queues.forEach(function (queue) {
        const group = document.createElement("div");
        group.className = "queue-group";

        const heading = document.createElement("h3");
        heading.textContent = queue.service.name + " (" + queue.entries.length + " waiting)";
        group.appendChild(heading);

        if (queue.entries.length === 0) {
            const message = document.createElement("p");
            message.textContent = "There are currently no visitors in this queue.";
            group.appendChild(message);
        } else {
            queue.entries.forEach(function (entry) {
                group.appendChild(makeVisitorCard(entry, "h4"));
            });

            const groupServeButton = document.createElement("button");
            groupServeButton.type = "button";
            groupServeButton.textContent = "Serve Next for " + queue.service.name;
            groupServeButton.addEventListener("click", function () {
                serveNext(queue.service.id);
            });
            group.appendChild(groupServeButton);
        }

        queueList.appendChild(group);
    });
}

async function displayQueue() {
    if (serviceSelect.value === ALL_SERVICES) {
        await displayAllQueues();
        return;
    }
    serveNextButton.hidden = false;

    const serviceId = Number(serviceSelect.value);

    const response = await fetch("/api/queues/" + serviceId);
    const data = await response.json();

    queueList.innerHTML = "";

    if (!response.ok) {
        queueSummary.textContent = "";
        const message = document.createElement("p");
        message.textContent = data.error;
        queueList.appendChild(message);
        serveNextButton.disabled = true;
        return;
    }

    const entries = data.entries;

    queueSummary.textContent =
        entries.length + " visitor(s) currently in queue";

    if (entries.length === 0) {
        const message = document.createElement("p");
        message.textContent = "There are currently no visitors in this queue.";
        queueList.appendChild(message);
        serveNextButton.disabled = true;
        return;
    }

    serveNextButton.disabled = false;

    entries.forEach(function (entry) {
        queueList.appendChild(makeVisitorCard(entry, "h3"));
    });
}

serveNextButton.addEventListener("click", function () {
    serveNext(Number(serviceSelect.value));
});

serviceSelect.addEventListener("change", displayQueue);

loadServices();
