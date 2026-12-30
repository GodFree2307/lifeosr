// =========================================================================
// ХРАНИЛИЩЕ СОСТОЯНИЯ, МИГРАЦИИ, SMART MERGE И UNDO-СНИМКИ
// =========================================================================
import { STORAGE_KEY, PRIVACY_KEY, ALWAYS_PRIVACY_KEY, DATA_COLLECTIONS } from "./constants.js";
import { todayISO, offsetISO, roundMoney } from "./utils.js";

export function createEmptyState(prevSettings = null) {
  const now = Date.now();
  return {
    isDemo: false,
    updatedAt: now,
    settingsUpdatedAt: now,
    deletedIds: {},
    settings: prevSettings ? JSON.parse(JSON.stringify(prevSettings)) : {
      baseCurrency: "RUB",
      defaultAccountId: "",
      ratesUpdatedAt: null,
      autoRefreshRates: true,
      ratesToRUB: { RUB: 1, KZT: 0.19, USD: 92, EUR: 100 },
      weeklyWorkoutTarget: 3,
      activeSleepStart: null,
      customSleepTags: [],
      alwaysStartPrivate: false
    },
    netWorthSnapshots: [],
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

export function createDefaultState() {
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
      autoRefreshRates: true,
      ratesToRUB: { RUB: 1, KZT: 0.19, USD: 92, EUR: 100 },
      weeklyWorkoutTarget: 3,
      activeSleepStart: null,
      customSleepTags: [],
      alwaysStartPrivate: false
    },
    netWorthSnapshots: [],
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

export function stripDemoData(raw) {
  const s = normalizeState(JSON.parse(JSON.stringify(raw)));
  s.isDemo = false;
  DATA_COLLECTIONS.forEach(k => {
    s[k] = (s[k] || []).filter(item => !item._demo);
  });
  return s;
}

export function hasRealUserData(s) {
  if (!s || typeof s !== "object") return false;
  for (const k of DATA_COLLECTIONS) {
    if (Array.isArray(s[k]) && s[k].some(item => item && !item._demo)) return true;
  }
  return Object.values(s.dailyCheckins || {}).some(c => c && (Number(c.rating) > 0 || (c.note && c.note.trim())));
}

export function hasDemoItems(s) {
  if (!s || typeof s !== "object") return false;
  return DATA_COLLECTIONS.some(k => Array.isArray(s[k]) && s[k].some(item => item && Boolean(item._demo)));
}

export function normalizeState(s) {
  if (!s || typeof s !== "object") return createDefaultState();
  const fallbackTs = s.updatedAt || Date.now();
  if (!Number.isFinite(Number(s.updatedAt)) || Number(s.updatedAt) <= 0) s.updatedAt = fallbackTs;
  if (!s.deletedIds || typeof s.deletedIds !== "object") s.deletedIds = {};
  if (!s.settingsUpdatedAt) s.settingsUpdatedAt = fallbackTs;
  if (!s.dailyCheckins || typeof s.dailyCheckins !== "object") s.dailyCheckins = {};
  if (!Array.isArray(s.netWorthSnapshots)) s.netWorthSnapshots = [];
  if (s.settings) {
    if (s.settings.autoRefreshRates === undefined) s.settings.autoRefreshRates = true;
    if (s.settings.weeklyWorkoutTarget === undefined) s.settings.weeklyWorkoutTarget = 3;
    if (s.settings.activeSleepStart === undefined) s.settings.activeSleepStart = null;
    if (!Array.isArray(s.settings.customSleepTags)) s.settings.customSleepTags = [];
    if (s.settings.alwaysStartPrivate === undefined) s.settings.alwaysStartPrivate = false;
  }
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

export function mergeHabit(localH, remoteH) {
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

export function mergeArrayById(localArr, remoteArr, deletedIds, customMerge = null) {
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

export function txEffectOnAccount(tx, accId, accCurrency, rates) {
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

export function mergeAccountsWithTransactions(localAccs, remoteAccs, localTxs, remoteTxs, mergedTxs, deletedIds, rates) {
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

export function mergeStates(localRaw, remoteRaw) {
  const local = normalizeState(JSON.parse(JSON.stringify(localRaw)));
  const remote = normalizeState(JSON.parse(JSON.stringify(remoteRaw)));

  const deletedIds = { ...local.deletedIds };
  Object.entries(remote.deletedIds || {}).forEach(([id, ts]) => {
    deletedIds[id] = Math.max(deletedIds[id] || 0, ts || 0);
  });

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

  const snapMap = new Map();
  [...(local.netWorthSnapshots || []), ...(remote.netWorthSnapshots || [])].forEach(sn => {
    if (!sn || !/^\d{4}-\d{2}$/.test(sn.month || "")) return;
    const prev = snapMap.get(sn.month);
    if (!prev || (sn.updatedAt || 0) >= (prev.updatedAt || 0)) {
      snapMap.set(sn.month, sn);
    }
  });
  const mergedSnapshots = [...snapMap.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-24);

  return {
    isDemo: false,
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
    settingsUpdatedAt: Math.max(local.settingsUpdatedAt || 0, remote.settingsUpdatedAt || 0),
    deletedIds,
    settings: mergedSettings,
    netWorthSnapshots: mergedSnapshots,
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

function loadLocalState() {
  if (typeof localStorage === "undefined") return createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.settings && Array.isArray(parsed.accounts)) return normalizeState(parsed);
    }
  } catch (e) { console.warn("Local load error:", e); }
  return createDefaultState();
}

const loadedState = loadLocalState();
const startPrivate = Boolean(
  (typeof localStorage !== "undefined" && (localStorage.getItem(ALWAYS_PRIVACY_KEY) === "1" || localStorage.getItem(PRIVACY_KEY) === "1"))
  || (loadedState && loadedState.settings && loadedState.settings.alwaysStartPrivate)
);

export const store = {
  state: loadedState,
  currentPage: "dashboard",
  financeTab: "overview",
  habitDate: todayISO(),
  habitChartDays: 14,
  heatmapMode: "habits", // habits | rating
  privacyMode: startPrivate,
  selectedExercise: "",
  exerciseMetric: "auto", // auto | tonnage | maxWeight | volume
  bodyChartMetric: "weight", // weight | fat | muscle
  sleepMonth: todayISO().slice(0, 7),
  sleepAxisMode: "night", // night | full
  analyticsMonth: todayISO().slice(0, 7),
  netWorthMonths: 6,
  insightsMonth: todayISO().slice(0, 7),
  insightsPeriodMode: "month", // month | week
  insightsWeekStart: "",
  insightsScope: "all", // all | month
  diaryFilter: { month: "all", rating: "all" },
  showArchivedAccounts: false,
  historyLimit: 50,
  historyFilter: {
    month: "all",
    type: "all",
    accountId: "all",
    category: "all",
    dateFrom: "",
    dateTo: "",
    minAmount: "",
    maxAmount: "",
    sortBy: "date_desc",
    query: ""
  },
  isApplyingRemote: false
};

let onRenderHook = () => {};
let onSaveCloudHook = () => {};

export function registerStateHooks({ onRender, onSaveCloud } = {}) {
  if (typeof onRender === "function") onRenderHook = onRender;
  if (typeof onSaveCloud === "function") onSaveCloudHook = onSaveCloud;
}

export function markDeleted(id) {
  if (!store.state.deletedIds) store.state.deletedIds = {};
  store.state.deletedIds[id] = Date.now();
}

export function saveStateSilent(pushCloud = true) {
  if (store.state.isDemo && !store.isApplyingRemote && hasRealUserData(store.state)) {
    store.state.isDemo = false;
  }
  store.state.updatedAt = Date.now();
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store.state)); } catch (e) {}
  }
  if (pushCloud && !store.isApplyingRemote && (!store.state.isDemo || hasRealUserData(store.state))) {
    onSaveCloudHook();
  }
}

export function saveState(pushCloud = true) {
  saveStateSilent(pushCloud);
  onRenderHook();
}

export function captureSnapshot() {
  return JSON.parse(JSON.stringify(store.state));
}

export function restoreUndoSnapshot(prevSnap, createdIds = []) {
  const now = Date.now();
  const currentDeleted = store.state.deletedIds || {};
  const currentCheckins = store.state.dailyCheckins || {};
  const restored = normalizeState(JSON.parse(JSON.stringify(prevSnap)));
  if (!restored.deletedIds) restored.deletedIds = {};

  // Any item that exists in restored snapshot and was tombstoned after snapshot must beat cloud tombstones
  DATA_COLLECTIONS.forEach(k => {
    (restored[k] || []).forEach(item => {
      if (!item || !item.id) return;
      if (currentDeleted[item.id] && !(prevSnap.deletedIds && prevSnap.deletedIds[item.id])) {
        delete restored.deletedIds[item.id];
        item.updatedAt = Math.max(now, (currentDeleted[item.id] || 0) + 1);
      } else if (k === "accounts") {
        // Ensure account balance rollback beats concurrent stale value
        item.updatedAt = now;
      }
      if (k === "recurring" || k === "debts" || k === "goals") {
        item.updatedAt = Math.max(item.updatedAt || 0, now);
      }
    });
  });

  // Ensure restored checkins beat cleared ones during cloud merge
  Object.keys(currentCheckins).forEach(d => {
    if (!restored.dailyCheckins[d]) return;
    if ((currentCheckins[d].updatedAt || 0) >= (restored.dailyCheckins[d].updatedAt || 0)) {
      restored.dailyCheckins[d].updatedAt = Math.max(now, (currentCheckins[d].updatedAt || 0) + 1);
    }
  });

  // Mark any newly created IDs (e.g. undone quick expense tx) as deleted
  (createdIds || []).forEach(cid => {
    if (cid) restored.deletedIds[cid] = now;
  });

  // Ensure accounts referenced in undo are not stuck with old balanceEditedAt
  restored.settingsUpdatedAt = Math.max(restored.settingsUpdatedAt || 0, now);
  restored.updatedAt = now;
  store.state = restored;
  saveState(true);
}
