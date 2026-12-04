// Admin pages are for administrators only. Anyone else goes back to the login page.
(function () {
  let user = null;
  try {
    user = JSON.parse(sessionStorage.getItem("currentUser"));
  } catch (e) {
    user = null;
  }
  if (!user || user.role !== "admin") {
    window.location.replace("index.html");
  }
})();
