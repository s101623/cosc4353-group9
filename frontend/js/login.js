const loginForm = document.getElementById("login-form");
const loginMessage = document.getElementById("form-message");

attachLiveValidation(loginForm);

loginForm.addEventListener("submit", function (event) {
  event.preventDefault();
  loginMessage.textContent = "";

  if (!validateForm(loginForm)) {
    return;
  }

  const loginId = document.getElementById("login-id").value;
  const password = document.getElementById("password").value;
  fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId: loginId, password: password })
  })
    .then(function (res) {
      return res.json().then(function (data) {
        return { ok: res.ok, data: data };
      });
    })
    .then(function (result) {
      // Same message for unknown account and wrong password, so accounts can't be guessed.
      if (!result.ok) {
        loginMessage.textContent = "Incorrect login or password.";
        return;
      }
      const user = result.data;
      sessionStorage.setItem("currentUser", JSON.stringify({ email: user.email, name: user.name, role: user.role }));
      window.location.href = user.role === "admin" ? "admin-dashboard.html" : "user-dashboard.html";
    })
    .catch(function () {
      loginMessage.textContent = "Could not reach the server. Please try again.";
    });
});
