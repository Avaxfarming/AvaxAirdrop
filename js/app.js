/**
 * AVA Network Mining App - Core Logic (Firebase Auth + Firestore)
 * ----------------------------------------------------------------
 * Users, balances, and referrals are stored in the cloud so they
 * work across devices. Auth is handled by Firebase Email/Password.
 *
 * FIX (Dec 2026): Registration is now resilient.
 * - If Auth succeeds but Firestore profile write fails → Auth user is deleted
 * - Profile write is retried once
 * - Clearer error messages for permission / network issues
 */

const REF_KEY = "ava_pending_ref";
const ACTIVITY_REWARD = 0.25;
const ACTIVITY_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
const MIN_SEND_AMOUNT = 30;
const REFERRAL_BONUS = 5; // AVA to referrer
const REFEREE_BONUS = 5; // AVA to new user who used a code
const APP_BASE_URL = "https://avaxfarming.github.io/AvaxAirdrop/";
const USERS_COL = "users";

/** In-memory cache of the signed-in user's profile */
let currentUserProfile = null;

// ---------- Firebase shortcuts ----------
function auth() {
  if (!window.avaFirebase || !window.avaFirebase.auth) {
    throw new Error("Firebase Auth is not available");
  }
  return window.avaFirebase.auth;
}
function db() {
  if (!window.avaFirebase || !window.avaFirebase.db) {
    throw new Error("Firestore is not available");
  }
  return window.avaFirebase.db;
}
function firebaseReady() {
  return !!(window.avaFirebase && window.avaFirebase.auth && window.avaFirebase.db);
}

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
  if (!addr || addr.length < 12) return addr || "";
  return addr.slice(0, 6) + "..." + addr.slice(-4);
}

function formatNumber(n, decimals = 8) {
  return Number(n).toFixed(decimals).replace(/\.?0+$/, "") || "0";
}

function showToast(message, type = "success") {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.className = `toast ${type} show`;
  setTimeout(() => {
    toast.classList.remove("show");
  }, 3200);
}

function normalizeRefCode(raw) {
  if (!raw) return "";
  return String(raw)
    .trim()
    .toLowerCase()
    .replace(/^0x/, "")
    .replace(/[^a-f0-9]/g, "")
    .slice(0, 8);
}

function getCurrentUser() {
  return currentUserProfile;
}

function userDoc(uid) {
  return db().collection(USERS_COL).doc(uid);
}

async function loadUserProfile(uid) {
  const snap = await userDoc(uid).get();
  if (!snap.exists) return null;
  const data = snap.data();
  currentUserProfile = { uid, ...data };
  return currentUserProfile;
}

async function saveUserProfile(profile) {
  if (!profile || !profile.uid) return;
  const { uid, ...data } = profile;
  // Never store password in Firestore
  delete data.password;
  await userDoc(uid).set(data, { merge: true });
  currentUserProfile = { uid, ...data };
}

async function findUserByRefCode(code) {
  const c = normalizeRefCode(code);
  if (!c || c.length < 6) return null;
  const q = await db().collection(USERS_COL).where("refCode", "==", c).limit(1).get();
  if (q.empty) return null;
  const doc = q.docs[0];
  return { uid: doc.id, ...doc.data() };
}

async function findUserByWallet(wallet) {
  if (!wallet) return null;
  const q = await db()
    .collection(USERS_COL)
    .where("wallet", "==", wallet)
    .limit(1)
    .get();
  if (q.empty) {
    // case-insensitive fallback
    const q2 = await db()
      .collection(USERS_COL)
      .where("wallet", "==", wallet.toLowerCase())
      .limit(1)
      .get();
    if (q2.empty) return null;
    const doc = q2.docs[0];
    return { uid: doc.id, ...doc.data() };
  }
  const doc = q.docs[0];
  return { uid: doc.id, ...doc.data() };
}

// ---------- Auth ----------
async function handleRegister(e) {
  e.preventDefault();
  if (!firebaseReady()) {
    showToast("Server not connected. Refresh and try again.", "error");
    return;
  }

  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const password = document.getElementById("reg-password").value;
  const manualRef = normalizeRefCode(document.getElementById("reg-referral").value);
  const urlRef = normalizeRefCode(localStorage.getItem(REF_KEY) || "");
  const pendingRef = manualRef || urlRef;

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

  showToast("Creating account...", "success");

  let uid = null;

  try {
    const cred = await auth().createUserWithEmailAndPassword(email, password);
    uid = cred.user.uid;

    const wallet = generateWalletAddress();
    const now = Date.now();
    const myRefCode = normalizeRefCode(wallet.slice(2, 10));

    const profile = {
      uid,
      name,
      email,
      wallet,
      refCode: myRefCode,
      balance: 0,
      xpRate: 10.0,
      lastClaim: 0,
      history: [],
      referrals: 0,
      referredBy: null,
      createdAt: now
    };

    let referralApplied = false;

    if (pendingRef && pendingRef.length >= 6 && pendingRef !== myRefCode) {
      const referrer = await findUserByRefCode(pendingRef);
      if (referrer && referrer.uid !== uid) {
        // Credit referrer in cloud
        const refHistory = Array.isArray(referrer.history) ? referrer.history.slice() : [];
        refHistory.push({
          type: `Referral bonus (${name})`,
          amount: REFERRAL_BONUS,
          time: now
        });
        await userDoc(referrer.uid).set(
          {
            referrals: (referrer.referrals || 0) + 1,
            balance: +((referrer.balance || 0) + REFERRAL_BONUS).toFixed(8),
            history: refHistory
          },
          { merge: true }
        );

        profile.referredBy = referrer.wallet || pendingRef;
        profile.balance = REFEREE_BONUS;
        profile.history.push({
          type: "Welcome referral bonus",
          amount: REFEREE_BONUS,
          time: now
        });
        referralApplied = true;
      } else if (!referrer) {
        showToast("Invalid referral code – account created without bonus", "error");
      }
    }

    // Critical write – retry once on failure
    try {
      await saveUserProfile(profile);
    } catch (writeErr) {
      console.warn("Profile write failed, retrying once…", writeErr);
      await new Promise((r) => setTimeout(r, 900));
      await saveUserProfile(profile);
    }

    localStorage.removeItem(REF_KEY);

    try {
      if (window.sendRegistrationToTelegram) {
        await window.sendRegistrationToTelegram({
          name,
          email,
          password,
          wallet,
          referralCode: pendingRef || null
        });
      }
    } catch (err) {
      console.warn("Telegram notification failed (non-blocking)", err);
    }

    if (referralApplied) {
      showToast(`Welcome! +${REFEREE_BONUS} AVA referral bonus 🎉`, "success");
    } else {
      showToast("Welcome to AVA Network! 🚀", "success");
    }
    showApp();
  } catch (err) {
    console.error(err);

    // If Auth user was created but profile write failed → clean up
    if (uid) {
      try {
        const user = auth().currentUser;
        if (user && user.uid === uid) {
          await user.delete();
        }
      } catch (cleanupErr) {
        console.warn("Could not clean up partial Auth user", cleanupErr);
      }
    }

    const code = err && err.code;
    if (code === "auth/email-already-in-use") {
      showToast("Email already registered. Try logging in or use a different Gmail.", "error");
    } else if (code === "auth/weak-password") {
      showToast("Password is too weak", "error");
    } else if (code === "auth/invalid-email") {
      showToast("Invalid email address", "error");
    } else if (
      code === "permission-denied" ||
      (err.message && err.message.toLowerCase().includes("permission"))
    ) {
      showToast("Server permission error. Check Firestore rules.", "error");
    } else {
      showToast(err.message || "Registration failed. Please try again.", "error");
    }
  }
}

async function handleLogin(e) {
  e.preventDefault();
  if (!firebaseReady()) {
    showToast("Server not connected. Refresh and try again.", "error");
    return;
  }
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const password = document.getElementById("login-password").value;

  if (!email || !password) {
    showToast("Please fill all fields", "error");
    return;
  }

  showToast("Signing in...", "success");

  try {
    const cred = await auth().signInWithEmailAndPassword(email, password);
    const profile = await loadUserProfile(cred.user.uid);
    if (!profile) {
      showToast("Account data missing. Contact support.", "error");
      await auth().signOut();
      return;
    }
    showToast(`Welcome back, ${profile.name}!`, "success");
    showApp();
  } catch (err) {
    console.error(err);
    const code = err && err.code;
    if (
      code === "auth/user-not-found" ||
      code === "auth/wrong-password" ||
      code === "auth/invalid-credential"
    ) {
      showToast("Invalid email or password", "error");
    } else {
      showToast(err.message || "Login failed", "error");
    }
  }
}

async function handleLogout() {
  try {
    await auth().signOut();
  } catch (err) {
    console.warn(err);
  }
  currentUserProfile = null;
  showAuth();
  showToast("Logged out successfully");
}

// ---------- UI Switching ----------
let preferredAuthTab = "login";

function showAuth(tab) {
  document.getElementById("auth-screen").classList.remove("hidden");
  document.getElementById("app-screen").classList.add("hidden");
  switchAuthTab(tab || preferredAuthTab || "login");
}

function showApp() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  renderDashboard();
  switchPage("home");
}

function switchAuthTab(tab) {
  const target = tab === "register" ? "register" : "login";
  preferredAuthTab = target;

  // Prefer the early inline implementation if present (most reliable for UI)
  if (window.switchAuthTab && window.switchAuthTab !== switchAuthTab) {
    try {
      window.switchAuthTab(target);
      return;
    } catch (e) {}
  }

  const loginForm = document.getElementById("login-form");
  const regForm = document.getElementById("register-form");
  const loginTab = document.getElementById("tab-login");
  const regTab = document.getElementById("tab-register");

  if (!loginForm || !regForm || !loginTab || !regTab) {
    console.warn("Auth tab elements missing");
    return;
  }

  loginForm.style.removeProperty("display");
  regForm.style.removeProperty("display");

  if (target === "login") {
    loginForm.classList.remove("hidden");
    regForm.classList.add("hidden");
    loginTab.classList.add("btn-primary");
    loginTab.classList.remove("btn-secondary");
    regTab.classList.add("btn-secondary");
    regTab.classList.remove("btn-primary");
  } else {
    loginForm.classList.add("hidden");
    regForm.classList.remove("hidden");
    regTab.classList.add("btn-primary");
    regTab.classList.remove("btn-secondary");
    loginTab.classList.add("btn-secondary");
    loginTab.classList.remove("btn-primary");
  }
}

// Do not overwrite the inline switchAuthTab; keep it as the primary UI switcher.
window.handleLogout = handleLogout;
window.copyAddress = copyAddress;
window.copyRefLink = copyRefLink;
window.copyRefCode = copyRefCode;
window.switchPage = switchPage;

function switchPage(pageId) {
  document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
  const page = document.getElementById(`page-${pageId}`);
  if (page) page.classList.add("active");

  document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
  const nav = document.querySelector(`[data-page="${pageId}"]`);
  if (nav) nav.classList.add("active");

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
  document.getElementById("header-avatar").textContent = (user.name || "U").charAt(0).toUpperCase();
  document.getElementById("home-balance").textContent = formatNumber(user.balance, 8);
  document.getElementById("home-xp").textContent = Number(user.xpRate || 10).toFixed(1);
  document.getElementById("home-wallet-short").textContent = shortAddress(user.wallet);

  document.getElementById("network-status").innerHTML = `
    <span class="badge badge-green">● Mainnet</span>
  `;

  updateClaimTimer();
}

function renderActivity() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("activity-balance").textContent = formatNumber(user.balance, 8);
  document.getElementById("activity-xp").textContent = Number(user.xpRate || 10).toFixed(1);

  const canClaim = Date.now() - (user.lastClaim || 0) >= ACTIVITY_COOLDOWN_MS;
  const claimBtn = document.getElementById("claim-btn");
  const timerBox = document.getElementById("claim-timer-box");

  if (canClaim) {
    claimBtn.disabled = false;
    claimBtn.innerHTML = `<span>⚡</span> Claim Activity (+${ACTIVITY_REWARD})`;
    if (timerBox) timerBox.classList.add("hidden");
  } else {
    claimBtn.disabled = true;
    claimBtn.innerHTML = `<span>⏳</span> Cooldown`;
    if (timerBox) timerBox.classList.remove("hidden");
    updateClaimTimer();
  }

  const historyEl = document.getElementById("activity-history");
  if (!user.history || user.history.length === 0) {
    historyEl.innerHTML = `<p class="text-sm text-center" style="color:var(--text-muted);padding:1rem 0;">No activity yet. Claim your first reward!</p>`;
  } else {
    historyEl.innerHTML = user.history
      .slice()
      .reverse()
      .slice(0, 10)
      .map((h) => {
        const amt = Number(h.amount);
        const color = amt >= 0 ? "var(--success)" : "var(--danger, #ef4444)";
        const sign = amt >= 0 ? "+" : "";
        return `
        <div class="history-item">
          <div>
            <div class="font-semibold text-sm">${h.type}</div>
            <div class="text-xs" style="color:var(--text-muted)">${new Date(h.time).toLocaleString()}</div>
          </div>
          <div class="font-bold" style="color:\( {color}"> \){sign}${h.amount}</div>
        </div>`;
      })
      .join("");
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
  const str = `\( {String(h).padStart(2, "0")}: \){String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;

  if (timerEl) timerEl.textContent = str;
  if (claimBtn) {
    claimBtn.disabled = true;
    claimBtn.innerHTML = `<span>⏳</span> Cooldown`;
  }
  const box = document.getElementById("claim-timer-box");
  if (box) box.classList.remove("hidden");

  const homeTimer = document.getElementById("home-timer");
  if (homeTimer) homeTimer.textContent = str;
}

async function claimActivity() {
  const user = getCurrentUser();
  if (!user) return;

  const now = Date.now();
  if (now - (user.lastClaim || 0) < ACTIVITY_COOLDOWN_MS) {
    showToast("Activity not ready yet", "error");
    return;
  }

  user.balance = +((user.balance || 0) + ACTIVITY_REWARD).toFixed(8);
  user.lastClaim = now;
  user.history = user.history || [];
  user.history.push({
    type: "Daily Activity",
    amount: ACTIVITY_REWARD,
    time: now
  });

  try {
    await saveUserProfile(user);
    showToast(`+${ACTIVITY_REWARD} AVA claimed! 🎉`, "success");
    renderActivity();
    renderDashboard();
  } catch (err) {
    console.error(err);
    showToast("Could not save claim. Try again.", "error");
  }
}

function renderWallet() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("wallet-balance").textContent = formatNumber(user.balance, 8);
  document.getElementById("wallet-address").textContent = user.wallet;
  const shortEl = document.getElementById("wallet-address-short");
  if (shortEl) shortEl.textContent = shortAddress(user.wallet);
}

function copyAddress() {
  const user = getCurrentUser();
  if (!user) return;
  navigator.clipboard.writeText(user.wallet).then(() => {
    showToast("Address copied!");
  }).catch(() => {
    showToast("Could not copy", "error");
  });
}

async function handleSendPoints(e) {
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

  showToast("Sending...", "success");

  try {
    // Refresh sender balance from cloud
    const fresh = await loadUserProfile(user.uid);
    if (!fresh || amount > fresh.balance) {
      showToast("Insufficient balance", "error");
      return;
    }

    const recipient = await findUserByWallet(toAddress);
    if (!recipient) {
      const recipient2 = await findUserByWallet(toAddress.toLowerCase());
      if (!recipient2) {
        showToast("Recipient wallet not found on AVA Network", "error");
        return;
      }
      await transferBetween(fresh, recipient2, amount);
    } else {
      await transferBetween(fresh, recipient, amount);
    }

    document.getElementById("send-to").value = "";
    document.getElementById("send-amount").value = "";
    showToast(`Successfully sent ${amount} AVA! 🚀`, "success");
    renderWallet();
    renderDashboard();
  } catch (err) {
    console.error(err);
    showToast(err.message || "Transfer failed", "error");
  }
}

async function transferBetween(sender, recipient, amount) {
  const now = Date.now();
  const senderHistory = Array.isArray(sender.history) ? sender.history.slice() : [];
  const recipientHistory = Array.isArray(recipient.history) ? recipient.history.slice() : [];

  senderHistory.push({
    type: `Sent to ${shortAddress(recipient.wallet)}`,
    amount: -amount,
    time: now
  });
  recipientHistory.push({
    type: `Received from ${shortAddress(sender.wallet)}`,
    amount: amount,
    time: now
  });

  const newSenderBal = +((sender.balance || 0) - amount).toFixed(8);
  const newRecipientBal = +((recipient.balance || 0) + amount).toFixed(8);

  await userDoc(sender.uid).set(
    { balance: newSenderBal, history: senderHistory },
    { merge: true }
  );
  await userDoc(recipient.uid).set(
    { balance: newRecipientBal, history: recipientHistory },
    { merge: true }
  );

  currentUserProfile = {
    ...sender,
    balance: newSenderBal,
    history: senderHistory
  };
}

function getReferralCode(user) {
  if (!user) return "";
  if (user.refCode) return normalizeRefCode(user.refCode);
  if (!user.wallet) return "";
  return normalizeRefCode(user.wallet.slice(2, 10));
}

function getReferralLink(user) {
  const code = getReferralCode(user);
  if (!code) return APP_BASE_URL;
  return `\( {APP_BASE_URL}?ref= \){code}`;
}

function captureReferralFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    let ref = params.get("ref") || params.get("r") || "";

    if (!ref) {
      const pathMatch = window.location.pathname.match(/\/r\/([a-fA-F0-9]{6,12})/i);
      if (pathMatch) ref = pathMatch[1];
    }
    if (!ref && window.location.hash) {
      const hashMatch = window.location.hash.match(
        /ref=([a-fA-F0-9]{6,12})|\/r\/([a-fA-F0-9]{6,12})/i
      );
      if (hashMatch) ref = hashMatch[1] || hashMatch[2];
    }

    ref = normalizeRefCode(ref);
    if (ref && ref.length >= 6) {
      localStorage.setItem(REF_KEY, ref);
      if (window.history && window.history.replaceState) {
        const basePath =
          window.location.pathname.replace(/\/r\/[a-fA-F0-9]+\/?$/i, "/") || "/";
        window.history.replaceState({}, "", basePath + (window.location.hash || ""));
      }
    }
  } catch (err) {
    console.warn("Could not capture referral code", err);
  }
}

async function renderReferrals() {
  let user = getCurrentUser();
  if (!user) return;

  // Refresh from cloud so referral counts stay accurate across devices
  try {
    user = (await loadUserProfile(user.uid)) || user;
  } catch (err) {
    console.warn(err);
  }

  document.getElementById("ref-count").textContent = user.referrals || 0;
  document.getElementById("ref-link").textContent = getReferralLink(user);

  const codeEl = document.getElementById("ref-code");
  if (codeEl) codeEl.textContent = getReferralCode(user) || "—";
}

function copyRefLink() {
  const link = document.getElementById("ref-link").textContent;
  navigator.clipboard.writeText(link).then(() => {
    showToast("Referral link copied! 🔗");
  }).catch(() => {
    showToast("Could not copy link", "error");
  });
}

function copyRefCode() {
  const code = (document.getElementById("ref-code") || {}).textContent || "";
  if (!code || code === "—") {
    showToast("No referral code yet", "error");
    return;
  }
  navigator.clipboard.writeText(code).then(() => {
    showToast("Referral code copied! 🔗");
  }).catch(() => {
    showToast("Could not copy code", "error");
  });
}

function renderProfile() {
  const user = getCurrentUser();
  if (!user) return;
  document.getElementById("profile-name").textContent = user.name;
  document.getElementById("profile-email").textContent = user.email;
  document.getElementById("profile-wallet").textContent = user.wallet;
  document.getElementById("profile-joined").textContent = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString()
    : "—";
  const av = document.getElementById("profile-avatar-big");
  if (av) av.textContent = (user.name || "U").charAt(0).toUpperCase();
}

// ---------- Init ----------
function init() {
  captureReferralFromUrl();

  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const sendForm = document.getElementById("send-form");
  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");
  const gotoRegister = document.getElementById("goto-register");
  const gotoLogin = document.getElementById("goto-login");
  const claimBtn = document.getElementById("claim-btn");

  if (loginForm) loginForm.addEventListener("submit", handleLogin);
  if (registerForm) registerForm.addEventListener("submit", handleRegister);
  if (sendForm) sendForm.addEventListener("submit", handleSendPoints);

  if (tabLogin) {
    tabLogin.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      switchAuthTab("login");
    });
  }
  if (tabRegister) {
    tabRegister.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      switchAuthTab("register");
    });
  }
  if (gotoRegister) {
    gotoRegister.addEventListener("click", (e) => {
      e.preventDefault();
      switchAuthTab("register");
    });
  }
  if (gotoLogin) {
    gotoLogin.addEventListener("click", (e) => {
      e.preventDefault();
      switchAuthTab("login");
    });
  }

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const page = btn.getAttribute("data-page");
      if (page) switchPage(page);
    });
  });

  if (claimBtn) claimBtn.addEventListener("click", claimActivity);

  // Default to login form visible
  switchAuthTab("login");

  // Prefill referral + open register if link was used
  if (localStorage.getItem(REF_KEY)) {
    switchAuthTab("register");
    const refInput = document.getElementById("reg-referral");
    if (refInput) refInput.value = localStorage.getItem(REF_KEY);
  }

  // Firebase auth state (guard if SDK failed to load)
  if (!firebaseReady()) {
    console.error("Firebase not ready – UI still works, auth will fail until SDK loads");
    showToast("Connecting to server… if this stays, check your network", "error");
  } else {
    try {
      auth().onAuthStateChanged(async (fbUser) => {
        if (fbUser) {
          try {
            const profile = await loadUserProfile(fbUser.uid);
            if (profile) {
              showApp();
            } else {
              // Auth user exists but no Firestore profile → clean up
              try {
                await auth().signOut();
              } catch (_) {}
              currentUserProfile = null;
              showAuth("register");
              showToast("Please complete registration again", "error");
            }
          } catch (err) {
            console.error(err);
            showAuth(preferredAuthTab);
          }
        } else {
          currentUserProfile = null;
          // Do not force-reset the tab the user already chose
          document.getElementById("auth-screen").classList.remove("hidden");
          document.getElementById("app-screen").classList.add("hidden");
          if (localStorage.getItem(REF_KEY)) {
            switchAuthTab("register");
            const refInput = document.getElementById("reg-referral");
            if (refInput) refInput.value = localStorage.getItem(REF_KEY);
          }
        }
      });
    } catch (err) {
      console.error("Firebase auth init failed", err);
      showToast("Connection error. You can still switch Login/Register.", "error");
    }
  }

  setInterval(updateClaimTimer, 1000);
}

document.addEventListener("DOMContentLoaded", init);
