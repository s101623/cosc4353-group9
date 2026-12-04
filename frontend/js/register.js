const registerForm = document.getElementById("register-form");
const registerMessage = document.getElementById("form-message");
const passwordInput = document.getElementById("password");
const confirmInput = document.getElementById("confirm-password");

const dobInput = document.getElementById("dob");

attachLiveValidation(registerForm);

// rules for password validation/registration
function checkPasswordRules() {
  const password = passwordInput.value;
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return "Password must contain at least one letter, one number, and one special character.";
  }
  return "";
}

function checkPasswordsMatch() {
  if (confirmInput.value !== passwordInput.value) {
    return "Passwords do not match.";
  }
  return "";
}

registerForm.addEventListener("submit", function (event) {
  event.preventDefault();
  registerMessage.textContent = "";

  let isValid = validateForm(registerForm);

  // only run the extra checks when the basic ones passed, so one message shows per field.
  if (checkField(passwordInput) === "") {
    const message = checkPasswordRules();
    showFieldError(passwordInput, message);
    if (message) isValid = false;
  }
  if (checkField(confirmInput) === "") {
    const message = checkPasswordsMatch();
    showFieldError(confirmInput, message);
    if (message) isValid = false;
  }

  const emailInput = document.getElementById("email");
  const licenseInput = document.getElementById("license");

  if (!isValid) {
    return;
  }

  // self-registration always creates a visitor
  // taff accounts come from an admin invite.
  const firstName = document.getElementById("first-name").value.trim();
  const middleName = document.getElementById("middle-name").value.trim();
  const lastName = document.getElementById("last-name").value.trim();

  fetch("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: emailInput.value.trim().toLowerCase(),
      // kept as a string so leading zeros aren't lost
      license: licenseInput.value.trim(),
      dob: mdyToIso(dobInput.value.trim()),
      password: passwordInput.value,
      firstName: firstName,
      middleName: middleName,
      lastName: lastName
    })
  })
    .then(function (res) {
      return res.json().then(function (data) {
        return { ok: res.ok, data: data };
      });
    })
    .then(function (result) {
      if (!result.ok) {
        registerMessage.textContent = result.data.error;
        return;
      }
      registerForm.reset();
      registerMessage.textContent = "Account created, you will be redirected shortly";
      // redirect to login
      setTimeout(function () {
        window.location.href = "index.html";
      }, 1500);
    })
    .catch(function () {
      registerMessage.textContent = "Could not reach the server. Please try again.";
    });
});
