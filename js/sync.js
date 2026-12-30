// =========================================================================
// FIREBASE AUTH + ПРИВАТНАЯ СИНХРОНИЗАЦИЯ FIRESTORE + МИГРАЦИЯ SYNC-КОДА
// =========================================================================
import { FIREBASE_CONFIG } from "../config.js";
import { STORAGE_KEY, SYNC_CODE_KEY, AUTH_MODE_KEY, LAST_SYNC_KEY } from "./constants.js";
import { esc, toSafeSyncId, isWeakSyncCode, generateStrongSyncCode, todayISO } from "./utils.js";
import { store, stripDemoData, hasRealUserData, mergeStates } from "./state.js";
import { openModal, closeModal, showToast } from "./ui.js";

let fbApp = null;
let fbAuth = null;
let fbDb = null;
let fbAuthSdk = null;
let fbFirestoreSdk = null;
let fbUnsub = null;
let fbDocRef = null;
let authUnsub = null;

let authUser = null; // non-anonymous Firebase user
let syncMode = "local"; // local | auth | legacy
let syncStatus = "local"; // local | connecting | online | error
let syncErrorMsg = "";
let syncModalTab = "account"; // account | legacy
let pendingCloudSync = false;
let pendingChangesCount = 0;
let lastSyncedAt = Number((typeof localStorage !== "undefined" && localStorage.getItem(LAST_SYNC_KEY)) || 0);
let lastCloudPayload = "";
let cloudPushTimer = null;
let isPushingCloud = false;
let needsAnotherPush = false;
let pendingRemotePayload = null;
let onRemoteRenderHook = () => {};

function fmtSyncTime(ts) {
  const num = Number(ts) || 0;
  if (!(num > 0)) return "";
  const d = new Date(num);
  const hhmm = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (iso === todayISO()) return `в ${hhmm}`;
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")} ${hhmm}`;
}

function markSyncedNow() {
  lastSyncedAt = Date.now();
  pendingChangesCount = 0;
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem(LAST_SYNC_KEY, String(lastSyncedAt)); } catch {}
  }
}

export function registerSyncRender(fn) {
  if (typeof fn === "function") onRemoteRenderHook = fn;
}

export function isFirebaseConfigured() {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
    !FIREBASE_CONFIG.apiKey.startsWith("YOUR_") &&
    FIREBASE_CONFIG.projectId &&
    !FIREBASE_CONFIG.projectId.startsWith("YOUR_")
  );
}

function mapFirebaseError(err) {
  const code = err && err.code ? String(err.code) : "";
  switch (code) {
    case "auth/unauthorized-domain":
      return "Этот домен не добавлен в Firebase Console → Authentication → Settings → Authorized domains.";
    case "auth/operation-not-allowed":
      return "Этот способ входа не включён в Firebase Console → Authentication → Sign-in method.";
    case "auth/popup-blocked":
      return "Браузер заблокировал всплывающее окно входа. Разрешите pop-up для этого сайта.";
    case "auth/popup-closed-by-user":
      return "Окно входа закрыто.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Неверный email или пароль.";
    case "auth/email-already-in-use":
      return "Этот email уже зарегистрирован. Попробуйте войти.";
    case "auth/weak-password":
      return "Слишком слабый пароль (нужно минимум 6 символов).";
    case "auth/invalid-email":
      return "Некорректный формат email.";
    case "auth/too-many-requests":
      return "Слишком много попыток. Подождите немного и попробуйте снова.";
    case "auth/network-request-failed":
      return "Ошибка сети при обращении к Firebase.";
    case "permission-denied":
      return "Нет доступа к документу Firestore. Проверьте правила безопасности и статус входа.";
    default:
      return (err && err.message) || "Не удалось подключиться к облаку.";
  }
}

export function updateSyncUI() {
  const dots = [document.getElementById("desktop-sync-dot"), document.getElementById("mobile-sync-dot")];
  const dLabel = document.getElementById("desktop-sync-label");
  const mLabel = document.getElementById("mobile-sync-label");
  const mBtn = document.getElementById("mobile-sync-btn");
  const dPill = dLabel?.closest(".sync-pill");
  const code = localStorage.getItem(SYNC_CODE_KEY) || "";
  const isOffline = !navigator.onLine;
  const syncTimeStr = fmtSyncTime(lastSyncedAt);
  const titleHint = syncTimeStr ? `Синхр. ${syncTimeStr}` : "Облачная синхронизация";
  if (dPill) dPill.title = isOffline && pendingChangesCount > 0 ? `Оффлайн • правок в очереди: ${pendingChangesCount}` : titleHint;
  if (mBtn) mBtn.title = dPill ? dPill.title : titleHint;

  dots.forEach(d => {
    if (!d) return;
    if (isOffline) d.className = "sync-dot offline";
    else if (syncStatus === "online" && pendingCloudSync) d.className = "sync-dot";
    else d.className = "sync-dot" + (syncStatus === "online" ? " online" : syncStatus === "error" ? " error" : "");
  });

  if (isOffline) {
    if (dLabel) dLabel.textContent = pendingCloudSync ? `Оффлайн (правок: ${Math.max(1, pendingChangesCount)})` : "Оффлайн режим";
    if (mLabel) mLabel.textContent = pendingCloudSync ? `Оффл. (${Math.max(1, pendingChangesCount)})` : "Оффлайн";
  } else if (syncStatus === "online" && pendingCloudSync) {
    if (dLabel) dLabel.textContent = "Сохранение...";
    if (mLabel) mLabel.textContent = "...";
  } else if (syncStatus === "online") {
    if (syncMode === "auth" && authUser) {
      const name = authUser.email || authUser.displayName || "Аккаунт";
      if (dLabel) dLabel.textContent = name;
      if (mLabel) mLabel.textContent = "Облако";
    } else {
      if (dLabel) dLabel.textContent = `Облако: ${code}`;
      if (mLabel) mLabel.textContent = "Облако";
    }
  } else if (syncStatus === "connecting") {
    if (dLabel) dLabel.textContent = "Подключение...";
    if (mLabel) mLabel.textContent = "...";
  } else if (syncStatus === "error") {
    if (dLabel) dLabel.textContent = "Ошибка облака";
    if (mLabel) mLabel.textContent = "Ошибка";
  } else {
    if (dLabel) dLabel.textContent = isFirebaseConfigured() ? "Войти / Облако" : "Локальный режим";
    if (mLabel) mLabel.textContent = "Локально";
  }
}

async function ensureFirebaseSdk() {
  if (fbApp && fbAuth && fbDb && fbAuthSdk && fbFirestoreSdk) return;
  const [appMod, authMod, firestoreMod] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js"),
    import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js")
  ]);
  fbApp = appMod.initializeApp(FIREBASE_CONFIG);
  fbAuth = authMod.getAuth(fbApp);
  fbDb = firestoreMod.getFirestore(fbApp);
  fbAuthSdk = authMod;
  fbFirestoreSdk = firestoreMod;
}

function buildWritePayload(payloadStr, updatedAt) {
  const numTs = Number(updatedAt);
  const safeUpdatedAt = Number.isFinite(numTs) && numTs > 0 ? numTs : Date.now();
  if (syncMode === "auth" && authUser) {
    return {
      payload: payloadStr,
      updatedAt: safeUpdatedAt,
      schemaVersion: 2,
      ownerUid: authUser.uid
    };
  }
  return { payload: payloadStr, updatedAt: safeUpdatedAt };
}

async function applyRemotePayload(payloadStr) {
  if (!payloadStr || payloadStr === lastCloudPayload) return;
  const remoteState = stripDemoData(JSON.parse(payloadStr));
  const pureDemo = store.state.isDemo && !hasRealUserData(store.state);
  const merged = pureDemo ? remoteState : mergeStates(stripDemoData(store.state), remoteState);
  merged.isDemo = false;
  const mergedStr = JSON.stringify(merged);
  store.isApplyingRemote = true;
  store.state = merged;
  localStorage.setItem(STORAGE_KEY, mergedStr);
  store.isApplyingRemote = false;
  onRemoteRenderHook();
  if (mergedStr !== payloadStr) {
    lastCloudPayload = mergedStr;
    await fbFirestoreSdk.setDoc(fbDocRef, buildWritePayload(mergedStr, Date.now()));
  } else {
    lastCloudPayload = payloadStr;
  }
  markSyncedNow();
  updateSyncUI();
}

async function connectDocRef(docRef) {
  if (fbUnsub) { fbUnsub(); fbUnsub = null; }
  fbDocRef = docRef;

  if (!navigator.onLine) {
    syncStatus = "local";
    updateSyncUI();
    return;
  }

  const snap = await fbFirestoreSdk.getDoc(fbDocRef);
  if (!snap.exists()) {
    const clean = stripDemoData(store.state);
    store.isApplyingRemote = true;
    store.state = clean;
    lastCloudPayload = JSON.stringify(clean);
    localStorage.setItem(STORAGE_KEY, lastCloudPayload);
    store.isApplyingRemote = false;
    await fbFirestoreSdk.setDoc(fbDocRef, buildWritePayload(lastCloudPayload, clean.updatedAt || Date.now()));
    onRemoteRenderHook();
  } else {
    const remote = snap.data();
    if (remote && remote.payload) {
      const remoteState = stripDemoData(JSON.parse(remote.payload));
      const pureDemo = store.state.isDemo && !hasRealUserData(store.state);
      const finalState = pureDemo ? remoteState : mergeStates(stripDemoData(store.state), remoteState);
      finalState.isDemo = false;
      const finalStr = JSON.stringify(finalState);
      store.isApplyingRemote = true;
      store.state = finalState;
      localStorage.setItem(STORAGE_KEY, finalStr);
      store.isApplyingRemote = false;
      onRemoteRenderHook();
      if (finalStr !== remote.payload) {
        lastCloudPayload = finalStr;
        await fbFirestoreSdk.setDoc(fbDocRef, buildWritePayload(finalStr, Date.now()));
      } else {
        lastCloudPayload = remote.payload;
      }
    }
  }

  fbUnsub = fbFirestoreSdk.onSnapshot(fbDocRef, async (docSnap) => {
    if (!docSnap.exists()) return;
    if (docSnap.metadata && docSnap.metadata.hasPendingWrites) return;
    const remote = docSnap.data();
    if (!remote || !remote.payload || remote.payload === lastCloudPayload) return;
    if (isPushingCloud) {
      pendingRemotePayload = remote.payload;
      return;
    }
    try {
      await applyRemotePayload(remote.payload);
    } catch (err) {
      console.error("Snapshot merge error:", err);
      syncStatus = "error";
      syncErrorMsg = mapFirebaseError(err);
      updateSyncUI();
    }
  }, (err) => {
    syncStatus = "error";
    syncErrorMsg = mapFirebaseError(err);
    updateSyncUI();
  });

  pendingCloudSync = false;
  syncStatus = "online";
  syncErrorMsg = "";
  markSyncedNow();
  updateSyncUI();
}

async function connectAuthUser(user) {
  if (!user || user.isAnonymous) return;
  localStorage.setItem(AUTH_MODE_KEY, "1");
  authUser = user;
  syncMode = "auth";
  syncStatus = "connecting";
  syncErrorMsg = "";
  updateSyncUI();
  try {
    const docRef = fbFirestoreSdk.doc(fbDb, "users", user.uid, "lifeos", "state");
    await connectDocRef(docRef);
  } catch (err) {
    console.error("Auth sync error:", err);
    syncStatus = "error";
    syncErrorMsg = mapFirebaseError(err);
    updateSyncUI();
  }
}

export async function initSync() {
  if (!isFirebaseConfigured()) {
    syncStatus = "local";
    syncMode = "local";
    updateSyncUI();
    return;
  }

  const wantsAuth = localStorage.getItem(AUTH_MODE_KEY) === "1";
  const legacyCode = (localStorage.getItem(SYNC_CODE_KEY) || "").trim();

  if (!wantsAuth && !legacyCode) {
    syncStatus = "local";
    syncMode = "local";
    updateSyncUI();
    return;
  }

  syncStatus = "connecting";
  updateSyncUI();

  try {
    await ensureFirebaseSdk();

    if (wantsAuth) {
      if (!authUnsub) {
        authUnsub = fbAuthSdk.onAuthStateChanged(fbAuth, async (user) => {
          if (user && !user.isAnonymous) {
            await connectAuthUser(user);
          } else if (syncMode === "auth") {
            authUser = null;
            if (fbUnsub) { fbUnsub(); fbUnsub = null; }
            fbDocRef = null;
            syncMode = "local";
            syncStatus = "local";
            updateSyncUI();
          }
        });
      }
      if (fbAuth.currentUser && !fbAuth.currentUser.isAnonymous) {
        await connectAuthUser(fbAuth.currentUser);
      } else {
        // Wait briefly for persisted session; if still signed out, show local status
        setTimeout(() => {
          if (!authUser && syncStatus === "connecting") {
            syncStatus = "local";
            updateSyncUI();
          }
        }, 2500);
      }
      return;
    }

    // Legacy sync-code fallback
    await initLegacyCodeSync(legacyCode);
  } catch (err) {
    console.error("Firebase init error:", err);
    syncStatus = "error";
    syncErrorMsg = mapFirebaseError(err);
    updateSyncUI();
  }
}

async function initLegacyCodeSync(syncCode) {
  const code = (syncCode || localStorage.getItem(SYNC_CODE_KEY) || "").trim();
  if (!code) {
    syncStatus = "local";
    syncMode = "local";
    updateSyncUI();
    return;
  }
  syncMode = "legacy";
  syncStatus = "connecting";
  updateSyncUI();
  try {
    await ensureFirebaseSdk();
    if (!fbAuth.currentUser) {
      await fbAuthSdk.signInAnonymously(fbAuth);
    }
    const safeId = toSafeSyncId(code);
    const docRef = fbFirestoreSdk.doc(fbDb, "lifeos_profiles", safeId);
    await connectDocRef(docRef);
  } catch (err) {
    console.error("Legacy sync error:", err);
    syncStatus = "error";
    syncErrorMsg = mapFirebaseError(err);
    updateSyncUI();
  }
}

export function scheduleCloudPush(delayMs = 800) {
  if (!fbDocRef) {
    const hasTarget = localStorage.getItem(AUTH_MODE_KEY) === "1" || (localStorage.getItem(SYNC_CODE_KEY) || "").trim();
    if (isFirebaseConfigured() && hasTarget) {
      pendingCloudSync = true;
      pendingChangesCount++;
      updateSyncUI();
    }
    return;
  }
  pendingCloudSync = true;
  pendingChangesCount++;
  updateSyncUI();
  if (cloudPushTimer) clearTimeout(cloudPushTimer);
  cloudPushTimer = setTimeout(() => {
    cloudPushTimer = null;
    pushToCloud();
  }, delayMs);
}

export async function pushToCloud() {
  if (cloudPushTimer) {
    clearTimeout(cloudPushTimer);
    cloudPushTimer = null;
  }
  if (!fbDocRef || !fbFirestoreSdk) return;
  if (!navigator.onLine) {
    pendingCloudSync = true;
    updateSyncUI();
    return;
  }
  if (isPushingCloud) {
    needsAnotherPush = true;
    return;
  }
  const clean = stripDemoData(store.state);
  const payload = JSON.stringify(clean);
  const byteSize = new Blob([payload]).size;
  if (byteSize > 950000) {
    pendingCloudSync = true;
    syncStatus = "error";
    syncErrorMsg = `Размер данных (${Math.round(byteSize / 1024)} КБ) приближается к лимиту документа Firestore (1 МБ). Сохраните JSON-бэкап.`;
    updateSyncUI();
    return;
  }
  isPushingCloud = true;
  const prevPayload = lastCloudPayload;
  lastCloudPayload = payload;
  try {
    await fbFirestoreSdk.setDoc(fbDocRef, buildWritePayload(payload, clean.updatedAt));
    pendingCloudSync = false;
    syncStatus = "online";
    syncErrorMsg = "";
    markSyncedNow();
    updateSyncUI();
  } catch (err) {
    console.error("Cloud push error:", err);
    lastCloudPayload = prevPayload;
    pendingCloudSync = true;
    syncStatus = "error";
    syncErrorMsg = mapFirebaseError(err);
    updateSyncUI();
  } finally {
    isPushingCloud = false;
    if (pendingRemotePayload) {
      const rp = pendingRemotePayload;
      pendingRemotePayload = null;
      try {
        await applyRemotePayload(rp);
      } catch (err) {
        console.error("Deferred snapshot merge error:", err);
        syncStatus = "error";
        syncErrorMsg = mapFirebaseError(err);
        updateSyncUI();
      }
    }
    if (needsAnotherPush) {
      needsAnotherPush = false;
      pushToCloud();
    }
  }
}

export function flushPendingCloudPush() {
  if (cloudPushTimer && fbDocRef && navigator.onLine) {
    clearTimeout(cloudPushTimer);
    cloudPushTimer = null;
    pushToCloud();
  }
}

export function setSyncModalTab(tab) {
  syncModalTab = tab === "legacy" ? "legacy" : "account";
  openSyncModal();
}

export function openSyncModal() {
  const configured = isFirebaseConfigured();
  const code = localStorage.getItem(SYNC_CODE_KEY) || "";
  const syncTimeStr = fmtSyncTime(lastSyncedAt);

  if (!configured) {
    openModal(`
      <div class="modal-header">
        <h3 class="modal-title">☁️ Облачная синхронизация</h3>
        <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
      </div>
      <div class="alert-banner" style="margin-bottom:12px;">
        <div><b>Firebase ещё не подключён.</b> Сейчас данные сохраняются только в этом браузере.</div>
      </div>
      <p style="font-size:13px;color:var(--text-muted);line-height:1.5;">
        Открой файл <code>config.js</code> и вставь туда свои ключи из Firebase Console в объект <code>FIREBASE_CONFIG</code>.
      </p>
    `);
    return;
  }

  let bodyHtml = "";
  if (authUser && !authUser.isAnonymous) {
    const statusBadge = !navigator.onLine
      ? `<span class="badge badge-amber">Оффлайн${pendingChangesCount > 0 ? ` • правок: ${pendingChangesCount}` : ""}</span>`
      : syncStatus === "online"
        ? `<span class="badge badge-green">✓ Синхронизировано</span>`
        : syncStatus === "connecting"
          ? `<span class="badge badge-amber">Подключение...</span>`
          : syncStatus === "error"
            ? `<span class="badge badge-red">Ошибка</span>`
            : `<span class="badge badge-accent">Локально</span>`;
    bodyHtml = `
      <div class="auth-account-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <strong>${esc(authUser.displayName || authUser.email || "Аккаунт")}</strong>
          ${statusBadge}
        </div>
        ${authUser.email ? `<div class="text-muted" style="font-size:12.5px;">${esc(authUser.email)}</div>` : ""}
        <div class="text-muted" style="font-size:11.5px;margin-top:4px;">Личное хранилище: <code>users/${esc(authUser.uid.slice(0, 8))}…</code></div>
        ${syncTimeStr ? `<div class="text-muted" style="font-size:11.5px;margin-top:4px;">Последняя синхронизация: <b>${syncTimeStr}</b></div>` : ""}
        ${!navigator.onLine && pendingChangesCount > 0 ? `<div class="text-muted" style="font-size:11.5px;margin-top:4px;">В очереди на отправку: <b>${pendingChangesCount}</b></div>` : ""}
      </div>
      ${syncErrorMsg ? `<div class="alert-banner urgent" style="font-size:12.5px;">Ошибка: ${esc(syncErrorMsg)}</div>` : ""}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:${code ? "14px" : "0"};">
        <button type="button" class="btn btn-primary" style="flex:1;" onclick="syncNow()">🔄 Синхронизировать</button>
        <button type="button" class="btn btn-danger" onclick="signOutAccount()">Выйти</button>
      </div>
      ${code ? `
        <details class="legacy-migrate-box" open>
          <summary style="cursor:pointer;font-size:13px;font-weight:600;color:var(--text);">📥 Перенести данные со старого sync-кода</summary>
          <form onsubmit="migrateLegacyCodeToAccount(event)" style="margin-top:10px;">
            <div class="field">
              <label>Старый код профиля (объединит записи с текущим аккаунтом)</label>
              <input id="migrate-legacy-input" value="${esc(code)}" placeholder="Введите старый sync-код" required />
            </div>
            <button class="btn btn-sm btn-green" style="width:100%;">Перенести и объединить</button>
          </form>
        </details>
      ` : ""}
    `;
  } else {
    bodyHtml = `
      <p style="margin-top:0;color:var(--text-muted);font-size:13px;">
        Личный вход через Email или Google защищает ваши финансовые данные правилами Firestore — доступ есть только у вашего аккаунта.
      </p>
      ${syncErrorMsg ? `<div class="alert-banner urgent" style="font-size:12.5px;">Ошибка: ${esc(syncErrorMsg)}</div>` : ""}
      <button type="button" class="btn btn-primary" style="width:100%;margin-bottom:10px;" onclick="signInWithGoogle()">🔵 Войти через Google</button>
      <div class="auth-divider"><span>или по Email</span></div>
      <form onsubmit="signInWithEmail(event)">
        <div class="field"><label>Email</label><input id="auth-email" type="email" autocomplete="email" required placeholder="you@example.com" /></div>
        <div class="field"><label>Пароль</label><input id="auth-pass" type="password" autocomplete="current-password" minlength="6" required placeholder="Минимум 6 символов" /></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="submit" class="btn btn-primary" style="flex:1;">Войти</button>
          <button type="button" class="btn" style="flex:1;" onclick="registerWithEmail()">Создать аккаунт</button>
        </div>
        <button type="button" class="btn-link" onclick="resetPasswordEmail()" style="margin-top:10px;">Забыли пароль?</button>
      </form>
    `;
  }

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">☁️ Облачная синхронизация</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    ${bodyHtml}
  `);
}

export async function signInWithGoogle() {
  try {
    syncStatus = "connecting";
    updateSyncUI();
    await ensureFirebaseSdk();
    const provider = new fbAuthSdk.GoogleAuthProvider();
    const res = await fbAuthSdk.signInWithPopup(fbAuth, provider);
    if (res && res.user) {
      await connectAuthUser(res.user);
      showToast("✅ Вход через Google выполнен!", { type: "success" });
      openSyncModal();
    }
  } catch (err) {
    console.error("Google sign-in error:", err);
    const msg = mapFirebaseError(err);
    syncStatus = "error";
    syncErrorMsg = msg;
    updateSyncUI();
    showToast(msg, { type: "error", duration: 6500 });
  }
}

export async function signInWithEmail(e) {
  if (e && e.preventDefault) e.preventDefault();
  const email = (document.getElementById("auth-email")?.value || "").trim();
  const pass = document.getElementById("auth-pass")?.value || "";
  if (!email || pass.length < 6) {
    showToast("Введите email и пароль (минимум 6 символов).", { type: "warn" });
    return;
  }
  try {
    syncStatus = "connecting";
    updateSyncUI();
    await ensureFirebaseSdk();
    const res = await fbAuthSdk.signInWithEmailAndPassword(fbAuth, email, pass);
    if (res && res.user) {
      await connectAuthUser(res.user);
      showToast("✅ Вход выполнен!", { type: "success" });
      openSyncModal();
    }
  } catch (err) {
    console.error("Email sign-in error:", err);
    const msg = mapFirebaseError(err);
    syncStatus = "error";
    syncErrorMsg = msg;
    updateSyncUI();
    showToast(msg, { type: "error", duration: 6000 });
  }
}

export async function registerWithEmail() {
  const email = (document.getElementById("auth-email")?.value || "").trim();
  const pass = document.getElementById("auth-pass")?.value || "";
  if (!email || pass.length < 6) {
    showToast("Для регистрации введите email и пароль (минимум 6 символов).", { type: "warn" });
    return;
  }
  try {
    syncStatus = "connecting";
    updateSyncUI();
    await ensureFirebaseSdk();
    const res = await fbAuthSdk.createUserWithEmailAndPassword(fbAuth, email, pass);
    if (res && res.user) {
      await connectAuthUser(res.user);
      showToast("✅ Аккаунт создан и подключён!", { type: "success" });
      openSyncModal();
    }
  } catch (err) {
    console.error("Email register error:", err);
    const msg = mapFirebaseError(err);
    syncStatus = "error";
    syncErrorMsg = msg;
    updateSyncUI();
    showToast(msg, { type: "error", duration: 6000 });
  }
}

export async function resetPasswordEmail() {
  const email = (document.getElementById("auth-email")?.value || "").trim();
  if (!email) {
    showToast("Сначала введите свой email в поле выше.", { type: "warn" });
    return;
  }
  try {
    await ensureFirebaseSdk();
    await fbAuthSdk.sendPasswordResetEmail(fbAuth, email);
    showToast("📧 Письмо для сброса пароля отправлено на " + email, { type: "success", duration: 6000 });
  } catch (err) {
    showToast(mapFirebaseError(err), { type: "error", duration: 6000 });
  }
}

export async function signOutAccount() {
  try {
    flushPendingCloudPush();
    if (cloudPushTimer) { clearTimeout(cloudPushTimer); cloudPushTimer = null; }
    if (fbUnsub) { fbUnsub(); fbUnsub = null; }
    fbDocRef = null;
    localStorage.removeItem(AUTH_MODE_KEY);
    if (fbAuth && fbAuthSdk) await fbAuthSdk.signOut(fbAuth);
    authUser = null;
    syncMode = "local";
    syncStatus = "local";
    pendingCloudSync = false;
    pendingRemotePayload = null;
    needsAnotherPush = false;
    syncErrorMsg = "";
    lastCloudPayload = "";
    updateSyncUI();
    closeModal();
    showToast("Вы вышли из аккаунта. Данные остались локально.", { type: "info" });
  } catch (err) {
    showToast(mapFirebaseError(err), { type: "error" });
  }
}

export async function migrateLegacyCodeToAccount(e) {
  e.preventDefault();
  if (!authUser || authUser.isAnonymous) {
    showToast("Сначала войдите в свой аккаунт.", { type: "warn" });
    return;
  }
  const code = (document.getElementById("migrate-legacy-input")?.value || "").trim();
  if (!code) return;
  try {
    await ensureFirebaseSdk();
    const safeId = toSafeSyncId(code);
    const legacyRef = fbFirestoreSdk.doc(fbDb, "lifeos_profiles", safeId);
    const snap = await fbFirestoreSdk.getDoc(legacyRef);
    if (!snap.exists() || !snap.data()?.payload) {
      showToast("По этому коду в облаке ничего не найдено.", { type: "warn" });
      return;
    }
    const remoteState = stripDemoData(JSON.parse(snap.data().payload));
    const merged = mergeStates(stripDemoData(store.state), remoteState);
    merged.isDemo = false;
    merged.updatedAt = Date.now();
    store.state = merged;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    onRemoteRenderHook();
    await pushToCloud();
    if (syncStatus === "error") {
      showToast("Данные объединены локально, но облако вернуло ошибку: " + (syncErrorMsg || "проверьте сеть"), { type: "error", duration: 7000 });
      openSyncModal();
      return;
    }
    localStorage.removeItem(SYNC_CODE_KEY);
    showToast("✅ Данные со старого кода перенесены в аккаунт!", { type: "success", duration: 6000 });
    openSyncModal();
  } catch (err) {
    console.error("Migration error:", err);
    showToast(mapFirebaseError(err), { type: "error", duration: 6500 });
  }
}

export function applySyncCode(e) {
  e.preventDefault();
  const code = (document.getElementById("sync-code-input")?.value || "").trim();
  if (!code) return;
  if (isWeakSyncCode(code)) {
    showToast("Этот код слишком простой. Используйте минимум 8 символов или нажмите «🎲 Сгенерировать».", { type: "warn", duration: 6000 });
    return;
  }
  localStorage.setItem(SYNC_CODE_KEY, code);
  localStorage.removeItem(AUTH_MODE_KEY);
  authUser = null;
  closeModal();
  initLegacyCodeSync(code);
}

export function disconnectSync() {
  localStorage.removeItem(SYNC_CODE_KEY);
  if (cloudPushTimer) { clearTimeout(cloudPushTimer); cloudPushTimer = null; }
  if (fbUnsub) { fbUnsub(); fbUnsub = null; }
  fbDocRef = null;
  pendingCloudSync = false;
  pendingRemotePayload = null;
  needsAnotherPush = false;
  syncErrorMsg = "";
  lastCloudPayload = "";
  syncMode = "local";
  syncStatus = "local";
  updateSyncUI();
  closeModal();
  showToast("Синхронизация по коду отключена.", { type: "info" });
}

export function syncNow() {
  if (syncMode === "auth" && authUser) {
    connectAuthUser(authUser);
  } else {
    initSync();
  }
}

export { generateStrongSyncCode };

if (typeof window !== "undefined") {
  window.addEventListener("offline", () => updateSyncUI());
  window.addEventListener("online", () => {
    updateSyncUI();
    if (isFirebaseConfigured() && (localStorage.getItem(AUTH_MODE_KEY) === "1" || (localStorage.getItem(SYNC_CODE_KEY) || "").trim())) {
      if (syncStatus !== "online" || pendingCloudSync) initSync();
    }
  });
  window.addEventListener("pagehide", flushPendingCloudPush);
}
