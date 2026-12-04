// User Dashboard screen
// Gets the queue status, services and notifications from the backend with fetch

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
var welcomeMessage = document.getElementById("welcomeMessage");
var currentQueueInfo = document.getElementById("currentQueueInfo");
var viewQueueLink = document.getElementById("viewQueueLink");
var serviceList = document.getElementById("serviceList");
var notificationCount = document.getElementById("notificationCount");
var notificationList = document.getElementById("notificationList");
var notificationActions = document.getElementById("notificationActions");
var selectAllButton = document.getElementById("selectAllNotifications");
var markReadButton = document.getElementById("markSelectedRead");

// show the welcome message
function showWelcome() {
  welcomeMessage.textContent = "Welcome back, " + currentUserName + "!";
}

// show the current queue status
function showCurrentQueue() {
  fetch("/api/queues/status/" + currentUserEmail)
    .then(function (response) {
      // 404 means the visitor is not in a queue
      if (!response.ok) {
        currentQueueInfo.textContent = "You are not in a queue right now.";
        viewQueueLink.style.display = "none";
        return;
      }
      return response.json().then(function (status) {
        currentQueueInfo.textContent = status.serviceName + " | Position: #" + status.position + " | Estimated wait: " + status.estimatedWait + " minutes | Status: " + status.status;
        viewQueueLink.style.display = "inline";
      });
    })
    .catch(function () {
      currentQueueInfo.textContent = "Could not load your queue. Please try again.";
      viewQueueLink.style.display = "none";
    });
}

// show the services that are open
function showServices() {
  fetch("/api/services")
    .then(function (response) {
      return response.json();
    })
    .then(function (services) {
      for (var i = 0; i < services.length; i++) {
        if (services[i].isOpen) {
          var item = document.createElement("li");
          item.textContent = services[i].name + " (about " + services[i].duration + " minutes)";
          serviceList.appendChild(item);
        }
      }

      if (serviceList.children.length === 0) {
        serviceList.textContent = "No services are open right now.";
      }
    })
    .catch(function () {
      serviceList.textContent = "Could not load the services. Please try again.";
    });
}

// show this visitor's unread notifications, each with a checkbox.
// once marked as read they leave the list. Select All and Mark as Read sit under it
function showNotifications() {
  fetch("/api/notifications/" + encodeURIComponent(currentUserEmail))
    .then(function (response) {
      return response.json();
    })
    .then(function (myNotifications) {
      // the server sends the newest first, so the list stays newest first
      var unread = myNotifications.filter(function (notification) {
        return notification.read === false;
      });

      notificationCount.textContent = "You have " + unread.length + " unread notification(s).";
      notificationList.innerHTML = "";
      unread.forEach(function (notification) {
        notificationList.appendChild(makeNotificationItem(notification));
      });

      // the buttons only make sense when there is something to tick
      notificationActions.hidden = unread.length === 0;
      updateNotificationButtons();
    })
    .catch(function () {
      notificationCount.textContent = "Could not load your notifications. Please try again.";
    });
}

// one unread notification, bold with a checkbox in front
function makeNotificationItem(notification) {
  var item = document.createElement("li");
  item.className = "notification-unread";

  // the label wraps the checkbox so clicking the text ticks it too
  var label = document.createElement("label");
  var checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.value = notification.id;
  checkbox.addEventListener("change", updateNotificationButtons);
  label.appendChild(checkbox);
  label.appendChild(document.createTextNode(" " + notification.message + " (" + notification.time + ")"));
  item.appendChild(label);
  return item;
}

function getCheckboxes() {
  return Array.prototype.slice.call(notificationList.querySelectorAll('input[type="checkbox"]'));
}

// Mark as Read only works once something is ticked; Select All flips to Deselect All when everything is ticked
function updateNotificationButtons() {
  var boxes = getCheckboxes();
  var ticked = boxes.filter(function (box) { return box.checked; });
  markReadButton.disabled = ticked.length === 0;
  selectAllButton.textContent = boxes.length > 0 && ticked.length === boxes.length ? "Deselect All" : "Select All";
}

selectAllButton.addEventListener("click", function () {
  var boxes = getCheckboxes();
  var tickAll = boxes.some(function (box) { return !box.checked; });
  boxes.forEach(function (box) {
    box.checked = tickAll;
  });
  updateNotificationButtons();
});

// saves each ticked notification as read on the server, then shows the list again
markReadButton.addEventListener("click", function () {
  var ticked = getCheckboxes().filter(function (box) { return box.checked; });
  markReadButton.disabled = true;

  Promise.all(ticked.map(function (box) {
    return fetch("/api/notifications/" + encodeURIComponent(currentUserEmail) + "/" + box.value + "/read", { method: "POST" })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("not saved");
        }
      });
  }))
    .then(showNotifications)
    .catch(function () {
      notificationCount.textContent = "Could not update your notifications. Please try again.";
      showNotifications();
    });
});

// run when the page first loads
showWelcome();
showCurrentQueue();
showServices();
showNotifications();