// Join Queue screen
// Gets the services and queues from the backend with fetch

// get the visitor who logged in (saved by the login screen)
var currentUser = JSON.parse(sessionStorage.getItem("currentUser"));
if (currentUser === null) {
  // not logged in, so send them to the login page
  window.location.href = "index.html";
  currentUser = { email: "", name: "" };
}
var currentUserEmail = currentUser.email;
var currentUserName = currentUser.name;

// grab the parts of the page we need
var serviceSelect = document.getElementById("serviceSelect");
var serviceDescription = document.getElementById("serviceDescription");
var estimatedWait = document.getElementById("estimatedWait");
var peopleWaiting = document.getElementById("peopleWaiting");
var joinButton = document.getElementById("joinButton");
var leaveButton = document.getElementById("leaveButton");
var message = document.getElementById("message");
var prioritySelect = document.getElementById("prioritySelect");
var yourPosition = document.getElementById("yourPosition");
var priorityNote = document.getElementById("priorityNote");

// the services we get back from the server
var serviceList = [];

// put the open services into the dropdown
function fillServiceDropdown() {
  for (var i = 0; i < serviceList.length; i++) {
    if (serviceList[i].isOpen) {
      var option = document.createElement("option");
      option.value = serviceList[i].id;
      option.textContent = serviceList[i].name;
      serviceSelect.appendChild(option);
    }
  }
}

// find the service the visitor picked
function getSelectedService() {
  var selectedId = Number(serviceSelect.value);
  for (var i = 0; i < serviceList.length; i++) {
    if (serviceList[i].id === selectedId) {
      return serviceList[i];
    }
  }
  return null;
}

// show the description, wait time, and number of people for the picked service
function showServiceInfo() {
  var service = getSelectedService();
  if (service === null) {
    serviceDescription.textContent = "";
    estimatedWait.textContent = "";
    peopleWaiting.textContent = "";
    yourPosition.textContent = "";
    priorityNote.hidden = true;
    return;
  }
  serviceDescription.textContent = service.description;

  // Smart feature: ask the server where the visitor would land with the
  // priority need they picked, using the priority rules
  var priority = prioritySelect.value || "none";
  fetch("/api/queues/" + service.id + "/preview?priority=" + encodeURIComponent(priority))
    .then(function (response) {
      return response.json();
    })
    .then(function (data) {
      // the visitor may have changed a dropdown while we waited
      if (Number(serviceSelect.value) !== service.id || (prioritySelect.value || "none") !== priority) {
        return;
      }
      peopleWaiting.textContent = data.peopleWaiting;
      yourPosition.textContent = "#" + data.position;
      estimatedWait.textContent = data.estimatedWait;

      // explain when the priority rules moved them up
      var skipped = data.peopleWaiting + 1 - data.position;
      if (priority !== "none" && skipped > 0) {
        priorityNote.textContent = "Your priority need moves you ahead of " + skipped +
          (skipped === 1 ? " visitor." : " visitors.");
        priorityNote.hidden = false;
      } else {
        priorityNote.hidden = true;
      }
    })
    .catch(function () {
      message.textContent = "Could not load the queue. Please try again.";
    });
}

// fill the priority dropdown from the server's rules
function fillPriorityDropdown() {
  return fetch("/api/priority-rules")
    .then(function (response) {
      return response.json();
    })
    .then(function (data) {
      for (var i = 0; i < data.rules.length; i++) {
        var option = document.createElement("option");
        option.value = data.rules[i].value;
        option.textContent = data.rules[i].label;
        prioritySelect.appendChild(option);
      }
    });
}

// turn the buttons on or off depending on if the visitor is already in a queue
function updateButtons() {
  fetch("/api/queues/status/" + currentUserEmail)
    .then(function (response) {
      // 200 means they are in a queue, 404 means they are not
      var inQueue = response.ok;
      joinButton.disabled = inQueue;
      leaveButton.disabled = !inQueue;
    })
    .catch(function () {
      message.textContent = "Could not reach the server. Please try again.";
    });
}

// when the Join Queue button is clicked
joinButton.onclick = function () {
  var service = getSelectedService();

  if (service === null) {
    message.textContent = "Please select a service first.";
    return;
  }

  fetch("/api/queues/join", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userEmail: currentUserEmail,
      visitorName: currentUserName,
      serviceId: service.id,
      priority: prioritySelect.value || "none"
    })
  })
    .then(function (response) {
      return response.json().then(function (data) {
        return { ok: response.ok, data: data };
      });
    })
    .then(function (result) {
      if (!result.ok) {
        // the server sends back a message explaining what was wrong
        message.textContent = result.data.error;
        return;
      }
      message.textContent = "You joined the queue for " + service.name + ". Your position is #" + result.data.position + ".";
      showServiceInfo();
      updateButtons();
    })
    .catch(function () {
      message.textContent = "Could not reach the server. Please try again.";
    });
};

// when the Leave Queue button is clicked
leaveButton.onclick = function () {
  fetch("/api/queues/leave", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userEmail: currentUserEmail })
  })
    .then(function (response) {
      return response.json().then(function (data) {
        return { ok: response.ok, data: data };
      });
    })
    .then(function (result) {
      if (!result.ok) {
        message.textContent = result.data.error;
        return;
      }
      message.textContent = "You left the queue for " + result.data.historyRecord.serviceName + ".";
      showServiceInfo();
      updateButtons();
    })
    .catch(function () {
      message.textContent = "Could not reach the server. Please try again.";
    });
};

// when either dropdown changes, show the new service's info and place in line
serviceSelect.onchange = showServiceInfo;
prioritySelect.onchange = showServiceInfo;

// run when the page first loads: get the services and priority rules, then fill in the page
fetch("/api/services")
  .then(function (response) {
    return response.json();
  })
  .then(function (data) {
    serviceList = data;
    fillServiceDropdown();
    return fillPriorityDropdown();
  })
  .then(function () {
    showServiceInfo();
    updateButtons();
  })
  .catch(function () {
    message.textContent = "Could not load the services. Please try again.";
  });