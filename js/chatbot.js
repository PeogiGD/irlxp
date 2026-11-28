import { initializeAppCheck, ReCaptchaV3Provider } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-ai.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { app, auth } from "./firebase.js";

const form = document.querySelector("#chat-form");
const input = document.querySelector("#chat-input");
const sendButton = document.querySelector("#chat-send");
const newChatButton = document.querySelector("#new-chat");
const log = document.querySelector("#chat-log");
const status = document.querySelector("#chat-status");
const suggestions = document.querySelectorAll(".chat-suggestion");
let model;
let chat;
let isSending = false;

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("text-danger", isError);
  status.classList.toggle("text-secondary", !isError);
}

function appendMessage(role, text) {
  const message = document.createElement("article");
  message.className = `chat-message chat-message-${role}`;
  const label = document.createElement("span");
  label.className = "chat-message-label";
  label.textContent = role === "user" ? "You" : "IRLXP Guide";
  const body = document.createElement("div");
  body.textContent = text;
  message.append(label, body);
  log.append(message);
  log.scrollTop = log.scrollHeight;
  return message;
}

function setChatEnabled(enabled) {
  input.disabled = !enabled;
  sendButton.disabled = !enabled || isSending;
  newChatButton.disabled = !enabled || isSending;
  suggestions.forEach((button) => {
    button.disabled = !enabled || isSending;
  });
}

function setupModel() {
  const siteKey = document.querySelector('meta[name="firebase-app-check-site-key"]')?.content.trim();
  if (!siteKey || siteKey === "ADD_YOUR_RECAPTCHA_V3_SITE_KEY") {
    showStatus("To enable chat, add your Firebase App Check reCAPTCHA site key to chatbot.html.");
    return false;
  }

  if (["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }

  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(siteKey),
    isTokenAutoRefreshEnabled: true
  });
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  model = getGenerativeModel(ai, {
    model: "gemini-4-hydrogen",
    systemInstruction: `You are IRLXP Guide, a friendly assistant for the IRLXP real-life goals app.
Answer clearly and concisely. Explain app features such as quests, XP, coins, levels, streaks, skills, achievements, analytics, parties, and settings accurately. You may also answer general questions and help users break broad personal goals into small, realistic steps.
You cannot access a user's account or private app data. Never claim that you checked their profile, quests, or records. Do not ask for passwords, API keys, or sensitive personal information. For medical, legal, or financial matters, provide only general information and encourage users to consult an appropriate professional. If a request is unsafe, briefly decline and suggest a safer alternative.`,
    generationConfig: {
      maxOutputTokens: 512,
      temperature: 0.7
    }
  });
  chat = model.startChat();
  return true;
}

function errorText(error) {
  if (error?.code === "permission-denied") {
    return "Firebase denied the AI request. Check that Firebase AI Logic and App Check are enabled, and that your local debug token is registered.";
  }
  if (error?.code === "resource-exhausted") {
    return "The AI service quota has been reached. Please try again later.";
  }
  if (error?.code === "unavailable" || error?.code === "network-request-failed") {
    return "Could not reach the AI service. Check your connection and try again.";
  }
  return `The AI request failed (${error?.code ?? "unknown error"}). Check Firebase AI Logic setup and try again.`;
}

async function sendMessage(message) {
  isSending = true;
  setChatEnabled(true);
  log.setAttribute("aria-busy", "true");
  appendMessage("user", message);
  const waitingMessage = appendMessage("assistant", "Thinking...");
  showStatus("Waiting for an answer...");

  try {
    const result = await chat.sendMessage(message);
    const answer = result.response.text().trim();
    if (!answer) throw new Error("The AI returned an empty response.");
    waitingMessage.querySelector("div").textContent = answer;
    showStatus("");
  } catch (error) {
    waitingMessage.querySelector("div").textContent = errorText(error);
    showStatus("The answer could not be generated.", true);
  } finally {
    isSending = false;
    log.setAttribute("aria-busy", "false");
    setChatEnabled(true);
    input.focus();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message || message.length > 1000 || isSending || !chat) return;
  input.value = "";
  sendMessage(message);
});

suggestions.forEach((button) => {
  button.addEventListener("click", () => {
    input.value = button.textContent;
    form.requestSubmit();
  });
});

newChatButton.addEventListener("click", () => {
  chat = model.startChat();
  log.replaceChildren();
  appendMessage("assistant", "New chat started. What would you like to ask?");
  showStatus("");
  input.focus();
});

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.replace("login.html?next=chatbot.html");
    return;
  }

  try {
    if (setupModel()) {
      setChatEnabled(true);
      showStatus("Ready to help.");
    }
  } catch (error) {
    showStatus(`Could not initialize the AI helper (${error?.code ?? "unknown error"}). Check your Firebase setup.`, true);
  }
});
