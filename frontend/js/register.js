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

// the backend's duplicate-account messages, and the field each one belongs to
const SERVER_FIELD_ERRORS = [
  { match: /email already exists/i, field: "email" },
  { match: /license number already exists/i, field: "license" }
];

registerForm.addEventListener("submit", async function (event) {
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

  if (!isValid) {
    return;
  }

  // self-registration always creates a visitor
  // staff accounts come from an admin invite.
  // the backend saves the account in the database and checks for duplicates
  try {
    const response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: document.getElementById("email").value.trim(),
        // kept as a string so leading zeros aren't lost
        license: document.getElementById("license").value.trim(),
        dob: mdyToIso(dobInput.value.trim()),
        password: passwordInput.value,
        firstName: document.getElementById("first-name").value.trim(),
        middleName: document.getElementById("middle-name").value.trim(),
        lastName: document.getElementById("last-name").value.trim()
      })
    });
    if (!response.ok) {
      const data = await response.json();
      const fieldError = SERVER_FIELD_ERRORS.find(function (item) { return item.match.test(data.error); });
      if (fieldError) {
        showFieldError(document.getElementById(fieldError.field), data.error + ".");
      } else {
        registerMessage.textContent = data.error + ".";
      }
      return;
    }
  } catch (err) {
    registerMessage.textContent = "Could not reach the server. Please try again.";
    return;
  }

  registerForm.reset();
  registerMessage.textContent = "Account created, you will be redirected shortly";
  // redirect to login
  setTimeout(function () {
    window.location.href = "index.html";
  }, 1500);
});
