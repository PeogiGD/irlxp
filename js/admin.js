import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { auth, db } from "./firebase.js";

const status = document.querySelector("#admin-status");
const panel = document.querySelector("#admin-panel");
const identity = document.querySelector("#admin-identity");
const loginLink = document.querySelector("#admin-login-link");
const logoutButton = document.querySelector("#admin-logout");
const questForm = document.querySelector("#quest-form");
const updateForm = document.querySelector("#update-form");
const questList = document.querySelector("#quest-list");
const updateList = document.querySelector("#update-list");

function showStatus(message, isError = false) {
  status.textContent = message;
  status.className = `alert ${isError ? "alert-danger" : "alert-secondary"}`;
  status.hidden = !message;
}

function friendlyError(error) {
  if (error.code === "permission-denied") {
    return "Firebase Firestore has not granted admin access. Check admins/{UID} and firestore.rules.";
  }
  if (error.code === "unavailable") {
    return "Could not connect to Firestore. Check your network connection.";
  }
  return `Could not complete the action (${error.code ?? "unknown"}). Check your Firestore configuration and try again.`;
}

function addListItem(container, title, detail, date) {
  const item = document.createElement("div");
  item.className = "list-group-item bg-transparent text-light border-secondary px-0";

  const heading = document.createElement("strong");
  heading.textContent = title;
  const description = document.createElement("p");
  description.className = "small text-secondary mb-1 mt-1";
  description.textContent = detail;
  const timestamp = document.createElement("span");
  timestamp.className = "small text-secondary";
  timestamp.textContent = date;

  item.append(heading, description, timestamp);
  container.append(item);
}

function formatDate(timestamp) {
  if (!timestamp?.toDate) return "Just posted";
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(timestamp.toDate());
}

async function loadRecentItems() {
  const [quests, updates] = await Promise.all([
    getDocs(query(collection(db, "quests"), orderBy("createdAt", "desc"), limit(8))),
    getDocs(query(collection(db, "updates"), orderBy("createdAt", "desc"), limit(8)))
  ]);

  questList.replaceChildren();
  updateList.replaceChildren();

  if (quests.empty) {
    addListItem(questList, "No quests yet", "New quests will appear here.", "");
  } else {
    quests.forEach((snapshot) => {
      const quest = snapshot.data();
      addListItem(
        questList,
        quest.title,
        `${quest.category} · ${quest.difficulty} · ${quest.xp} XP`,
        formatDate(quest.createdAt)
      );
    });
  }

  if (updates.empty) {
    addListItem(updateList, "No updates yet", "New updates will appear here.", "");
  } else {
    updates.forEach((snapshot) => {
      const update = snapshot.data();
      addListItem(updateList, update.title, update.body, formatDate(update.createdAt));
    });
  }
}

async function submitDocument(form, collectionName, getDocument, buttonText) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  button.dataset.label ??= button.textContent;
  button.textContent = "Publishing...";
  showStatus("");

  try {
    await addDoc(collection(db, collectionName), {
      ...getDocument(),
      createdAt: serverTimestamp(),
      createdBy: auth.currentUser.uid
    });
    form.reset();
    showStatus(buttonText);
    await loadRecentItems();
  } catch (error) {
    showStatus(friendlyError(error), true);
  } finally {
    button.disabled = false;
    button.textContent = button.dataset.label;
  }
}

questForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitDocument(
    questForm,
    "quests",
    () => ({
      title: questForm.elements.title.value.trim(),
      description: questForm.elements.description.value.trim(),
      category: questForm.elements.category.value,
      difficulty: questForm.elements.difficulty.value,
      xp: Number(questForm.elements.xp.value),
      coins: Number(questForm.elements.coins.value),
      active: true
    }),
    "Quest published."
  );
});

updateForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitDocument(
    updateForm,
    "updates",
    () => ({
      title: updateForm.elements.title.value.trim(),
      body: updateForm.elements.body.value.trim()
    }),
    "Update published."
  );
});

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try {
    await signOut(auth);
    window.location.assign("login.html");
  } catch (error) {
    showStatus(friendlyError(error), true);
    logoutButton.disabled = false;
  }
});

onAuthStateChanged(auth, async (user) => {
  panel.hidden = true;
  logoutButton.hidden = !user;
  if (!user) {
    identity.textContent = "";
    loginLink.hidden = false;
    showStatus("Sign in with an admin account to continue.");
    return;
  }

  loginLink.hidden = true;
  identity.textContent = user.displayName || user.email || "Admin";
  showStatus("Checking admin access...");

  try {
    const adminRecord = await getDoc(doc(db, "admins", user.uid));
    if (!adminRecord.exists()) {
      showStatus("This account does not have admin access.");
      return;
    }

    panel.hidden = false;
    showStatus("");
    await loadRecentItems();
  } catch (error) {
    showStatus(friendlyError(error), true);
  }
});
