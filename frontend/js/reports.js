// Builds a table from a list of rows and puts it inside the element with this id
function showTable(containerId, rows) {
    const container = document.getElementById(containerId);
    container.innerHTML = "";

    if (rows.length === 0) {
        container.textContent = "No data yet.";
        return;
    }

    const table = document.createElement("table");
    const headerRow = document.createElement("tr");
    Object.keys(rows[0]).forEach(function (column) {
        const th = document.createElement("th");
        th.textContent = column;
        headerRow.appendChild(th);
    });
    table.appendChild(headerRow);

    rows.forEach(function (row) {
        const tr = document.createElement("tr");
        Object.values(row).forEach(function (value) {
            const td = document.createElement("td");
            td.textContent = value;
            tr.appendChild(td);
        });
        table.appendChild(tr);
    });

    container.appendChild(table);
}


async function loadServicesReport() {
    const response = await fetch("/api/reports/services");
    const rows = await response.json();
    showTable("services-report", rows);
}

loadServicesReport();


async function loadUsersReport() {
    const response = await fetch("/api/reports/users");
    const rows = await response.json();
    showTable("users-report", rows);
}

async function loadStatsReport() {
    const response = await fetch("/api/reports/stats");
    const stats = await response.json();
    showTable("stats-report", [stats]);
}

loadUsersReport();
loadStatsReport();