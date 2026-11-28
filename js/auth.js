import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { auth } from "./firebase.js";

const loginForm = document.querySelector("#login-form");
const registerForm = document.querySelector("#register-form");
const resetForm = document.querySelector("#reset-form");
const googleButton = document.querySelector("#google-sign-in");
const status = document.querySelector("#auth-status");

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("text-danger", isError);
  status.classList.toggle("text-success", !isError);
}

function errorMessage(error) {
  const messages = {
    "auth/email-already-in-use": "This email is already registered. Sign in instead of creating a new account.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/invalid-credential": "The email or password is incorrect.",
    "auth/user-disabled": "This account has been disabled.",
    "auth/weak-password": "Your password must be at least 6 characters.",
    "auth/popup-closed-by-user": "The Google sign-in window was closed.",
    "auth/popup-blocked": "Your browser blocked the Google sign-in window. Allow pop-ups and try again.",
    "auth/unauthorized-domain": "This domain is not authorized in Firebase Authentication.",
    "auth/operation-not-allowed": "This sign-in method is not enabled in the Firebase Console.",
    "auth/invalid-api-key": "The Firebase API key is invalid. Check the configuration in js/firebase.js.",
    "auth/network-request-failed": "Could not connect to Firebase. Check your connection and try again.",
    "auth/too-many-requests": "There have been too many attempts. Wait a moment and try again."
  };

  return messages[error.code] ?? "Authentication failed. Please try again.";
}

function setBusy(button, busy, busyText) {
  if (!button.dataset.defaultText) {
    button.dataset.defaultText = button.textContent.trim();
  }
  button.disabled = busy;
  button.textContent = busy ? busyText : button.dataset.defaultText;
}

async function runAuthAction(button, busyText, action) {
  setBusy(button, true, busyText);
  showStatus("");

  try {
    await action();
    const nextPage = new URLSearchParams(window.location.search).get("next");
    const appPages = [
      "dashboard.html",
      "character.html",
      "quests.html",
      "skills.html",
      "achievements.html",
      "shop.html",
      "analytics.html",
      "social.html",
      "settings.html"
    ];
    window.location.assign(nextPage === "admin.html" || appPages.includes(nextPage)
      ? nextPage
      : "dashboard.html");
  } catch (error) {
    showStatus(errorMessage(error), true);
    setBusy(button, false, busyText);
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector('button[type="submit"]');

  await runAuthAction(button, "Signing in...", () =>
    signInWithEmailAndPassword(
      auth,
      loginForm.elements.email.value.trim(),
      loginForm.elements.password.value
    )
  );
});

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const displayName = registerForm.elements.displayName.value.trim();
  if (!displayName) {
    showStatus("Enter a character name.", true);
    return;
  }

  const button = registerForm.querySelector('button[type="submit"]');

  await runAuthAction(button, "Creating account...", async () => {
    const credential = await createUserWithEmailAndPassword(
      auth,
      registerForm.elements.email.value.trim(),
      registerForm.elements.password.value
    );
    await updateProfile(credential.user, {
      displayName
    });
  });
});

resetForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = resetForm.querySelector('button[type="submit"]');
  setBusy(button, true, "Sending...");
  showStatus("");

  try {
    await sendPasswordResetEmail(auth, resetForm.elements.email.value.trim());
    showStatus("If this email is registered, you will receive a password reset link.");
  } catch (error) {
    showStatus(errorMessage(error), true);
  } finally {
    setBusy(button, false, "Sending...");
  }
});

googleButton.addEventListener("click", async () => {
  await runAuthAction(googleButton, "Opening Google...", () =>
    signInWithPopup(auth, new GoogleAuthProvider())
  );
});
