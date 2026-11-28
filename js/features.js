import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { db } from "./firebase.js";

const shopItems = [
  { id: "emerald-frame", title: "Emerald Profile Frame", type: "Cosmetic", icon: "🟩", price: 50, description: "A collectible profile frame saved to your inventory." },
  { id: "determined-title", title: "The Determined", type: "Title", icon: "🏷️", price: 75, description: "A collectible character title saved to your inventory." },
  { id: "nebula-theme", title: "Midnight Nebula", type: "Theme", icon: "🌌", price: 150, description: "A collectible theme saved to your inventory." },
  { id: "golden-accent", title: "Golden Accent", type: "Cosmetic", icon: "✨", price: 200, description: "A collectible profile accent saved to your inventory." }
];

const categoryIcons = {
  Knowledge: "📚",
  Creativity: "🎨",
  Discipline: "🎯",
  Health: "🌿",
  Social: "🤝"
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function completionCount(completions, category) {
  return completions.filter((completion) => !category || completion.category === category).length;
}

async function renderShop({ user, profile, showStatus, refreshData, getProfile }) {
  const catalog = document.querySelector("#shop-catalog");
  if (!catalog) return;

  const inventory = document.querySelector("#shop-inventory");
  document.querySelector("#shop-balance").textContent = `◈ ${profile.coins} coins`;
  const snapshot = await getDocs(collection(db, "users", user.uid, "inventory"));
  const owned = new Set(snapshot.docs.map((item) => item.id));
  catalog.replaceChildren();
  shopItems.forEach((item) => {
    const column = element("div", "col-sm-6 col-xl-4");
    const card = element("div", "card bg-dark border-secondary h-100");
    const body = element("div", "card-body p-4");
    body.append(element("div", "display-3", item.icon));
    body.append(element("span", "badge text-bg-success mt-3", item.type.toUpperCase()));
    body.append(element("h2", "h5 mt-2", item.title));
    body.append(element("p", "text-secondary small", item.description));

    const footer = element("div", "d-flex justify-content-between align-items-center mt-4");
    footer.append(element("strong", "text-success", `◈ ${item.price}`));
    const button = element("button", `btn btn-sm ${owned.has(item.id) ? "btn-outline-secondary" : "btn-outline-success"}`,
      owned.has(item.id) ? "Owned" : profile.coins < item.price ? "Not enough coins" : "Purchase");
    button.type = "button";
    button.disabled = owned.has(item.id) || profile.coins < item.price;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const profileRef = doc(db, "users", user.uid);
        const itemRef = doc(db, "users", user.uid, "inventory", item.id);
        await runTransaction(db, async (transaction) => {
          const [profileSnapshot, itemSnapshot] = await Promise.all([
            transaction.get(profileRef),
            transaction.get(itemRef)
          ]);
          if (!profileSnapshot.exists()) throw new Error("Player profile is missing. Reload and try again.");
          if (itemSnapshot.exists()) throw new Error("You already own this item.");
          if (profileSnapshot.data().coins < item.price) throw new Error("Not enough coins to buy this item.");
          transaction.set(itemRef, {
            itemId: item.id,
            title: item.title,
            type: item.type,
            price: item.price,
            purchasedAt: serverTimestamp()
          });
          transaction.update(profileRef, {
            coins: profileSnapshot.data().coins - item.price,
            updatedAt: serverTimestamp()
          });
        });
      } catch (error) {
        showStatus(error.message?.startsWith("You already") || error.message?.startsWith("Not enough") || error.message?.startsWith("Player profile")
          ? error.message
          : `Purchase failed (${error.code ?? "unknown"}). Check your connection and try again.`, true);
        button.disabled = false;
        return;
      }

      showStatus(`Purchased ${item.title}.`);
      try {
        await refreshData();
        await renderShop({
          user,
          profile: getProfile(),
          showStatus,
          refreshData,
          getProfile
        });
      } catch (error) {
        showStatus(`Purchased ${item.title}, but the page could not refresh (${error.code ?? "unknown"}). Reload to see the updated balance and inventory.`, true);
      }
    });
    footer.append(button);
    body.append(footer);
    card.append(body);
    column.append(card);
    catalog.append(column);
  });

  inventory.replaceChildren();
  if (snapshot.empty) {
    inventory.append(element("p", "text-secondary", "Your inventory is empty. Purchase an item to see it here."));
    return;
  }
  snapshot.forEach((ownedItem) => {
    const item = shopItems.find(({ id }) => id === ownedItem.id);
    if (!item) return;
    const column = element("div", "col-sm-6 col-xl-4");
    const card = element("div", "card bg-dark border-success-subtle h-100");
    const body = element("div", "card-body p-4");
    body.append(element("div", "display-3", item.icon));
    body.append(element("h3", "h5 mt-3", item.title));
    body.append(element("p", "text-secondary small mb-0", `${item.type} · Purchased for ${item.price} coins`));
    card.append(body);
    column.append(card);
    inventory.append(column);
  });
}

function renderAnalytics({ completions, categories, dateKey }) {
  const chart = document.querySelector("#analytics-week-chart");
  if (!chart) return;

  const todayKey = dateKey(new Date());
  const [year, month, day] = todayKey.split("-").map(Number);
  const keys = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1, day - 6 + index));
    return date.toISOString().slice(0, 10);
  });
  const xpByDay = new Map(keys.map((key) => [key, 0]));
  const activeDays = new Set();
  let weeklyXp = 0;
  completions.forEach((completion) => {
    const completedAt = completion.completedAt?.toDate?.();
    if (!completedAt) return;
    const key = dateKey(completedAt);
    if (!xpByDay.has(key)) return;
    xpByDay.set(key, xpByDay.get(key) + (completion.xp ?? 0));
    activeDays.add(key);
    weeklyXp += completion.xp ?? 0;
  });

  document.querySelector("#analytics-week-xp").textContent = `+${weeklyXp}`;
  document.querySelector("#analytics-total").textContent = String(completions.length);
  document.querySelector("#analytics-active-days").textContent = `${activeDays.size} / 7`;

  const counts = categories.map((category) => ({
    category,
    count: completionCount(completions, category)
  }));
  counts.sort((left, right) => right.count - left.count);
  document.querySelector("#analytics-best-category").textContent =
    counts[0]?.count ? `${categoryIcons[counts[0].category]} ${counts[0].category}` : "—";
  document.querySelector("#analytics-best-count").textContent =
    counts[0]?.count ? `${counts[0].count} completed` : "No quests completed yet";

  const maxXp = Math.max(...xpByDay.values(), 1);
  chart.replaceChildren();
  keys.forEach((key) => {
    const xp = xpByDay.get(key);
    const date = new Date(`${key}T12:00:00Z`);
    const column = element("div", "w-100");
    const bar = element("div", `${xp ? "bg-success" : "bg-secondary"} rounded-top mx-auto`);
    bar.style.height = `${Math.max(xp ? 8 : 3, xp / maxXp * 160)}px`;
    bar.style.width = "55%";
    bar.setAttribute("aria-label", `${xp} XP`);
    column.append(bar);
    column.append(element("div", "small text-secondary mt-2",
      new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(date)));
    column.append(element("div", "small", String(xp)));
    chart.append(column);
  });

  const breakdown = document.querySelector("#analytics-category-breakdown");
  breakdown.replaceChildren();
  const total = completions.length;
  counts.forEach(({ category, count }) => {
    const percentage = total ? Math.round(count / total * 100) : 0;
    const row = element("div", "mb-4");
    const label = element("div", "d-flex justify-content-between small mb-1");
    label.append(element("span", "", category));
    label.append(element("span", "", `${count} · ${percentage}%`));
    const progress = element("div", "progress");
    const bar = element("div", "progress-bar bg-success");
    bar.style.width = `${percentage}%`;
    progress.append(bar);
    row.append(label, progress);
    breakdown.append(row);
  });
}

function renderAchievements({ profile, completions, calculateStreak, categories }) {
  const list = document.querySelector("#achievement-list");
  if (!list) return;

  const level = Math.floor(profile.xp / 100) + 1;
  const achievements = [
    { title: "First Step", icon: "🌱", rarity: "Common", description: "Complete your first quest.", progress: completions.length, target: 1 },
    { title: "Habit Builder", icon: "⚔", rarity: "Common", description: "Complete 10 quests.", progress: completions.length, target: 10 },
    { title: "Knowledge Seeker", icon: "📚", rarity: "Rare", description: "Complete 10 Knowledge quests.", progress: completionCount(completions, "Knowledge"), target: 10 },
    { title: "Well Rounded", icon: "🌈", rarity: "Rare", description: "Complete at least one quest in every category.", progress: categories.filter((category) => completionCount(completions, category) > 0).length, target: categories.length },
    { title: "On Fire", icon: "🔥", rarity: "Rare", description: "Keep a 7-day activity streak.", progress: calculateStreak(), target: 7 },
    { title: "The 100 Club", icon: "💯", rarity: "Epic", description: "Complete 100 quests.", progress: completions.length, target: 100 },
    { title: "Limit Breaker", icon: "🚀", rarity: "Legendary", description: "Reach level 25.", progress: level, target: 25, unit: "levels" },
    { title: "Coin Collector", icon: "🪙", rarity: "Common", description: "Hold 100 coins at once.", progress: profile.coins, target: 100, unit: "coins" },
    { title: "Unstoppable", icon: "👑", rarity: "Epic", description: "Keep a 30-day activity streak.", progress: calculateStreak(), target: 30 }
  ];
  const unlocked = achievements.filter((item) => item.progress >= item.target).length;
  const rare = achievements.filter((item) => item.rarity === "Rare" && item.progress >= item.target).length;
  document.querySelector("#achievement-unlocked").textContent = `${unlocked} / ${achievements.length}`;
  document.querySelector("#achievement-rare").textContent = String(rare);
  document.querySelector("#achievement-quests").textContent = String(completions.length);
  document.querySelector("#achievement-completion").textContent = `${Math.round(unlocked / achievements.length * 100)}%`;

  list.replaceChildren();
  achievements.forEach((item) => {
    const done = item.progress >= item.target;
    const amount = Math.min(item.progress, item.target);
    const column = element("div", "col-sm-6 col-xl-4");
    const card = element("div", `card bg-dark ${done ? "border-success-subtle" : "border-secondary"} h-100`);
    const body = element("div", "card-body text-center p-4");
    body.append(element("div", "display-4", item.icon));
    body.append(element("span", `badge ${item.rarity === "Rare" ? "text-bg-info" : "text-bg-secondary"} mt-2`, item.rarity.toUpperCase()));
    body.append(element("h2", "h5 mt-3", item.title));
    body.append(element("p", "text-secondary small", item.description));
    const progress = element("div", "progress mt-3");
    const bar = element("div", `progress-bar ${done ? "bg-success" : "bg-secondary"}`);
    bar.style.width = `${Math.round(amount / item.target * 100)}%`;
    progress.append(bar);
    body.append(progress);
    body.append(element("div", `small mt-2 ${done ? "text-success" : "text-secondary"}`,
      done ? "UNLOCKED" : `${amount} / ${item.target} ${item.unit ?? "quests"}`));
    card.append(body);
    column.append(card);
    list.append(column);
  });
}

function renderSkills({ profile, completions, categories }) {
  const tree = document.querySelector("#skills-tree");
  if (!tree) return;

  const skillNames = {
    Knowledge: ["Curious Mind", "Deep Learner", "Master Scholar"],
    Creativity: ["Idea Starter", "Maker", "Creative Master"],
    Discipline: ["First Step", "Consistency", "Unstoppable"],
    Health: ["Wellness Seeker", "Vitality", "Iron Body"],
    Social: ["Connector", "Team Player", "Community Builder"]
  };
  const level = Math.floor(profile.xp / 100) + 1;
  let unlockedCount = 0;
  tree.replaceChildren();
  categories.forEach((category) => {
    const count = completionCount(completions, category);
    const nodes = [
      { name: skillNames[category][0], requirement: "Complete 1 quest in this category.", unlocked: count >= 1 },
      { name: skillNames[category][1], requirement: "Complete 5 quests in this category.", unlocked: count >= 5 },
      { name: skillNames[category][2], requirement: "Complete 20 quests in this category and reach level 10.", unlocked: count >= 20 && level >= 10 }
    ];
    const column = element("div", "col-lg-4");
    const card = element("div", "card bg-dark border-secondary h-100");
    const body = element("div", "card-body");
    card.append(element("div", "card-header bg-transparent border-secondary", `${categoryIcons[category]} ${category}`));
    nodes.forEach((skill, index) => {
      if (skill.unlocked) unlockedCount += 1;
      const node = element("div", `text-center p-3 border rounded mt-3 ${skill.unlocked ? "border-success" : "border-secondary"}`);
      node.append(element("span", `badge ${skill.unlocked ? "text-bg-success" : "text-bg-secondary"}`, skill.unlocked ? "UNLOCKED" : "LOCKED"));
      node.append(element("h3", "h6 mt-2", skill.name));
      node.append(element("p", "small text-secondary mb-0", skill.requirement));
      body.append(node);
      if (index < nodes.length - 1) body.append(element("div", "text-center text-secondary fs-4", "↓"));
    });
    card.append(body);
    column.append(card);
    tree.append(column);
  });
  document.querySelector("#skills-unlocked-count").textContent = `Skills unlocked: ${unlockedCount} / ${categories.length * 3}`;
}

function partySummary(snapshot) {
  const party = snapshot.data();
  const row = element("div", "d-flex align-items-center gap-3 py-3 border-bottom border-secondary");
  const initials = party.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  row.append(element("div", "rounded bg-success text-black fw-bold d-flex align-items-center justify-content-center",
    initials || "P"));
  row.lastChild.style.cssText = "width:48px;height:48px";
  const details = element("div", "flex-grow-1");
  details.append(element("strong", "d-block", party.name));
  details.append(element("span", "small text-secondary",
    `${party.members.length} member${party.members.length === 1 ? "" : "s"} · ${party.visibility}`));
  row.append(details);
  return row;
}

function setupPartyForm({ user, showStatus }) {
  const form = document.querySelector("#party-form");
  if (!form || form.dataset.partyFormReady === "true") return;
  form.dataset.partyFormReady = "true";
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const name = form.elements.name.value.trim();
    if (!name || name.length > 40) {
      showStatus("Enter a party name with 1 to 40 characters.", true);
      return;
    }
    button.disabled = true;
    try {
      await addDoc(collection(db, "parties"), {
        name,
        ownerId: user.uid,
        members: [user.uid],
        visibility: form.elements.visibility.value,
        createdAt: serverTimestamp()
      });
    } catch (error) {
      showStatus(`Could not create party (${error.code ?? "unknown"}).`, true);
      button.disabled = false;
      return;
    }
    form.reset();
    showStatus("Party created.");
    try {
      await renderParties({ user, showStatus });
    } catch (error) {
      showStatus(`Party created, but the list could not refresh (${error.code ?? "unknown"}). Reload the page to see it.`, true);
    }
    button.disabled = false;
  });
}

async function renderParties({ user, showStatus }) {
  const ownList = document.querySelector("#party-list");
  if (!ownList) return;

  const [ownParties, publicParties, players] = await Promise.all([
    getDocs(query(collection(db, "parties"), where("members", "array-contains", user.uid), limit(20))),
    getDocs(query(collection(db, "parties"), where("visibility", "==", "public"), limit(20))),
    getDocs(query(collection(db, "users"), where("publicProfile", "==", true)))
  ]);
  ownList.replaceChildren();
  if (ownParties.empty) {
    ownList.append(element("p", "text-secondary mb-0", "You have not joined any parties yet."));
  } else {
    ownParties.forEach((party) => ownList.append(partySummary(party)));
  }

  const publicList = document.querySelector("#public-party-list");
  publicList.replaceChildren();
  const joinable = publicParties.docs.filter((party) => !party.data().members.includes(user.uid));
  if (joinable.length === 0) {
    publicList.append(element("p", "text-secondary mb-0", "There are no public parties to join right now."));
  }
  joinable.forEach((party) => {
    const row = partySummary(party);
    const button = element("button", "btn btn-outline-success btn-sm", "Join");
    button.type = "button";
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await updateDoc(doc(db, "parties", party.id), { members: arrayUnion(user.uid) });
        showStatus(`Joined ${party.data().name}.`);
        await renderParties({ user, showStatus });
      } catch (error) {
        showStatus(`Could not join this party (${error.code ?? "unknown"}).`, true);
        button.disabled = false;
      }
    });
    row.append(button);
    publicList.append(row);
  });

  const leaderboard = document.querySelector("#leaderboard-list");
  leaderboard.replaceChildren();
  const rankedPlayers = players.docs
    .map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }))
    .sort((left, right) => (right.xp ?? 0) - (left.xp ?? 0))
    .slice(0, 10);
  if (rankedPlayers.length === 0) {
    leaderboard.append(element("p", "text-secondary mb-0", "No public player profiles yet."));
  }
  rankedPlayers.forEach((player, index) => {
    const row = element("div", "d-flex align-items-center gap-3 py-3 border-bottom border-secondary");
    row.append(element("span", "fs-4", ["🥇", "🥈", "🥉"][index] ?? String(index + 1)));
    const identity = element("div", "flex-grow-1");
    identity.append(element("strong", "d-block", player.displayName || "Player"));
    identity.append(element("span", "small text-secondary", `Level ${Math.floor((player.xp ?? 0) / 100) + 1}`));
    row.append(identity, element("strong", "text-success", `${player.xp ?? 0} XP`));
    leaderboard.append(row);
  });

}

export async function initializeFeaturePages(context) {
  await renderShop(context);
  renderAnalytics(context);
  renderAchievements(context);
  renderSkills(context);
  setupPartyForm(context);
  await renderParties(context);
}
