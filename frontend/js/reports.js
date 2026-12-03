// Admin Reports screen: loads the three reports from the backend and shows each one
// in its own boxes so the numbers are easy to read.

// makes an element with an optional class and text
function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
        element.className = className;
    }
    if (text !== undefined && text !== null) {
        element.textContent = text;
    }
    return element;
}

function showMessage(container, text) {
    container.innerHTML = "";
    container.appendChild(makeElement("p", "report-empty", text));
}

// a table with friendly column names. columns is a list of [heading, key, optional class]
function makeTable(columns, rows) {
    const table = makeElement("table", "report-table");
    const head = makeElement("thead");
    const headRow = makeElement("tr");
    columns.forEach(function (column) {
        headRow.appendChild(makeElement("th", column[2], column[0]));
    });
    head.appendChild(headRow);
    table.appendChild(head);

    const body = makeElement("tbody");
    rows.forEach(function (row) {
        const tr = makeElement("tr");
        columns.forEach(function (column) {
            tr.appendChild(makeElement("td", column[2], row[column[1]]));
        });
        body.appendChild(tr);
    });
    table.appendChild(body);
    return table;
}


async function loadStatsReport() {
    const container = document.getElementById("stats-report");
    try {
        const response = await fetch("/api/reports/stats");
        const stats = await response.json();
        container.innerHTML = "";

        if (stats.averageWaitMinutes === null) {
            stats.averageWaitMinutes = 0;
        }

        // spreadsheet style: one row of totals, same look as the service table
        const wrapper = makeElement("div", "table-scroll");
        wrapper.appendChild(makeTable(
            [
                ["Registered Visitors", "totalUsers", "num"],
                ["Total Queue Joins", "totalJoined", "num"],
                ["Waiting Now", "waitingNow", "num"],
                ["Visitors Served", "usersServed", "num"],
                ["Average Wait (min)", "averageWaitMinutes", "num"]
            ],
            [stats]
        ));
        container.appendChild(wrapper);
    } catch (err) {
        showMessage(container, "Could not load usage statistics.");
    }
}


async function loadServicesReport() {
    const container = document.getElementById("services-report");
    try {
        const response = await fetch("/api/reports/services");
        const services = await response.json();
        container.innerHTML = "";

        if (services.length === 0) {
            showMessage(container, "No services yet.");
            return;
        }

        // spreadsheet style: one row per service
        const wrapper = makeElement("div", "table-scroll");
        wrapper.appendChild(makeTable(
            [
                ["Service", "serviceName"],
                ["Priority", "priority"],
                ["Minutes per Visitor", "duration", "num"],
                ["Joined", "totalJoined", "num"],
                ["Waiting", "waiting", "num"],
                ["Served", "served", "num"],
                ["Canceled", "canceled", "num"]
            ],
            services
        ));
        container.appendChild(wrapper);
    } catch (err) {
        showMessage(container, "Could not load service activity.");
    }
}


async function loadUsersReport() {
    const container = document.getElementById("users-report");
    try {
        const response = await fetch("/api/reports/users");
        const rows = await response.json();
        container.innerHTML = "";

        if (rows.length === 0) {
            showMessage(container, "No visitor history yet.");
            return;
        }

        // group the visits by visitor (the rows already come sorted by email)
        const visitors = [];
        rows.forEach(function (row) {
            let visitor = visitors.find(function (v) { return v.email === row.userEmail; });
            if (!visitor) {
                visitor = { email: row.userEmail, name: row.fullName, visits: [] };
                visitors.push(visitor);
            }
            visitor.visits.push(row);
        });

        // one box per visitor. <details> opens and closes when the box is clicked,
        // and works with the keyboard too (Tab to it, then Enter or Space)
        visitors.forEach(function (visitor) {
            const card = makeElement("details", "report-card");

            const summary = makeElement("summary");
            const top = makeElement("div", "report-card-header");
            top.appendChild(makeElement("h3", null, visitor.name));
            const visitWord = visitor.visits.length === 1 ? " visit" : " visits";
            top.appendChild(makeElement("span", "badge badge-medium", visitor.visits.length + visitWord));
            summary.appendChild(top);
            summary.appendChild(makeElement("p", "report-card-sub", visitor.email));
            card.appendChild(summary);

            const visitsArea = makeElement("div", "table-scroll");
            visitsArea.appendChild(makeTable(
                [["Date", "date"], ["Service", "serviceName"], ["Outcome", "outcome"]],
                visitor.visits
            ));
            card.appendChild(visitsArea);

            container.appendChild(card);
        });
    } catch (err) {
        showMessage(container, "Could not load user participation.");
    }
}


loadStatsReport();
loadServicesReport();
loadUsersReport();
