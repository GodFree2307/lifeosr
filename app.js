import { FIREBASE_CONFIG } from "./config.js";

// =========================================================================
// 2. ОФЛАЙН-РЕЖИМ (SERVICE WORKER)
// =========================================================================
if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(err => console.warn("SW register skipped:", err));
  });
}

// =========================================================================
// 3. СОСТОЯНИЕ И ДЕФОЛТНЫЕ ДАННЫЕ
// =========================================================================
const STORAGE_KEY = "lifeos_data_v1";
const SYNC_CODE_KEY = "lifeos_sync_code";
const THEME_KEY = "lifeos_theme";
const PRIVACY_KEY = "lifeos_privacy";
const ACCENT_KEY = "lifeos_accent";

const ACCENT_PRESETS = {
  indigo:  { name: "Индиго",     dark: "#6366f1", light: "#4f46e5", softDark: "rgba(99, 102, 241, 0.16)",  softLight: "rgba(79, 70, 229, 0.12)" },
  crimson: { name: "Бордовый",   dark: "#e11d48", light: "#be123c", softDark: "rgba(225, 29, 72, 0.16)",   softLight: "rgba(190, 18, 60, 0.12)" },
  emerald: { name: "Изумрудный", dark: "#059669", light: "#047857", softDark: "rgba(5, 150, 105, 0.16)",   softLight: "rgba(4, 120, 87, 0.12)" },
  cyan:    { name: "Циан",       dark: "#0891b2", light: "#0e7490", softDark: "rgba(8, 145, 178, 0.16)",   softLight: "rgba(14, 116, 144, 0.12)" },
  amber:   { name: "Янтарный",   dark: "#d97706", light: "#b45309", softDark: "rgba(217, 119, 6, 0.16)",   softLight: "rgba(180, 83, 9, 0.12)" },
  violet:  { name: "Фиолетовый", dark: "#8b5cf6", light: "#6d28d9", softDark: "rgba(139, 92, 246, 0.16)",  softLight: "rgba(109, 40, 217, 0.12)" }
};
const DEFAULT_CATEGORIES = ["Продукты", "Транспорт", "Кафе", "Связь", "Здоровье", "Развлечения", "Дом", "Зарплата"];

const CURRENCIES = {
  RUB: { symbol: "₽", name: "Российский рубль" },
  KZT: { symbol: "₸", name: "Казахстанский тенге" },
  USD: { symbol: "$", name: "Доллар США" },
  EUR: { symbol: "€", name: "Евро" }
};

const SLEEP_TAGS = ["Смена", "Кофе", "Поздно лёг", "Стресс", "Тренировка", "Просыпался", "Отличный сон"];
const DAY_RATINGS = [
  { v: 1, emoji: "😫", label: "1" },
  { v: 2, emoji: "😕", label: "2" },
  { v: 3, emoji: "😐", label: "3" },
  { v: 4, emoji: "🙂", label: "4" },
  { v: 5, emoji: "🔥", label: "5" }
];
const CAT_COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#06b6d4", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316", "#64748b"];

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const offsetISO = (days, fromIso = null) => {
  const d = fromIso ? new Date(fromIso + "T00:00:00") : new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
function isoToUtcDay(iso) {
  const [y, m, d] = (iso || todayISO()).split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
function diffDaysISO(targetIso, baseIso = todayISO()) {
  return isoToUtcDay(targetIso) - isoToUtcDay(baseIso);
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function createEmptyState(prevSettings = null) {
  const now = Date.now();
  return {
    isDemo: false,
    updatedAt: now,
    settingsUpdatedAt: now,
    deletedIds: {},
    settings: prevSettings || {
      baseCurrency: "RUB",
      defaultAccountId: "",
      ratesUpdatedAt: null,
      ratesToRUB: { RUB: 1, KZT: 0.19, USD: 92, EUR: 100 }
    },
    budgets: [],
    quickExpenses: [],
    tasks: [],
    accounts: [],
    transactions: [],
    goals: [],
    recurring: [],
    debts: [],
    habits: [],
    dailyCheckins: {},
    workouts: [],
    workoutTemplates: [],
    bodyMetrics: [],
    sleepLogs: []
  };
}

function createDefaultState() {
  const t = todayISO();
  const now = Date.now();
  return {
    isDemo: true,
    updatedAt: now,
    settingsUpdatedAt: now,
    deletedIds: {},
    settings: {
      baseCurrency: "RUB",
      defaultAccountId: "acc1",
      ratesUpdatedAt: null,
      ratesToRUB: { RUB: 1, KZT: 0.19, USD: 92, EUR: 100 }
    },
    budgets: [],
    quickExpenses: [],
    tasks: [],
    accounts: [
      { id: "acc1", name: "Основная карта", type: "account", currency: "RUB", balance: 45000, updatedAt: now, _demo: true },
      { id: "acc2", name: "Накопительный вклад", type: "deposit", currency: "RUB", balance: 150000, rate: 18, endDate: offsetISO(5), updatedAt: now, _demo: true }
    ],
    transactions: [
      { id: "tx1", date: offsetISO(-2), type: "income", accountId: "acc1", amount: 65000, currency: "RUB", accountAmount: 65000, category: "Зарплата", note: "Аванс", updatedAt: now, _demo: true },
      { id: "tx2", date: offsetISO(-1), type: "expense", accountId: "acc1", amount: 3400, currency: "RUB", accountAmount: 3400, category: "Продукты", note: "Супермаркет", updatedAt: now, _demo: true }
    ],
    goals: [
      { id: "g1", name: "Подушка безопасности", target: 300000, saved: 150000, currency: "RUB", deadline: offsetISO(180), updatedAt: now, _demo: true }
    ],
    recurring: [
      { id: "r1", name: "Интернет и связь", type: "expense", amount: 1200, currency: "RUB", accountId: "acc1", category: "Связь", dayOfMonth: 10, updatedAt: now, _demo: true }
    ],
    debts: [],
    habits: [
      { id: "h1", name: "Вода", emoji: "💧", type: "counter", target: 2000, step: 250, unit: "мл", scheduleType: "days", days: [1,2,3,4,5,6,0], logs: { [t]: 750 }, logUpdatedAt: { [t]: now }, updatedAt: now, _demo: true },
      { id: "h2", name: "Учёба", emoji: "📘", type: "boolean", scheduleType: "cycle", cycleOn: 2, cycleOff: 2, cycleStart: offsetISO(-2), logs: {}, logUpdatedAt: {}, updatedAt: now, _demo: true }
    ],
    dailyCheckins: {},
    workouts: [
      { id: "w1", date: offsetISO(-1), title: "Домашняя (резинки + корпус)", exercises: [
        { name: "Отжимания", sets: 3, reps: 15, load: "Свой вес" },
        { name: "Приседания", sets: 3, reps: 20, load: "Резинка" }
      ], updatedAt: now, _demo: true }
    ],
    workoutTemplates: [
      { id: "wt1", title: "Домашняя: корпус + резинки", exercises: [
        { name: "Отжимания", sets: 3, reps: 20, load: "Свой вес" },
        { name: "Приседания", sets: 3, reps: 20, load: "Резинка" },
        { name: "Тяга резинки к поясу", sets: 3, reps: 15, load: "Резинка" }
      ], updatedAt: now, _demo: true }
    ],
    bodyMetrics: [
      { id: "bm1", date: offsetISO(-14), weight: 80.5, fat: 16.5, muscle: 42.0, updatedAt: now, _demo: true },
      { id: "bm2", date: t, weight: 80.0, fat: 16.0, muscle: 42.3, updatedAt: now, _demo: true }
    ],
    sleepLogs: [
      { id: "s1", date: offsetISO(-3), bedtime: "23:40", waketime: "07:10", quality: 4, tags: [], updatedAt: now, _demo: true },
      { id: "s2", date: offsetISO(-2), bedtime: "00:30", waketime: "08:00", quality: 3, tags: ["Поздно лёг"], updatedAt: now, _demo: true },
      { id: "s3", date: offsetISO(-1), bedtime: "23:15", waketime: "06:45", quality: 5, tags: ["Отличный сон"], updatedAt: now, _demo: true }
    ]
  };
}

const DATA_COLLECTIONS = [
  "accounts", "transactions", "goals", "recurring", "debts", "budgets",
  "quickExpenses", "tasks", "habits", "workouts", "workoutTemplates",
  "bodyMetrics", "sleepLogs"
];

function stripDemoData(raw) {
  const s = normalizeState(JSON.parse(JSON.stringify(raw)));
  s.isDemo = false;
  DATA_COLLECTIONS.forEach(k => {
    s[k] = (s[k] || []).filter(item => !item._demo);
  });
  return s;
}

function hasRealUserData(s) {
  if (!s || typeof s !== "object") return false;
  for (const k of DATA_COLLECTIONS) {
    if (Array.isArray(s[k]) && s[k].some(item => item && !item._demo)) return true;
  }
  return Object.values(s.dailyCheckins || {}).some(c => c && (Number(c.rating) > 0 || (c.note && c.note.trim())));
}

function hasDemoItems(s) {
  if (!s || typeof s !== "object") return false;
  return DATA_COLLECTIONS.some(k => Array.isArray(s[k]) && s[k].some(item => item && Boolean(item._demo)));
}

function normalizeState(s) {
  if (!s || typeof s !== "object") return createDefaultState();
  const fallbackTs = s.updatedAt || Date.now();
  if (!s.deletedIds || typeof s.deletedIds !== "object") s.deletedIds = {};
  if (!s.settingsUpdatedAt) s.settingsUpdatedAt = fallbackTs;
  if (!s.dailyCheckins || typeof s.dailyCheckins !== "object") s.dailyCheckins = {};
  DATA_COLLECTIONS.forEach(k => {
    if (!Array.isArray(s[k])) s[k] = [];
    s[k].forEach(item => {
      if (!item.updatedAt) item.updatedAt = fallbackTs;
      if (k === "habits") {
        if (!item.logs || typeof item.logs !== "object") item.logs = {};
        if (!item.logUpdatedAt || typeof item.logUpdatedAt !== "object") item.logUpdatedAt = {};
      }
    });
  });
  return s;
}

// =========================================================================
// 4. УМНОЕ СЛИЯНИЕ ДАННЫХ (SMART MERGE — ЗАЩИТА ОТ ПЕРЕЗАПИСИ)
// =========================================================================
function mergeHabit(localH, remoteH) {
  const base = (remoteH.updatedAt || 0) > (localH.updatedAt || 0) ? { ...remoteH } : { ...localH };
  const mergedLogs = {};
  const mergedLogTs = {};
  const allDates = new Set([...Object.keys(localH.logs || {}), ...Object.keys(remoteH.logs || {})]);
  allDates.forEach(d => {
    const lTs = (localH.logUpdatedAt && localH.logUpdatedAt[d]) || localH.updatedAt || 0;
    const rTs = (remoteH.logUpdatedAt && remoteH.logUpdatedAt[d]) || remoteH.updatedAt || 0;
    const inL = localH.logs && d in localH.logs;
    const inR = remoteH.logs && d in remoteH.logs;
    if (inL && !inR) {
      mergedLogs[d] = localH.logs[d];
      mergedLogTs[d] = lTs;
    } else if (!inL && inR) {
      mergedLogs[d] = remoteH.logs[d];
      mergedLogTs[d] = rTs;
    } else if (rTs >= lTs) {
      mergedLogs[d] = remoteH.logs[d];
      mergedLogTs[d] = rTs;
    } else {
      mergedLogs[d] = localH.logs[d];
      mergedLogTs[d] = lTs;
    }
  });
  base.logs = mergedLogs;
  base.logUpdatedAt = mergedLogTs;
  base.updatedAt = Math.max(localH.updatedAt || 0, remoteH.updatedAt || 0);
  return base;
}

function mergeArrayById(localArr, remoteArr, deletedIds, customMerge = null) {
  const map = new Map();
  (localArr || []).forEach(item => map.set(item.id, item));
  (remoteArr || []).forEach(rItem => {
    const lItem = map.get(rItem.id);
    if (!lItem) {
      map.set(rItem.id, rItem);
    } else if (customMerge) {
      map.set(rItem.id, customMerge(lItem, rItem));
    } else {
      map.set(rItem.id, (rItem.updatedAt || 0) >= (lItem.updatedAt || 0) ? rItem : lItem);
    }
  });
  const result = [];
  map.forEach((item, id) => {
    const delTs = deletedIds[id] || 0;
    if (delTs && delTs >= (item.updatedAt || 0)) return;
    result.push(item);
  });
  return result;
}

function roundMoney(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

function txEffectOnAccount(tx, accId, accCurrency, rates) {
  let effect = 0;
  if (tx.accountId === accId) {
    if (tx.type === "income") effect += Number(tx.accountAmount) || 0;
    else if (tx.type === "expense") effect -= Number(tx.accountAmount) || 0;
    else if (tx.type === "transfer" && tx.toAccountId !== accId) effect -= Number(tx.accountAmount) || 0;
  }
  if (tx.type === "transfer" && tx.toAccountId === accId && tx.accountId !== accId) {
    const toAmt = tx.toAccountAmount !== undefined && tx.toAccountAmount !== null && tx.toAccountAmount !== 0
      ? Number(tx.toAccountAmount)
      : (Number(tx.amount || 0) * ((rates && rates[tx.currency]) || 1) / ((rates && rates[accCurrency]) || 1));
    effect += toAmt;
  }
  return effect;
}

function mergeAccountsWithTransactions(localAccs, remoteAccs, localTxs, remoteTxs, mergedTxs, deletedIds, rates) {
  const localMap = new Map();
  const remoteMap = new Map();
  (localAccs || []).forEach(a => localMap.set(a.id, a));
  (remoteAccs || []).forEach(a => remoteMap.set(a.id, a));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);
  const result = [];

  allIds.forEach(id => {
    const lAcc = localMap.get(id);
    const rAcc = remoteMap.get(id);
    const maxTs = Math.max(lAcc?.updatedAt || 0, rAcc?.updatedAt || 0);
    const delTs = deletedIds[id] || 0;
    if (delTs && delTs >= maxTs) return;

    let winAcc, winSide, merged;
    if (!lAcc) {
      winAcc = rAcc;
      winSide = "remote";
      merged = { ...rAcc };
    } else if (!rAcc) {
      winAcc = lAcc;
      winSide = "local";
      merged = { ...lAcc };
    } else {
      const lBalTs = lAcc.balanceEditedAt || 0;
      const rBalTs = rAcc.balanceEditedAt || 0;
      const metaBase = (rAcc.updatedAt || 0) >= (lAcc.updatedAt || 0) ? rAcc : lAcc;
      if (lBalTs !== rBalTs) {
        if (rBalTs > lBalTs) {
          winAcc = rAcc;
          winSide = "remote";
        } else {
          winAcc = lAcc;
          winSide = "local";
        }
        merged = { ...metaBase, balance: winAcc.balance, balanceEditedAt: winAcc.balanceEditedAt || 0 };
      } else {
        if ((rAcc.updatedAt || 0) >= (lAcc.updatedAt || 0)) {
          winAcc = rAcc;
          winSide = "remote";
        } else {
          winAcc = lAcc;
          winSide = "local";
        }
        merged = { ...winAcc };
      }
    }

    const winSourceTxs = winSide === "remote" ? (remoteTxs || []) : (localTxs || []);
    const winTxNet = winSourceTxs.reduce((sum, tx) => sum + txEffectOnAccount(tx, id, winAcc.currency, rates), 0);
    const mergedTxNet = (mergedTxs || []).reduce((sum, tx) => sum + txEffectOnAccount(tx, id, winAcc.currency, rates), 0);
    const delta = mergedTxNet - winTxNet;
    const baseBal = Number(winAcc.balance || 0);
    merged.balance = Math.abs(delta) > 1e-9 ? roundMoney(baseBal + delta) : roundMoney(baseBal);
    merged.updatedAt = maxTs;
    result.push(merged);
  });

  return result;
}

function mergeStates(localRaw, remoteRaw) {
  const local = normalizeState(JSON.parse(JSON.stringify(localRaw)));
  const remote = normalizeState(JSON.parse(JSON.stringify(remoteRaw)));

  const deletedIds = { ...local.deletedIds };
  Object.entries(remote.deletedIds || {}).forEach(([id, ts]) => {
    deletedIds[id] = Math.max(deletedIds[id] || 0, ts || 0);
  });

  // Clean old tombstones (> 90 days)
  const cutoff = Date.now() - 90 * 86400000;
  Object.keys(deletedIds).forEach(id => { if (deletedIds[id] < cutoff) delete deletedIds[id]; });

  const dailyCheckins = { ...local.dailyCheckins };
  Object.entries(remote.dailyCheckins || {}).forEach(([date, rEntry]) => {
    const lEntry = dailyCheckins[date];
    if (!lEntry || (rEntry.updatedAt || 0) >= (lEntry.updatedAt || 0)) {
      dailyCheckins[date] = rEntry;
    }
  });

  const useRemoteSettings = (remote.settingsUpdatedAt || 0) >= (local.settingsUpdatedAt || 0);
  const mergedSettings = useRemoteSettings ? remote.settings : local.settings;
  const mergedTransactions = mergeArrayById(local.transactions, remote.transactions, deletedIds);
  const mergedAccounts = mergeAccountsWithTransactions(
    local.accounts,
    remote.accounts,
    local.transactions,
    remote.transactions,
    mergedTransactions,
    deletedIds,
    (mergedSettings && mergedSettings.ratesToRUB) || {}
  );

  return {
    isDemo: false,
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
    settingsUpdatedAt: Math.max(local.settingsUpdatedAt || 0, remote.settingsUpdatedAt || 0),
    deletedIds,
    settings: mergedSettings,
    accounts: mergedAccounts,
    transactions: mergedTransactions,
    goals: mergeArrayById(local.goals, remote.goals, deletedIds),
    recurring: mergeArrayById(local.recurring, remote.recurring, deletedIds),
    debts: mergeArrayById(local.debts, remote.debts, deletedIds),
    budgets: mergeArrayById(local.budgets, remote.budgets, deletedIds),
    quickExpenses: mergeArrayById(local.quickExpenses, remote.quickExpenses, deletedIds),
    tasks: mergeArrayById(local.tasks, remote.tasks, deletedIds),
    habits: mergeArrayById(local.habits, remote.habits, deletedIds, mergeHabit),
    dailyCheckins,
    workouts: mergeArrayById(local.workouts, remote.workouts, deletedIds),
    workoutTemplates: mergeArrayById(local.workoutTemplates, remote.workoutTemplates, deletedIds),
    bodyMetrics: mergeArrayById(local.bodyMetrics, remote.bodyMetrics, deletedIds),
    sleepLogs: mergeArrayById(local.sleepLogs, remote.sleepLogs, deletedIds)
  };
}

function markDeleted(id) {
  if (!state.deletedIds) state.deletedIds = {};
  state.deletedIds[id] = Date.now();
}

let state = loadLocalState();
let currentPage = "dashboard";
let financeTab = "overview";
let habitDate = todayISO();
let habitChartDays = 14;
let heatmapMode = "habits"; // habits | rating
let privacyMode = localStorage.getItem(PRIVACY_KEY) === "1";
let selectedExercise = "";
let sleepMonth = todayISO().slice(0, 7);
let analyticsMonth = todayISO().slice(0, 7);
let insightsMonth = todayISO().slice(0, 7);
let insightsScope = "all"; // all | month
let pendingCloudSync = false;
let showArchivedAccounts = false;

// History filters
let historyFilter = { month: "all", type: "all", accountId: "all", category: "all", dateFrom: "", dateTo: "", query: "" };

// Firebase runtime handles
let fbDb = null;
let fbUnsub = null;
let fbDocRef = null;
let isApplyingRemote = false;
let syncStatus = "local"; // local | connecting | online | error
let syncErrorMsg = "";
let lastCloudPayload = "";
let cloudPushTimer = null;
let isPushingCloud = false;
let needsAnotherPush = false;
let pendingRemotePayload = null;

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.settings && Array.isArray(parsed.accounts)) return normalizeState(parsed);
    }
  } catch (e) { console.warn("Local load error:", e); }
  return createDefaultState();
}

function saveState(pushCloud = true) {
  if (state.isDemo && !isApplyingRemote && hasRealUserData(state)) {
    state.isDemo = false;
  }
  state.updatedAt = Date.now();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  if (pushCloud && !isApplyingRemote && (!state.isDemo || hasRealUserData(state))) {
    if (fbDocRef && navigator.onLine) {
      scheduleCloudPush();
    } else if (isFirebaseConfigured() && (localStorage.getItem(SYNC_CODE_KEY) || "").trim()) {
      pendingCloudSync = true;
      updateSyncUI();
    }
  }
  render();
}

// =========================================================================
// 5. FIREBASE CLOUD SYNC (WITH SMART MERGE)
// =========================================================================
const WEAK_SYNC_CODES = new Set([
  "lifeos-2026", "lifeos", "test", "test1234", "admin", "admin123",
  "12345678", "123456789", "password", "qwerty12", "qwerty123"
]);

function isWeakSyncCode(code) {
  const c = (code || "").trim().toLowerCase();
  return c.length < 8 || WEAK_SYNC_CODES.has(c) || /^(.)\1+$/.test(c);
}

function sha256Hex(str) {
  const bytes = new TextEncoder().encode(String(str));
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ];
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const rotr = (n, x) => (x >>> n) | (x << (32 - n));
  const W = new Uint32Array(64);
  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) W[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map(x => x.toString(16).padStart(8, "0")).join("");
}

function toSafeSyncId(syncCode) {
  const trimmed = (syncCode || "").trim();
  if (/^[a-zA-Z0-9_-]+$/.test(trimmed)) return trimmed.toLowerCase().slice(0, 64);
  return "u_" + sha256Hex(trimmed.toLowerCase()).slice(0, 48);
}

function generateStrongSyncCode() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const arr = new Uint8Array(20);
  crypto.getRandomValues(arr);
  const chars = Array.from(arr, b => alphabet[b % alphabet.length]);
  return [0, 5, 10, 15].map(i => chars.slice(i, i + 5).join("")).join("-");
}

function isFirebaseConfigured() {
  return FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.startsWith("YOUR_") && FIREBASE_CONFIG.projectId && !FIREBASE_CONFIG.projectId.startsWith("YOUR_");
}

function updateSyncUI() {
  const dots = [document.getElementById("desktop-sync-dot"), document.getElementById("mobile-sync-dot")];
  const dLabel = document.getElementById("desktop-sync-label");
  const mLabel = document.getElementById("mobile-sync-label");
  const code = localStorage.getItem(SYNC_CODE_KEY) || "";
  const isOffline = !navigator.onLine;

  dots.forEach(d => {
    if (!d) return;
    if (isOffline) d.className = "sync-dot offline";
    else if (syncStatus === "online" && pendingCloudSync) d.className = "sync-dot";
    else d.className = "sync-dot" + (syncStatus === "online" ? " online" : syncStatus === "error" ? " error" : "");
  });

  if (isOffline) {
    if (dLabel) dLabel.textContent = pendingCloudSync ? "Оффлайн (есть правки)" : "Оффлайн режим";
    if (mLabel) mLabel.textContent = "Оффлайн";
  } else if (syncStatus === "online" && pendingCloudSync) {
    if (dLabel) dLabel.textContent = "Сохранение...";
    if (mLabel) mLabel.textContent = "...";
  } else if (syncStatus === "online") {
    if (dLabel) dLabel.textContent = `Облако: ${code}`;
    if (mLabel) mLabel.textContent = "Облако";
  } else if (syncStatus === "connecting") {
    if (dLabel) dLabel.textContent = "Подключение...";
    if (mLabel) mLabel.textContent = "...";
  } else if (syncStatus === "error") {
    if (dLabel) dLabel.textContent = "Ошибка облака";
    if (mLabel) mLabel.textContent = "Ошибка";
  } else {
    if (dLabel) dLabel.textContent = isFirebaseConfigured() ? "Задать код синхр." : "Локальный режим";
    if (mLabel) mLabel.textContent = "Локально";
  }
}

window.addEventListener("offline", () => updateSyncUI());
window.addEventListener("online", () => {
  updateSyncUI();
  if (fbDocRef && pendingCloudSync && (!state.isDemo || hasRealUserData(state))) {
    initFirebaseSync();
  } else if (isFirebaseConfigured() && (localStorage.getItem(SYNC_CODE_KEY) || "").trim() && syncStatus !== "online") {
    initFirebaseSync();
  }
});

function flushPendingCloudPush() {
  if (cloudPushTimer && fbDocRef && navigator.onLine) {
    clearTimeout(cloudPushTimer);
    cloudPushTimer = null;
    pushToCloud();
  }
}
window.addEventListener("pagehide", flushPendingCloudPush);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flushPendingCloudPush();
});

async function applyRemotePayload(payloadStr) {
  if (!payloadStr || payloadStr === lastCloudPayload) return;
  const remoteState = stripDemoData(JSON.parse(payloadStr));
  const pureDemo = state.isDemo && !hasRealUserData(state);
  const merged = pureDemo ? remoteState : mergeStates(stripDemoData(state), remoteState);
  merged.isDemo = false;
  const mergedStr = JSON.stringify(merged);
  isApplyingRemote = true;
  state = merged;
  localStorage.setItem(STORAGE_KEY, mergedStr);
  isApplyingRemote = false;
  render();
  if (mergedStr !== payloadStr) {
    lastCloudPayload = mergedStr;
    await firebaseSdk.setDoc(fbDocRef, { payload: mergedStr, updatedAt: Date.now() });
  } else {
    lastCloudPayload = payloadStr;
  }
}

let firebaseSdk = null;
async function initFirebaseSync() {
  if (!isFirebaseConfigured()) {
    syncStatus = "local";
    updateSyncUI();
    return;
  }
  const syncCode = (localStorage.getItem(SYNC_CODE_KEY) || "").trim();
  if (!syncCode) {
    syncStatus = "local";
    updateSyncUI();
    return;
  }
  syncStatus = "connecting";
  updateSyncUI();
  try {
    if (!firebaseSdk) {
      const [{ initializeApp }, { getAuth, signInAnonymously }, firestore] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js")
      ]);
      const app = initializeApp(FIREBASE_CONFIG);
      const auth = getAuth(app);
      await signInAnonymously(auth);
      fbDb = firestore.getFirestore(app);
      firebaseSdk = firestore;
    }
    if (fbUnsub) { fbUnsub(); fbUnsub = null; }
    const safeId = toSafeSyncId(syncCode);
    fbDocRef = firebaseSdk.doc(fbDb, "lifeos_profiles", safeId);

    if (!navigator.onLine) {
      syncStatus = "local";
      updateSyncUI();
      return;
    }

    const snap = await firebaseSdk.getDoc(fbDocRef);
    if (!snap.exists()) {
      // НИКОГДА не отправляем демо-данные в новую облачную БД
      const clean = stripDemoData(state);
      isApplyingRemote = true;
      state = clean;
      lastCloudPayload = JSON.stringify(clean);
      localStorage.setItem(STORAGE_KEY, lastCloudPayload);
      isApplyingRemote = false;
      await firebaseSdk.setDoc(fbDocRef, { payload: lastCloudPayload, updatedAt: clean.updatedAt || Date.now() });
      render();
    } else {
      const remote = snap.data();
      if (remote && remote.payload) {
        const remoteState = stripDemoData(JSON.parse(remote.payload));
        // Если локально были только демо-данные — полностью заменяем их данными из облака без слияния
        const pureDemo = state.isDemo && !hasRealUserData(state);
        const finalState = pureDemo ? remoteState : mergeStates(stripDemoData(state), remoteState);
        finalState.isDemo = false;
        const finalStr = JSON.stringify(finalState);
        isApplyingRemote = true;
        state = finalState;
        localStorage.setItem(STORAGE_KEY, finalStr);
        isApplyingRemote = false;
        render();
        if (finalStr !== remote.payload) {
          lastCloudPayload = finalStr;
          await firebaseSdk.setDoc(fbDocRef, { payload: finalStr, updatedAt: Date.now() });
        } else {
          lastCloudPayload = remote.payload;
        }
      }
    }

    fbUnsub = firebaseSdk.onSnapshot(fbDocRef, async (docSnap) => {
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
        syncErrorMsg = err.message || "Ошибка слияния данных";
        updateSyncUI();
      }
    }, (err) => {
      syncStatus = "error";
      syncErrorMsg = err.message;
      updateSyncUI();
    });

    pendingCloudSync = false;
    syncStatus = "online";
    syncErrorMsg = "";
    updateSyncUI();
  } catch (err) {
    console.error("Firebase sync error:", err);
    syncStatus = "error";
    syncErrorMsg = err.message || "Не удалось подключиться к Firebase";
    updateSyncUI();
  }
}

function scheduleCloudPush(delayMs = 800) {
  pendingCloudSync = true;
  updateSyncUI();
  if (cloudPushTimer) clearTimeout(cloudPushTimer);
  cloudPushTimer = setTimeout(() => {
    cloudPushTimer = null;
    pushToCloud();
  }, delayMs);
}

async function pushToCloud() {
  if (cloudPushTimer) {
    clearTimeout(cloudPushTimer);
    cloudPushTimer = null;
  }
  if (!fbDocRef || !firebaseSdk) return;
  if (!navigator.onLine) {
    pendingCloudSync = true;
    updateSyncUI();
    return;
  }
  if (isPushingCloud) {
    needsAnotherPush = true;
    return;
  }
  const clean = stripDemoData(state);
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
    await firebaseSdk.setDoc(fbDocRef, { payload, updatedAt: clean.updatedAt });
    pendingCloudSync = false;
    syncStatus = "online";
    syncErrorMsg = "";
    updateSyncUI();
  } catch (err) {
    console.error("Cloud push error:", err);
    lastCloudPayload = prevPayload;
    pendingCloudSync = true;
    syncStatus = "error";
    syncErrorMsg = err.message || "Ошибка отправки данных в облако";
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
        syncErrorMsg = err.message || "Ошибка слияния данных";
        updateSyncUI();
      }
    }
    if (needsAnotherPush) {
      needsAnotherPush = false;
      pushToCloud();
    }
  }
}

// =========================================================================
// 6. УТИЛИТЫ (ВАЛЮТЫ, УВЕДОМЛЕНИЯ, ПРИВЫЧКИ, СОН)
// =========================================================================
function convertAmount(amount, fromCur, toCur) {
  const rates = state.settings.ratesToRUB;
  const inRub = Number(amount) * (rates[fromCur] || 1);
  return inRub / (rates[toCur] || 1);
}

function fmtMoney(val, cur = state.settings.baseCurrency) {
  if (privacyMode) return "•••••";
  const sym = (CURRENCIES[cur] && CURRENCIES[cur].symbol) || cur;
  return `${Number(val || 0).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ${sym}`;
}

function daysUntilDayOfMonth(dayOfMonth) {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth(), todayD = now.getDate();
  const todayUtc = Date.UTC(y, m, todayD);
  const lastDayThisMonth = new Date(y, m + 1, 0).getDate();
  let targetUtc = Date.UTC(y, m, Math.min(dayOfMonth, lastDayThisMonth));
  if (targetUtc < todayUtc) {
    const lastDayNextMonth = new Date(y, m + 2, 0).getDate();
    targetUtc = Date.UTC(y, m + 1, Math.min(dayOfMonth, lastDayNextMonth));
  }
  return Math.round((targetUtc - todayUtc) / 86400000);
}

function isRecurringPaidThisMonth(r) {
  const curMonth = todayISO().slice(0, 7);
  if (r.lastPaidMonth === curMonth) return true;
  return state.transactions.some(tx =>
    tx.date.startsWith(curMonth) &&
    (tx.recurringId === r.id || (!tx.recurringId && tx.type === r.type && (tx.note || "").toLowerCase() === (r.name || "").toLowerCase()))
  );
}

function isDebtPaidThisMonth(d) {
  const curMonth = todayISO().slice(0, 7);
  return state.transactions.some(tx =>
    tx.date.startsWith(curMonth) &&
    tx.type === "expense" &&
    (tx.debtId === d.id || (!tx.debtId && tx.category === "Погашение долга" && (tx.note || "").toLowerCase() === (d.creditor || "").toLowerCase()))
  );
}

function getUpcomingAlerts() {
  const alerts = [];

  // 1. Вклады (<= 7 дней)
  getActiveAccounts().filter(a => a.type === "deposit" && a.endDate).forEach(a => {
    const diff = diffDaysISO(a.endDate);
    if (diff <= 7) {
      alerts.push({
        kind: "deposit",
        urgent: diff <= 1,
        title: `⏰ Вклад «${a.name}»`,
        text: diff < 0 ? `срок истёк (${a.endDate})` : diff === 0 ? "заканчивается сегодня!" : `осталось ${diff} дн. (до ${a.endDate})`,
        amount: fmtMoney(a.balance, a.currency)
      });
    }
  });

  // 2. Регулярные платежи (сегодня или завтра — за 1 день!)
  (state.recurring || []).forEach(r => {
    if (!r.dayOfMonth || isRecurringPaidThisMonth(r)) return;
    const diff = daysUntilDayOfMonth(Number(r.dayOfMonth));
    if (diff <= 1) {
      alerts.push({
        kind: "recurring",
        id: r.id,
        urgent: diff === 0,
        title: `🔁 Обязательный платёж «${r.name}»`,
        text: diff === 0 ? "сегодня день списания!" : "завтра день списания",
        amount: `${r.type === "income" ? "+" : "−"}${fmtMoney(r.amount, r.currency)}`
      });
    }
  });

  // 3. Долги (ежемесячный день платежа за 1 день, либо срок разового долга <= 1 день)
  (state.debts || []).forEach(d => {
    const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
    if (rem <= 0) return;
    if (d.type === "installment" && d.paymentDay) {
      if (isDebtPaidThisMonth(d)) return;
      const diff = daysUntilDayOfMonth(Number(d.paymentDay));
      if (diff <= 1) {
        alerts.push({
          kind: "debt",
          id: d.id,
          urgent: diff === 0,
          title: `🧾 Платёж по долгу «${d.creditor}»`,
          text: diff === 0 ? "сегодня день платежа!" : "завтра день платежа",
          amount: fmtMoney(d.monthlyPayment || rem, d.currency)
        });
      }
    } else if (d.dueDate) {
      const diff = diffDaysISO(d.dueDate);
      if (diff <= 1) {
        alerts.push({
          kind: "debt",
          id: d.id,
          urgent: diff <= 0,
          title: `🧾 Возврат долга «${d.creditor}»`,
          text: diff < 0 ? `просрочен (срок был ${d.dueDate})` : diff === 0 ? "срок возврата сегодня!" : "срок возврата завтра",
          amount: fmtMoney(rem, d.currency)
        });
      }
    }
  });

  return alerts;
}

function checkBrowserNotifications() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const alerts = getUpcomingAlerts();
  const key = "lifeos_notified_v3_" + todayISO();
  if (alerts.length && !localStorage.getItem(key)) {
    alerts.slice(0, 4).forEach(al => {
      new Notification("LifeOS — Напоминание", { body: `${al.title}: ${al.text} (${al.amount})` });
    });
    localStorage.setItem(key, "1");
  }
}

function isHabitScheduled(habit, isoDate) {
  if (habit.scheduleType === "cycle") {
    const on = Math.max(1, Number(habit.cycleOn) || 2);
    const off = Math.max(1, Number(habit.cycleOff) || 2);
    const total = on + off;
    const diff = diffDaysISO(isoDate, habit.cycleStart || todayISO());
    const mod = ((diff % total) + total) % total;
    return mod < on;
  }
  const d = new Date(isoDate + "T00:00:00");
  const days = habit.days || [0,1,2,3,4,5,6];
  return days.includes(d.getDay());
}

function isHabitDone(habit, isoDate) {
  const val = (habit.logs && habit.logs[isoDate]) || 0;
  if (habit.type === "counter") return val >= (habit.target || 1);
  return Boolean(val);
}

function getHabitStreak(habit) {
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const iso = offsetISO(-i);
    const scheduled = isHabitScheduled(habit, iso);
    const done = isHabitDone(habit, iso);
    if (done) streak++;
    else if (scheduled) {
      if (i === 0) continue;
      break;
    }
  }
  return streak;
}

function timeToSleepAxisMin(hhmm) {
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  return ((h * 60 + m) - 721 + 1440) % 1440;
}

function calcSleepDurationMin(bedtime, waketime) {
  const [bh, bm] = bedtime.split(":").map(Number);
  const [wh, wm] = waketime.split(":").map(Number);
  let diff = (wh * 60 + wm) - (bh * 60 + bm);
  if (diff <= 0) diff += 1440;
  return diff;
}

function fmtDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${h}ч ${String(m).padStart(2, "0")}м`;
}

function getActiveAccounts() {
  return (state.accounts || []).filter(a => !a.archived);
}

function getTotalsInBase() {
  const base = state.settings.baseCurrency;
  const assets = getActiveAccounts().reduce((s, a) => s + convertAmount(a.balance, a.currency, base), 0);
  const debts = (state.debts || []).reduce((s, d) => s + convertAmount(Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)), d.currency, base), 0);
  return { base, assets, debts, netWorth: assets - debts };
}

function getDefaultAccountId() {
  const active = getActiveAccounts();
  const defId = state.settings && state.settings.defaultAccountId;
  if (defId && active.some(a => a.id === defId)) return defId;
  return active.length ? active[0].id : "";
}

function getOrderedAccounts(includeArchived = false) {
  const defId = getDefaultAccountId();
  const list = includeArchived ? [...state.accounts] : getActiveAccounts();
  return list.sort((a, b) => (a.id === defId ? -1 : b.id === defId ? 1 : 0));
}

function getOrderedTransactions() {
  return state.transactions
    .map((tx, idx) => ({ tx, idx }))
    .sort((a, b) => {
      const ta = a.tx.createdAt || 0;
      const tb = b.tx.createdAt || 0;
      if (ta !== tb) return tb - ta;
      return b.idx - a.idx;
    })
    .map(x => x.tx);
}

function getFreeMoneyStats() {
  const base = state.settings.baseCurrency;
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const todayDay = now.getDate();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const daysLeft = Math.max(1, daysInMonth - todayDay + 1);
  const curMonth = todayISO().slice(0, 7);
  const monthEndISO = `${curMonth}-${String(daysInMonth).padStart(2, "0")}`;

  const liquidAssets = getActiveAccounts()
    .filter(a => a.type !== "deposit")
    .reduce((s, a) => s + convertAmount(a.balance, a.currency, base), 0);

  let remainingMandatory = 0;

  // Неоплаченные регулярные расходы в этом месяце (включая просроченные)
  (state.recurring || []).forEach(r => {
    if (r.type !== "expense" || isRecurringPaidThisMonth(r)) return;
    remainingMandatory += convertAmount(r.amount, r.currency, base);
  });

  // Неоплаченные платежи по долгам в этом месяце (включая просроченные)
  (state.debts || []).forEach(d => {
    const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
    if (rem <= 0) return;
    if (isDebtPaidThisMonth(d)) return;
    if (d.type === "installment" && d.paymentDay) {
      remainingMandatory += convertAmount(Math.min(rem, Number(d.monthlyPayment) || rem), d.currency, base);
    } else if (d.type === "lump" && d.dueDate && d.dueDate <= monthEndISO) {
      remainingMandatory += convertAmount(rem, d.currency, base);
    }
  });

  const freeTotal = liquidAssets - remainingMandatory;
  const freePerDay = freeTotal / daysLeft;
  return { base, liquidAssets, remainingMandatory, daysLeft, freeTotal, freePerDay };
}

// =========================================================================
// 7. РЕНДЕР СТРАНИЦ
// =========================================================================
function render() {
  const main = document.getElementById("app-main");
  if (currentPage === "dashboard") main.innerHTML = renderDashboard();
  else if (currentPage === "finance") main.innerHTML = renderFinance();
  else if (currentPage === "habits") main.innerHTML = renderHabits();
  else if (currentPage === "workouts") main.innerHTML = renderWorkouts();
  else if (currentPage === "sleep") main.innerHTML = renderSleep();
  else if (currentPage === "insights") main.innerHTML = renderInsights();
}

// --- DASHBOARD ---
function renderDashboard() {
  const { base, assets } = getTotalsInBase();

  const t = todayISO();
  const todayHabits = state.habits.filter(h => isHabitScheduled(h, t));
  const doneToday = todayHabits.filter(h => isHabitDone(h, t)).length;
  const alerts = getUpcomingAlerts();
  const lastSleep = [...state.sleepLogs].sort((a, b) => b.date.localeCompare(a.date))[0];
  const lastWorkout = [...state.workouts].sort((a, b) => b.date.localeCompare(a.date))[0];

  let banners = "";
  if (alerts.length) {
    const notifBtn = ("Notification" in window && Notification.permission !== "granted")
      ? `<button class="btn btn-sm btn-primary" onclick="requestNotifPermission()">🔔 Включить пуш-уведомления</button>` : "";
    banners = alerts.map((al, i) => {
      let actionBtn = "";
      if (al.kind === "recurring") actionBtn = `<button class="btn btn-xs btn-primary" onclick="runRecurring('${al.id}')">Провести</button>`;
      else if (al.kind === "debt") actionBtn = `<button class="btn btn-xs btn-green" onclick="openPayDebtModal('${al.id}')">Внести платёж</button>`;
      return `
        <div class="alert-banner ${al.urgent ? "urgent" : ""}">
          <div><strong>${esc(al.title)}</strong> — ${esc(al.text)} • <b>${al.amount}</b></div>
          <div style="display:flex;gap:8px;align-items:center;">${actionBtn}${i === 0 ? notifBtn : ""}</div>
        </div>
      `;
    }).join("");
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Обзор</h1>
        <div class="page-sub">Сегодня, ${new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" })}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" onclick="openTxModal()">+ Операция</button>
        <button class="btn" onclick="openSleepModal()">🌙 Сон</button>
        <button class="btn" onclick="openWorkoutModal()">🏋️ Тренировка</button>
      </div>
    </div>

    ${(state.isDemo || hasDemoItems(state)) ? `
      <div class="alert-banner" style="background:var(--accent-soft);border-color:var(--accent);">
        <div><b>🧪 Демо-примеры.</b> Показаны тестовые записи — они <b>не попадут</b> в облачную базу.${hasRealUserData(state) ? " Ваши собственные записи сохранятся." : ""}</div>
        <button class="btn btn-xs btn-primary" onclick="clearDemoNow()">${hasRealUserData(state) ? "Убрать демо-примеры" : "Начать с чистого листа"}</button>
      </div>
    ` : ""}

    ${banners}

    <div class="grid-4" style="margin-bottom:16px;">
      <div class="card">
        <div class="kpi-label">Деньги на счетах</div>
        <div class="kpi-value">${fmtMoney(assets, base)}</div>
        <div class="kpi-sub">Активных счетов и вкладов: ${getActiveAccounts().length}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Свободно на день</div>
        ${(() => {
          const fm = getFreeMoneyStats();
          return `
            <div class="kpi-value ${fm.freePerDay < 0 ? "text-red" : "text-green"}">${fmtMoney(fm.freePerDay, base)}</div>
            <div class="kpi-sub">Осталось ${fm.daysLeft} дн. • Всего: <b>${fmtMoney(fm.freeTotal, base)}</b></div>
          `;
        })()}
      </div>
      <div class="card">
        <div class="kpi-label">Привычки на сегодня</div>
        <div class="kpi-value">${doneToday} / ${todayHabits.length}</div>
        <div class="progress-bar" style="margin-top:8px;">
          <div class="progress-fill" style="width:${todayHabits.length ? Math.round(doneToday / todayHabits.length * 100) : 0}%;background:var(--green);"></div>
        </div>
      </div>
      <div class="card">
        <div class="kpi-label">Последний сон</div>
        <div class="kpi-value">${lastSleep ? fmtDuration(calcSleepDurationMin(lastSleep.bedtime, lastSleep.waketime)) : "—"}</div>
        <div class="kpi-sub">
          ${lastSleep ? `${lastSleep.bedtime} → ${lastSleep.waketime}${lastSleep.quality ? ` • ⭐ ${lastSleep.quality}/5` : ""}` : "Нет записей"}
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h2 class="card-title">✅ Задачи на сегодня</h2>
        ${(state.tasks || []).some(tk => tk.done) ? `<button class="btn btn-xs" onclick="clearDoneTasks()">Очистить выполненные</button>` : ""}
      </div>
      <div style="display:flex;gap:8px;margin-bottom:10px;">
        <input id="new-task-input" placeholder="Добавить задачу (например: купить продукты, позвонить...)" onkeydown="if(event.key==='Enter'){addTask();}" />
        <button class="btn btn-primary" onclick="addTask()">+</button>
      </div>
      ${(state.tasks || []).length ? [...state.tasks]
        .sort((a, b) => Number(a.done) - Number(b.done) || (b.updatedAt || 0) - (a.updatedAt || 0))
        .map(tk => `
          <div class="list-item" style="padding:8px 0;">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              <button class="habit-check ${tk.done ? "done" : ""}" style="width:26px;height:26px;border-radius:7px;font-size:13px;" onclick="toggleTask('${tk.id}')">✓</button>
              <span class="${tk.done ? "task-done-text" : ""}" style="word-break:break-word;">${esc(tk.text)}</span>
            </div>
            <button class="btn btn-xs btn-danger" onclick="deleteTask('${tk.id}')" title="Удалить">✕</button>
          </div>
        `).join("") : `<div class="text-muted" style="font-size:12.5px;padding:4px 0;">Задач пока нет — добавь пару дел на день</div>`}
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">⚡ Привычки на сегодня</h2>
          <button class="btn btn-xs" onclick="goPage('habits')">Все / Вчера</button>
        </div>
        ${todayHabits.length ? todayHabits.map(h => renderHabitRow(h, t)).join("") : `<div class="empty-state">На сегодня привычек не запланировано</div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🏋️ Последняя тренировка и вес</h2>
          <button class="btn btn-xs" onclick="goPage('workouts')">Открыть</button>
        </div>
        ${lastWorkout ? `
          <div style="margin-bottom:10px;">
            <strong>${esc(lastWorkout.title)}</strong> <span class="text-muted">(${lastWorkout.date})</span>
            <div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">
              ${lastWorkout.exercises.map(ex => `<div style="font-size:13px;">• ${esc(ex.name)}: <b>${ex.sets}×${ex.reps}${ex.unit === "sec" ? "с" : ""}</b> ${ex.load ? `(${esc(ex.load)})` : ""}</div>`).join("")}
            </div>
          </div>
        ` : `<div class="empty-state">Пока нет тренировок</div>`}
        ${state.bodyMetrics.length ? (() => {
          const bm = [...state.bodyMetrics].sort((a,b) => b.date.localeCompare(a.date))[0];
          return `<div style="border-top:1px solid var(--border);padding-top:10px;display:flex;gap:14px;flex-wrap:wrap;font-size:13px;">
            <span>⚖️ Вес: <b>${bm.weight} кг</b></span>
            ${bm.fat ? `<span>Жир: <b>${bm.fat}%</b></span>` : ""}
            ${bm.muscle ? `<span>Мышцы: <b>${bm.muscle}%</b></span>` : ""}
            <span class="text-muted">(${bm.date})</span>
          </div>`;
        })() : ""}
      </div>
    </div>
  `;
}

// --- FINANCE ---
function renderTxItem(tx) {
  const acc = state.accounts.find(a => a.id === tx.accountId);
  const sign = tx.type === "income" ? "+" : tx.type === "expense" ? "−" : "⇄";
  const cls = tx.type === "income" ? "text-green" : tx.type === "expense" ? "text-red" : "";
  const convNote = acc && tx.currency !== acc.currency ? ` → ${fmtMoney(tx.accountAmount, acc.currency)}` : "";
  return `
    <div class="list-item">
      <div style="min-width:0;">
        <div style="font-weight:600;">${esc(tx.category || (tx.type === "transfer" ? "Перевод" : "Операция"))}</div>
        <div class="text-muted" style="font-size:12px;">${tx.date} • ${acc ? esc(acc.name) + (acc.archived ? " (архив)" : "") : "Счёт удалён"}${tx.note ? ` • ${esc(tx.note)}` : ""}</div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
        <div style="text-align:right;">
          <div class="${cls} money-nowrap" style="font-weight:700;">${sign}${fmtMoney(tx.amount, tx.currency)}</div>
          ${convNote ? `<div class="text-muted money-nowrap" style="font-size:11px;">${convNote}</div>` : ""}
        </div>
        <button class="btn btn-xs" onclick="openTxModal('${tx.id}')" title="Редактировать">✎</button>
        <button class="btn btn-xs btn-danger" onclick="deleteTx('${tx.id}')" title="Удалить">✕</button>
      </div>
    </div>
  `;
}

function renderFinance() {
  const { base, assets, debts, netWorth } = getTotalsInBase();

  let tabBody = "";
  if (financeTab === "overview") {
    const fm = getFreeMoneyStats();
    const defAccId = getDefaultAccountId();
    tabBody = `
      <div class="grid-3" style="margin-bottom:16px;">
        <div class="card">
          <div class="kpi-label">💸 Свободно на день (авто)</div>
          <div class="kpi-value ${fm.freePerDay < 0 ? "text-red" : "text-green"}">${fmtMoney(fm.freePerDay, base)}</div>
          <div class="kpi-sub">До конца месяца: ${fm.daysLeft} дн.</div>
        </div>
        <div class="card">
          <div class="kpi-label">Свободные деньги (месяц)</div>
          <div class="kpi-value ${fm.freeTotal < 0 ? "text-red" : ""}">${fmtMoney(fm.freeTotal, base)}</div>
          <div class="kpi-sub">На картах и счетах (без вкладов): ${fmtMoney(fm.liquidAssets, base)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Обязательные платежи (остаток)</div>
          <div class="kpi-value">${fmtMoney(fm.remainingMandatory, base)}</div>
          <div class="kpi-sub">Регулярные + долги до конца месяца</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <div class="card-header" style="margin-bottom:8px;">
          <h2 class="card-title">⚡ Быстрые траты (в 1 клик с основного счёта)</h2>
          <button class="btn btn-xs btn-primary" onclick="openQuickExpenseModal()">+ Шаблон траты</button>
        </div>
        ${(state.quickExpenses || []).length ? `
          <div class="quick-exp-bar">
            ${state.quickExpenses.map(qe => `
              <div class="quick-exp-chip" onclick="runQuickExpense('${qe.id}')" title="Нажми, чтобы сразу списать ${fmtMoney(qe.amount, qe.currency)}">
                <span>${esc(qe.emoji || "⚡")} ${esc(qe.name)}</span>
                <b class="text-red">−${fmtMoney(qe.amount, qe.currency)}</b>
                <button type="button" class="quick-exp-del" onclick="event.stopPropagation();deleteQuickExpense('${qe.id}')" title="Удалить шаблон">✕</button>
              </div>
            `).join("")}
          </div>
        ` : `<div class="text-muted" style="font-size:12.5px;">Добавь частые траты (например, Кофе 250 ₽, Проезд) — они будут списываться в один клик.</div>`}
      </div>

      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Счета и вклады</h2>
            <div style="display:flex;gap:6px;align-items:center;">
              ${state.accounts.some(a => a.archived) ? `<button class="btn btn-xs" onclick="toggleArchivedAccounts()">📦 Архив (${state.accounts.filter(a => a.archived).length})</button>` : ""}
              <button class="btn btn-sm btn-primary" onclick="openAccountModal()">+ Счёт / Вклад</button>
            </div>
          </div>
          ${getActiveAccounts().length ? getOrderedAccounts().map(a => {
            const isDep = a.type === "deposit";
            const isDef = a.id === defAccId;
            const depInfo = isDep && a.endDate ? ` • до ${a.endDate}${a.rate ? ` (${a.rate}%)` : ""}` : "";
            return `
              <div class="list-item account-row">
                <div class="account-row-info">
                  <div style="font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span>${isDep ? "🏦" : "💳"} ${esc(a.name)}</span>
                    ${isDef ? `<span class="badge badge-accent">Основной</span>` : ""}
                  </div>
                  <div class="text-muted" style="font-size:12px;">${isDep ? "Вклад" : "Счёт"}${depInfo}</div>
                </div>
                <div class="account-row-right">
                  <div>
                    <div class="account-balance money-nowrap" style="font-weight:700;">${fmtMoney(a.balance, a.currency)}</div>
                    ${a.currency !== base ? `<div class="text-muted money-nowrap" style="font-size:11.5px;">≈ ${fmtMoney(convertAmount(a.balance, a.currency, base), base)}</div>` : ""}
                  </div>
                  <div class="account-actions">
                    <button class="btn btn-xs" onclick="setDefaultAccount('${a.id}')" title="${isDef ? "Основной счёт" : "Сделать основным"}" aria-label="Сделать основным счётом" style="${isDef ? "color:var(--amber);border-color:var(--amber);" : ""}">${isDef ? "★" : "☆"}</button>
                    <button class="btn btn-xs" onclick="toggleArchiveAccount('${a.id}')" title="В архив (история сохранится)" aria-label="Архивировать счёт">📦</button>
                    <button class="btn btn-xs" onclick="openAccountModal('${a.id}')" aria-label="Редактировать счёт">✎</button>
                    <button class="btn btn-xs btn-danger" onclick="deleteAccount('${a.id}')" aria-label="Удалить счёт">✕</button>
                  </div>
                </div>
              </div>
            `;
          }).join("") : `<div class="empty-state">${state.accounts.length ? "Все счета в архиве — верните нужный из архива или создайте новый" : "Добавьте первый счёт или вклад"}</div>`}
          ${showArchivedAccounts && state.accounts.some(a => a.archived) ? `
            <div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--border);">
              <div class="kpi-label" style="margin-bottom:8px;">📦 Архивные счета и закрытые вклады (не участвуют в балансе)</div>
              ${state.accounts.filter(a => a.archived).map(a => `
                <div class="list-item" style="opacity:0.65;">
                  <div>
                    <div style="font-weight:600;">${a.type === "deposit" ? "🏦" : "💳"} ${esc(a.name)}</div>
                    <div class="text-muted" style="font-size:12px;">Архив • ${fmtMoney(a.balance, a.currency)}</div>
                  </div>
                  <div style="display:flex;gap:5px;">
                    <button class="btn btn-xs" onclick="toggleArchiveAccount('${a.id}')" title="Вернуть из архива">↩ Вернуть</button>
                    <button class="btn btn-xs btn-danger" onclick="deleteAccount('${a.id}')" title="Удалить навсегда">✕</button>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : ""}
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Последние операции</h2>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-sm" onclick="setFinanceTab('history')">Вся история (${state.transactions.length})</button>
              <button class="btn btn-sm btn-primary" onclick="openTxModal()">+ Операция</button>
            </div>
          </div>
          ${state.transactions.length ? getOrderedTransactions().slice(0, 10).map(renderTxItem).join("") : `<div class="empty-state">Операций пока нет</div>`}
        </div>
      </div>
    `;
  } else if (financeTab === "history") {
    tabBody = renderFinanceHistory();
  } else if (financeTab === "analytics") {
    tabBody = renderFinanceAnalytics();
  } else if (financeTab === "goals") {
    tabBody = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🎯 Цели накопления</h2>
          <button class="btn btn-sm btn-primary" onclick="openGoalModal()">+ Цель</button>
        </div>
        ${state.goals.length ? state.goals.map(g => {
          const pct = Math.min(100, Math.round((g.saved / Math.max(1, g.target)) * 100));
          return `
            <div class="list-item" style="flex-direction:column;align-items:stretch;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <div>
                  <strong>${esc(g.name)}</strong>
                  ${g.deadline ? `<span class="text-muted" style="font-size:12px;"> • до ${g.deadline}</span>` : ""}
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  <span class="badge badge-accent">${pct}%</span>
                  <button class="btn btn-xs btn-green" onclick="topUpGoal('${g.id}')">+ Пополнить</button>
                  <button class="btn btn-xs btn-danger" onclick="deleteGoal('${g.id}')">✕</button>
                </div>
              </div>
              <div class="progress-bar" style="margin:6px 0;">
                <div class="progress-fill" style="width:${pct}%;background:var(--green);"></div>
              </div>
              <div class="text-muted" style="font-size:12px;">Накоплено ${fmtMoney(g.saved, g.currency)} из ${fmtMoney(g.target, g.currency)}</div>
            </div>
          `;
        }).join("") : `<div class="empty-state">Целей пока нет</div>`}
      </div>
    `;
  } else if (financeTab === "recurring") {
    const todayDay = new Date().getDate();
    tabBody = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🔁 Регулярные платежи</h2>
          <button class="btn btn-sm btn-primary" onclick="openRecurringModal()">+ Добавить</button>
        </div>
        ${state.recurring.length ? state.recurring.map(r => {
          const acc = state.accounts.find(a => a.id === r.accountId);
          const daysLeft = daysUntilDayOfMonth(Number(r.dayOfMonth));
          const isPaid = isRecurringPaidThisMonth(r);
          const isOverdueThisMonth = !isPaid && Number(r.dayOfMonth) < todayDay;
          const dateMeta = isPaid
            ? `${r.dayOfMonth}-го числа`
            : isOverdueThisMonth
              ? `был ${r.dayOfMonth}-го числа`
              : `${r.dayOfMonth}-го числа (через ${daysLeft} дн.)`;
          return `
            <div class="list-item" style="${isPaid ? "background:var(--green-soft);margin:0 -10px;padding:11px 10px;border-radius:10px;border-bottom-color:transparent;" : ""}">
              <div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${esc(r.name)}</strong>
                  ${isPaid ? `<span class="badge badge-green">✓ Проведён в этом месяце</span>` : isOverdueThisMonth ? `<span class="badge badge-red">Просрочен в этом мес.</span>` : ""}
                </div>
                <div class="text-muted" style="font-size:12px;">${dateMeta} • ${esc(r.category)} • ${acc ? esc(acc.name) : "—"}</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                <span class="${r.type === "income" ? "text-green" : "text-red"} money-nowrap" style="font-weight:700;">
                  ${r.type === "income" ? "+" : "−"}${fmtMoney(r.amount, r.currency)}
                </span>
                ${isPaid
                  ? `<button class="btn btn-xs btn-green" disabled style="opacity:1;cursor:default;">✓ Проведён</button>`
                  : `<button class="btn btn-xs btn-primary" onclick="runRecurring('${r.id}')">Провести</button>`}
                <button class="btn btn-xs btn-danger" onclick="deleteRecurring('${r.id}')">✕</button>
              </div>
            </div>
          `;
        }).join("") : `<div class="empty-state">Регулярных платежей нет</div>`}
      </div>
    `;
  } else if (financeTab === "debts") {
    const debtList = state.debts || [];
    const totalRemBase = debtList.reduce((s, d) => s + convertAmount(Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)), d.currency, base), 0);
    const totalMonthlyBase = debtList
      .filter(d => d.type === "installment" && ((Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)) > 0)
      .reduce((s, d) => s + convertAmount(Number(d.monthlyPayment) || 0, d.currency, base), 0);

    tabBody = `
      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <div class="kpi-label">Общий остаток долгов</div>
          <div class="kpi-value ${totalRemBase > 0 ? "text-red" : "text-green"}">${fmtMoney(totalRemBase, base)}</div>
          <div class="kpi-sub">Активных обязательств: ${debtList.filter(d => (Number(d.totalAmount) - Number(d.paidAmount || 0)) > 0).length}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Ежемесячная нагрузка</div>
          <div class="kpi-value">${fmtMoney(totalMonthlyBase, base)}</div>
          <div class="kpi-sub">Сумма всех ежемесячных платежей</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🧾 Долги, кредиты и рассрочки</h2>
          <button class="btn btn-sm btn-primary" onclick="openDebtModal()">+ Добавить долг</button>
        </div>
        ${debtList.length ? debtList.map(d => {
          const totalAmt = Number(d.totalAmount) || 0;
          const paidAmt = Number(d.paidAmount) || 0;
          const remAmt = Math.max(0, totalAmt - paidAmt);
          const pct = totalAmt > 0 ? Math.min(100, Math.round((paidAmt / totalAmt) * 100)) : 0;
          const isClosed = remAmt <= 0;
          const isInst = d.type === "installment";
          return `
            <div class="list-item" style="flex-direction:column;align-items:stretch;${isClosed ? "opacity:0.6;" : ""}">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong>${esc(d.creditor)}</strong>
                    <span class="badge ${isClosed ? "badge-green" : isInst ? "badge-amber" : "badge-red"}">
                      ${isClosed ? "Погашен" : isInst ? `Ежемесячно: ${fmtMoney(d.monthlyPayment, d.currency)}` : "Разовая сумма"}
                    </span>
                  </div>
                  <div class="text-muted" style="font-size:12px;margin-top:3px;">
                    ${isInst && d.paymentDay ? `Платёж ${d.paymentDay}-го числа` : ""}${d.dueDate ? `${isInst && d.paymentDay ? " • " : ""}Срок до ${d.dueDate}` : ""}${d.note ? ` • ${esc(d.note)}` : ""}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  ${!isClosed ? `<button class="btn btn-xs btn-green" onclick="openPayDebtModal('${d.id}')">Внести платёж</button>` : ""}
                  <button class="btn btn-xs" onclick="openDebtModal('${d.id}')">✎</button>
                  <button class="btn btn-xs btn-danger" onclick="deleteDebt('${d.id}')">✕</button>
                </div>
              </div>
              <div class="progress-bar" style="margin:8px 0 5px;">
                <div class="progress-fill" style="width:${pct}%;background:${isClosed ? "var(--green)" : "var(--amber)"};"></div>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted);flex-wrap:wrap;gap:6px;">
                <span>Выплачено: <b>${fmtMoney(paidAmt, d.currency)}</b> из ${fmtMoney(totalAmt, d.currency)} (${pct}%)</span>
                <span>Осталось: <b class="${isClosed ? "text-green" : "text-red"}">${fmtMoney(remAmt, d.currency)}</b></span>
              </div>
            </div>
          `;
        }).join("") : `<div class="empty-state">Долгов нет — отличный результат!</div>`}
      </div>
    `;
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Финансы</h1>
        <div class="page-sub">
          Чистый капитал: <b class="${netWorth < 0 ? "text-red" : ""}">${fmtMoney(netWorth, base)}</b>
          <span class="text-muted"> (Активы: ${fmtMoney(assets, base)}${debts > 0 ? ` • Долги: −${fmtMoney(debts, base)}` : ""})</span>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <select style="width:auto;" onchange="changeBaseCurrency(this.value)">
          ${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${c === base ? "selected" : ""}>База: ${c} (${CURRENCIES[c].symbol})</option>`).join("")}
        </select>
        <button class="btn" id="btn-live-rates" onclick="fetchLiveRates()" title="Обновить курсы из интернета">🔄 Обновить курсы</button>
        <button class="btn" onclick="openRatesModal()">💱 Курсы</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${financeTab === "overview" ? "active" : ""}" onclick="setFinanceTab('overview')">Счета и операции</button>
      <button class="tab-btn ${financeTab === "history" ? "active" : ""}" onclick="setFinanceTab('history')">Полная история (${state.transactions.length})</button>
      <button class="tab-btn ${financeTab === "analytics" ? "active" : ""}" onclick="setFinanceTab('analytics')">Аналитика</button>
      <button class="tab-btn ${financeTab === "goals" ? "active" : ""}" onclick="setFinanceTab('goals')">Цели (${state.goals.length})</button>
      <button class="tab-btn ${financeTab === "recurring" ? "active" : ""}" onclick="setFinanceTab('recurring')">Регулярные (${state.recurring.length})</button>
      <button class="tab-btn ${financeTab === "debts" ? "active" : ""}" onclick="setFinanceTab('debts')">Долги (${(state.debts || []).length})</button>
    </div>
    ${tabBody}
  `;
}

function filterTransactionsList(list) {
  const q = historyFilter.query.trim().toLowerCase();
  return list.filter(tx => {
    if (historyFilter.month === "custom") {
      if (historyFilter.dateFrom && tx.date < historyFilter.dateFrom) return false;
      if (historyFilter.dateTo && tx.date > historyFilter.dateTo) return false;
    } else if (historyFilter.month !== "all" && !tx.date.startsWith(historyFilter.month)) {
      return false;
    }
    if (historyFilter.type !== "all" && tx.type !== historyFilter.type) return false;
    if (historyFilter.accountId !== "all" && tx.accountId !== historyFilter.accountId) return false;
    if (historyFilter.category !== "all" && (tx.category || "").trim() !== historyFilter.category) return false;
    if (q && !(tx.category || "").toLowerCase().includes(q) && !(tx.note || "").toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderFinanceHistoryResults() {
  const base = state.settings.baseCurrency;
  const filtered = filterTransactionsList(getOrderedTransactions());
  const sumInc = filtered.filter(t => t.type === "income").reduce((s, t) => s + convertAmount(t.amount, t.currency, base), 0);
  const sumExp = filtered.filter(t => t.type === "expense").reduce((s, t) => s + convertAmount(t.amount, t.currency, base), 0);
  return {
    count: filtered.length,
    html: `
      <div style="display:flex;gap:14px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);margin-bottom:14px;font-size:13px;">
        <span>Найдено: <b>${filtered.length}</b></span>
        <span class="text-green">Доходы: <b>+${fmtMoney(sumInc, base)}</b></span>
        <span class="text-red">Расходы: <b>−${fmtMoney(sumExp, base)}</b></span>
        <span>Сальдо: <b>${fmtMoney(sumInc - sumExp, base)}</b></span>
      </div>

      ${filtered.length ? filtered.map(renderTxItem).join("") : `<div class="empty-state">По выбранным фильтрам операций нет</div>`}
    `
  };
}

function renderFinanceHistory() {
  const monthsSet = [...new Set(state.transactions.map(t => t.date.slice(0, 7)))].sort().reverse();
  const categoriesSet = [...new Set(state.transactions.map(t => (t.category || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const res = renderFinanceHistoryResults();

  return `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">📜 Полная история операций (<span id="history-count">${res.count}</span>)</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" onclick="exportTransactionsCSV(true)">⬇️ Экспорт CSV</button>
          <button class="btn btn-sm btn-primary" onclick="openTxModal()">+ Операция</button>
        </div>
      </div>

      <div class="form-row-4" style="margin-bottom:10px;">
        <select onchange="setHistoryFilter('month', this.value)">
          <option value="all" ${historyFilter.month === "all" ? "selected" : ""}>Все месяцы</option>
          <option value="custom" ${historyFilter.month === "custom" ? "selected" : ""}>📅 Свой период...</option>
          ${monthsSet.map(m => `<option value="${m}" ${historyFilter.month === m ? "selected" : ""}>${m}</option>`).join("")}
        </select>
        <select onchange="setHistoryFilter('type', this.value)">
          <option value="all" ${historyFilter.type === "all" ? "selected" : ""}>Все типы</option>
          <option value="expense" ${historyFilter.type === "expense" ? "selected" : ""}>Только расходы</option>
          <option value="income" ${historyFilter.type === "income" ? "selected" : ""}>Только доходы</option>
          <option value="transfer" ${historyFilter.type === "transfer" ? "selected" : ""}>Переводы</option>
        </select>
        <select onchange="setHistoryFilter('category', this.value)">
          <option value="all" ${historyFilter.category === "all" ? "selected" : ""}>Все категории</option>
          ${categoriesSet.map(c => `<option value="${esc(c)}" ${historyFilter.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
        </select>
        <select onchange="setHistoryFilter('accountId', this.value)">
          <option value="all" ${historyFilter.accountId === "all" ? "selected" : ""}>Все счета</option>
          ${state.accounts.map(a => `<option value="${a.id}" ${historyFilter.accountId === a.id ? "selected" : ""}>${esc(a.name)}${a.archived ? " (архив)" : ""}</option>`).join("")}
        </select>
      </div>

      ${historyFilter.month === "custom" ? `
        <div class="form-row" style="margin-bottom:10px;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;">
          <div>
            <label>Период с</label>
            <input type="date" value="${historyFilter.dateFrom}" onchange="setHistoryFilter('dateFrom', this.value)" />
          </div>
          <div>
            <label>Период по</label>
            <input type="date" value="${historyFilter.dateTo}" onchange="setHistoryFilter('dateTo', this.value)" />
          </div>
        </div>
      ` : ""}

      <div style="margin-bottom:12px;">
        <input id="history-search-input" value="${esc(historyFilter.query)}" placeholder="Поиск по заметке или категории..." oninput="setHistoryFilter('query', this.value)" />
      </div>

      <div id="history-results">${res.html}</div>
    </div>
  `;
}

function fmtCompactAxis(val) {
  const n = Math.round(val);
  if (n >= 1000000) return (n / 1000000).toFixed(n >= 10000000 ? 0 : 1).replace(/\.0$/, "") + "M";
  if (n >= 10000) return Math.round(n / 1000) + "k";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function renderFinanceAnalytics() {
  const base = state.settings.baseCurrency;
  if (!/^\d{4}-\d{2}$/.test(analyticsMonth || "")) analyticsMonth = todayISO().slice(0, 7);

  // 1. Структура расходов за выбранный месяц
  const catMap = {};
  let totalMonthExp = 0;
  state.transactions
    .filter(tx => tx.type === "expense" && tx.date.startsWith(analyticsMonth))
    .forEach(tx => {
      const cat = (tx.category || "Без категории").trim();
      const v = convertAmount(tx.amount, tx.currency, base);
      catMap[cat] = (catMap[cat] || 0) + v;
      totalMonthExp += v;
    });
  const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);

  // SVG Donut chart
  const R = 70, C = 2 * Math.PI * R;
  let offsetAcc = 0;
  const donutSegs = catEntries.map(([cat, val], i) => {
    const frac = totalMonthExp > 0 ? val / totalMonthExp : 0;
    const len = frac * C;
    const color = CAT_COLORS[i % CAT_COLORS.length];
    const seg = `<circle cx="95" cy="95" r="${R}" fill="none" stroke="${color}" stroke-width="24" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-offsetAcc}" transform="rotate(-90 95 95)"><title>${esc(cat)}: ${fmtMoney(val, base)} (${Math.round(frac * 100)}%)</title></circle>`;
    offsetAcc += len;
    return seg;
  }).join("");
  const totalDonutStr = fmtMoney(totalMonthExp, base);
  const donutFontSize = totalDonutStr.length > 13 ? "10" : totalDonutStr.length > 10 ? "11.5" : "13.5";

  // 2. 6-month bar chart
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("ru-RU", { month: "short", year: "2-digit" });
    let inc = 0, exp = 0;
    state.transactions.filter(tx => tx.date.startsWith(key)).forEach(tx => {
      const v = convertAmount(tx.amount, tx.currency, base);
      if (tx.type === "income") inc += v;
      else if (tx.type === "expense") exp += v;
    });
    months.push({ key, label, inc, exp, sav: Math.max(0, inc - exp) });
  }

  const maxVal = Math.max(100, ...months.flatMap(m => [m.inc, m.exp, m.sav]));
  const W = 720, H = 250, padL = 56, padR = 16, padT = 20, padB = 36;
  const chartW = W - padL - padR, chartH = H - padT - padB;
  const groupW = chartW / months.length;
  const barW = Math.min(22, groupW / 4.2);

  const bars = months.map((m, idx) => {
    const cx = padL + idx * groupW + groupW / 2;
    const hInc = (m.inc / maxVal) * chartH;
    const hExp = (m.exp / maxVal) * chartH;
    const hSav = (m.sav / maxVal) * chartH;
    return `
      <rect x="${cx - barW * 1.6}" y="${padT + chartH - hInc}" width="${barW}" height="${hInc}" rx="4" fill="var(--green)"><title>${m.label} Доходы: ${fmtMoney(m.inc, base)}</title></rect>
      <rect x="${cx - barW * 0.5}" y="${padT + chartH - hExp}" width="${barW}" height="${hExp}" rx="4" fill="var(--red)"><title>${m.label} Расходы: ${fmtMoney(m.exp, base)}</title></rect>
      <rect x="${cx + barW * 0.6}" y="${padT + chartH - hSav}" width="${barW}" height="${hSav}" rx="4" fill="var(--accent)"><title>${m.label} Накопления: ${fmtMoney(m.sav, base)}</title></rect>
      <text x="${cx}" y="${H - 12}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${m.label}</text>
    `;
  }).join("");

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(p => {
    const y = padT + chartH - p * chartH;
    const val = maxVal * p;
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">${fmtCompactAxis(val)}</text>
    `;
  }).join("");

  // 3. Месячные лимиты с расчётом профицита/дефицита
  const budgets = state.budgets || [];
  let totalBudgetLimit = 0, totalBudgetSpent = 0;
  const budgetRows = budgets.map(b => {
    const limitBase = convertAmount(b.limit, b.currency || base, base);
    const spentBase = Object.entries(catMap)
      .filter(([k]) => k.toLowerCase() === (b.category || "").trim().toLowerCase())
      .reduce((s, [_, v]) => s + v, 0);
    const diff = limitBase - spentBase; // >0 профицит, <0 дефицит
    const pct = limitBase > 0 ? Math.round((spentBase / limitBase) * 100) : 0;
    totalBudgetLimit += limitBase;
    totalBudgetSpent += spentBase;
    return { ...b, limitBase, spentBase, diff, pct };
  });
  const totalBudgetDiff = totalBudgetLimit - totalBudgetSpent;

  return `
    <div class="stack">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🎯 Месячные лимиты по категориям (${analyticsMonth})</h2>
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="month" value="${analyticsMonth}" style="width:auto;" onchange="setAnalyticsMonth(this.value)" />
            <button class="btn btn-sm btn-primary" onclick="openBudgetModal()">+ Лимит</button>
          </div>
        </div>
        ${budgetRows.length ? `
          <div style="display:flex;gap:14px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);margin-bottom:14px;font-size:13px;">
            <span>Общий лимит: <b>${fmtMoney(totalBudgetLimit, base)}</b></span>
            <span>Потрачено: <b>${fmtMoney(totalBudgetSpent, base)}</b></span>
            <span>${totalBudgetDiff >= 0 ? "Профицит" : "Дефицит"}: <b class="${totalBudgetDiff >= 0 ? "text-green" : "text-red"}">${totalBudgetDiff >= 0 ? "+" : "−"}${fmtMoney(Math.abs(totalBudgetDiff), base)}</b></span>
          </div>
          <div class="stack" style="gap:12px;">
            ${budgetRows.map(b => {
              const barColor = b.pct > 100 ? "var(--red)" : b.pct >= 80 ? "var(--amber)" : "var(--green)";
              return `
                <div style="padding-bottom:10px;border-bottom:1px solid var(--border);">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <strong>${esc(b.category)}</strong>
                      <span class="badge ${b.diff >= 0 ? "badge-green" : "badge-red"}">
                        ${b.diff >= 0 ? `Профицит +${fmtMoney(b.diff, base)}` : `Дефицит −${fmtMoney(Math.abs(b.diff), base)}`}
                      </span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;">
                      <span style="font-size:12.5px;"><b>${fmtMoney(b.spentBase, base)}</b> / ${fmtMoney(b.limitBase, base)} (${b.pct}%)</span>
                      <button class="btn btn-xs" onclick="openBudgetModal('${b.id}')">✎</button>
                      <button class="btn btn-xs btn-danger" onclick="deleteBudget('${b.id}')">✕</button>
                    </div>
                  </div>
                  <div class="progress-bar">
                    <div class="progress-fill" style="width:${Math.min(100, b.pct)}%;background:${barColor};"></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        ` : `<div class="empty-state" style="padding:14px;">Лимиты не заданы. Нажми «+ Лимит», чтобы контролировать бюджет по категориям.</div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🍩 Структура расходов за месяц</h2>
          <input type="month" value="${analyticsMonth}" style="width:auto;" onchange="setAnalyticsMonth(this.value)" />
        </div>
        ${catEntries.length ? `
          <div class="donut-layout">
            <div style="display:flex;justify-content:center;">
              <svg width="190" height="190" viewBox="0 0 190 190">
                <circle cx="95" cy="95" r="${R}" fill="none" stroke="var(--bg-hover)" stroke-width="24" />
                ${donutSegs}
                <text x="95" y="90" text-anchor="middle" fill="var(--text-muted)" font-size="11">Расходы</text>
                <text x="95" y="109" text-anchor="middle" fill="var(--text)" font-size="${donutFontSize}" font-weight="700">${totalDonutStr}</text>
              </svg>
            </div>
            <div class="stack" style="gap:10px;">
              ${catEntries.map(([cat, val], i) => {
                const pct = totalMonthExp > 0 ? Math.round((val / totalMonthExp) * 100) : 0;
                const color = CAT_COLORS[i % CAT_COLORS.length];
                return `
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px;">
                      <span><span style="color:${color};">●</span> <b>${esc(cat)}</b></span>
                      <span><b>${fmtMoney(val, base)}</b> <span class="text-muted">(${pct}%)</span></span>
                    </div>
                    <div class="progress-bar">
                      <div class="progress-fill" style="width:${pct}%;background:${color};"></div>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        ` : `<div class="empty-state">За ${analyticsMonth} расходов не записано</div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Доходы / Расходы / Накопления за 6 месяцев (${base})</h2>
          <div style="display:flex;gap:12px;font-size:12px;">
            <span style="color:var(--green);">■ Доходы</span>
            <span style="color:var(--red);">■ Расходы</span>
            <span style="color:var(--accent);">■ Накопления</span>
          </div>
        </div>
        <div class="chart-wrap chart-wrap-wide">
          <svg class="svg-chart" viewBox="0 0 ${W} ${H}">${yTicks}${bars}</svg>
        </div>
        <div style="margin-top:14px;overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="border-bottom:1px solid var(--border);color:var(--text-muted);text-align:left;">
                <th style="padding:8px 6px;">Месяц</th>
                <th style="padding:8px 6px;">Доходы</th>
                <th style="padding:8px 6px;">Расходы</th>
                <th style="padding:8px 6px;">Накопления</th>
              </tr>
            </thead>
            <tbody>
              ${months.map(m => `
                <tr style="border-bottom:1px solid var(--border);">
                  <td style="padding:8px 6px;font-weight:600;">${m.label}</td>
                  <td style="padding:8px 6px;" class="text-green">${fmtMoney(m.inc, base)}</td>
                  <td style="padding:8px 6px;" class="text-red">${fmtMoney(m.exp, base)}</td>
                  <td style="padding:8px 6px;color:var(--accent);font-weight:600;">${fmtMoney(m.sav, base)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

// --- HABITS ---
function renderHabitRow(h, iso, isOffDay = false) {
  const val = (h.logs && h.logs[iso]) || 0;
  const done = isHabitDone(h, iso);
  const streak = getHabitStreak(h);
  const schedLabel = h.scheduleType === "cycle"
    ? `Цикл ${h.cycleOn}/${h.cycleOff}`
    : (h.days && h.days.length === 7 ? "Каждый день" : "По дням недели");

  let control = "";
  if (h.type === "counter") {
    control = `
      <div class="counter-box">
        <button class="counter-btn" onclick="stepHabit('${h.id}','${iso}',-1)" aria-label="Уменьшить">−</button>
        <span class="money-nowrap" style="min-width:74px;text-align:center;font-weight:600;color:${done ? "var(--green)" : "var(--text)"};">
          ${val} / ${h.target} ${esc(h.unit || "")}
        </span>
        <button class="counter-btn" onclick="stepHabit('${h.id}','${iso}',1)" aria-label="Увеличить">+</button>
      </div>
    `;
  } else {
    control = `<button class="habit-check ${done ? "done" : ""}" onclick="toggleHabit('${h.id}','${iso}')" aria-label="Отметить выполнение">✓</button>`;
  }

  return `
    <div class="list-item habit-row">
      <div class="habit-row-info">
        <span style="font-size:20px;flex-shrink:0;">${esc(h.emoji || "⚡")}</span>
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(h.name)}</div>
          <div class="text-muted" style="font-size:12px;">${schedLabel} • 🔥 Серия: <b>${streak}</b></div>
          ${isOffDay ? `<div class="habit-off-note">Выходной по графику • можно отметить дополнительно</div>` : ""}
        </div>
      </div>
      <div class="habit-row-actions">
        ${control}
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <button class="btn btn-xs" onclick="openHabitModal('${h.id}')" title="Редактировать" aria-label="Редактировать привычку">✎</button>
          <button class="btn btn-xs btn-danger" onclick="deleteHabit('${h.id}')" title="Удалить" aria-label="Удалить привычку">✕</button>
        </div>
      </div>
    </div>
  `;
}

function renderHabitsHeatmap() {
  const t = todayISO();
  const todayD = new Date(t + "T00:00:00");
  // Align to Monday of 17 weeks ago (~18 weeks / ~4 months)
  const dow = (todayD.getDay() + 6) % 7; // Mon=0..Sun=6
  const totalCols = 18;
  const startOffset = -(dow + (totalCols - 1) * 7);
  const cells = [];

  for (let i = startOffset; i <= (6 - dow); i++) {
    const iso = offsetISO(i);
    const isFuture = iso > t;
    let bg = "var(--bg-hover)";
    let tip = iso;

    if (!isFuture) {
      if (heatmapMode === "habits") {
        const sched = state.habits.filter(h => isHabitScheduled(h, iso));
        const done = sched.filter(h => isHabitDone(h, iso)).length;
        const pct = sched.length ? Math.round((done / sched.length) * 100) : 0;
        tip = `${iso}: ${done}/${sched.length} (${pct}%)`;
        if (sched.length && done > 0) {
          if (pct >= 100) bg = "#10b981";
          else if (pct >= 70) bg = "rgba(16, 185, 129, 0.72)";
          else if (pct >= 40) bg = "rgba(16, 185, 129, 0.45)";
          else bg = "rgba(16, 185, 129, 0.25)";
        }
      } else {
        const ch = state.dailyCheckins && state.dailyCheckins[iso];
        const r = ch ? Number(ch.rating || 0) : 0;
        tip = `${iso}: ${r ? `Оценка ${r}/5` : "Нет оценки"}${ch && ch.note ? ` — ${ch.note}` : ""}`;
        if (r === 1) bg = "#ef4444";
        else if (r === 2) bg = "#f97316";
        else if (r === 3) bg = "#f59e0b";
        else if (r === 4) bg = "#6366f1";
        else if (r === 5) bg = "#10b981";
      }
    }

    const cls = "hm-cell" + (iso === habitDate ? " hm-today" : "");
    if (isFuture) {
      cells.push(`<div class="hm-cell" style="opacity:0.18;cursor:default;"></div>`);
    } else {
      cells.push(`<div class="${cls}" style="background:${bg};" title="${esc(tip)}" onclick="setHabitDate('${iso}')"></div>`);
    }
  }

  const legend = heatmapMode === "habits"
    ? `<span>Меньше</span>
       <span class="sq" style="background:var(--bg-hover);"></span>
       <span class="sq" style="background:rgba(16,185,129,0.25);"></span>
       <span class="sq" style="background:rgba(16,185,129,0.45);"></span>
       <span class="sq" style="background:rgba(16,185,129,0.72);"></span>
       <span class="sq" style="background:#10b981;"></span>
       <span>Больше</span>`
    : `<span>Оценка:</span>
       <span class="sq" style="background:#ef4444;" title="1"></span>
       <span class="sq" style="background:#f97316;" title="2"></span>
       <span class="sq" style="background:#f59e0b;" title="3"></span>
       <span class="sq" style="background:#6366f1;" title="4"></span>
       <span class="sq" style="background:#10b981;" title="5"></span>
       <span>(1 → 5)</span>`;

  return `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">🟩 Тепловая карта (последние 4 месяца)</h2>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-xs ${heatmapMode === "habits" ? "btn-primary" : ""}" onclick="setHeatmapMode('habits')">⚡ Привычки</button>
          <button class="btn btn-xs ${heatmapMode === "rating" ? "btn-primary" : ""}" onclick="setHeatmapMode('rating')">⭐ Оценка дня</button>
        </div>
      </div>
      <div class="heatmap-wrap">
        <div style="display:flex;gap:6px;align-items:flex-start;">
          <div style="display:grid;grid-template-rows:repeat(7,13px);gap:3px;font-size:9.5px;color:var(--text-muted);line-height:13px;padding-right:2px;">
            <span>Пн</span><span></span><span>Ср</span><span></span><span>Пт</span><span></span><span>Вс</span>
          </div>
          <div class="heatmap-grid">${cells.join("")}</div>
        </div>
      </div>
      <div class="hm-legend">${legend}<span style="margin-left:auto;">Клик по ячейке открывает день</span></div>
    </div>
  `;
}

function renderHabits() {
  const t = todayISO();
  const yest = offsetISO(-1);
  const dateBadge = habitDate === t ? "Сегодня" : habitDate === yest ? "Вчера" : habitDate;
  const checkin = (state.dailyCheckins && state.dailyCheckins[habitDate]) || { rating: 0, note: "" };

  // Completion chart
  const days = [];
  for (let i = habitChartDays - 1; i >= 0; i--) {
    const iso = offsetISO(-i);
    const sched = state.habits.filter(h => isHabitScheduled(h, iso));
    const done = sched.filter(h => isHabitDone(h, iso)).length;
    const pct = sched.length ? Math.round((done / sched.length) * 100) : 0;
    days.push({ iso, label: iso.slice(8), pct, done, total: sched.length });
  }

  const W = 720, H = 200, padL = 38, padR = 12, padT = 18, padB = 30;
  const cw = W - padL - padR, ch = H - padT - padB;
  const bw = Math.max(8, cw / days.length - 5);

  const bars = days.map((d, idx) => {
    const x = padL + (idx / days.length) * cw + 2;
    const h = (d.pct / 100) * ch;
    const color = d.pct >= 80 ? "var(--green)" : d.pct >= 40 ? "var(--accent)" : "var(--amber)";
    return `
      <rect x="${x}" y="${padT + ch - h}" width="${bw}" height="${Math.max(2, h)}" rx="4" fill="${d.total ? color : "var(--border)"}" style="cursor:pointer;" onclick="setHabitDate('${d.iso}')">
        <title>${d.iso}: ${d.done}/${d.total} (${d.pct}%)</title>
      </rect>
      ${(habitChartDays <= 14 || idx % 2 === 0) ? `<text x="${x + bw / 2}" y="${H - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${d.label}</text>` : ""}
    `;
  }).join("");

  // Recent check-ins (last 7 entries)
  const recentCheckins = Object.entries(state.dailyCheckins || {})
    .filter(([_, c]) => c && (c.rating || (c.note && c.note.trim())))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 7);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Привычки и итог дня</h1>
        <div class="page-sub">Отмечай за сегодня, вчера или любой день • оценивай качество дня</div>
      </div>
      <button class="btn btn-primary" onclick="openHabitModal()">+ Новая привычка</button>
    </div>

    <div class="stack">
      <div class="card">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="card-title">Список на</h2>
            <div class="date-switcher">
              <button class="btn btn-xs" onclick="shiftHabitDate(-1)" title="Предыдущий день">←</button>
              <input type="date" value="${habitDate}" max="${t}" onchange="setHabitDate(this.value)" />
              <button class="btn btn-xs" onclick="shiftHabitDate(1)" ${habitDate >= t ? "disabled" : ""} title="Следующий день">→</button>
            </div>
            <span class="badge badge-accent">${dateBadge}</span>
            ${habitDate !== t ? `<button class="btn btn-xs" onclick="setHabitDate('${t}')">К сегодня</button>` : `<button class="btn btn-xs" onclick="setHabitDate('${yest}')">За вчера</button>`}
          </div>
        </div>
        ${state.habits.length ? state.habits.map(h => {
          const sched = isHabitScheduled(h, habitDate);
          return `<div style="${sched ? "" : "opacity:0.6;"}">
            ${renderHabitRow(h, habitDate, !sched)}
          </div>`;
        }).join("") : `<div class="empty-state">Создайте первую привычку</div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📝 Итог дня (${dateBadge})</h2>
          <span class="text-muted" style="font-size:12px;" id="day-note-counter">${(checkin.note || "").length} / 100</span>
        </div>
        <div class="field">
          <label>Оценка качества дня</label>
          <div class="rating-row">
            ${DAY_RATINGS.map(r => `
              <button type="button" class="rating-btn ${checkin.rating === r.v ? "active" : ""}" onclick="setDayRating('${habitDate}', ${r.v})">
                <span>${r.emoji}</span><span>${r.label}</span>
              </button>
            `).join("")}
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="day-note-input" data-iso="${habitDate}" maxlength="100" value="${esc(checkin.note || "")}" placeholder="Коротко о дне (до 100 символов)..."
            oninput="onDayNoteInput('${habitDate}', this.value)"
            onkeydown="if(event.key==='Enter'){saveDayNote('${habitDate}');}" />
          <button class="btn btn-primary" onclick="saveDayNote('${habitDate}')">Сохранить</button>
        </div>
        ${recentCheckins.length ? `
          <div style="margin-top:14px;border-top:1px solid var(--border);padding-top:10px;">
            <div class="kpi-label" style="margin-bottom:6px;">Последние заметки</div>
            ${recentCheckins.map(([d, c]) => {
              const em = (DAY_RATINGS.find(r => r.v === c.rating) || {}).emoji || "•";
              return `<div style="display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:3px 0;cursor:pointer;" onclick="setHabitDate('${d}')">
                <span class="text-muted" style="flex-shrink:0;">${d}</span>
                <span>${em} ${c.rating ? `<b>${c.rating}/5</b>` : ""}</span>
                <span style="color:var(--text);">${esc(c.note || "")}</span>
              </div>`;
            }).join("")}
          </div>
        ` : ""}
      </div>

      ${renderHabitsHeatmap()}

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">График выполнения (нажми на столбец, чтобы открыть день)</h2>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-xs ${habitChartDays === 14 ? "btn-primary" : ""}" onclick="setHabitChartDays(14)">14 дней</button>
            <button class="btn btn-xs ${habitChartDays === 30 ? "btn-primary" : ""}" onclick="setHabitChartDays(30)">30 дней</button>
          </div>
        </div>
        <div class="chart-wrap">
          <svg class="svg-chart" viewBox="0 0 ${W} ${H}">
            <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3,3" />
            <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">100%</text>
            <line x1="${padL}" y1="${padT + ch / 2}" x2="${W - padR}" y2="${padT + ch / 2}" stroke="var(--border)" stroke-dasharray="3,3" />
            <text x="${padL - 6}" y="${padT + ch / 2 + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">50%</text>
            <line x1="${padL}" y1="${padT + ch}" x2="${W - padR}" y2="${padT + ch}" stroke="var(--border)" />
            <text x="${padL - 6}" y="${padT + ch + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">0%</text>
            ${bars}
          </svg>
        </div>
      </div>
    </div>
  `;
}

// --- WORKOUTS & BODY ---
function parseLoadKg(loadStr) {
  if (!loadStr) return 0;
  const m = String(loadStr).match(/(\d+(?:[.,]\d+)?)\s*(?:кг|kg)(?![а-яёa-z])/i);
  return m ? (parseFloat(m[1].replace(",", ".")) || 0) : 0;
}

function renderWorkouts() {
  const sortedMetrics = [...state.bodyMetrics].sort((a, b) => a.date.localeCompare(b.date));
  const allExNames = [...new Set(state.workouts.flatMap(w => w.exercises.map(e => e.name)))];
  if ((!selectedExercise || !allExNames.includes(selectedExercise)) && allExNames.length) {
    selectedExercise = allExNames[0];
  } else if (!allExNames.length) {
    selectedExercise = "";
  }

  const targetW = state.settings && state.settings.targetWeight ? Number(state.settings.targetWeight) : null;
  const weightSvg = renderLineChart(
    sortedMetrics.map(m => ({ label: m.date.slice(5), value: Number(m.weight), tip: `${m.date}: ${m.weight} кг${m.fat ? `, жир ${m.fat}%` : ""}` })),
    "var(--cyan)", "кг", targetW, false
  );

  // Compute Personal Records (PR) chronologically by exercise volume (and weight kg if specified)
  const prMap = {};
  const prKeys = new Set();
  [...state.workouts].sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || 0) - (b.updatedAt || 0)).forEach(w => {
    (w.exercises || []).forEach((e, idx) => {
      const key = (e.name || "").trim().toLowerCase();
      if (!key) return;
      const kg = parseLoadKg(e.load);
      const baseVol = (Number(e.sets) || 1) * (Number(e.reps) || 1);
      const score = kg > 0 ? baseVol * kg : baseVol;
      const prKey = key + (kg > 0 ? ":kg" : (e.unit === "sec" ? ":sec" : ":reps"));
      if (prMap[prKey] !== undefined && score > prMap[prKey]) {
        prKeys.add(`${w.id}:${idx}`);
      }
      if (prMap[prKey] === undefined || score > prMap[prKey]) {
        prMap[prKey] = score;
      }
    });
  });

  const sortedWorkoutsAsc = [...state.workouts].sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || 0) - (b.updatedAt || 0));
  let latestEx = null;
  const exEntries = [];
  sortedWorkoutsAsc.forEach(w => {
    (w.exercises || []).filter(e => e.name === selectedExercise).forEach(e => {
      latestEx = e;
      exEntries.push({ w, e });
    });
  });
  const exUnit = latestEx && latestEx.unit === "sec" ? "сек." : "повт.";
  const exPoints = exEntries.map(({ w, e }) => {
    const vol = (Number(e.sets) || 1) * (Number(e.reps) || 1);
    const uShort = e.unit === "sec" ? "с" : "";
    const uFull = e.unit === "sec" ? "сек." : "повт.";
    return {
      label: w.date.slice(5),
      value: vol,
      tip: `${w.date}: ${e.sets}×${e.reps}${uShort} (${vol} ${uFull}) ${e.load || ""}`.trim()
    };
  });
  const exSvg = renderLineChart(exPoints, "var(--accent)", exUnit, null, true);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Тренировки и тело</h1>
        <div class="page-sub">Шаблоны тренировок, лог упражнений, вес и состав тела</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" onclick="openWorkoutModal()">+ Тренировка</button>
        <button class="btn" onclick="openTemplateModal()">📋 + Шаблон</button>
        <button class="btn" onclick="openBodyModal()">⚖️ Замер тела</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h2 class="card-title">📋 Шаблоны тренировок (запуск в 1 клик)</h2>
        <button class="btn btn-xs" onclick="openTemplateModal()">+ Создать шаблон</button>
      </div>
      ${(state.workoutTemplates || []).length ? `
        <div class="grid-3">
          ${state.workoutTemplates.map(tpl => `
            <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
              <div>
                <div style="font-weight:600;margin-bottom:4px;">${esc(tpl.title)}</div>
                <div class="text-muted" style="font-size:12px;">
                  ${tpl.exercises.map(e => `${esc(e.name)} (${e.sets}×${e.reps}${e.unit === "sec" ? "с" : ""})`).join(" • ")}
                </div>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn btn-xs btn-primary" style="flex:1;" onclick="openWorkoutModal('${tpl.id}')">▶ Начать</button>
                <button class="btn btn-xs" onclick="openTemplateModal('${tpl.id}')">✎</button>
                <button class="btn btn-xs btn-danger" onclick="deleteTemplate('${tpl.id}')">✕</button>
              </div>
            </div>
          `).join("")}
        </div>
      ` : `<div class="empty-state" style="padding:12px;">Создайте шаблон, чтобы не вводить упражнения вручную каждый раз</div>`}
    </div>

    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">⚖️ Динамика веса</h2>
          <button class="btn btn-xs" onclick="setTargetWeightPrompt()">🎯 ${targetW ? `Цель: ${targetW} кг` : "Задать цель"}</button>
        </div>
        ${sortedMetrics.length ? weightSvg : `<div class="empty-state">Добавьте хотя бы один замер веса</div>`}
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📈 Прогресс упражнения</h2>
          ${allExNames.length ? `<select style="width:auto;" onchange="setSelectedExercise(this.value)">
            ${allExNames.map(n => `<option value="${esc(n)}" ${n === selectedExercise ? "selected" : ""}>${esc(n)}</option>`).join("")}
          </select>` : ""}
        </div>
        ${exPoints.length ? exSvg : `<div class="empty-state">Нет данных по выбранному упражнению</div>`}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h2 class="card-title">История тренировок</h2></div>
        ${state.workouts.length ? [...state.workouts].sort((a,b) => b.date.localeCompare(a.date)).map(w => `
          <div class="list-item" style="align-items:flex-start;">
            <div>
              <div style="font-weight:600;">${esc(w.title)} <span class="text-muted" style="font-weight:400;">(${w.date})</span></div>
              <div style="margin-top:5px;display:flex;flex-direction:column;gap:3px;font-size:13px;">
                ${w.exercises.map((e, idx) => `<span>• ${esc(e.name)}: <b>${e.sets}×${e.reps}${e.unit === "sec" ? "с" : ""}</b> ${e.load ? `<span class="text-muted">(${esc(e.load)})</span>` : ""} ${prKeys.has(`${w.id}:${idx}`) ? `<span class="badge badge-amber" style="padding:1px 6px;font-size:10.5px;">🏆 Рекорд</span>` : ""}</span>`).join("")}
              </div>
            </div>
            <button class="btn btn-xs btn-danger" onclick="deleteWorkout('${w.id}')">✕</button>
          </div>
        `).join("") : `<div class="empty-state">Тренировок пока нет</div>`}
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Замеры тела</h2></div>
        ${state.bodyMetrics.length ? [...state.bodyMetrics].sort((a,b) => b.date.localeCompare(a.date)).map(m => `
          <div class="list-item">
            <div>
              <strong>${m.weight} кг</strong>
              <span class="text-muted" style="font-size:12px;">
                ${m.fat ? ` • Жир: ${m.fat}%` : ""}${m.muscle ? ` • Мышцы: ${m.muscle}%` : ""}
              </span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="text-muted" style="font-size:12px;">${m.date}</span>
              <button class="btn btn-xs btn-danger" onclick="deleteBodyMetric('${m.id}')">✕</button>
            </div>
          </div>
        `).join("") : `<div class="empty-state">Замеров пока нет</div>`}
      </div>
    </div>
  `;
}

function renderLineChart(points, color, unit, targetValue = null, isInteger = false) {
  if (!points.length) return "";
  const W = 520, H = 190, padL = 44, padR = 16, padT = 18, padB = 28;
  const cw = W - padL - padR, ch = H - padT - padB;
  const vals = points.map(p => p.value);
  if (targetValue !== null && !isNaN(targetValue)) vals.push(targetValue);
  const minV = Math.min(...vals), maxV = Math.max(...vals);
  const span = maxV - minV || 1;
  let lo, hi;
  if (isInteger) {
    const pad = Math.max(1, span * 0.15);
    lo = Math.max(0, Math.floor(minV - pad));
    hi = Math.ceil(maxV + pad);
    if (hi <= lo) hi = lo + 2;
  } else {
    lo = Math.max(0, minV - span * 0.15);
    hi = maxV + span * 0.15;
  }
  const fmtTick = (v) => isInteger ? String(Math.round(v)) : v.toFixed(1);
  const midVal = (lo + hi) / 2;
  const midLabel = isInteger
    ? (Math.round(midVal) !== lo && Math.round(midVal) !== hi ? String(Math.round(midVal)) : "")
    : midVal.toFixed(1);

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? padL + cw / 2 : padL + (i / (points.length - 1)) * cw;
    const y = padT + ch - ((p.value - lo) / (hi - lo)) * ch;
    return { ...p, x, y };
  });

  let targetLine = "";
  if (targetValue !== null && !isNaN(targetValue)) {
    const ty = padT + ch - ((targetValue - lo) / (hi - lo)) * ch;
    targetLine = `
      <line x1="${padL}" y1="${ty}" x2="${W - padR}" y2="${ty}" stroke="var(--green)" stroke-width="1.5" stroke-dasharray="5,4" />
      <text x="${W - padR - 4}" y="${Math.max(padT + 10, ty - 4)}" text-anchor="end" fill="var(--green)" font-size="10" font-weight="600">Цель: ${targetValue} ${unit}</text>
    `;
  }

  const labelStep = points.length > 7 ? Math.ceil((points.length - 1) / 6) : 1;
  const shouldShowX = (i) => {
    if (points.length <= 7) return true;
    if (i === 0 || i === points.length - 1) return true;
    return i % labelStep === 0 && (points.length - 1 - i) >= Math.ceil(labelStep / 2);
  };

  const poly = coords.map(c => `${c.x},${c.y}`).join(" ");
  return `
    <div class="chart-wrap">
      <svg class="svg-chart" viewBox="0 0 ${W} ${H}">
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3,3" />
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">${fmtTick(hi)}</text>
        <line x1="${padL}" y1="${padT + ch / 2}" x2="${W - padR}" y2="${padT + ch / 2}" stroke="var(--border)" stroke-dasharray="3,3" opacity="0.7" />
        ${midLabel ? `<text x="${padL - 6}" y="${padT + ch / 2 + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">${midLabel}</text>` : ""}
        <line x1="${padL}" y1="${padT + ch}" x2="${W - padR}" y2="${padT + ch}" stroke="var(--border)" />
        <text x="${padL - 6}" y="${padT + ch + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">${fmtTick(lo)}</text>
        ${targetLine}
        ${coords.length > 1 ? `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${poly}" />` : ""}
        ${coords.map((c, i) => `
          <circle cx="${c.x}" cy="${c.y}" r="4.5" fill="${color}"><title>${esc(c.tip)}</title></circle>
          ${shouldShowX(i) ? `<text x="${c.x}" y="${H - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${c.label}</text>` : ""}
        `).join("")}
      </svg>
    </div>
  `;
}

// --- SLEEP TRACKER ---
function avgClockTime(hhmmList) {
  if (!hhmmList || !hhmmList.length) return "—";
  let sumSin = 0, sumCos = 0, count = 0;
  hhmmList.forEach(str => {
    if (!str || !str.includes(":")) return;
    const [h, m] = str.split(":").map(Number);
    if (isNaN(h) || isNaN(m)) return;
    const angle = ((h * 60 + m) / 1440) * 2 * Math.PI;
    sumSin += Math.sin(angle);
    sumCos += Math.cos(angle);
    count++;
  });
  if (!count || (Math.abs(sumSin) < 1e-9 && Math.abs(sumCos) < 1e-9)) return "—";
  let avgAngle = Math.atan2(sumSin, sumCos);
  if (avgAngle < 0) avgAngle += 2 * Math.PI;
  const totalMin = Math.round((avgAngle / (2 * Math.PI)) * 1440) % 1440;
  return `${String(Math.floor(totalMin / 60)).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
}

function renderSleep() {
  if (!/^\d{4}-\d{2}$/.test(sleepMonth || "")) sleepMonth = todayISO().slice(0, 7);
  const [yr, mo] = sleepMonth.split("-").map(Number);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const monthLogs = state.sleepLogs.filter(s => s.date.startsWith(sleepMonth));

  const avgDur = monthLogs.length
    ? monthLogs.reduce((s, l) => s + calcSleepDurationMin(l.bedtime, l.waketime), 0) / monthLogs.length : 0;
  const avgBedStr = avgClockTime(monthLogs.map(l => l.bedtime));
  const avgWakeStr = avgClockTime(monthLogs.map(l => l.waketime));
  const ratedLogs = monthLogs.filter(l => l.quality);
  const avgQual = ratedLogs.length
    ? (ratedLogs.reduce((s, l) => s + Number(l.quality), 0) / ratedLogs.length).toFixed(1) : null;

  const W = 780, H = 310, padL = 52, padR = 16, padT = 18, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB;
  const yTicksData = [
    { label: "12:01", min: 0 },
    { label: "16:00", min: timeToSleepAxisMin("16:00") },
    { label: "20:00", min: timeToSleepAxisMin("20:00") },
    { label: "00:00", min: timeToSleepAxisMin("00:00") },
    { label: "04:00", min: timeToSleepAxisMin("04:00") },
    { label: "08:00", min: timeToSleepAxisMin("08:00") },
    { label: "12:00", min: 1439 }
  ];

  const yGrid = yTicksData.map(tk => {
    const y = padT + ch - (tk.min / 1439) * ch;
    const isMidnight = tk.label === "00:00";
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${isMidnight ? "var(--accent)" : "var(--border)"}" stroke-dasharray="${isMidnight ? "4,3" : "2,3"}" opacity="${isMidnight ? "0.7" : "1"}" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="${isMidnight ? "var(--accent)" : "var(--text-muted)"}" font-size="10.5">${tk.label}</text>
    `;
  }).join("");

  const colW = cw / daysInMonth;
  const barW = Math.max(7, colW * 0.56);
  let barsSvg = "";

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${sleepMonth}-${String(d).padStart(2, "0")}`;
    const cx = padL + (d - 0.5) * colW;
    if (d === 1 || d % 2 === 0 || d === daysInMonth) {
      barsSvg += `<text x="${cx}" y="${H - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${d}</text>`;
    }
    const log = monthLogs.find(l => l.date === iso);
    if (log) {
      const bedAx = timeToSleepAxisMin(log.bedtime);
      const wakeAx = timeToSleepAxisMin(log.waketime);
      const dur = calcSleepDurationMin(log.bedtime, log.waketime);
      const color = dur >= 420 ? "var(--green)" : dur >= 360 ? "var(--accent)" : "var(--amber)";
      const qStr = log.quality ? ` | Качество: ${log.quality}/5` : "";
      const tStr = (log.tags && log.tags.length) ? ` | ${log.tags.join(", ")}` : "";
      const tipData = esc(`${log.date} | ${log.bedtime}→${log.waketime} (${fmtDuration(dur)})${qStr}${tStr}`);

      if (wakeAx >= bedAx) {
        const yTop = padT + ch - (wakeAx / 1439) * ch;
        const yBot = padT + ch - (bedAx / 1439) * ch;
        barsSvg += `<rect x="${cx - barW / 2}" y="${yTop}" width="${barW}" height="${Math.max(4, yBot - yTop)}" rx="4" fill="${color}" style="cursor:pointer;" data-tip="${tipData}" onmousemove="showSleepTip(event,this.dataset.tip)" onmouseleave="hideSleepTip()" onclick="showSleepTip(event,this.dataset.tip)"></rect>`;
      } else {
        const y1Top = padT, y1Bot = padT + ch - (bedAx / 1439) * ch;
        const y2Top = padT + ch - (wakeAx / 1439) * ch, y2Bot = padT + ch;
        barsSvg += `
          <rect x="${cx - barW / 2}" y="${y1Top}" width="${barW}" height="${Math.max(3, y1Bot - y1Top)}" rx="3" fill="${color}" data-tip="${tipData}" onmousemove="showSleepTip(event,this.dataset.tip)" onmouseleave="hideSleepTip()" onclick="showSleepTip(event,this.dataset.tip)"></rect>
          <rect x="${cx - barW / 2}" y="${y2Top}" width="${barW}" height="${Math.max(3, y2Bot - y2Top)}" rx="3" fill="${color}" data-tip="${tipData}" onmousemove="showSleepTip(event,this.dataset.tip)" onmouseleave="hideSleepTip()" onclick="showSleepTip(event,this.dataset.tip)"></rect>
        `;
      }
    }
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Трекер сна</h1>
        <div class="page-sub">Ось Y: снизу 12:01 → центр 00:00 → верх 12:00 • оценки качества и теги</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <input type="month" value="${sleepMonth}" style="width:auto;" onchange="setSleepMonth(this.value)" />
        <button class="btn btn-primary" onclick="openSleepModal()">+ Запись сна</button>
      </div>
    </div>

    <div class="grid-4" style="margin-bottom:16px;">
      <div class="card">
        <div class="kpi-label">Средняя длительность</div>
        <div class="kpi-value">${monthLogs.length ? fmtDuration(avgDur) : "—"}</div>
        <div class="kpi-sub">Записей: ${monthLogs.length}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Среднее качество</div>
        <div class="kpi-value">${avgQual ? `⭐ ${avgQual} / 5` : "—"}</div>
        <div class="kpi-sub">Оценено ночей: ${ratedLogs.length}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Средний отбой</div>
        <div class="kpi-value">${avgBedStr}</div>
        <div class="kpi-sub">Время засыпания</div>
      </div>
      <div class="card">
        <div class="kpi-label">Средний подъём</div>
        <div class="kpi-value">${avgWakeStr}</div>
        <div class="kpi-sub">Время пробуждения</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h2 class="card-title">График сна за месяц (${sleepMonth})</h2>
        <div style="display:flex;gap:10px;font-size:12px;">
          <span style="color:var(--green);">■ ≥ 7ч</span>
          <span style="color:var(--accent);">■ 6–7ч</span>
          <span style="color:var(--amber);">■ &lt; 6ч</span>
        </div>
      </div>
      <div class="chart-wrap chart-wrap-wide">
        <svg class="svg-chart" viewBox="0 0 ${W} ${H}">${yGrid}${barsSvg}</svg>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2 class="card-title">Записи за ${sleepMonth}</h2></div>
      ${monthLogs.length ? [...monthLogs].sort((a,b) => b.date.localeCompare(a.date)).map(l => `
        <div class="list-item">
          <div>
            <div><strong>${l.date}</strong> • <span class="text-muted">${l.bedtime} → ${l.waketime}</span></div>
            ${(l.tags && l.tags.length) ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">${l.tags.map(tg => `<span class="badge badge-cyan">${esc(tg)}</span>`).join("")}</div>` : ""}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
            ${l.quality ? `<span class="badge badge-amber">⭐ ${l.quality}/5</span>` : ""}
            <span class="badge badge-accent">${fmtDuration(calcSleepDurationMin(l.bedtime, l.waketime))}</span>
            <button class="btn btn-xs btn-danger" onclick="deleteSleep('${l.id}')">✕</button>
          </div>
        </div>
      `).join("") : `<div class="empty-state">За этот месяц записей сна нет</div>`}
    </div>
  `;
}


// --- CROSS-ANALYTICS & MONTHLY REVIEW (ИНСАЙТЫ) ---
function renderInsights() {
  const base = state.settings.baseCurrency;
  if (!/^\d{4}-\d{2}$/.test(insightsMonth || "")) insightsMonth = todayISO().slice(0, 7);
  const m = insightsMonth;

  // ========== 1. ИТОГИ МЕСЯЦА ==========
  const mTx = state.transactions.filter(tx => tx.date.startsWith(m));
  const mInc = mTx.filter(tx => tx.type === "income").reduce((s, tx) => s + convertAmount(tx.amount, tx.currency, base), 0);
  const mExp = mTx.filter(tx => tx.type === "expense").reduce((s, tx) => s + convertAmount(tx.amount, tx.currency, base), 0);
  const mSav = mInc - mExp;
  const savRate = mInc > 0 ? Math.round((mSav / mInc) * 100) : 0;

  // Sleep summary for month
  const mSleep = state.sleepLogs.filter(s => s.date.startsWith(m));
  const avgSleepMin = mSleep.length ? mSleep.reduce((s, l) => s + calcSleepDurationMin(l.bedtime, l.waketime), 0) / mSleep.length : 0;
  const mSleepRated = mSleep.filter(l => l.quality);
  const avgSleepQ = mSleepRated.length ? (mSleepRated.reduce((s, l) => s + Number(l.quality), 0) / mSleepRated.length).toFixed(1) : null;

  // Workouts & weight delta for month
  const mWorkouts = state.workouts.filter(w => w.date.startsWith(m));
  const mMetrics = state.bodyMetrics.filter(bm => bm.date.startsWith(m)).sort((a, b) => a.date.localeCompare(b.date));
  const weightDelta = mMetrics.length >= 2 ? (Number(mMetrics[mMetrics.length - 1].weight) - Number(mMetrics[0].weight)).toFixed(1) : null;

  // Habits completion % for month
  const [yr, mo] = m.split("-").map(Number);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const tIso = todayISO();
  let totalSched = 0, totalDone = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${m}-${String(d).padStart(2, "0")}`;
    if (iso > tIso) break;
    const sched = state.habits.filter(h => isHabitScheduled(h, iso));
    totalSched += sched.length;
    totalDone += sched.filter(h => isHabitDone(h, iso)).length;
  }
  const habitPct = totalSched > 0 ? Math.round((totalDone / totalSched) * 100) : 0;

  // Day ratings for month
  const mCheckins = Object.entries(state.dailyCheckins || {})
    .filter(([d, c]) => d.startsWith(m) && c && c.rating > 0)
    .sort((a, b) => b[1].rating - a[1].rating || b[0].localeCompare(a[0]));
  const avgMonthRating = mCheckins.length
    ? (mCheckins.reduce((s, [_, c]) => s + Number(c.rating), 0) / mCheckins.length).toFixed(2) : null;
  const bestDay = mCheckins.length ? mCheckins[0] : null;

  // ========== 2. СОН ↔ ОЦЕНКА ДНЯ ==========
  const checkinsMap = state.dailyCheckins || {};
  const sleepFiltered = insightsScope === "month" ? mSleep : state.sleepLogs;
  const sleepBuckets = {
    low: { label: "Недосып (< 6ч)", ratings: [], color: "var(--red)" },
    mid: { label: "Средне (6–7ч)", ratings: [], color: "var(--amber)" },
    good: { label: "Хороший сон (≥ 7ч)", ratings: [], color: "var(--green)" }
  };
  const sleepQualBuckets = {
    low: { label: "Качество сна 1–3 ⭐", ratings: [], color: "var(--amber)" },
    high: { label: "Качество сна 4–5 ⭐", ratings: [], color: "var(--green)" }
  };
  let sleepPairsCount = 0;
  sleepFiltered.forEach(s => {
    const ch = checkinsMap[s.date];
    if (!ch || !ch.rating) return;
    sleepPairsCount++;
    const dur = calcSleepDurationMin(s.bedtime, s.waketime);
    const r = Number(ch.rating);
    if (dur < 360) sleepBuckets.low.ratings.push(r);
    else if (dur < 420) sleepBuckets.mid.ratings.push(r);
    else sleepBuckets.good.ratings.push(r);

    if (s.quality) {
      if (Number(s.quality) >= 4) sleepQualBuckets.high.ratings.push(r);
      else sleepQualBuckets.low.ratings.push(r);
    }
  });

  const avgArr = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  const avgGoodSleep = avgArr(sleepBuckets.good.ratings);
  const avgLowSleep = avgArr(sleepBuckets.low.ratings);
  let sleepInsightText = "";
  if (avgGoodSleep !== null && avgLowSleep !== null) {
    const rawDiff = avgGoodSleep - avgLowSleep;
    const diffNum = Math.round(rawDiff * 10) / 10;
    const diffStr = Math.abs(diffNum) < 0.05 ? "0.0" : diffNum.toFixed(1);
    sleepInsightText = diffNum > 0
      ? `В дни со сном ≥ 7ч твоя оценка дня в среднем выше на <b>+${diffStr}</b> балла по сравнению с недосыпом (&lt; 6ч).`
      : `Существенной разницы между недосыпом и сном ≥ 7ч пока не выявлено (${diffStr} балла).`;
  } else if (sleepPairsCount > 0) {
    sleepInsightText = `Собрано ${sleepPairsCount} совпадений сна и оценки дня. Записывай сон и оценку дня чаще для точного сравнения всех диапазонов.`;
  }

  // ========== 3. ПРИВЫЧКИ ↔ НАСТРОЕНИЕ ==========
  const ratedDates = Object.entries(checkinsMap)
    .filter(([d, c]) => c && c.rating > 0 && (insightsScope === "all" || d.startsWith(m)));

  const habitCorrs = state.habits.map(h => {
    const doneRatings = [];
    const missRatings = [];
    ratedDates.forEach(([d, c]) => {
      if (isHabitDone(h, d)) doneRatings.push(Number(c.rating));
      else if (isHabitScheduled(h, d)) missRatings.push(Number(c.rating));
    });
    const avgDone = avgArr(doneRatings);
    const avgMiss = avgArr(missRatings);
    const delta = (avgDone !== null && avgMiss !== null) ? (avgDone - avgMiss) : null;
    return {
      id: h.id, name: h.name, emoji: h.emoji || "⚡",
      doneCount: doneRatings.length, missCount: missRatings.length,
      avgDone, avgMiss, delta
    };
  }).filter(x => x.doneCount > 0 || x.missCount > 0)
    .sort((a, b) => (b.delta ?? -99) - (a.delta ?? -99));

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Кросс-аналитика и итоги</h1>
        <div class="page-sub">Связь сна, привычек, настроения и финансового результата</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input type="month" value="${insightsMonth}" style="width:auto;" onchange="setInsightsMonth(this.value)" />
        <div style="display:flex;gap:4px;">
          <button class="btn btn-sm ${insightsScope === "all" ? "btn-primary" : ""}" onclick="setInsightsScope('all')">За всё время</button>
          <button class="btn btn-sm ${insightsScope === "month" ? "btn-primary" : ""}" onclick="setInsightsScope('month')">За ${insightsMonth}</button>
        </div>
      </div>
    </div>

    <div class="stack">
      <!-- ИТОГИ МЕСЯЦА -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📅 Итоги месяца (${insightsMonth})</h2>
          <span class="badge badge-accent">Monthly Review</span>
        </div>
        <div class="grid-4" style="margin-bottom:12px;">
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Финансовый итог</div>
            <div class="kpi-value ${mSav >= 0 ? "text-green" : "text-red"}" style="font-size:18px;">${mSav >= 0 ? "+" : "−"}${fmtMoney(Math.abs(mSav), base)}</div>
            <div class="kpi-sub">Доходы: ${fmtMoney(mInc, base)}<br/>Расходы: ${fmtMoney(mExp, base)}${mInc > 0 ? `<br/>Сбережения: <b>${savRate}%</b>` : ""}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Привычки</div>
            <div class="kpi-value" style="font-size:18px;">${habitPct}%</div>
            <div class="progress-bar" style="margin:6px 0;"><div class="progress-fill" style="width:${habitPct}%;background:var(--green);"></div></div>
            <div class="kpi-sub">Выполнено: ${totalDone} из ${totalSched}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Сон и восстановление</div>
            <div class="kpi-value" style="font-size:18px;">${mSleep.length ? fmtDuration(avgSleepMin) : "—"}</div>
            <div class="kpi-sub">Ночей: ${mSleep.length}${avgSleepQ ? `<br/>Качество: <b>⭐ ${avgSleepQ}/5</b>` : ""}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Спорт и настроение</div>
            <div class="kpi-value" style="font-size:18px;">🏋️ ${mWorkouts.length} • ${avgMonthRating ? `⭐ ${avgMonthRating}` : "—"}</div>
            <div class="kpi-sub">
              Тренировок: ${mWorkouts.length}${weightDelta !== null ? ` • Вес: <b>${Number(weightDelta) > 0 ? "+" : ""}${weightDelta} кг</b>` : ""}
              <br/>Оценённых дней: ${mCheckins.length}
            </div>
          </div>
        </div>
        ${bestDay ? `
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font-size:13px;">
            🏆 <b>Лучший день месяца:</b> ${bestDay[0]} (⭐ ${bestDay[1].rating}/5)${bestDay[1].note ? ` — «${esc(bestDay[1].note)}»` : ""}
          </div>
        ` : ""}
      </div>

      <div class="grid-2">
        <!-- СОН <-> ОЦЕНКА ДНЯ -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">🌙 Сон ↔ Оценка дня</h2>
            <span class="text-muted" style="font-size:12px;">Совпадений: ${sleepPairsCount}</span>
          </div>
          ${sleepPairsCount > 0 ? `
            ${sleepInsightText ? `<div style="background:var(--accent-soft);border:1px solid rgba(99,102,241,0.3);border-radius:10px;padding:10px 12px;font-size:12.5px;margin-bottom:12px;">💡 ${sleepInsightText}</div>` : ""}
            <div class="stack" style="gap:10px;">
              ${Object.values(sleepBuckets).map(b => {
                const avg = avgArr(b.ratings);
                const pct = avg !== null ? Math.round((avg / 5) * 100) : 0;
                return `
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px;">
                      <span><b>${b.label}</b> <span class="text-muted">(${b.ratings.length} дн.)</span></span>
                      <span>${avg !== null ? `<b>⭐ ${avg.toFixed(2)} / 5</b>` : `<span class="text-muted">нет данных</span>`}</span>
                    </div>
                    <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${b.color};"></div></div>
                  </div>
                `;
              }).join("")}
            </div>
            <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12.5px;">
              ${Object.values(sleepQualBuckets).map(b => {
                const avg = avgArr(b.ratings);
                return `<span>${b.label}: <b>${avg !== null ? `${avg.toFixed(1)}/5` : "—"}</b> <span class="text-muted">(${b.ratings.length})</span></span>`;
              }).join("")}
            </div>
          ` : `<div class="empty-state">Записывай и сон, и оценку дня в «Привычках» — здесь автоматически появится зависимость настроения от длительности сна.</div>`}
        </div>

        <!-- ПРИВЫЧКИ <-> НАСТРОЕНИЕ -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">⚡ Привычки ↔ Настроение</h2>
            <span class="text-muted" style="font-size:12px;">Оценённых дней: ${ratedDates.length}</span>
          </div>
          ${habitCorrs.length ? `
            <div class="stack" style="gap:10px;">
              ${habitCorrs.map(hc => {
                const badge = hc.delta !== null
                  ? `<span class="badge ${hc.delta > 0.05 ? "badge-green" : hc.delta < -0.05 ? "badge-red" : "badge-accent"}">${hc.delta > 0 ? "+" : ""}${hc.delta.toFixed(2)} к оценке</span>`
                  : `<span class="badge badge-accent">мало данных</span>`;
                return `
                  <div style="padding-bottom:10px;border-bottom:1px solid var(--border);">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap;">
                      <span>${esc(hc.emoji || "⚡")} <b>${esc(hc.name)}</b></span>
                      ${badge}
                    </div>
                    <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted);flex-wrap:wrap;gap:6px;">
                      <span>Выполнена (${hc.doneCount} дн.): <b style="color:var(--green);">${hc.avgDone !== null ? `⭐ ${hc.avgDone.toFixed(2)}` : "—"}</b></span>
                      <span>Пропущена (${hc.missCount} дн.): <b style="color:var(--text);">${hc.avgMiss !== null ? `⭐ ${hc.avgMiss.toFixed(2)}` : "—"}</b></span>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          ` : `<div class="empty-state">Оценивай качество дня в разделе «Привычки» — система покажет, какие привычки сильнее всего поднимают твоё настроение.</div>`}
        </div>
      </div>
    </div>
  `;
}

// =========================================================================
// 8. МОДАЛЬНЫЕ ОКНА И ДЕЙСТВИЯ
// =========================================================================
function openModal(html) {
  document.getElementById("modal-content").innerHTML = html;
  document.getElementById("modal-backdrop").classList.add("open");
}
let restTimerInterval = null;
let restTimerSec = 90;
let restTimerPreset = 90;
let restTimerRunning = false;

function stopRestTimerInternal() {
  if (restTimerInterval) { clearInterval(restTimerInterval); restTimerInterval = null; }
  restTimerRunning = false;
}

window.closeModal = function() {
  stopRestTimerInternal();
  document.getElementById("modal-backdrop").classList.remove("open");
};
function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[m]));
}

// Mobile FAB
window.toggleFab = function(force = null) {
  const menu = document.getElementById("fab-menu");
  const btn = document.getElementById("fab-main");
  const bd = document.getElementById("fab-backdrop");
  const next = force !== null ? force : !menu.classList.contains("open");
  menu.classList.toggle("open", next);
  btn.classList.toggle("open", next);
  bd.classList.toggle("open", next);
};

// Navigation
window.goPage = function(page) {
  flushUnsavedDayNote();
  if (window.hideSleepTip) window.hideSleepTip();
  currentPage = page;
  document.querySelectorAll(".nav-btn, .mobile-nav-btn").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
};
document.querySelectorAll(".nav-btn, .mobile-nav-btn").forEach(b => b.addEventListener("click", () => goPage(b.dataset.page)));

// Theme
window.toggleTheme = function() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(THEME_KEY, next);
  document.getElementById("meta-theme-color").content = next === "dark" ? "#0f1117" : "#f3f5fa";
  applyAccent(localStorage.getItem(ACCENT_KEY) || "indigo");
};
const savedTheme = localStorage.getItem(THEME_KEY);
if (savedTheme) {
  document.documentElement.dataset.theme = savedTheme;
  document.getElementById("meta-theme-color").content = savedTheme === "dark" ? "#0f1117" : "#f3f5fa";
}
applyAccent(localStorage.getItem(ACCENT_KEY) || "indigo");

function updatePrivacyUI() {
  const icon = privacyMode ? "🙈" : "👁";
  const dBtn = document.getElementById("desktop-privacy-btn");
  const mBtn = document.getElementById("mobile-privacy-btn");
  if (dBtn) { dBtn.textContent = icon; dBtn.title = privacyMode ? "Показать суммы" : "Скрыть суммы"; }
  if (mBtn) { mBtn.textContent = icon; mBtn.title = privacyMode ? "Показать суммы" : "Скрыть суммы"; }
}
window.togglePrivacy = function() {
  privacyMode = !privacyMode;
  localStorage.setItem(PRIVACY_KEY, privacyMode ? "1" : "0");
  updatePrivacyUI();
  render();
};
updatePrivacyUI();

window.requestNotifPermission = async function() {
  if (!("Notification" in window)) return alert("Браузер не поддерживает уведомления.");
  const res = await Notification.requestPermission();
  if (res === "granted") {
    checkBrowserNotifications();
    render();
  }
};

// --- Finance actions ---
window.setFinanceTab = (t) => { financeTab = t; render(); };
window.setAnalyticsMonth = (m) => { analyticsMonth = /^\d{4}-\d{2}$/.test(m || "") ? m : todayISO().slice(0, 7); render(); };
window.setHistoryFilter = (key, val) => {
  historyFilter[key] = val;
  if (key === "query") {
    const container = document.getElementById("history-results");
    const countEl = document.getElementById("history-count");
    if (container) {
      const res = renderFinanceHistoryResults();
      container.innerHTML = res.html;
      if (countEl) countEl.textContent = res.count;
      return;
    }
  }
  render();
};
window.changeBaseCurrency = (c) => { state.settings.baseCurrency = c; state.settingsUpdatedAt = Date.now(); saveState(); };

window.openAccountModal = function(editId = null) {
  const acc = editId ? state.accounts.find(a => a.id === editId) : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${acc ? "Редактировать счёт" : "Новый счёт / вклад"}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveAccount(event, '${editId || ""}')">
      <div class="field"><label>Название</label><input id="acc-name" required value="${esc(acc?.name || "")}" placeholder="Например: Карта, Вклад 18%" /></div>
      <div class="form-row">
        <div class="field">
          <label>Тип</label>
          <select id="acc-type" onchange="document.getElementById('dep-fields').style.display=this.value==='deposit'?'grid':'none'">
            <option value="account" ${acc?.type !== "deposit" ? "selected" : ""}>Счёт / Карта</option>
            <option value="deposit" ${acc?.type === "deposit" ? "selected" : ""}>Вклад</option>
          </select>
        </div>
        <div class="field">
          <label>Валюта</label>
          <select id="acc-cur">
            ${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(acc?.currency || state.settings.baseCurrency) === c ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="field"><label>Текущий баланс</label><input id="acc-bal" type="number" step="0.01" required value="${acc?.balance ?? 0}" /></div>
      <div id="dep-fields" class="form-row" style="display:${acc?.type === "deposit" ? "grid" : "none"};">
        <div class="field"><label>Дата окончания вклада</label><input id="acc-end" type="date" value="${acc?.endDate || ""}" /></div>
        <div class="field"><label>Ставка (% годовых)</label><input id="acc-rate" type="number" step="0.1" value="${acc?.rate || ""}" placeholder="18" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить</button>
    </form>
  `);
};

window.saveAccount = function(e, editId) {
  e.preventDefault();
  const existing = editId ? state.accounts.find(a => a.id === editId) : null;
  const now = Date.now();
  const newBalance = roundMoney(document.getElementById("acc-bal").value);
  const obj = {
    id: editId || uid(),
    name: document.getElementById("acc-name").value.trim(),
    type: document.getElementById("acc-type").value,
    currency: document.getElementById("acc-cur").value,
    balance: newBalance,
    archived: existing ? Boolean(existing.archived) : false,
    balanceEditedAt: (!existing || roundMoney(existing.balance) !== newBalance) ? now : (existing.balanceEditedAt || 0),
    endDate: document.getElementById("acc-end").value || "",
    rate: Number(document.getElementById("acc-rate").value) || 0,
    updatedAt: now
  };
  if (editId) state.accounts = state.accounts.map(a => a.id === editId ? obj : a);
  else state.accounts.push(obj);
  closeModal();
  saveState();
};

window.deleteAccount = function(id) {
  if (!confirm("Удалить счёт?")) return;
  markDeleted(id);
  state.accounts = state.accounts.filter(a => a.id !== id);
  saveState();
};

window.openTxModal = function(editId = null) {
  const tx = editId ? state.transactions.find(t => t.id === editId) : null;
  const activeAccs = getOrderedAccounts();
  if (!tx && !activeAccs.length) {
    return alert("Нет активных счетов. Создайте счёт или верните существующий из архива.");
  }
  const accOptions = [...activeAccs];
  if (tx && tx.accountId && !accOptions.some(a => a.id === tx.accountId)) {
    const oldAcc = state.accounts.find(a => a.id === tx.accountId);
    if (oldAcc) accOptions.push(oldAcc);
  }
  const toAccOptions = [...activeAccs];
  if (tx && tx.toAccountId && !toAccOptions.some(a => a.id === tx.toAccountId)) {
    const oldToAcc = state.accounts.find(a => a.id === tx.toAccountId);
    if (oldToAcc) toAccOptions.push(oldToAcc);
  }
  if (!accOptions.length) {
    return alert("Нет доступных счетов для редактирования операции.");
  }
  const defAcc = activeAccs[0] || accOptions[0];
  const selAccId = tx ? (accOptions.some(a => a.id === tx.accountId) ? tx.accountId : defAcc.id) : defAcc.id;
  const selToAccId = tx?.toAccountId || (toAccOptions.find(a => a.id !== selAccId)?.id || toAccOptions[0]?.id || "");
  const selCur = tx ? tx.currency : defAcc.currency;
  const selType = tx ? tx.type : "expense";
  const isTransfer = selType === "transfer";

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${tx ? "Редактировать операцию" : "Новая операция"}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveTx(event, '${editId || ""}')">
      <div class="form-row">
        <div class="field">
          <label>Тип</label>
          <select id="tx-type" onchange="onTxTypeChange()">
            <option value="expense" ${selType === "expense" ? "selected" : ""}>Расход</option>
            <option value="income" ${selType === "income" ? "selected" : ""}>Доход</option>
            <option value="transfer" ${isTransfer ? "selected" : ""}>Перевод между счетами</option>
          </select>
        </div>
        <div class="field"><label>Дата</label><input id="tx-date" type="date" value="${tx?.date || todayISO()}" required /></div>
      </div>
      <div class="field">
        <label>Счёт</label>
        <select id="tx-acc" onchange="updateTxConversion()">
          ${accOptions.map(a => `<option value="${a.id}" ${a.id === selAccId ? "selected" : ""}>${esc(a.name)} (${a.currency})${a.archived ? " (архив)" : ""}${a.id === defAcc.id && !a.archived ? " ★" : ""}</option>`).join("")}
        </select>
      </div>
      <div class="field" id="tx-to-wrap" style="display:${isTransfer ? "block" : "none"};">
        <label>На счёт (для перевода)</label>
        <select id="tx-to-acc" onchange="updateTxConversion()">
          ${toAccOptions.map(a => `<option value="${a.id}" ${a.id === selToAccId ? "selected" : ""}>${esc(a.name)} (${a.currency})${a.archived ? " (архив)" : ""}</option>`).join("")}
        </select>
      </div>
      <div class="form-row">
        <div class="field"><label>Сумма</label><input id="tx-amt" type="number" step="0.01" min="0.01" required value="${tx?.amount ?? ""}" oninput="updateTxConversion()" placeholder="1000" /></div>
        <div class="field">
          <label>Валюта операции</label>
          <select id="tx-cur" onchange="updateTxConversion()">
            ${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${c === selCur ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}
          </select>
        </div>
      </div>
      <div id="tx-conv-box" style="display:none;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:11px;">
        <div style="font-size:12px;color:var(--accent);font-weight:600;margin-bottom:6px;">💱 Конвертация в валюту счёта</div>
        <div class="form-row">
          <div><label>Курс (1 ед. операции → счёт)</label><input id="tx-rate" type="number" step="0.0001" min="0.0001" oninput="updateTxConvFromRate()" /></div>
          <div><label>Итого по счёту</label><input id="tx-acc-amt" type="number" step="0.01" min="0.01" /></div>
        </div>
      </div>
      <div id="tx-to-conv-box" style="display:none;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:11px;">
        <div style="font-size:12px;color:var(--green);font-weight:600;margin-bottom:6px;" id="tx-to-conv-label">💱 Сумма зачисления на счёт получателя</div>
        <input id="tx-to-amt" type="number" step="0.01" min="0.01" />
      </div>
      <div class="form-row">
        <div class="field" id="tx-cat-wrap" style="display:${isTransfer ? "none" : "block"};">
          <label>Категория</label>
          <input id="tx-cat" value="${esc(isTransfer ? "" : (tx?.category || ""))}" placeholder="Продукты, Транспорт, Зарплата..." />
          <div class="chip-row">
            ${getFrequentCategories().map(c => `<button type="button" class="cat-chip" data-cat="${esc(c)}" onclick="document.getElementById('tx-cat').value=this.dataset.cat">${esc(c)}</button>`).join("")}
          </div>
        </div>
        <div class="field"><label>Комментарий</label><input id="tx-note" value="${esc(tx?.note || "")}" placeholder="Необязательно" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">${tx ? "Сохранить изменения" : "Добавить операцию"}</button>
    </form>
  `);
  updateTxConversion(tx);
};

window.onTxTypeChange = function() {
  const tr = document.getElementById("tx-type")?.value === "transfer";
  const toWrap = document.getElementById("tx-to-wrap");
  const catWrap = document.getElementById("tx-cat-wrap");
  if (toWrap) toWrap.style.display = tr ? "block" : "none";
  if (catWrap) catWrap.style.display = tr ? "none" : "block";
  updateTxConversion();
};

window.updateTxConversion = function(initialTx = null) {
  const type = document.getElementById("tx-type")?.value;
  const accId = document.getElementById("tx-acc")?.value;
  const acc = state.accounts.find(a => a.id === accId);
  const txCur = document.getElementById("tx-cur")?.value;
  const amt = Number(document.getElementById("tx-amt")?.value) || 0;
  const box = document.getElementById("tx-conv-box");
  if (!acc || !box) return;
  if (acc.currency !== txCur) {
    box.style.display = "block";
    if (initialTx && initialTx.accountId === accId && initialTx.currency === txCur && initialTx.accountAmount > 0) {
      const savedAccAmt = roundMoney(initialTx.accountAmount);
      const savedRate = initialTx.amount > 0 ? Number((initialTx.accountAmount / initialTx.amount).toFixed(4)) : Number(convertAmount(1, txCur, acc.currency).toFixed(4));
      document.getElementById("tx-rate").value = savedRate;
      document.getElementById("tx-acc-amt").value = savedAccAmt;
    } else {
      const rate = convertAmount(1, txCur, acc.currency);
      document.getElementById("tx-rate").value = Number(rate.toFixed(4));
      document.getElementById("tx-acc-amt").value = roundMoney(amt * rate);
    }
  } else {
    box.style.display = "none";
  }

  const toBox = document.getElementById("tx-to-conv-box");
  const toLabel = document.getElementById("tx-to-conv-label");
  const toAmtEl = document.getElementById("tx-to-amt");
  if (toBox && toAmtEl) {
    const toAccId = document.getElementById("tx-to-acc")?.value;
    const toAcc = state.accounts.find(a => a.id === toAccId);
    if (type === "transfer" && toAcc && toAcc.currency !== txCur) {
      toBox.style.display = "block";
      if (toLabel) toLabel.textContent = `💱 Сумма зачисления на «${toAcc.name}» (${toAcc.currency})`;
      if (initialTx && initialTx.toAccountId === toAcc.id && initialTx.currency === txCur && initialTx.toAccountAmount > 0) {
        toAmtEl.value = roundMoney(initialTx.toAccountAmount);
      } else {
        toAmtEl.value = roundMoney(convertAmount(amt, txCur, toAcc.currency));
      }
    } else {
      toBox.style.display = "none";
    }
  }
};

window.updateTxConvFromRate = function() {
  const amt = Number(document.getElementById("tx-amt")?.value) || 0;
  const rate = Number(document.getElementById("tx-rate")?.value) || 0;
  document.getElementById("tx-acc-amt").value = roundMoney(amt * rate);
};

function reverseTxBalance(tx) {
  const acc = state.accounts.find(a => a.id === tx.accountId);
  if (acc) {
    if (tx.type === "income") acc.balance = roundMoney(Number(acc.balance) - Number(tx.accountAmount || 0));
    else if (tx.type === "expense" || tx.type === "transfer") acc.balance = roundMoney(Number(acc.balance) + Number(tx.accountAmount || 0));
    acc.updatedAt = Date.now();
  }
  if (tx.type === "transfer" && tx.toAccountId) {
    const toAcc = state.accounts.find(a => a.id === tx.toAccountId);
    if (toAcc && toAcc.id !== tx.accountId) {
      const credit = (tx.toAccountAmount !== undefined && tx.toAccountAmount !== null && tx.toAccountAmount !== 0)
        ? Number(tx.toAccountAmount)
        : convertAmount(tx.amount, tx.currency, toAcc.currency);
      toAcc.balance = roundMoney(Number(toAcc.balance) - credit);
      toAcc.updatedAt = Date.now();
    }
  }
}

window.saveTx = function(e, editId) {
  e.preventDefault();
  const type = document.getElementById("tx-type").value;
  const accId = document.getElementById("tx-acc").value;
  const acc = state.accounts.find(a => a.id === accId);
  const amount = roundMoney(document.getElementById("tx-amt").value);
  const currency = document.getElementById("tx-cur").value;
  const date = document.getElementById("tx-date").value;
  let toAccountId = null, toAccountAmount = 0, toAcc = null;

  if (!acc) return alert("Счёт не найден.");
  if (!(amount > 0)) return alert("Введите сумму больше 0.");
  if (type === "transfer") {
    toAccountId = document.getElementById("tx-to-acc").value;
    if (!toAccountId || toAccountId === accId) {
      return alert("Для перевода выберите два разных счёта.");
    }
    toAcc = state.accounts.find(a => a.id === toAccountId);
    if (!toAcc) return alert("Счёт получателя не найден.");
  }

  let oldTx = null;
  let existingCreatedAt = null;
  if (editId) {
    oldTx = state.transactions.find(t => t.id === editId) || null;
    if (oldTx) {
      existingCreatedAt = oldTx.createdAt || oldTx.updatedAt || null;
      reverseTxBalance(oldTx);
    }
  }

  const now = Date.now();
  const customAccAmt = acc.currency !== currency ? roundMoney(document.getElementById("tx-acc-amt").value) : amount;
  const accountAmount = acc.currency !== currency
    ? (customAccAmt > 0 ? customAccAmt : roundMoney(convertAmount(amount, currency, acc.currency)))
    : amount;

  if (type === "income") acc.balance = roundMoney(Number(acc.balance) + accountAmount);
  else if (type === "expense") acc.balance = roundMoney(Number(acc.balance) - accountAmount);
  else if (type === "transfer" && toAcc) {
    acc.balance = roundMoney(Number(acc.balance) - accountAmount);
    const customToAmt = toAcc.currency !== currency ? roundMoney(document.getElementById("tx-to-amt")?.value) : amount;
    toAccountAmount = toAcc.currency !== currency
      ? (customToAmt > 0 ? customToAmt : roundMoney(convertAmount(amount, currency, toAcc.currency)))
      : amount;
    toAcc.balance = roundMoney(Number(toAcc.balance) + toAccountAmount);
    delete toAcc._demo;
    toAcc.updatedAt = now;
  }
  delete acc._demo;
  acc.updatedAt = now;

  const obj = {
    id: editId || uid(),
    date,
    type, accountId: accId, toAccountId, amount, currency, accountAmount, toAccountAmount,
    category: type === "transfer" ? "Перевод" : (document.getElementById("tx-cat").value.trim() || (type === "income" ? "Доход" : "Расход")),
    note: document.getElementById("tx-note").value.trim(),
    recurringId: oldTx?.recurringId || null,
    debtId: oldTx?.debtId || null,
    createdAt: existingCreatedAt || now,
    updatedAt: now
  };

  if (oldTx && oldTx.debtId) {
    const linkedDebt = (state.debts || []).find(d => d.id === oldTx.debtId);
    if (linkedDebt) {
      const oldInDebt = oldTx.currency === linkedDebt.currency ? Number(oldTx.amount) : convertAmount(oldTx.amount, oldTx.currency, linkedDebt.currency);
      const newInDebt = obj.currency === linkedDebt.currency ? Number(obj.amount) : convertAmount(obj.amount, obj.currency, linkedDebt.currency);
      if (Math.abs(newInDebt - oldInDebt) > 1e-9) {
        linkedDebt.paidAmount = Math.max(0, roundMoney((Number(linkedDebt.paidAmount) || 0) + (newInDebt - oldInDebt)));
        linkedDebt.updatedAt = now;
      }
    }
  }
  if (oldTx && oldTx.recurringId && oldTx.date.slice(0, 7) !== obj.date.slice(0, 7)) {
    const linkedRec = (state.recurring || []).find(r => r.id === oldTx.recurringId);
    if (linkedRec) {
      const oldMonth = oldTx.date.slice(0, 7);
      const newMonth = obj.date.slice(0, 7);
      const hasOtherInOld = state.transactions.some(t => t.id !== oldTx.id && t.date.startsWith(oldMonth) && t.recurringId === linkedRec.id);
      if (linkedRec.lastPaidMonth === oldMonth && !hasOtherInOld) {
        linkedRec.lastPaidMonth = "";
      }
      if (!linkedRec.lastPaidMonth || newMonth > linkedRec.lastPaidMonth) {
        linkedRec.lastPaidMonth = newMonth;
      }
      linkedRec.updatedAt = now;
    }
  }

  if (editId) state.transactions = state.transactions.map(t => t.id === editId ? obj : t);
  else state.transactions.push(obj);
  closeModal();
  saveState();
};

window.deleteTx = function(id) {
  const tx = state.transactions.find(t => t.id === id);
  if (!tx) return;
  const now = Date.now();
  reverseTxBalance(tx);

  // Rollback linked recurring payment status if no other tx for it remains in that month
  const txMonth = (tx.date || "").slice(0, 7);
  const linkedRec = (state.recurring || []).find(r =>
    r.id === tx.recurringId ||
    (!tx.recurringId && r.lastPaidMonth === txMonth && tx.type === r.type && (tx.note || "").toLowerCase() === (r.name || "").toLowerCase())
  );
  if (linkedRec && linkedRec.lastPaidMonth === txMonth) {
    const hasOther = state.transactions.some(other =>
      other.id !== tx.id &&
      (other.date || "").startsWith(txMonth) &&
      (other.recurringId === linkedRec.id || (!other.recurringId && other.type === linkedRec.type && (other.note || "").toLowerCase() === (linkedRec.name || "").toLowerCase()))
    );
    if (!hasOther) {
      linkedRec.lastPaidMonth = "";
      linkedRec.updatedAt = now;
    }
  }

  // Rollback linked debt paidAmount
  const linkedDebt = (state.debts || []).find(d =>
    d.id === tx.debtId ||
    (!tx.debtId && tx.category === "Погашение долга" && (tx.note || "").toLowerCase() === (d.creditor || "").toLowerCase())
  );
  if (linkedDebt) {
    const delta = tx.currency === linkedDebt.currency
      ? Number(tx.amount || 0)
      : convertAmount(tx.amount, tx.currency, linkedDebt.currency);
    linkedDebt.paidAmount = Math.max(0, roundMoney((Number(linkedDebt.paidAmount) || 0) - delta));
    linkedDebt.updatedAt = now;
  }

  markDeleted(id);
  state.transactions = state.transactions.filter(t => t.id !== id);
  saveState();
};

window.setDefaultAccount = function(id) {
  state.settings.defaultAccountId = id;
  state.settingsUpdatedAt = Date.now();
  saveState();
};

window.fetchLiveRates = async function() {
  const btn = document.getElementById("btn-live-rates");
  const modalBtn = document.getElementById("btn-modal-live-rates");
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Обновление..."; }
  if (modalBtn) { modalBtn.disabled = true; modalBtn.textContent = "⏳ Загрузка..."; }
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/RUB");
    if (!res.ok) throw new Error("Сервер курсов недоступен");
    const data = await res.json();
    if (!data || !data.rates || !data.rates.USD) throw new Error("Некорректный ответ API");
    const usd = Number((1 / data.rates.USD).toFixed(2));
    const eur = Number((1 / data.rates.EUR).toFixed(2));
    const kzt = Number((1 / data.rates.KZT).toFixed(4));
    state.settings.ratesToRUB = { RUB: 1, USD: usd, EUR: eur, KZT: kzt };
    state.settings.ratesUpdatedAt = Date.now();
    state.settingsUpdatedAt = Date.now();
    if (document.getElementById("rate-usd")) document.getElementById("rate-usd").value = usd;
    if (document.getElementById("rate-eur")) document.getElementById("rate-eur").value = eur;
    if (document.getElementById("rate-kzt")) document.getElementById("rate-kzt").value = kzt;
    saveState();
    if (modalBtn) { modalBtn.disabled = false; modalBtn.textContent = "✅ Обновлено!"; }
  } catch (err) {
    alert("Не удалось обновить курсы: " + err.message);
    if (btn) { btn.disabled = false; btn.textContent = "🔄 Обновить курсы"; }
    if (modalBtn) { modalBtn.disabled = false; modalBtn.textContent = "🔄 Обновить автоматически"; }
  }
};

window.openRatesModal = function() {
  const r = state.settings.ratesToRUB;
  const updStr = state.settings.ratesUpdatedAt
    ? `Обновлено: ${new Date(state.settings.ratesUpdatedAt).toLocaleString("ru-RU")}` : "Заданы вручную";
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Курсы валют (₽ за 1 единицу)</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
      <span class="text-muted" style="font-size:12px;">${updStr}</span>
      <button type="button" class="btn btn-sm" id="btn-modal-live-rates" onclick="fetchLiveRates()">🔄 Обновить автоматически</button>
    </div>
    <form onsubmit="saveRates(event)">
      <div class="field"><label>1 USD в RUB (₽)</label><input id="rate-usd" type="number" step="0.01" value="${r.USD}" required /></div>
      <div class="field"><label>1 EUR в RUB (₽)</label><input id="rate-eur" type="number" step="0.01" value="${r.EUR}" required /></div>
      <div class="field"><label>1 KZT в RUB (₽)</label><input id="rate-kzt" type="number" step="0.0001" value="${r.KZT}" required /></div>
      <button class="btn btn-primary" style="width:100%;">Сохранить курсы</button>
    </form>
  `);
};

// --- Monthly Budgets ---
window.openBudgetModal = function(editId = null) {
  const b = editId ? (state.budgets || []).find(x => x.id === editId) : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${b ? "Редактировать лимит" : "Новый месячный лимит"}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveBudget(event, '${editId || ""}')">
      <div class="field"><label>Категория расходов</label><input id="b-cat" required value="${esc(b?.category || "")}" placeholder="Например: Продукты, Транспорт, Кафе..." /></div>
      <div class="form-row">
        <div class="field"><label>Месячный лимит</label><input id="b-limit" type="number" step="0.01" min="0.01" required value="${b?.limit ?? ""}" placeholder="15000" /></div>
        <div class="field">
          <label>Валюта</label>
          <select id="b-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(b?.currency || state.settings.baseCurrency) === c ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}</select>
        </div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить лимит</button>
    </form>
  `);
};
window.saveBudget = function(e, editId) {
  e.preventDefault();
  if (!Array.isArray(state.budgets)) state.budgets = [];
  const limit = roundMoney(document.getElementById("b-limit").value);
  if (!(limit > 0)) return alert("Введите лимит больше 0.");
  const obj = {
    id: editId || uid(),
    category: document.getElementById("b-cat").value.trim(),
    limit,
    currency: document.getElementById("b-cur").value,
    updatedAt: Date.now()
  };
  if (editId) state.budgets = state.budgets.map(x => x.id === editId ? obj : x);
  else state.budgets.push(obj);
  closeModal();
  saveState();
};
window.deleteBudget = (id) => {
  markDeleted(id);
  state.budgets = (state.budgets || []).filter(b => b.id !== id);
  saveState();
};

// --- Export CSV ---
window.exportTransactionsCSV = function(useFilters = false) {
  const baseList = getOrderedTransactions();
  const list = useFilters ? filterTransactionsList(baseList) : baseList;

  const typeMap = { expense: "Расход", income: "Доход", transfer: "Перевод" };
  const escCsv = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [
    ["Дата", "Тип", "Счёт", "Счёт получателя", "Категория", "Сумма", "Валюта", "Сумма по счёту", "Комментарий"].join(";")
  ];
  list.forEach(tx => {
    const acc = state.accounts.find(a => a.id === tx.accountId);
    const toAcc = tx.type === "transfer" && tx.toAccountId ? state.accounts.find(a => a.id === tx.toAccountId) : null;
    rows.push([
      escCsv(tx.date),
      escCsv(typeMap[tx.type] || tx.type),
      escCsv(acc ? acc.name + (acc.archived ? " (архив)" : "") : "Удалён"),
      escCsv(tx.type === "transfer" ? (toAcc ? toAcc.name + (toAcc.archived ? " (архив)" : "") : "Удалён") : ""),
      escCsv(tx.category || ""),
      String(tx.amount).replace(".", ","),
      escCsv(tx.currency),
      String(tx.accountAmount).replace(".", ","),
      escCsv(tx.note || "")
    ].join(";"));
  });

  const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `lifeos-operations-${todayISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
window.saveRates = function(e) {
  e.preventDefault();
  state.settings.ratesToRUB = {
    RUB: 1,
    USD: Number(document.getElementById("rate-usd").value) || 92,
    EUR: Number(document.getElementById("rate-eur").value) || 100,
    KZT: Number(document.getElementById("rate-kzt").value) || 0.19
  };
  state.settingsUpdatedAt = Date.now();
  closeModal();
  saveState();
};

window.openGoalModal = function() {
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Новая цель накопления</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveGoal(event)">
      <div class="field"><label>Название цели</label><input id="g-name" required placeholder="Подушка безопасности, ПК..." /></div>
      <div class="form-row">
        <div class="field"><label>Целевая сумма</label><input id="g-target" type="number" step="0.01" min="0.01" required /></div>
        <div class="field"><label>Уже накоплено</label><input id="g-saved" type="number" step="0.01" min="0" value="0" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Валюта</label><select id="g-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${c===state.settings.baseCurrency?"selected":""}>${c}</option>`).join("")}</select></div>
        <div class="field"><label>Срок (необязательно)</label><input id="g-dead" type="date" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Создать цель</button>
    </form>
  `);
};
window.saveGoal = function(e) {
  e.preventDefault();
  const target = roundMoney(document.getElementById("g-target").value);
  if (!(target > 0)) return alert("Введите целевую сумму больше 0.");
  state.goals.push({
    id: uid(),
    name: document.getElementById("g-name").value.trim(),
    target,
    saved: Math.max(0, roundMoney(document.getElementById("g-saved").value)),
    currency: document.getElementById("g-cur").value,
    deadline: document.getElementById("g-dead").value,
    updatedAt: Date.now()
  });
  closeModal();
  saveState();
};
window.topUpGoal = function(id) {
  const g = state.goals.find(x => x.id === id);
  if (!g) return;
  const val = prompt(`На сколько пополнить «${g.name}» (${g.currency})?`, "5000");
  if (val === null) return;
  const num = roundMoney(val.trim().replace(",", "."));
  if (!isNaN(num) && num > 0) {
    g.saved = roundMoney(Number(g.saved || 0) + num);
    delete g._demo;
    g.updatedAt = Date.now();
    saveState();
  } else {
    alert("Введите корректную сумму больше 0.");
  }
};
window.deleteGoal = (id) => { markDeleted(id); state.goals = state.goals.filter(g => g.id !== id); saveState(); };

window.openRecurringModal = function() {
  if (!getOrderedAccounts().length) return alert("Нет активных счетов. Создайте счёт или верните существующий из архива.");
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Регулярный платёж</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveRecurring(event)">
      <div class="field"><label>Название</label><input id="r-name" required placeholder="Аренда, подписка, зарплата..." /></div>
      <div class="form-row">
        <div class="field"><label>Тип</label><select id="r-type"><option value="expense">Расход</option><option value="income">Доход</option></select></div>
        <div class="field"><label>День месяца (1–31)</label><input id="r-day" type="number" min="1" max="31" value="1" required /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Сумма</label><input id="r-amt" type="number" step="0.01" min="0.01" required /></div>
        <div class="field"><label>Валюта</label><select id="r-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${c===state.settings.baseCurrency?"selected":""}>${c}</option>`).join("")}</select></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Счёт</label><select id="r-acc">${getOrderedAccounts().map(a => `<option value="${a.id}">${esc(a.name)} (${a.currency})</option>`).join("")}</select></div>
        <div class="field"><label>Категория</label><input id="r-cat" value="Регулярный" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить</button>
    </form>
  `);
};
window.saveRecurring = function(e) {
  e.preventDefault();
  const amt = roundMoney(document.getElementById("r-amt").value);
  if (!(amt > 0)) return alert("Введите сумму больше 0.");
  state.recurring.push({
    id: uid(),
    name: document.getElementById("r-name").value.trim(),
    type: document.getElementById("r-type").value,
    dayOfMonth: Number(document.getElementById("r-day").value) || 1,
    amount: amt,
    currency: document.getElementById("r-cur").value,
    accountId: document.getElementById("r-acc").value,
    category: document.getElementById("r-cat").value.trim() || "Регулярный",
    updatedAt: Date.now()
  });
  closeModal();
  saveState();
};
window.runRecurring = function(id) {
  const r = state.recurring.find(x => x.id === id);
  if (!r || isRecurringPaidThisMonth(r)) return;
  const acc = state.accounts.find(a => a.id === r.accountId);
  if (!acc) return alert("Счёт не найден");
  const now = Date.now();
  const amt = roundMoney(r.amount);
  const accAmt = roundMoney(convertAmount(amt, r.currency, acc.currency));
  if (r.type === "income") acc.balance = roundMoney(Number(acc.balance) + accAmt);
  else acc.balance = roundMoney(Number(acc.balance) - accAmt);
  delete acc._demo;
  acc.updatedAt = now;
  r.lastPaidMonth = todayISO().slice(0, 7);
  delete r._demo;
  r.updatedAt = now;
  state.transactions.push({
    id: uid(), date: todayISO(), type: r.type, accountId: acc.id,
    amount: amt, currency: r.currency, accountAmount: accAmt,
    category: r.category, note: r.name, recurringId: r.id,
    createdAt: now, updatedAt: now
  });
  saveState();
};
window.deleteRecurring = (id) => { markDeleted(id); state.recurring = state.recurring.filter(r => r.id !== id); saveState(); };

// --- Debts ---
window.openDebtModal = function(editId = null) {
  const d = editId ? (state.debts || []).find(x => x.id === editId) : null;
  const isInst = d ? d.type === "installment" : false;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${d ? "Редактировать долг" : "Новый долг / рассрочка"}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveDebt(event, '${editId || ""}')">
      <div class="field"><label>Кому / куда должен</label><input id="d-creditor" required value="${esc(d?.creditor || "")}" placeholder="Например: Kaspi рассрочка, Друг, Кредит..." /></div>
      <div class="form-row">
        <div class="field">
          <label>Формат долга</label>
          <select id="d-type" onchange="document.getElementById('d-inst-fields').style.display=this.value==='installment'?'grid':'none'">
            <option value="lump" ${!isInst ? "selected" : ""}>Разовая сумма</option>
            <option value="installment" ${isInst ? "selected" : ""}>Ежемесячный платёж</option>
          </select>
        </div>
        <div class="field">
          <label>Валюта</label>
          <select id="d-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(d?.currency || state.settings.baseCurrency) === c ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}</select>
        </div>
      </div>
      <div class="form-row">
        <div class="field"><label>Общая сумма долга</label><input id="d-total" type="number" step="0.01" min="0.01" required value="${d?.totalAmount ?? ""}" placeholder="50000" /></div>
        <div class="field"><label>Уже выплачено</label><input id="d-paid" type="number" step="0.01" min="0" value="${d?.paidAmount ?? 0}" /></div>
      </div>
      <div id="d-inst-fields" class="form-row" style="display:${isInst ? "grid" : "none"};">
        <div class="field"><label>Ежемесячный платёж</label><input id="d-monthly" type="number" step="0.01" min="0" value="${d?.monthlyPayment ?? ""}" placeholder="5000" /></div>
        <div class="field"><label>День платежа (1–31)</label><input id="d-day" type="number" min="1" max="31" value="${d?.paymentDay ?? ""}" placeholder="15" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Срок погашения (необяз.)</label><input id="d-due" type="date" value="${d?.dueDate || ""}" /></div>
        <div class="field"><label>Комментарий</label><input id="d-note" value="${esc(d?.note || "")}" placeholder="Необязательно" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить</button>
    </form>
  `);
};
window.saveDebt = function(e, editId) {
  e.preventDefault();
  if (!Array.isArray(state.debts)) state.debts = [];
  const totalAmount = roundMoney(document.getElementById("d-total").value);
  if (!(totalAmount > 0)) return alert("Введите сумму долга больше 0.");
  const paidAmount = Math.max(0, roundMoney(document.getElementById("d-paid").value));
  const obj = {
    id: editId || uid(),
    creditor: document.getElementById("d-creditor").value.trim(),
    type: document.getElementById("d-type").value,
    currency: document.getElementById("d-cur").value,
    totalAmount,
    paidAmount,
    monthlyPayment: Math.max(0, roundMoney(document.getElementById("d-monthly").value)),
    paymentDay: Number(document.getElementById("d-day").value) || null,
    dueDate: document.getElementById("d-due").value || "",
    note: document.getElementById("d-note").value.trim(),
    updatedAt: Date.now()
  };
  if (editId) state.debts = state.debts.map(x => x.id === editId ? obj : x);
  else state.debts.push(obj);
  closeModal();
  saveState();
};
window.openPayDebtModal = function(id) {
  const d = (state.debts || []).find(x => x.id === id);
  if (!d) return;
  const rem = Math.max(0, roundMoney((Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)));
  const defPay = d.type === "installment" && d.monthlyPayment > 0 ? Math.min(rem, d.monthlyPayment) : rem;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Платёж по долгу: ${esc(d.creditor)}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="confirmPayDebt(event, '${d.id}')">
      <div class="field">
        <label>Сумма платежа (${d.currency}) — осталось ${fmtMoney(rem, d.currency)}</label>
        <input id="dp-amt" type="number" step="0.01" min="0.01" required value="${defPay}" />
      </div>
      <div class="field">
        <label>Списать со счёта (необязательно)</label>
        <select id="dp-acc">
          <option value="">Не списывать со счёта (только уменьшить долг)</option>
          ${getOrderedAccounts().map(a => `<option value="${a.id}">${esc(a.name)} (${fmtMoney(a.balance, a.currency)})</option>`).join("")}
        </select>
      </div>
      <button class="btn btn-primary" style="width:100%;">Засчитать платёж</button>
    </form>
  `);
};
window.confirmPayDebt = function(e, id) {
  e.preventDefault();
  const d = (state.debts || []).find(x => x.id === id);
  if (!d) return;
  const payAmt = roundMoney(document.getElementById("dp-amt").value);
  if (!(payAmt > 0)) return alert("Введите сумму больше 0.");
  const now = Date.now();
  d.paidAmount = roundMoney((Number(d.paidAmount) || 0) + payAmt);
  delete d._demo;
  d.updatedAt = now;

  const accId = document.getElementById("dp-acc").value;
  if (accId) {
    const acc = state.accounts.find(a => a.id === accId);
    if (acc) {
      const accAmt = roundMoney(convertAmount(payAmt, d.currency, acc.currency));
      acc.balance = roundMoney(Number(acc.balance) - accAmt);
      delete acc._demo;
      acc.updatedAt = now;
      state.transactions.push({
        id: uid(), date: todayISO(), type: "expense", accountId: acc.id,
        amount: payAmt, currency: d.currency, accountAmount: accAmt,
        category: "Погашение долга", note: d.creditor, debtId: d.id,
        createdAt: now, updatedAt: now
      });
    }
  }
  closeModal();
  saveState();
};
window.deleteDebt = (id) => {
  if (!confirm("Удалить запись о долге?")) return;
  markDeleted(id);
  state.debts = (state.debts || []).filter(d => d.id !== id);
  saveState();
};

// --- Habits & Daily Check-in actions ---
let dayNoteAutoTimer = null;

function flushUnsavedDayNote() {
  if (dayNoteAutoTimer) {
    clearTimeout(dayNoteAutoTimer);
    dayNoteAutoTimer = null;
  }
  const input = document.getElementById("day-note-input");
  if (!input) return;
  const iso = input.dataset.iso || habitDate;
  const nextNote = input.value.trim().slice(0, 100);
  const cur = (state.dailyCheckins && state.dailyCheckins[iso]) || { rating: 0, note: "" };
  if (nextNote === (cur.note || "")) return;
  if (!state.dailyCheckins) state.dailyCheckins = {};
  state.dailyCheckins[iso] = { ...cur, note: nextNote, updatedAt: Date.now() };
  if (state.isDemo && !isApplyingRemote && hasRealUserData(state)) state.isDemo = false;
  state.updatedAt = Date.now();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  if (!isApplyingRemote && (!state.isDemo || hasRealUserData(state))) {
    if (fbDocRef && navigator.onLine) scheduleCloudPush();
    else if (isFirebaseConfigured() && (localStorage.getItem(SYNC_CODE_KEY) || "").trim()) {
      pendingCloudSync = true;
      updateSyncUI();
    }
  }
}

window.onDayNoteInput = function(iso, val) {
  const counter = document.getElementById("day-note-counter");
  if (counter) counter.textContent = val.length + " / 100";
  if (dayNoteAutoTimer) clearTimeout(dayNoteAutoTimer);
  dayNoteAutoTimer = setTimeout(() => {
    dayNoteAutoTimer = null;
    if (!state.dailyCheckins) state.dailyCheckins = {};
    const cur = state.dailyCheckins[iso] || { rating: 0, note: "" };
    const nextNote = val.trim().slice(0, 100);
    if (nextNote === (cur.note || "")) return;
    state.dailyCheckins[iso] = { ...cur, note: nextNote, updatedAt: Date.now() };
    if (state.isDemo && !isApplyingRemote && hasRealUserData(state)) state.isDemo = false;
    state.updatedAt = Date.now();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
    if (!isApplyingRemote && (!state.isDemo || hasRealUserData(state))) {
      if (fbDocRef && navigator.onLine) scheduleCloudPush();
      else if (isFirebaseConfigured() && (localStorage.getItem(SYNC_CODE_KEY) || "").trim()) {
        pendingCloudSync = true;
        updateSyncUI();
      }
    }
  }, 500);
};

window.setHabitDate = (iso) => {
  if (!iso) return;
  flushUnsavedDayNote();
  const t = todayISO();
  habitDate = iso > t ? t : iso;
  render();
};
window.shiftHabitDate = (delta) => {
  flushUnsavedDayNote();
  const next = offsetISO(delta, habitDate);
  if (next <= todayISO()) { habitDate = next; render(); }
};
window.toggleHabit = function(id, iso) {
  flushUnsavedDayNote();
  const h = state.habits.find(x => x.id === id);
  if (!h.logs) h.logs = {};
  if (!h.logUpdatedAt) h.logUpdatedAt = {};
  h.logs[iso] = h.logs[iso] ? 0 : 1;
  h.logUpdatedAt[iso] = Date.now();
  delete h._demo;
  h.updatedAt = Date.now();
  saveState();
};
window.stepHabit = function(id, iso, dir) {
  flushUnsavedDayNote();
  const h = state.habits.find(x => x.id === id);
  if (!h.logs) h.logs = {};
  if (!h.logUpdatedAt) h.logUpdatedAt = {};
  h.logs[iso] = Math.max(0, (Number(h.logs[iso]) || 0) + dir * (Number(h.step) || 1));
  h.logUpdatedAt[iso] = Date.now();
  delete h._demo;
  h.updatedAt = Date.now();
  saveState();
};
window.deleteHabit = (id) => {
  if (confirm("Удалить привычку?")) {
    markDeleted(id);
    state.habits = state.habits.filter(h => h.id !== id);
    saveState();
  }
};
window.setHabitChartDays = (d) => { flushUnsavedDayNote(); habitChartDays = d; render(); };

window.setDayRating = function(iso, val) {
  if (dayNoteAutoTimer) { clearTimeout(dayNoteAutoTimer); dayNoteAutoTimer = null; }
  if (!state.dailyCheckins) state.dailyCheckins = {};
  const cur = state.dailyCheckins[iso] || { rating: 0, note: "" };
  const noteEl = document.getElementById("day-note-input");
  const curNote = noteEl ? noteEl.value.trim().slice(0, 100) : (cur.note || "");
  state.dailyCheckins[iso] = { ...cur, note: curNote, rating: cur.rating === val ? 0 : val, updatedAt: Date.now() };
  saveState();
};
window.saveDayNote = function(iso) {
  if (dayNoteAutoTimer) { clearTimeout(dayNoteAutoTimer); dayNoteAutoTimer = null; }
  const input = document.getElementById("day-note-input");
  if (!input) return;
  if (!state.dailyCheckins) state.dailyCheckins = {};
  const cur = state.dailyCheckins[iso] || { rating: 0, note: "" };
  state.dailyCheckins[iso] = { ...cur, note: input.value.trim().slice(0, 100), updatedAt: Date.now() };
  saveState();
};

window.setHeatmapMode = (m) => { heatmapMode = m; render(); };

window.openHabitModal = function(editId = null) {
  const h = editId ? state.habits.find(x => x.id === editId) : null;
  const dayNames = [{d:1,l:"Пн"},{d:2,l:"Вт"},{d:3,l:"Ср"},{d:4,l:"Чт"},{d:5,l:"Пт"},{d:6,l:"Сб"},{d:0,l:"Вс"}];
  const selDays = h ? (h.days || [0,1,2,3,4,5,6]) : [0,1,2,3,4,5,6];
  const isCounter = h ? h.type === "counter" : false;
  const isCycle = h ? h.scheduleType === "cycle" : false;

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${h ? "Редактировать привычку" : "Новая привычка"}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveHabit(event, '${editId || ""}')">
      <div class="form-row">
        <div class="field"><label>Название</label><input id="h-name" required value="${esc(h?.name || "")}" placeholder="Вода, Чтение, Зарядка..." /></div>
        <div class="field"><label>Эмодзи</label><input id="h-emoji" value="${esc(h?.emoji || "⚡")}" /></div>
      </div>
      <div class="field">
        <label>Формат учёта</label>
        <select id="h-type" onchange="document.getElementById('h-counter-fields').style.display=this.value==='counter'?'grid':'none'">
          <option value="boolean" ${!isCounter ? "selected" : ""}>Галочка (Выполнил / Нет)</option>
          <option value="counter" ${isCounter ? "selected" : ""}>Счётчик (например, мл воды, страницы)</option>
        </select>
      </div>
      <div id="h-counter-fields" class="form-row-3" style="display:${isCounter ? "grid" : "none"};">
        <div class="field"><label>Цель</label><input id="h-target" type="number" value="${h?.target ?? 2000}" /></div>
        <div class="field"><label>Шаг (+ / −)</label><input id="h-step" type="number" value="${h?.step ?? 250}" /></div>
        <div class="field"><label>Ед. изм.</label><input id="h-unit" value="${esc(h?.unit ?? "мл")}" /></div>
      </div>
      <div class="field">
        <label>График</label>
        <select id="h-sched" onchange="document.getElementById('h-days-box').style.display=this.value==='days'?'block':'none';document.getElementById('h-cycle-box').style.display=this.value==='cycle'?'grid':'none'">
          <option value="days" ${!isCycle ? "selected" : ""}>По дням недели</option>
          <option value="cycle" ${isCycle ? "selected" : ""}>Сменный цикл (например, 2/2)</option>
        </select>
      </div>
      <div id="h-days-box" class="field" style="display:${isCycle ? "none" : "block"};">
        <label>Выберите дни</label>
        <div class="day-pills" id="h-day-pills">
          ${dayNames.map(x => `<button type="button" class="day-pill ${selDays.includes(x.d) ? "selected" : ""}" data-day="${x.d}" onclick="this.classList.toggle('selected')">${x.l}</button>`).join("")}
        </div>
      </div>
      <div id="h-cycle-box" class="form-row-3" style="display:${isCycle ? "grid" : "none"};">
        <div class="field"><label>Активных дней</label><input id="h-on" type="number" min="1" value="${h?.cycleOn ?? 2}" /></div>
        <div class="field"><label>Выходных дней</label><input id="h-off" type="number" min="1" value="${h?.cycleOff ?? 2}" /></div>
        <div class="field"><label>Дата старта цикла</label><input id="h-start" type="date" value="${h?.cycleStart || todayISO()}" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">${h ? "Сохранить изменения" : "Создать привычку"}</button>
    </form>
  `);
};
window.saveHabit = function(e, editId = "") {
  e.preventDefault();
  const days = [...document.querySelectorAll("#h-day-pills .day-pill.selected")].map(b => Number(b.dataset.day));
  const existing = editId ? state.habits.find(x => x.id === editId) : null;
  const obj = {
    id: editId || uid(),
    name: document.getElementById("h-name").value.trim(),
    emoji: document.getElementById("h-emoji").value.trim() || "⚡",
    type: document.getElementById("h-type").value,
    target: Number(document.getElementById("h-target").value) || 1,
    step: Number(document.getElementById("h-step").value) || 1,
    unit: document.getElementById("h-unit").value.trim(),
    scheduleType: document.getElementById("h-sched").value,
    days: days.length ? days : [0,1,2,3,4,5,6],
    cycleOn: Number(document.getElementById("h-on").value) || 2,
    cycleOff: Number(document.getElementById("h-off").value) || 2,
    cycleStart: document.getElementById("h-start").value || todayISO(),
    logs: existing ? (existing.logs || {}) : {},
    logUpdatedAt: existing ? (existing.logUpdatedAt || {}) : {},
    updatedAt: Date.now()
  };
  if (editId) state.habits = state.habits.map(x => x.id === editId ? obj : x);
  else state.habits.push(obj);
  closeModal();
  saveState();
};

// --- Workouts, Templates & Body ---
window.setSelectedExercise = (n) => { selectedExercise = n; render(); };

let sharedAudioCtx = null;
let restTimerEndAt = 0;

function playTimerBeep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    const ctx = sharedAudioCtx;
    [0, 0.22].forEach(delay => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.18, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.19);
    });
  } catch (e) {}
}

function updateRestTimerUI() {
  const disp = document.getElementById("rest-time-disp");
  const btn = document.getElementById("rest-toggle-btn");
  const bar = document.getElementById("rest-timer-bar");
  if (!disp) return;
  const m = Math.floor(restTimerSec / 60);
  const s = restTimerSec % 60;
  disp.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  if (btn) btn.textContent = restTimerRunning ? "⏸ Пауза" : "▶ Старт";
  if (bar) bar.classList.toggle("done", restTimerSec === 0);
}

function syncRestTimerTick() {
  if (!restTimerRunning) return;
  restTimerSec = Math.max(0, Math.ceil((restTimerEndAt - Date.now()) / 1000));
  if (restTimerSec === 0) {
    stopRestTimerInternal();
    restTimerEndAt = 0;
    playTimerBeep();
    if (navigator.vibrate) {
      try { navigator.vibrate([180, 90, 180]); } catch (e) {}
    }
  }
  updateRestTimerUI();
}

window.setRestPreset = function(sec) {
  stopRestTimerInternal();
  restTimerPreset = sec;
  restTimerSec = sec;
  restTimerEndAt = 0;
  updateRestTimerUI();
  window.toggleRestTimer();
};

window.toggleRestTimer = function() {
  if (restTimerRunning) {
    syncRestTimerTick();
    stopRestTimerInternal();
    restTimerEndAt = 0;
    updateRestTimerUI();
    return;
  }
  if (restTimerSec <= 0) restTimerSec = restTimerPreset;
  restTimerEndAt = Date.now() + restTimerSec * 1000;
  restTimerRunning = true;
  updateRestTimerUI();
  restTimerInterval = setInterval(syncRestTimerTick, 250);
};

window.resetRestTimer = function() {
  stopRestTimerInternal();
  restTimerSec = restTimerPreset;
  restTimerEndAt = 0;
  updateRestTimerUI();
};

function getLastExerciseResult(exName) {
  const norm = (exName || "").trim().toLowerCase();
  if (!norm) return null;
  const sorted = [...state.workouts].sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt || 0) - (a.updatedAt || 0));
  for (const w of sorted) {
    const found = (w.exercises || []).find(e => (e.name || "").trim().toLowerCase() === norm);
    if (found) return { date: w.date, sets: found.sets, reps: found.reps, unit: found.unit || "reps", load: found.load || "" };
  }
  return null;
}

window.updateExPrevHint = function(inputEl) {
  const row = inputEl.closest(".ex-row");
  const hint = row && row.querySelector(".ex-prev-hint");
  if (!hint) return;
  const prev = getLastExerciseResult(inputEl.value);
  if (prev) {
    hint.innerHTML = `<span>↩ Прошлый раз (${prev.date}): <b>${prev.sets}×${prev.reps}${prev.unit === "sec" ? "с" : ""}</b>${prev.load ? ` • ${esc(prev.load)}` : ""}</span>`;
    hint.style.display = "flex";
  } else {
    hint.innerHTML = "";
    hint.style.display = "none";
  }
};

window.openWorkoutModal = function(templateId = null, preserveDate = null) {
  stopRestTimerInternal();
  restTimerPreset = 90;
  restTimerSec = 90;
  restTimerEndAt = 0;
  const tpl = templateId ? (state.workoutTemplates || []).find(t => t.id === templateId) : null;
  const dateVal = preserveDate || todayISO();
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${tpl ? `Тренировка по шаблону` : "Записать тренировку"}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div class="rest-timer-bar" id="rest-timer-bar">
      <div style="display:flex;align-items:center;gap:10px;">
        <span style="font-size:12px;color:var(--text-muted);">⏱ Отдых</span>
        <span class="rest-time-disp" id="rest-time-disp">01:30</span>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn btn-xs" onclick="setRestPreset(60)">60с</button>
        <button type="button" class="btn btn-xs" onclick="setRestPreset(90)">90с</button>
        <button type="button" class="btn btn-xs" onclick="setRestPreset(120)">120с</button>
        <button type="button" class="btn btn-xs btn-primary" id="rest-toggle-btn" onclick="toggleRestTimer()">▶ Старт</button>
        <button type="button" class="btn btn-xs" onclick="resetRestTimer()" title="Сброс">↺</button>
      </div>
    </div>
    <form onsubmit="saveWorkout(event)">
      ${(state.workoutTemplates || []).length ? `
        <div class="field">
          <label>Шаблон тренировки (необязательно)</label>
          <select onchange="openWorkoutModal(this.value || null, document.getElementById('w-date')?.value)">
            <option value="" ${!tpl ? "selected" : ""}>— Без шаблона —</option>
            ${state.workoutTemplates.map(t => `<option value="${t.id}" ${tpl && tpl.id === t.id ? "selected" : ""}>${esc(t.title)}</option>`).join("")}
          </select>
        </div>
      ` : ""}
      <div class="form-row">
        <div class="field"><label>Название</label><input id="w-title" required value="${esc(tpl?.title || "Тренировка")}" /></div>
        <div class="field"><label>Дата</label><input id="w-date" type="date" value="${dateVal}" required /></div>
      </div>
      <div id="w-ex-list" class="stack" style="gap:8px;margin-bottom:10px;"></div>
      <button type="button" class="btn btn-sm" style="margin-bottom:12px;" onclick="addExRow()">+ Добавить упражнение</button>
      <button class="btn btn-primary" style="width:100%;">Сохранить тренировку</button>
    </form>
  `);
  if (tpl && tpl.exercises.length) {
    tpl.exercises.forEach(ex => addExRow(ex));
  } else {
    addExRow();
  }
};

window.startExerciseTimer = function(btnEl) {
  const row = btnEl.closest(".ex-row");
  const sec = Math.max(5, Number(row?.querySelector(".ex-reps")?.value) || 60);
  setRestPreset(sec);
  const bar = document.getElementById("rest-timer-bar");
  if (bar) bar.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

window.toggleExUnitUI = function(selEl) {
  const row = selEl.closest(".ex-row");
  const isSec = selEl.value === "sec";
  const repsInput = row.querySelector(".ex-reps");
  const repsLabel = row.querySelector(".ex-reps-label");
  const timerBtn = row.querySelector(".ex-sec-btn");
  if (repsInput) repsInput.placeholder = isSec ? "Секунды" : "Повторы";
  if (repsLabel) repsLabel.textContent = isSec ? "Секунды" : "Повторы";
  if (timerBtn) timerBtn.style.display = isSec ? "inline-flex" : "none";
};

window.addExRow = function(ex = null, containerId = "w-ex-list") {
  const wrap = document.getElementById(containerId);
  const isLogModal = containerId === "w-ex-list";
  const unit = ex?.unit || "reps";
  const isSec = unit === "sec";
  const div = document.createElement("div");
  div.className = "ex-row";
  div.style.cssText = "background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;";
  div.innerHTML = `
    <div style="display:flex;gap:6px;margin-bottom:8px;">
      <input class="ex-name" required value="${esc(ex?.name || "")}" placeholder="Упражнение (Отжимания, Планка...)" ${isLogModal ? 'oninput="updateExPrevHint(this)"' : ""} />
      ${isLogModal ? `<button type="button" class="btn btn-xs btn-primary ex-sec-btn" style="display:${isSec ? "inline-flex" : "none"};" onclick="startExerciseTimer(this)" title="Запустить таймер на указанные секунды">⏱ Старт</button>` : ""}
      <button type="button" class="btn btn-xs btn-danger" onclick="this.closest('.ex-row').remove()" aria-label="Удалить упражнение">✕</button>
    </div>
    <div class="ex-fields-grid">
      <div>
        <label>Подходы</label>
        <input class="ex-sets" type="number" min="1" value="${ex?.sets ?? 3}" placeholder="3" title="Подходы" />
      </div>
      <div>
        <label class="ex-reps-label">${isSec ? "Секунды" : "Повторы"}</label>
        <input class="ex-reps" type="number" min="1" value="${ex?.reps ?? (isSec ? 60 : 15)}" placeholder="${isSec ? "Секунды" : "Повторы"}" title="Повторы или секунды" />
      </div>
      <div>
        <label>Ед. изм.</label>
        <select class="ex-unit" onchange="toggleExUnitUI(this)">
          <option value="reps" ${!isSec ? "selected" : ""}>повт.</option>
          <option value="sec" ${isSec ? "selected" : ""}>сек.</option>
        </select>
      </div>
      <div>
        <label>Нагрузка</label>
        <input class="ex-load" value="${esc(ex?.load || "")}" placeholder="Вес / резинка" />
      </div>
    </div>
    ${isLogModal ? `<div class="ex-prev-hint" style="display:none;"></div>` : ""}
  `;
  wrap.appendChild(div);
  if (isLogModal && ex && ex.name) {
    updateExPrevHint(div.querySelector(".ex-name"));
  }
};

window.saveWorkout = function(e) {
  e.preventDefault();
  const exercises = [...document.querySelectorAll("#w-ex-list .ex-row")].map(r => ({
    name: r.querySelector(".ex-name").value.trim(),
    sets: Number(r.querySelector(".ex-sets").value) || 1,
    reps: Number(r.querySelector(".ex-reps").value) || 1,
    unit: r.querySelector(".ex-unit")?.value || "reps",
    load: r.querySelector(".ex-load").value.trim()
  })).filter(x => x.name);
  if (!exercises.length) return;
  state.workouts.push({
    id: uid(),
    title: document.getElementById("w-title").value.trim(),
    date: document.getElementById("w-date").value,
    exercises,
    updatedAt: Date.now()
  });
  selectedExercise = exercises[0].name;
  closeModal();
  saveState();
};
window.deleteWorkout = (id) => { markDeleted(id); state.workouts = state.workouts.filter(w => w.id !== id); saveState(); };

window.openTemplateModal = function(editId = null) {
  const tpl = editId ? (state.workoutTemplates || []).find(t => t.id === editId) : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${tpl ? "Редактировать шаблон" : "Новый шаблон тренировки"}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveTemplate(event, '${editId || ""}')">
      <div class="field"><label>Название шаблона</label><input id="tpl-title" required value="${esc(tpl?.title || "")}" placeholder="Например: День А — Верх тела" /></div>
      <div id="tpl-ex-list" class="stack" style="gap:8px;margin-bottom:10px;"></div>
      <button type="button" class="btn btn-sm" style="margin-bottom:12px;" onclick="addExRow(null, 'tpl-ex-list')">+ Добавить упражнение</button>
      <button class="btn btn-primary" style="width:100%;">Сохранить шаблон</button>
    </form>
  `);
  if (tpl && tpl.exercises.length) tpl.exercises.forEach(ex => addExRow(ex, "tpl-ex-list"));
  else addExRow(null, "tpl-ex-list");
};
window.saveTemplate = function(e, editId) {
  e.preventDefault();
  if (!Array.isArray(state.workoutTemplates)) state.workoutTemplates = [];
  const exercises = [...document.querySelectorAll("#tpl-ex-list .ex-row")].map(r => ({
    name: r.querySelector(".ex-name").value.trim(),
    sets: Number(r.querySelector(".ex-sets").value) || 1,
    reps: Number(r.querySelector(".ex-reps").value) || 1,
    unit: r.querySelector(".ex-unit")?.value || "reps",
    load: r.querySelector(".ex-load").value.trim()
  })).filter(x => x.name);
  if (!exercises.length) return;
  const obj = { id: editId || uid(), title: document.getElementById("tpl-title").value.trim(), exercises, updatedAt: Date.now() };
  if (editId) state.workoutTemplates = state.workoutTemplates.map(t => t.id === editId ? obj : t);
  else state.workoutTemplates.push(obj);
  closeModal();
  saveState();
};
window.deleteTemplate = (id) => {
  if (!confirm("Удалить шаблон?")) return;
  markDeleted(id);
  state.workoutTemplates = (state.workoutTemplates || []).filter(t => t.id !== id);
  saveState();
};

window.openBodyModal = function() {
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Замер веса и состава тела</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveBodyMetric(event)">
      <div class="form-row">
        <div class="field"><label>Дата</label><input id="bm-date" type="date" value="${todayISO()}" required /></div>
        <div class="field"><label>Вес (кг)</label><input id="bm-weight" type="number" step="0.1" required placeholder="80.0" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>% жира (необяз.)</label><input id="bm-fat" type="number" step="0.1" placeholder="16.0" /></div>
        <div class="field"><label>% мышц (необяз.)</label><input id="bm-muscle" type="number" step="0.1" placeholder="42.0" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить замер</button>
    </form>
  `);
};
window.saveBodyMetric = function(e) {
  e.preventDefault();
  state.bodyMetrics.push({
    id: uid(),
    date: document.getElementById("bm-date").value,
    weight: Number(document.getElementById("bm-weight").value),
    fat: Number(document.getElementById("bm-fat").value) || null,
    muscle: Number(document.getElementById("bm-muscle").value) || null,
    updatedAt: Date.now()
  });
  closeModal();
  saveState();
};
window.deleteBodyMetric = (id) => { markDeleted(id); state.bodyMetrics = state.bodyMetrics.filter(m => m.id !== id); saveState(); };

// --- Sleep modals & tooltips ---
window.setSleepMonth = (m) => { sleepMonth = /^\d{4}-\d{2}$/.test(m || "") ? m : todayISO().slice(0, 7); render(); };
window.showSleepTip = function(ev, text) {
  const tip = document.getElementById("sleep-tooltip");
  tip.textContent = text;
  tip.style.display = "block";
  const tipW = tip.offsetWidth || 260;
  const left = Math.max(8, Math.min(window.innerWidth - tipW - 8, (ev.clientX || 0) + 12));
  const top = Math.max(8, (ev.clientY || 0) - 48);
  tip.style.left = left + "px";
  tip.style.top = top + "px";
};
window.hideSleepTip = () => {
  const tip = document.getElementById("sleep-tooltip");
  if (tip) tip.style.display = "none";
};

let tempSleepQuality = 4;
window.selectSleepQuality = function(q) {
  tempSleepQuality = q;
  document.querySelectorAll("#sleep-qual-row .rating-btn").forEach(b => b.classList.toggle("active", Number(b.dataset.q) === q));
};

function buildWheelHTML(prefix, initH, initM) {
  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
  const mins = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
  return `
    <div class="wheel-picker" id="${prefix}-wheel">
      <div class="wheel-col" id="${prefix}-h" onscroll="onWheelScroll('${prefix}')">
        ${hours.map((h, i) => `<div class="wheel-item ${i === initH ? "active" : ""}" onclick="scrollWheelTo('${prefix}-h', ${i})">${h}</div>`).join("")}
      </div>
      <div class="wheel-colon">:</div>
      <div class="wheel-col" id="${prefix}-m" onscroll="onWheelScroll('${prefix}')">
        ${mins.map((m, i) => `<div class="wheel-item ${i === initM ? "active" : ""}" onclick="scrollWheelTo('${prefix}-m', ${i})">${m}</div>`).join("")}
      </div>
    </div>
    <input type="hidden" id="${prefix}" value="${String(initH).padStart(2, "0")}:${String(initM).padStart(2, "0")}" />
  `;
}

window.scrollWheelTo = function(colId, idx, instant = false) {
  const col = document.getElementById(colId);
  if (!col) return;
  col.scrollTo({ top: idx * 38, behavior: instant ? "auto" : "smooth" });
};

window.onWheelScroll = function(prefix) {
  const hCol = document.getElementById(prefix + "-h");
  const mCol = document.getElementById(prefix + "-m");
  if (!hCol || !mCol) return;
  const hIdx = Math.min(23, Math.max(0, Math.round(hCol.scrollTop / 38)));
  const mIdx = Math.min(59, Math.max(0, Math.round(mCol.scrollTop / 38)));
  hCol.querySelectorAll(".wheel-item").forEach((el, i) => el.classList.toggle("active", i === hIdx));
  mCol.querySelectorAll(".wheel-item").forEach((el, i) => el.classList.toggle("active", i === mIdx));
  const hidden = document.getElementById(prefix);
  if (hidden) hidden.value = `${String(hIdx).padStart(2, "0")}:${String(mIdx).padStart(2, "0")}`;
};

window.openSleepModal = function() {
  tempSleepQuality = 4;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Запись сна</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveSleep(event)">
      <div class="field"><label>Дата пробуждения</label><input id="s-date" type="date" value="${todayISO()}" required /></div>
      <div class="form-row wheel-row">
        <div class="field">
          <label>Отбой (лёг)</label>
          ${buildWheelHTML("s-bed", 23, 30)}
        </div>
        <div class="field">
          <label>Подъём (встал)</label>
          ${buildWheelHTML("s-wake", 7, 30)}
        </div>
      </div>
      <div class="field">
        <label>Оценка качества сна (1–5)</label>
        <div class="rating-row" id="sleep-qual-row">
          ${[1,2,3,4,5].map(q => `<button type="button" class="rating-btn ${q === 4 ? "active" : ""}" data-q="${q}" onclick="selectSleepQuality(${q})">⭐ ${q}</button>`).join("")}
        </div>
      </div>
      <div class="field">
        <label>Теги (необязательно)</label>
        <div class="tag-pills" id="sleep-tags-box">
          ${SLEEP_TAGS.map(tg => `<button type="button" class="tag-pill" data-tag="${esc(tg)}" onclick="this.classList.toggle('selected')">${esc(tg)}</button>`).join("")}
        </div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить сон</button>
    </form>
  `);
  requestAnimationFrame(() => {
    scrollWheelTo("s-bed-h", 23, true);
    scrollWheelTo("s-bed-m", 30, true);
    scrollWheelTo("s-wake-h", 7, true);
    scrollWheelTo("s-wake-m", 30, true);
  });
};
window.saveSleep = function(e) {
  e.preventDefault();
  const date = document.getElementById("s-date").value;
  const tags = [...document.querySelectorAll("#sleep-tags-box .tag-pill.selected")].map(b => b.dataset.tag);
  state.sleepLogs.filter(l => l.date === date).forEach(l => markDeleted(l.id));
  state.sleepLogs = state.sleepLogs.filter(l => l.date !== date);
  state.sleepLogs.push({
    id: uid(),
    date,
    bedtime: document.getElementById("s-bed").value,
    waketime: document.getElementById("s-wake").value,
    quality: tempSleepQuality,
    tags,
    updatedAt: Date.now()
  });
  sleepMonth = date.slice(0, 7);
  closeModal();
  saveState();
};
window.deleteSleep = (id) => { markDeleted(id); state.sleepLogs = state.sleepLogs.filter(s => s.id !== id); saveState(); };

// --- Cloud Sync & Backup Modals ---
window.openSyncModal = function() {
  const configured = isFirebaseConfigured();
  const code = localStorage.getItem(SYNC_CODE_KEY) || "";
  const weakCurrent = code && isWeakSyncCode(code);
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">☁️ Облачная синхронизация (Smart Merge)</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    ${configured ? `
      <p style="margin-top:0;color:var(--text-muted);font-size:13px;">
        Введи <b>одинаковый код профиля</b> на ПК и на телефоне. Включено <b>умное слияние</b>: правки, сделанные в оффлайне на разных устройствах, объединяются по записям и датам без потери данных.
      </p>
      ${weakCurrent ? `<div class="alert-banner" style="font-size:12.5px;"><div>⚠️ Текущий код слишком простой. Рекомендуем перейти на более длинный случайный код для защиты финансовых данных.</div></div>` : ""}
      ${syncErrorMsg ? `<div class="alert-banner urgent" style="font-size:12.5px;">Ошибка: ${esc(syncErrorMsg)}</div>` : ""}
      <form onsubmit="applySyncCode(event)">
        <div class="field">
          <label>Секретный код профиля (минимум 8 символов)</label>
          <div style="display:flex;gap:8px;">
            <input id="sync-code-input" value="${esc(code)}" placeholder="Например: k9x4m-8p2q7-v5n1r" required minlength="8" style="flex:1;" />
            <button type="button" class="btn btn-sm" onclick="document.getElementById('sync-code-input').value = generateStrongSyncCode()">🎲 Сгенерировать</button>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary" style="flex:1;">Подключить облако</button>
          ${syncStatus === "error" && code ? `<button type="button" class="btn" onclick="initFirebaseSync();closeModal();">🔄 Повторить</button>` : ""}
          ${code ? `<button type="button" class="btn btn-danger" onclick="disconnectSync()">Отключить</button>` : ""}
        </div>
      </form>
    ` : `
      <div class="alert-banner" style="margin-bottom:12px;">
        <div><b>Firebase ещё не подключён.</b> Сейчас данные сохраняются только в этом браузере.</div>
      </div>
      <p style="font-size:13px;color:var(--text-muted);line-height:1.5;">
        Открой файл <code>config.js</code> и вставь туда свои ключи из Firebase Console в объект <code>FIREBASE_CONFIG</code>.
      </p>
    `}
  `);
};
window.generateStrongSyncCode = generateStrongSyncCode;
window.initFirebaseSync = initFirebaseSync;
window.applySyncCode = function(e) {
  e.preventDefault();
  const code = document.getElementById("sync-code-input").value.trim();
  if (!code) return;
  if (isWeakSyncCode(code)) {
    return alert("Этот код слишком простой и небезопасен для финансовых данных. Используйте минимум 8 символов или нажмите «🎲 Сгенерировать».");
  }
  localStorage.setItem(SYNC_CODE_KEY, code);
  closeModal();
  initFirebaseSync();
};
window.disconnectSync = function() {
  localStorage.removeItem(SYNC_CODE_KEY);
  if (cloudPushTimer) { clearTimeout(cloudPushTimer); cloudPushTimer = null; }
  if (fbUnsub) { fbUnsub(); fbUnsub = null; }
  fbDocRef = null;
  pendingCloudSync = false;
  pendingRemotePayload = null;
  needsAnotherPush = false;
  syncErrorMsg = "";
  lastCloudPayload = "";
  syncStatus = "local";
  updateSyncUI();
  closeModal();
};

window.openBackupModal = function() {
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">💾 Резервная копия (JSON)</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <p style="margin-top:0;color:var(--text-muted);font-size:13px;">Можно скачать все данные в файл или восстановить из бэкапа.</p>
    <div class="stack" style="gap:10px;">
      <button class="btn btn-primary" onclick="exportJSON()">⬇️ Скачать бэкап (JSON)</button>
      <button class="btn" onclick="exportTransactionsCSV(false)">📊 Экспорт операций (CSV для Excel)</button>
      <div>
        <label>Восстановить из файла JSON</label>
        <input type="file" accept=".json" onchange="importJSON(event)" />
      </div>
      <button class="btn btn-danger" onclick="resetDemoData()">🗑️ Очистить все данные</button>
    </div>
  `);
};
window.exportJSON = function() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `lifeos-backup-${todayISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
window.importJSON = function(e) {
  const input = e.target;
  const file = input.files[0];
  if (!file) return;
  if (!confirm("Текущие данные будут заменены данными из файла. Продолжить?")) {
    input.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed.settings || !Array.isArray(parsed.accounts)) throw new Error("Неверный формат файла");
      const now = Date.now();
      const next = normalizeState(parsed);
      const deletedIds = { ...(state.deletedIds || {}), ...(next.deletedIds || {}) };
      DATA_COLLECTIONS.forEach(k => {
        const nextIds = new Set((next[k] || []).map(item => item.id));
        (state[k] || []).forEach(oldItem => {
          if (oldItem && oldItem.id && !nextIds.has(oldItem.id)) {
            deletedIds[oldItem.id] = now;
          }
        });
        (next[k] || []).forEach(item => {
          item.updatedAt = Math.max(item.updatedAt || 0, now);
          if (k === "habits" && item.logs) {
            if (!item.logUpdatedAt || typeof item.logUpdatedAt !== "object") item.logUpdatedAt = {};
            Object.keys(item.logs).forEach(d => {
              item.logUpdatedAt[d] = Math.max(item.logUpdatedAt[d] || 0, now);
            });
          }
        });
      });
      next.deletedIds = deletedIds;
      next.isDemo = false;
      next.settingsUpdatedAt = now;
      state = next;
      closeModal();
      saveState();
      alert("Данные успешно восстановлены!");
    } catch (err) {
      alert("Ошибка импорта: " + err.message);
    } finally {
      input.value = "";
    }
  };
  reader.onerror = () => {
    input.value = "";
    alert("Не удалось прочитать файл.");
  };
  reader.readAsText(file);
};
window.setInsightsMonth = (m) => { insightsMonth = /^\d{4}-\d{2}$/.test(m || "") ? m : todayISO().slice(0, 7); render(); };
window.setInsightsScope = (sc) => { insightsScope = sc; render(); };
window.clearDemoNow = function() {
  if (hasRealUserData(state)) {
    state = stripDemoData(state);
    saveState(true);
  } else {
    state = createEmptyState(state.settings);
    saveState(false);
  }
};

window.resetDemoData = function() {
  if (!confirm("Очистить все записи и начать с чистого листа?")) return;
  const now = Date.now();
  const deletedIds = { ...(state.deletedIds || {}) };
  DATA_COLLECTIONS.forEach(k => {
    (state[k] || []).forEach(item => {
      if (item && item.id) deletedIds[item.id] = now;
    });
  });
  const clearedCheckins = {};
  Object.keys(state.dailyCheckins || {}).forEach(d => {
    clearedCheckins[d] = { rating: 0, note: "", updatedAt: now };
  });
  const cleanSettings = { ...(state.settings || {}), defaultAccountId: "" };
  const next = createEmptyState(cleanSettings);
  next.deletedIds = deletedIds;
  next.dailyCheckins = clearedCheckins;
  next.settingsUpdatedAt = now;
  next.updatedAt = now;
  state = next;
  closeModal();
  saveState();
};

// --- Appearance & Accent Color ---
function applyAccent(key) {
  const preset = ACCENT_PRESETS[key] || ACCENT_PRESETS.indigo;
  const isLight = document.documentElement.dataset.theme === "light";
  const color = isLight ? preset.light : preset.dark;
  const soft = isLight ? preset.softLight : preset.softDark;
  document.documentElement.style.setProperty("--accent", color);
  document.documentElement.style.setProperty("--accent-soft", soft);
}
applyAccent(localStorage.getItem(ACCENT_KEY) || "indigo");

window.setAccentColor = function(key) {
  localStorage.setItem(ACCENT_KEY, key);
  applyAccent(key);
  openAppearanceModal();
};

async function sendLocalNotification(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.showNotification) {
        await reg.showNotification(title, { body, tag: "lifeos-daily-report", renotify: true });
        return true;
      }
    }
    new Notification(title, { body });
    return true;
  } catch (e) {
    try { new Notification(title, { body }); return true; } catch (e2) { return false; }
  }
}

function checkDailyReportReminder() {
  const enabled = Boolean(state.settings && state.settings.dailyReminderEnabled);
  if (!enabled) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const remTime = (state.settings && state.settings.dailyReminderTime) || "21:00";
  const [rh, rm] = remTime.split(":").map(Number);
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const targetMin = rh * 60 + rm;
  const t = todayISO();
  const notifKey = "lifeos_daily_report_notified_" + t;
  if (localStorage.getItem(notifKey)) return;
  if (nowMin >= targetMin) {
    const ch = state.dailyCheckins && state.dailyCheckins[t];
    const alreadyRated = ch && (ch.rating > 0 || (ch.note && ch.note.trim()));
    if (!alreadyRated) {
      sendLocalNotification("LifeOS — Отчёт за день", "Пора отметить привычки, записать сон и оценить сегодняшний день!");
      localStorage.setItem(notifKey, "1");
    }
  }
}

window.saveDailyReminderSettings = async function() {
  const enabled = document.getElementById("rem-enabled")?.checked || false;
  const time = document.getElementById("rem-time")?.value || "21:00";
  if (enabled && "Notification" in window && Notification.permission !== "granted") {
    const res = await Notification.requestPermission();
    if (res !== "granted") {
      alert("Разрешите уведомления в настройках браузера, чтобы напоминания приходили.");
    }
  }
  state.settings.dailyReminderEnabled = enabled;
  state.settings.dailyReminderTime = time;
  state.settingsUpdatedAt = Date.now();
  saveState();
  checkDailyReportReminder();
  openAppearanceModal();
};

window.testDailyReminder = async function() {
  if (!("Notification" in window)) return alert("Браузер не поддерживает уведомления.");
  if (Notification.permission !== "granted") {
    const res = await Notification.requestPermission();
    if (res !== "granted") return alert("Нет разрешения на уведомления.");
  }
  const ok = await sendLocalNotification("LifeOS — Тест отчёта за день", "Уведомления работают! Не забудь оценить сегодняшний день.");
  if (!ok) alert("Не удалось показать уведомление — проверь настройки уведомлений для браузера на телефоне.");
};

window.openAppearanceModal = function() {
  const curAccent = localStorage.getItem(ACCENT_KEY) || "indigo";
  const isDark = document.documentElement.dataset.theme === "dark";
  const remEnabled = Boolean(state.settings && state.settings.dailyReminderEnabled);
  const remTime = (state.settings && state.settings.dailyReminderTime) || "21:00";
  const perm = ("Notification" in window) ? Notification.permission : "unsupported";

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">🎨 Внешний вид и уведомления</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div class="field">
      <label>Тема оформления</label>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn ${isDark ? "btn-primary" : ""}" style="flex:1;" onclick="if(document.documentElement.dataset.theme!=='dark') toggleTheme(); openAppearanceModal();">🌙 Тёмная</button>
        <button type="button" class="btn ${!isDark ? "btn-primary" : ""}" style="flex:1;" onclick="if(document.documentElement.dataset.theme==='dark') toggleTheme(); openAppearanceModal();">☀️ Светлая</button>
      </div>
    </div>
    <div class="field">
      <label>Акцентный цвет</label>
      <div class="swatch-row">
        ${Object.entries(ACCENT_PRESETS).map(([k, p]) => `
          <button type="button" class="swatch-btn ${curAccent === k ? "active" : ""}" style="background:${isDark ? p.dark : p.light};" title="${p.name}" onclick="setAccentColor('${k}')">
            ${curAccent === k ? "✓" : ""}
          </button>
        `).join("")}
      </div>
    </div>
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
      <div style="font-weight:600;margin-bottom:8px;">🔔 Напоминание об отчёте за день</div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">
        <label style="margin:0;display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
          <input type="checkbox" id="rem-enabled" style="width:auto;" ${remEnabled ? "checked" : ""} onchange="saveDailyReminderSettings()" />
          <span>Напоминать каждый день</span>
        </label>
        <input type="time" id="rem-time" value="${remTime}" style="width:auto;" onchange="saveDailyReminderSettings()" />
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm" onclick="testDailyReminder()">🔔 Тест уведомления</button>
        <span class="text-muted" style="font-size:11.5px;">Статус браузера: <b>${perm === "granted" ? "Разрешено" : perm === "denied" ? "Заблокировано" : "Не запрошено"}</b></span>
      </div>
      <div class="text-muted" style="font-size:11.5px;margin-top:8px;line-height:1.4;">
        Срабатывает после выбранного времени, если отчёт за день ещё не заполнен (пока приложение открыто или при его открытии).
      </div>
    </div>
  `);
};

// --- Frequent Categories ---
function getFrequentCategories() {
  const counts = {};
  (state.transactions || []).forEach(tx => {
    if (tx.type === "transfer") return;
    const c = (tx.category || "").trim();
    if (c && c !== "Перевод") counts[c] = (counts[c] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const combined = [...sorted];
  DEFAULT_CATEGORIES.forEach(c => {
    if (!combined.some(x => x.toLowerCase() === c.toLowerCase())) combined.push(c);
  });
  return combined.slice(0, 9);
}

// --- Quick Expense Templates ---
window.openQuickExpenseModal = function() {
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">⚡ Новый шаблон быстрой траты</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <form onsubmit="saveQuickExpense(event)">
      <div class="form-row">
        <div class="field"><label>Название</label><input id="qe-name" required placeholder="Кофе, Проезд, Обед..." /></div>
        <div class="field"><label>Эмодзи</label><input id="qe-emoji" value="☕" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Сумма</label><input id="qe-amt" type="number" step="0.01" min="0.01" required placeholder="250" /></div>
        <div class="field">
          <label>Валюта</label>
          <select id="qe-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${c === state.settings.baseCurrency ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}</select>
        </div>
      </div>
      <div class="field"><label>Категория</label><input id="qe-cat" value="Кафе" placeholder="Кафе, Транспорт..." /></div>
      <button class="btn btn-primary" style="width:100%;">Сохранить шаблон</button>
    </form>
  `);
};

window.saveQuickExpense = function(e) {
  e.preventDefault();
  if (!Array.isArray(state.quickExpenses)) state.quickExpenses = [];
  const amt = roundMoney(document.getElementById("qe-amt").value);
  if (!(amt > 0)) return alert("Введите сумму больше 0.");
  state.quickExpenses.push({
    id: uid(),
    name: document.getElementById("qe-name").value.trim(),
    emoji: document.getElementById("qe-emoji").value.trim() || "⚡",
    amount: amt,
    currency: document.getElementById("qe-cur").value,
    category: document.getElementById("qe-cat").value.trim() || "Расход",
    updatedAt: Date.now()
  });
  closeModal();
  saveState();
};

window.runQuickExpense = function(id) {
  const qe = (state.quickExpenses || []).find(x => x.id === id);
  if (!qe) return;
  const defAccId = getDefaultAccountId();
  const acc = state.accounts.find(a => a.id === defAccId);
  if (!acc) return alert("Сначала создайте активный счёт.");
  const now = Date.now();
  const accAmt = roundMoney(convertAmount(qe.amount, qe.currency, acc.currency));
  acc.balance = roundMoney(Number(acc.balance) - accAmt);
  delete acc._demo;
  acc.updatedAt = now;
  state.transactions.push({
    id: uid(),
    date: todayISO(),
    type: "expense",
    accountId: acc.id,
    amount: roundMoney(qe.amount),
    currency: qe.currency,
    accountAmount: accAmt,
    category: qe.category || "Расход",
    note: qe.name,
    createdAt: now,
    updatedAt: now
  });
  saveState();
};

window.deleteQuickExpense = function(id) {
  markDeleted(id);
  state.quickExpenses = (state.quickExpenses || []).filter(x => x.id !== id);
  saveState();
};

// --- Archive Accounts ---
window.toggleArchivedAccounts = function() {
  showArchivedAccounts = !showArchivedAccounts;
  render();
};

window.toggleArchiveAccount = function(id) {
  const acc = state.accounts.find(a => a.id === id);
  if (!acc) return;
  acc.archived = !acc.archived;
  delete acc._demo;
  acc.updatedAt = Date.now();
  if (acc.archived && state.settings.defaultAccountId === id) {
    const nextActive = getActiveAccounts()[0];
    state.settings.defaultAccountId = nextActive ? nextActive.id : "";
    state.settingsUpdatedAt = Date.now();
  }
  saveState();
};

// --- Today's Tasks ---
window.addTask = function() {
  const input = document.getElementById("new-task-input");
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  if (!Array.isArray(state.tasks)) state.tasks = [];
  state.tasks.push({ id: uid(), text, done: false, date: todayISO(), updatedAt: Date.now() });
  saveState();
};

window.toggleTask = function(id) {
  const tk = (state.tasks || []).find(t => t.id === id);
  if (!tk) return;
  tk.done = !tk.done;
  delete tk._demo;
  tk.updatedAt = Date.now();
  saveState();
};

window.deleteTask = function(id) {
  markDeleted(id);
  state.tasks = (state.tasks || []).filter(t => t.id !== id);
  saveState();
};

window.clearDoneTasks = function() {
  (state.tasks || []).filter(t => t.done).forEach(t => markDeleted(t.id));
  state.tasks = (state.tasks || []).filter(t => !t.done);
  saveState();
};

// --- Target Weight ---
window.setTargetWeightPrompt = function() {
  const cur = state.settings.targetWeight || "";
  const val = prompt("Введи целевой вес в кг (оставь пустым, чтобы убрать линию):", cur);
  if (val === null) return;
  const trimmed = val.trim().replace(",", ".");
  state.settings.targetWeight = trimmed && !isNaN(Number(trimmed)) ? Number(trimmed) : null;
  state.settingsUpdatedAt = Date.now();
  saveState();
};

// --- Global keyboard, tooltip dismiss & midnight rollover ---
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const modal = document.getElementById("modal-backdrop");
    if (modal && modal.classList.contains("open")) window.closeModal();
    else {
      const fabMenu = document.getElementById("fab-menu");
      if (fabMenu && fabMenu.classList.contains("open")) window.toggleFab(false);
    }
    window.hideSleepTip();
  }
});
document.addEventListener("pointerdown", (e) => {
  if (!e.target || !e.target.closest || !e.target.closest("[data-tip]")) window.hideSleepTip();
});
window.addEventListener("scroll", window.hideSleepTip, { passive: true });

let lastKnownToday = todayISO();
function checkMidnightRollover() {
  const nowToday = todayISO();
  if (nowToday === lastKnownToday) return;
  const oldMonth = lastKnownToday.slice(0, 7);
  const newMonth = nowToday.slice(0, 7);
  if (habitDate === lastKnownToday) habitDate = nowToday;
  if (sleepMonth === oldMonth) sleepMonth = newMonth;
  if (analyticsMonth === oldMonth) analyticsMonth = newMonth;
  if (insightsMonth === oldMonth) insightsMonth = newMonth;
  lastKnownToday = nowToday;
  render();
  checkBrowserNotifications();
}

// Start app
render();
updateSyncUI();
checkBrowserNotifications();
checkDailyReportReminder();
setInterval(() => {
  checkMidnightRollover();
  checkDailyReportReminder();
}, 60000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    checkMidnightRollover();
    checkDailyReportReminder();
    if (restTimerRunning) syncRestTimerTick();
  }
});
initFirebaseSync();
