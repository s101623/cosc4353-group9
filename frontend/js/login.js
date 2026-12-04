const loginForm = document.getElementById("login-form");
const loginMessage = document.getElementById("form-message");

attachLiveValidation(loginForm);

loginForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  loginMessage.textContent = "";

  if (!validateForm(loginForm)) {
    return;
  }

  // the backend checks the account against the database
  let user;
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        loginId: document.getElementById("login-id").value,
        password: document.getElementById("password").value
      })
    });
    const data = await response.json();
    if (!response.ok) {
      // same message for unknown account and wrong password, so accounts can't be guessed
      loginMessage.textContent = data.error + ".";
      return;
    }
    user = data;
  } catch (err) {
    loginMessage.textContent = "Could not reach the server. Please try again.";
    return;
  }

  sessionStorage.setItem("currentUser", JSON.stringify({ email: user.email, name: user.name, role: user.role }));
  window.location.href = user.role === "admin" ? "admin-dashboard.html" : "user-dashboard.html";
});
