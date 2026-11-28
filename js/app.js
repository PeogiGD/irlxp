import {
  onAuthStateChanged,
  signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  updateDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { auth, db } from "./firebase.js";
import { initializeFeaturePages } from "./features.js";

const categories = ["Knowledge", "Creativity", "Discipline", "Health", "Social"];
const difficulties = ["Easy", "Normal", "Hard"];
const timezones = ["Asia/Ho_Chi_Minh", "UTC", "Asia/Tokyo", "America/Los_Angeles", "Europe/London"];
const page = window.location.pathname.split("/").pop();
let currentUser;
let profile;
let recentCompletions = [];
let sharedQuests = [];
let personalQuests = [];
let completedIds = new Set();

function getStatus() {
  let status = document.querySelector("#app-status");
  if (!status) {
    status = document.createElement("div");
    status.id = "app-status";
    status.className = "alert d-none mx-3 mx-lg-4 mt-3";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const main = document.querySelector("main");
    if (main) main.prepend(status);
    else document.body.prepend(status);
  }
  return status;
}

function showStatus(message, isError = false) {
  const status = getStatus();
  status.textContent = message;
  status.className = `alert mx-3 mx-lg-4 mt-3 ${isError ? "alert-danger" : "alert-success"}`;
  status.classList.toggle("d-none", !message);
}

function errorMessage(error) {
  if (error.code === "permission-denied") {
    return "Firebase denied this action. Check that the latest firestore.rules are published.";
  }
  if (error.code === "unavailable" || error.code === "auth/network-request-failed") {
    return "Could not connect to Firebase. Check your connection and try again.";
  }
  return `Action failed (${error.code ?? "unknown"}). Please try again.`;
}

function levelForXp(xp) {
  return Math.floor(xp / 100) + 1;
}

function xpIntoLevel(xp) {
  return xp % 100;
}

function addLogoutButton() {
  const navbarActions = document.querySelector(".navbar .container-fluid > div.d-none.d-lg-flex");
  if (navbarActions && !navbarActions.querySelector("#app-logout")) {
    const button = document.createElement("button");
    button.id = "app-logout";
    button.className = "btn btn-outline-danger btn-sm";
    button.type = "button";
    button.textContent = "Log out";
    button.addEventListener("click", logout);
    navbarActions.append(button);
  }

  const mobileBody = document.querySelector("#mobileNav .offcanvas-body");
  if (mobileBody && !mobileBody.querySelector("#app-mobile-logout")) {
    const button = document.createElement("button");
    button.id = "app-mobile-logout";
    button.className = "btn btn-outline-danger w-100 mt-3";
    button.type = "button";
    button.textContent = "Log out";
    button.addEventListener("click", logout);
    mobileBody.append(button);
  }

  const settingsLogout = document.querySelector("#settings-logout");
  if (settingsLogout) settingsLogout.addEventListener("click", logout);
}

function addChatbotNavigation() {
  document.querySelectorAll("#mobileNav .offcanvas-body nav, aside nav").forEach((nav) => {
    if (nav.querySelector('a[href="chatbot.html"]')) return;

    const link = document.createElement("a");
    link.href = "chatbot.html";
    link.className = "nav-link text-secondary rounded px-3 py-2";

    const icon = document.createElement("span");
    icon.className = "me-2";
    icon.textContent = "✧";
    link.append(icon, document.createTextNode("AI Chatbot"));
    nav.append(link);
  });
}

async function addAdminNavigation(user) {
  const adminRecord = await getDoc(doc(db, "admins", user.uid));
  if (!adminRecord.exists()) return;

  document.querySelectorAll("#mobileNav .offcanvas-body nav, aside nav").forEach((nav) => {
    if (nav.querySelector('a[href="admin.html"]')) return;

    const link = document.createElement("a");
    link.href = "admin.html";
    link.className = "nav-link text-secondary rounded px-3 py-2";

    const icon = document.createElement("span");
    icon.className = "me-2";
    icon.textContent = "⚑";
    link.append(icon, document.createTextNode("Admin"));
    nav.append(link);
  });
}

async function logout() {
  try {
    await signOut(auth);
    window.location.assign("login.html");
  } catch (error) {
    showStatus(errorMessage(error), true);
  }
}

function updateAccountLabels() {
  const displayName = profile.displayName || currentUser.displayName || currentUser.email || "Player";
  document.querySelectorAll(".navbar .container-fluid > div.d-none.d-lg-flex > span:first-child")
    .forEach((element) => {
      element.textContent = `${displayName} · LV. ${String(levelForXp(profile.xp)).padStart(2, "0")}`;
    });
  document.querySelectorAll(".navbar .container-fluid > div.d-none.d-lg-flex > .badge")
    .forEach((element) => {
      element.textContent = `${profile.xp} XP`;
    });
}

async function loadProfile(user) {
  const profileRef = doc(db, "users", user.uid);
  let snapshot = await getDoc(profileRef);
  if (!snapshot.exists()) {
    const initialProfile = {
      displayName: user.displayName || user.email?.split("@")[0] || "Player",
      bio: "",
      timezone: "Asia/Ho_Chi_Minh",
      publicProfile: true,
      xp: 0,
      coins: 0,
      totalQuestsCompleted: 0,
      lastCompletionId: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await runTransaction(db, async (transaction) => {
      const current = await transaction.get(profileRef);
      if (!current.exists()) transaction.set(profileRef, initialProfile);
    });
    snapshot = await getDoc(profileRef);
  }
  profile = snapshot.data();
  if (typeof profile.xp !== "number" || typeof profile.coins !== "number") {
    throw new Error("The player profile has invalid progression data.");
  }
}

async function loadQuests() {
  const [shared, personal, completions] = await Promise.all([
    getDocs(collection(db, "quests")),
    getDocs(collection(db, "users", currentUser.uid, "quests")),
    getDocs(collection(db, "users", currentUser.uid, "completions"))
  ]);
  sharedQuests = shared.docs
    .map((snapshot) => ({ id: snapshot.id, source: "public", ...snapshot.data() }))
    .filter((quest) => quest.active === true);
  personalQuests = personal.docs
    .map((snapshot) => ({ id: snapshot.id, source: "personal", ...snapshot.data(), xp: 0, coins: 0 }))
    .filter((quest) => quest.active === true);
  completedIds = new Set(completions.docs.map((snapshot) => snapshot.id));
  recentCompletions = completions.docs
    .map((snapshot) => snapshot.data())
    .sort((a, b) => (b.completedAt?.seconds ?? 0) - (a.completedAt?.seconds ?? 0));
}

function completionId(quest) {
  return `${quest.source}-${quest.id}`;
}

function renderQuestList(container, quests, compact = false) {
  if (!container) return;
  container.replaceChildren();
  const active = quests.filter((quest) => !completedIds.has(completionId(quest)));
  if (active.length === 0) {
    const empty = document.createElement("p");
    empty.className = "text-secondary mb-0";
    empty.textContent = "No active quests yet. Create a personal quest or ask an admin to post one.";
    container.append(empty);
    return;
  }

  const visible = compact ? active.slice(0, 3) : active;
  visible.forEach((quest, index) => {
    const row = document.createElement("div");
    row.className = `d-flex align-items-center gap-3 py-3${index < visible.length - 1 ? " border-bottom border-secondary" : ""}`;
    const icon = document.createElement("div");
    icon.className = "fs-3";
    icon.textContent = ({ Knowledge: "📚", Creativity: "🎨", Discipline: "🧹", Health: "🌿", Social: "🤝" })[quest.category] ?? "⚔";
    const details = document.createElement("div");
    details.className = "flex-grow-1";
    const title = document.createElement("div");
    title.className = "fw-semibold";
    title.textContent = quest.title;
    const description = document.createElement("div");
    description.className = "small text-secondary";
    description.textContent = `${quest.category} · ${quest.difficulty}${quest.source === "personal" ? " · Personal" : ""}`;
    details.append(title, description);
    const reward = document.createElement("span");
    reward.className = quest.source === "personal"
      ? "text-secondary small text-nowrap"
      : "text-success small text-nowrap";
    reward.textContent = quest.source === "personal"
      ? "No XP or coins (personal quest)"
      : `+${quest.xp} XP · ${quest.coins} coins`;
    const button = document.createElement("button");
    button.className = "btn btn-outline-success btn-sm text-nowrap";
    button.type = "button";
    button.textContent = "Complete";
    button.addEventListener("click", () => completeQuest(quest, button));
    row.append(icon, details, reward, button);
    container.append(row);
  });
}

function renderQuestsPage() {
  const container = document.querySelector("#quest-list");
  if (!container) return;
  const search = document.querySelector("#quest-search");
  const category = document.querySelector("#quest-category");
  const status = document.querySelector("#quest-status");
  const applyFilters = () => {
    const term = search?.value.trim().toLowerCase() ?? "";
    const chosenCategory = category?.value ?? "All categories";
    const chosenStatus = status?.value ?? "All statuses";
    const all = [...sharedQuests, ...personalQuests].filter((quest) => {
      const done = completedIds.has(completionId(quest));
      return (!term || `${quest.title} ${quest.description ?? ""}`.toLowerCase().includes(term))
        && (chosenCategory === "All categories" || quest.category === chosenCategory)
        && (chosenStatus === "All statuses" || (chosenStatus === "Completed" ? done : !done));
    });
    container.replaceChildren();
    if (all.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 6;
      cell.className = "text-center text-secondary py-4";
      cell.textContent = "No quests match these filters.";
      row.append(cell);
      container.append(row);
      return;
    }

    all.forEach((quest) => {
      const done = completedIds.has(completionId(quest));
      const row = document.createElement("tr");
      const titleCell = document.createElement("td");
      const title = document.createElement("strong");
      title.textContent = quest.title;
      const description = document.createElement("div");
      description.className = "small text-secondary";
      description.textContent = quest.description || (quest.source === "personal" ? "Personal quest" : "Community quest");
      titleCell.append(title, description);
      const categoryCell = document.createElement("td");
      categoryCell.textContent = quest.category;
      const difficultyCell = document.createElement("td");
      difficultyCell.textContent = quest.difficulty;
      const rewardCell = document.createElement("td");
      rewardCell.className = "text-success";
      rewardCell.textContent = quest.source === "personal"
        ? "No XP or coins (personal quest)"
        : `${quest.xp} XP · ${quest.coins} coins`;
      const statusCell = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `badge ${done ? "text-bg-secondary" : "text-bg-success"}`;
      badge.textContent = done ? "Completed" : "Active";
      statusCell.append(badge);
      const actionCell = document.createElement("td");
      const button = document.createElement("button");
      button.className = `btn btn-sm ${done ? "btn-outline-secondary" : "btn-outline-success"}`;
      button.type = "button";
      button.textContent = done ? "Claimed" : "Complete";
      button.disabled = done;
      if (!done) button.addEventListener("click", () => completeQuest(quest, button));
      actionCell.append(button);
      row.append(titleCell, categoryCell, difficultyCell, rewardCell, statusCell, actionCell);
      container.append(row);
    });
  };
  [search, category, status].forEach((control) => control?.addEventListener("input", applyFilters));
  [category, status].forEach((control) => control?.addEventListener("change", applyFilters));
  applyFilters();

  const activeCount = [...sharedQuests, ...personalQuests]
    .filter((quest) => !completedIds.has(completionId(quest))).length;
  const stats = document.querySelectorAll("[data-quest-stat]");
  if (stats[0]) stats[0].textContent = String(activeCount);
  if (stats[1]) stats[1].textContent = String(recentCompletions.length);
  if (stats[2]) stats[2].textContent = `+${recentCompletions.reduce((sum, item) => sum + (item.xp ?? 0), 0)}`;
}

async function completeQuest(quest, button) {
  button.disabled = true;
  try {
    const profileRef = doc(db, "users", currentUser.uid);
    const taskRef = quest.source === "public"
      ? doc(db, "quests", quest.id)
      : doc(db, "users", currentUser.uid, "quests", quest.id);
    const recordId = completionId(quest);
    const recordRef = doc(db, "users", currentUser.uid, "completions", recordId);
    await runTransaction(db, async (transaction) => {
      const [profileSnapshot, taskSnapshot, recordSnapshot] = await Promise.all([
        transaction.get(profileRef),
        transaction.get(taskRef),
        transaction.get(recordRef)
      ]);
      if (!profileSnapshot.exists()) throw new Error("Player profile is missing. Reload and try again.");
      if (!taskSnapshot.exists() || taskSnapshot.data().active !== true) {
        throw new Error("This quest is no longer active.");
      }
      if (recordSnapshot.exists()) throw new Error("You already completed this quest.");

      const current = profileSnapshot.data();
      const task = taskSnapshot.data();
      const earnedXp = quest.source === "public" ? task.xp : 0;
      const earnedCoins = quest.source === "public" ? task.coins : 0;
      if (earnedXp !== quest.xp || earnedCoins !== quest.coins || task.category !== quest.category) {
        throw new Error("Quest rewards changed. Reload the page before completing it.");
      }
      transaction.set(recordRef, {
        source: quest.source,
        questId: quest.id,
        title: task.title,
        category: task.category,
        xp: earnedXp,
        coins: earnedCoins,
        completedAt: serverTimestamp()
      });
      transaction.update(profileRef, {
        xp: current.xp + earnedXp,
        coins: current.coins + earnedCoins,
        totalQuestsCompleted: current.totalQuestsCompleted + 1,
        lastCompletionId: recordId,
        updatedAt: serverTimestamp()
      });
    });
    showStatus(quest.source === "personal"
      ? "Personal quest complete! Self-made quests do not award XP or coins."
      : `Quest complete! +${quest.xp} XP and +${quest.coins} coins.`);
    await refreshData();
  } catch (error) {
    showStatus(error.message?.startsWith("You already") || error.message?.startsWith("This quest") || error.message?.startsWith("Quest rewards") || error.message?.startsWith("Player profile")
      ? error.message
      : errorMessage(error), true);
    button.disabled = false;
  }
}

function renderDashboard() {
  const name = profile.displayName || currentUser.displayName || currentUser.email || "Player";
  const level = levelForXp(profile.xp);
  const withinLevel = xpIntoLevel(profile.xp);
  const greeting = document.querySelector("#dashboard-heading");
  if (greeting) greeting.textContent = `Welcome back, ${name} ✦`;
  const values = {
    "dashboard-level": String(level).padStart(2, "0"),
    "dashboard-total-xp": `${profile.xp} total XP`,
    "dashboard-xp-progress": `${withinLevel} / 100 XP`,
    "dashboard-completed": String(profile.totalQuestsCompleted),
    "dashboard-coins": String(profile.coins)
  };
  Object.entries(values).forEach(([id, value]) => {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  });
  const progress = document.querySelector("#dashboard-progress");
  if (progress) progress.style.width = `${withinLevel}%`;
  const streakElement = document.querySelector("#dashboard-streak");
  if (streakElement) streakElement.textContent = `🔥 ${calculateStreak()} `;
  renderCategoryStats();
  renderWeeklyProgress();
  renderQuestList(document.querySelector("#dashboard-quests"), [...sharedQuests, ...personalQuests], true);
  const demoNotice = document.querySelector("#demo-data-notice");
  if (demoNotice) demoNotice.remove();
}

function renderCategoryStats() {
  categories.forEach((category) => {
    const count = recentCompletions.filter((item) => item.category === category).length;
    document.querySelectorAll(`[data-category-count="${category}"]`).forEach((element) => {
      element.textContent = `${count} completed`;
    });
    document.querySelectorAll(`[data-category-bar="${category}"]`).forEach((element) => {
      element.style.width = `${Math.min(count * 10, 100)}%`;
      element.setAttribute("aria-valuenow", String(Math.min(count * 10, 100)));
      element.setAttribute("aria-valuemin", "0");
      element.setAttribute("aria-valuemax", "100");
    });
  });
}

function renderWeeklyProgress() {
  const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weeklyCount = recentCompletions.filter((item) => {
    const date = item.completedAt?.toDate?.();
    return date && date.getTime() >= weekStart;
  }).length;
  const progress = `${Math.min(weeklyCount / 5 * 100, 100)}%`;
  const label = `${weeklyCount} of 5 completed in the last 7 days`;

  document.querySelectorAll("aside .card").forEach((card) => {
    const bar = card.querySelector(".progress-bar");
    const detail = card.querySelector(".small.text-secondary.mt-2");
    if (bar) bar.style.width = progress;
    if (detail) detail.textContent = label;
  });
  const dashboardBar = document.querySelector("#dashboard-week-progress");
  if (dashboardBar) dashboardBar.style.width = progress;
  const dashboardLabel = document.querySelector("#dashboard-week-label");
  if (dashboardLabel) dashboardLabel.textContent = label;
}

function calculateStreak() {
  const dates = new Set(recentCompletions.map((item) => {
    const date = item.completedAt?.toDate?.();
    return date ? dateKey(date) : null;
  }).filter(Boolean));
  let count = 0;
  const [year, month, day] = dateKey(new Date()).split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  if (!dates.has(dateKey(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (dates.has(dateKey(cursor))) {
    count += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return count;
}

function dateKey(date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: profile.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function renderCharacter() {
  const name = profile.displayName || currentUser.displayName || currentUser.email || "Player";
  const level = levelForXp(profile.xp);
  const nameElement = document.querySelector("#character-name");
  if (nameElement) nameElement.textContent = name;
  const levelElement = document.querySelector("#character-level");
  if (levelElement) levelElement.textContent = String(level).padStart(2, "0");
  const levelCard = document.querySelector("#character-level-card");
  if (levelCard) levelCard.textContent = String(level).padStart(2, "0");
  const xpElement = document.querySelector("#character-xp");
  if (xpElement) xpElement.textContent = String(profile.xp);
  const progression = document.querySelector("#character-progression");
  if (progression) progression.textContent = `${xpIntoLevel(profile.xp)} / 100 XP`;
  const progress = document.querySelector("#character-progress");
  if (progress) progress.style.width = `${xpIntoLevel(profile.xp)}%`;
  const member = document.querySelector("#character-member");
  if (member && profile.createdAt?.toDate) {
    member.textContent = `Member since ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(profile.createdAt.toDate())}`;
  }
}

function renderSettings() {
  const form = document.querySelector("#settings-profile-form");
  if (!form) return;
  form.elements.displayName.value = profile.displayName || "";
  form.elements.bio.value = profile.bio || "";
  form.elements.timezone.value = profile.timezone || "UTC";
  const publicProfile = document.querySelector("#public-profile");
  if (publicProfile) publicProfile.checked = profile.publicProfile !== false;
  const email = document.querySelector("#account-email");
  if (email) email.textContent = currentUser.email || "Signed in with Google";
  const providers = document.querySelector("#account-providers");
  if (providers) providers.textContent = currentUser.providerData.map((item) => item.providerId).join(", ") || "Firebase";
  form.addEventListener("submit", saveProfile);
}

async function saveProfile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const displayName = form.elements.displayName.value.trim();
  const bio = form.elements.bio.value.trim();
  const timezone = form.elements.timezone.value;
  if (!displayName || displayName.length > 40 || bio.length > 300 || !timezones.includes(timezone)) {
    showStatus("Check your display name, bio length, and timezone selection.", true);
    return;
  }
  button.disabled = true;
  try {
    await updateDoc(doc(db, "users", currentUser.uid), {
      displayName,
      bio,
      timezone,
      publicProfile: document.querySelector("#public-profile")?.checked ?? true,
      updatedAt: serverTimestamp()
    });
    await updateProfile(currentUser, { displayName });
    profile = { ...profile, displayName, bio, timezone, publicProfile: document.querySelector("#public-profile")?.checked ?? true };
    updateAccountLabels();
    showStatus("Profile saved.");
  } catch (error) {
    showStatus(errorMessage(error), true);
  } finally {
    button.disabled = false;
  }
}

function setupQuestForm() {
  const form = document.querySelector("#quest-form");
  if (!form) return;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const title = form.elements.title.value.trim();
    const description = form.elements.description.value.trim();
    const category = form.elements.category.value;
    const difficulty = form.elements.difficulty.value;
    if (!title || title.length > 80 || description.length > 300 || !categories.includes(category) || !difficulties.includes(difficulty)) {
      showStatus("Check the quest details and try again.", true);
      return;
    }
    button.disabled = true;
    try {
      await addDoc(collection(db, "users", currentUser.uid, "quests"), {
        title,
        description,
        category,
        difficulty,
        xp: 0,
        coins: 0,
        active: true,
        createdAt: serverTimestamp()
      });
      form.reset();
      const modal = document.querySelector("#newQuestModal");
      if (modal && window.bootstrap) bootstrap.Modal.getOrCreateInstance(modal).hide();
      showStatus("Personal quest created.");
      await refreshData();
    } catch (error) {
      showStatus(errorMessage(error), true);
    } finally {
      button.disabled = false;
    }
  });
}

async function refreshData() {
  await loadProfile(currentUser);
  await loadQuests();
  updateAccountLabels();
  renderDashboard();
  renderQuestsPage();
  renderCharacter();
}

async function initialize(user) {
  currentUser = user;
  addLogoutButton();
  addChatbotNavigation();
  setupQuestForm();
  try {
    await addAdminNavigation(user);
  } catch (error) {
    showStatus(errorMessage(error), true);
  }
  try {
    await refreshData();
    renderSettings();
    await initializeFeaturePages({
      user,
      profile,
      completions: recentCompletions,
      categories,
      calculateStreak,
      dateKey,
      showStatus,
      refreshData,
      getProfile: () => profile
    });
  } catch (error) {
    showStatus(errorMessage(error), true);
  }
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    const next = encodeURIComponent(page || "dashboard.html");
    window.location.replace(`login.html?next=${next}`);
    return;
  }
  initialize(user);
});
