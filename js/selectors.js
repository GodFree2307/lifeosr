// =========================================================================
// СЕЛЕКТОРЫ И ПРОИЗВОДНЫЕ РАСЧЁТЫ
// =========================================================================
import { CURRENCIES, DEFAULT_CATEGORIES, DEFAULT_INCOME_CATEGORIES, SLEEP_TAGS } from "./constants.js";
import {
  todayISO,
  offsetISO,
  diffDaysISO,
  isoToUtcDay,
  prevMonthISO,
  dateToLocalISO,
  roundMoney,
  normalizeExerciseName,
  exerciseNameKey,
  calcExerciseMetrics,
  calcSleepDurationMin,
  calcClockDeviationMin
} from "./utils.js";
import { store } from "./state.js";

function addDaysUtcISO(iso, delta) {
  const [y, m, d] = (iso || todayISO()).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function clampDayISO(year, month1, day) {
  const maxD = new Date(Date.UTC(year, month1, 0)).getUTCDate();
  return `${year}-${String(month1).padStart(2, "0")}-${String(Math.min(maxD, Math.max(1, day))).padStart(2, "0")}`;
}

function getMondayUtcISO(iso) {
  const [y, m, d] = (iso || todayISO()).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const diffToMon = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - diffToMon);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

const DOW_NAMES_RU = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

export function convertAmount(amount, fromCur, toCur) {
  const rates = store.state.settings.ratesToRUB;
  const inRub = Number(amount) * (rates[fromCur] || 1);
  return inRub / (rates[toCur] || 1);
}

export function fmtMoney(val, cur = store.state.settings.baseCurrency) {
  if (store.privacyMode) return "•••••";
  const sym = (CURRENCIES[cur] && CURRENCIES[cur].symbol) || cur;
  return `${Number(val || 0).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ${sym}`;
}

export function daysUntilDayOfMonth(dayOfMonth) {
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

// --- Two-way Debts (S2.3) ---
export function getDebtDirection(d) {
  return d && d.direction === "owed" ? "owed" : "owe";
}

export function isDebtPaidThisMonth(d, refIso = todayISO()) {
  const curMonth = refIso.slice(0, 7);
  const isOwed = getDebtDirection(d) === "owed";
  const expectedType = isOwed ? "income" : "expense";
  const expectedCat = isOwed ? "Возврат долга" : "Погашение долга";
  return (store.state.transactions || []).some(tx =>
    (tx.date || "").startsWith(curMonth) &&
    tx.type === expectedType &&
    (tx.debtId === d.id || (!tx.debtId && tx.category === expectedCat && (tx.note || "").toLowerCase() === (d.creditor || "").toLowerCase()))
  );
}

// --- Flexible Recurring Payments (S2.5) ---
export function getRecurringFrequency(r) {
  const f = r?.frequency;
  return (f === "weekly" || f === "biweekly" || f === "yearly") ? f : "monthly";
}

export function getRecurringPeriodKey(r, refIso = todayISO()) {
  const freq = getRecurringFrequency(r);
  if (freq === "yearly") return refIso.slice(0, 4);
  if (freq === "weekly") return getMondayUtcISO(refIso);
  if (freq === "biweekly") {
    const anchor = /^\d{4}-\d{2}-\d{2}$/.test(r?.startDate || "") ? r.startDate : refIso;
    const diff = isoToUtcDay(refIso) - isoToUtcDay(anchor);
    const bucketIdx = Math.floor(diff / 14);
    return addDaysUtcISO(anchor, bucketIdx * 14);
  }
  return refIso.slice(0, 7);
}

export function getRecurringCurrentDueDate(r, refIso = todayISO()) {
  const freq = getRecurringFrequency(r);
  if (freq === "weekly") {
    const mon = getMondayUtcISO(refIso);
    const dow = r?.dayOfWeek !== undefined && r?.dayOfWeek !== null && r?.dayOfWeek !== "" ? Number(r.dayOfWeek) : 1;
    const offset = ((Math.max(0, Math.min(6, dow)) + 6) % 7);
    return addDaysUtcISO(mon, offset);
  }
  if (freq === "biweekly") {
    return getRecurringPeriodKey(r, refIso);
  }
  if (freq === "yearly") {
    const yr = Number(refIso.slice(0, 4));
    const md = /^\d{2}-\d{2}$/.test(r?.yearlyDate || "") ? r.yearlyDate : "01-01";
    const [mo, dy] = md.split("-").map(Number);
    return clampDayISO(yr, Math.min(12, Math.max(1, mo || 1)), dy || 1);
  }
  const [yr, mo] = refIso.slice(0, 7).split("-").map(Number);
  return clampDayISO(yr, mo, Number(r?.dayOfMonth) || 1);
}

function advanceRecurringDate(r, dueIso) {
  const freq = getRecurringFrequency(r);
  if (freq === "weekly") return addDaysUtcISO(dueIso, 7);
  if (freq === "biweekly") return addDaysUtcISO(dueIso, 14);
  if (freq === "yearly") {
    const nextYr = Number(dueIso.slice(0, 4)) + 1;
    const md = /^\d{2}-\d{2}$/.test(r?.yearlyDate || "") ? r.yearlyDate : "01-01";
    const [mo, dy] = md.split("-").map(Number);
    return clampDayISO(nextYr, Math.min(12, Math.max(1, mo || 1)), dy || 1);
  }
  let yr = Number(dueIso.slice(0, 4));
  let mo = Number(dueIso.slice(5, 7)) + 1;
  if (mo > 12) { mo = 1; yr += 1; }
  return clampDayISO(yr, mo, Number(r?.dayOfMonth) || 1);
}

export function isRecurringPaidInCurrentPeriod(r, refIso = todayISO()) {
  const key = getRecurringPeriodKey(r, refIso);
  const freq = getRecurringFrequency(r);
  if (r.lastPaidPeriod && r.lastPaidPeriod === key) return true;
  if (freq === "monthly" && r.lastPaidMonth === key) return true;
  return (store.state.transactions || []).some(tx =>
    tx.date &&
    getRecurringPeriodKey(r, tx.date) === key &&
    (tx.recurringId === r.id || (!tx.recurringId && tx.type === r.type && (tx.note || "").toLowerCase() === (r.name || "").toLowerCase()))
  );
}

export function isRecurringPaidThisMonth(r) {
  return isRecurringPaidInCurrentPeriod(r, todayISO());
}

export function isRecurringDueNow(r, refIso = todayISO()) {
  return !isRecurringPaidInCurrentPeriod(r, refIso) && getRecurringCurrentDueDate(r, refIso) <= refIso;
}

export function getRecurringNextDate(r, refIso = todayISO()) {
  const curDue = getRecurringCurrentDueDate(r, refIso);
  if (!isRecurringPaidInCurrentPeriod(r, refIso)) return curDue;
  return advanceRecurringDate(r, curDue);
}

export function getRecurringOccurrencesInRange(r, startIso, endIso) {
  if (!startIso || !endIso || endIso < startIso) return [];
  const startKey = getRecurringPeriodKey(r, startIso);
  const skipStartPeriod = isRecurringPaidInCurrentPeriod(r, startIso);
  const results = [];
  let cursor = getRecurringCurrentDueDate(r, startIso);
  for (let i = 0; i < 400 && cursor <= endIso; i++) {
    const k = getRecurringPeriodKey(r, cursor);
    if (cursor >= startIso && !(skipStartPeriod && k === startKey)) {
      results.push(cursor);
    }
    const next = advanceRecurringDate(r, cursor);
    if (next <= cursor) break;
    cursor = next;
  }
  return [...new Set(results)].sort();
}

export function getRecurringMonthlyFactor(r) {
  const freq = getRecurringFrequency(r);
  if (freq === "weekly") return 52 / 12;
  if (freq === "biweekly") return 26 / 12;
  if (freq === "yearly") return 1 / 12;
  return 1;
}

export function getRecurringScheduleLabel(r) {
  const freq = getRecurringFrequency(r);
  if (freq === "weekly") {
    const dow = Math.max(0, Math.min(6, Number(r?.dayOfWeek ?? 1)));
    return `Еженедельно (${DOW_NAMES_RU[dow]})`;
  }
  if (freq === "biweekly") {
    return `Раз в 2 нед.${r?.startDate ? ` (от ${r.startDate})` : ""}`;
  }
  if (freq === "yearly") {
    const md = /^\d{2}-\d{2}$/.test(r?.yearlyDate || "") ? r.yearlyDate : "01-01";
    const [mm, dd] = md.split("-");
    return `Раз в год (${dd}.${mm})`;
  }
  return `${Number(r?.dayOfMonth) || 1}-го числа`;
}

export function getActiveAccounts() {
  return (store.state.accounts || []).filter(a => !a.archived);
}

export function getUpcomingAlerts() {
  const alerts = [];
  const t = todayISO();

  getActiveAccounts().filter(a => a.type === "deposit" && a.endDate).forEach(a => {
    const diff = diffDaysISO(a.endDate, t);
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

  (store.state.recurring || []).forEach(r => {
    if (isRecurringPaidInCurrentPeriod(r, t)) return;
    const due = getRecurringCurrentDueDate(r, t);
    const diff = diffDaysISO(due, t);
    if (diff <= 1) {
      alerts.push({
        kind: "recurring",
        id: r.id,
        urgent: diff <= 0,
        title: `🔁 Обязательный платёж «${r.name}»`,
        text: diff < 0 ? `просрочен (${due})` : diff === 0 ? "сегодня день списания!" : "завтра день списания",
        amount: `${r.type === "income" ? "+" : "−"}${fmtMoney(r.amount, r.currency)}`
      });
    }
  });

  (store.state.debts || []).forEach(d => {
    const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
    if (rem <= 0) return;
    const isOwed = getDebtDirection(d) === "owed";
    if (d.type === "installment" && d.paymentDay) {
      if (isDebtPaidThisMonth(d, t)) return;
      const diff = daysUntilDayOfMonth(Number(d.paymentDay));
      if (diff <= 1) {
        alerts.push({
          kind: "debt",
          id: d.id,
          urgent: diff === 0,
          title: isOwed ? `🤝 Возврат долга от «${d.creditor}»` : `🧾 Платёж по долгу «${d.creditor}»`,
          text: diff === 0 ? "сегодня день платежа!" : "завтра день платежа",
          amount: fmtMoney(d.monthlyPayment || rem, d.currency)
        });
      }
    } else if (d.dueDate) {
      const diff = diffDaysISO(d.dueDate, t);
      if (diff <= 1) {
        alerts.push({
          kind: "debt",
          id: d.id,
          urgent: diff <= 0,
          title: isOwed ? `🤝 Возврат долга от «${d.creditor}»` : `🧾 Возврат долга «${d.creditor}»`,
          text: diff < 0 ? `просрочен (срок был ${d.dueDate})` : diff === 0 ? "срок возврата сегодня!" : "срок возврата завтра",
          amount: fmtMoney(rem, d.currency)
        });
      }
    }
  });

  return alerts;
}

// --- Habits Pro Selectors (S3.1–S3.4) ---
export function getHabitWeeklyTarget(habit) {
  const raw = Number(habit?.weeklyTarget);
  if (!Number.isFinite(raw) || raw < 1) return 3;
  return Math.min(7, Math.max(1, Math.round(raw)));
}

export function getHabitTimeOfDay(habit) {
  const t = habit?.timeOfDay;
  return (t === "morning" || t === "day" || t === "evening") ? t : "any";
}

function sortHabitsList(list) {
  return [...(list || [])].sort((a, b) => {
    const ao = Number.isFinite(Number(a?.order)) ? Number(a.order) : Number.MAX_SAFE_INTEGER;
    const bo = Number.isFinite(Number(b?.order)) ? Number(b.order) : Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return (a?.createdAt || 0) - (b?.createdAt || 0);
  });
}

export function getActiveHabits(habits = store.state.habits) {
  return sortHabitsList((habits || []).filter(h => h && !h.archived));
}

export function getArchivedHabits(habits = store.state.habits) {
  return sortHabitsList((habits || []).filter(h => h && Boolean(h.archived)));
}

export function getHabitWeekProgress(habit, refIso = todayISO()) {
  const weekStart = getWeekStartISO(refIso);
  const weekEnd = offsetISO(6, weekStart);
  let done = 0;
  for (let i = 0; i < 7; i++) {
    const iso = offsetISO(i, weekStart);
    if (isHabitDone(habit, iso)) done++;
  }
  const target = getHabitWeeklyTarget(habit);
  return { done, target, met: done >= target, weekStart, weekEnd };
}

export function isHabitScheduled(habit, isoDate) {
  if (!habit) return false;
  if (habit.scheduleType === "weekly") return true;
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

export function isHabitDone(habit, isoDate) {
  const val = (habit && habit.logs && habit.logs[isoDate]) || 0;
  if (habit && habit.type === "counter") return val >= (habit.target || 1);
  return Boolean(val);
}

export function getHabitStreak(habit, refIso = todayISO()) {
  if (!habit) return 0;
  if (habit.scheduleType === "weekly") {
    const thisWeek = getHabitWeekProgress(habit, refIso);
    let cursor = thisWeek.met ? thisWeek.weekStart : offsetISO(-7, thisWeek.weekStart);
    let streak = 0;
    for (let i = 0; i < 520; i++) {
      if (getHabitWeekProgress(habit, cursor).met) {
        streak++;
        cursor = offsetISO(-7, cursor);
      } else {
        break;
      }
    }
    return streak;
  }
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const iso = offsetISO(-i, refIso);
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

export function getHabitBestStreak(habit, refIso = todayISO()) {
  if (!habit) return 0;
  const doneDates = Object.keys(habit.logs || {})
    .filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= refIso && isHabitDone(habit, k))
    .sort();
  if (!doneDates.length) return 0;

  if (habit.scheduleType === "weekly") {
    const target = getHabitWeeklyTarget(habit);
    const weekCounts = {};
    doneDates.forEach(d => {
      const wk = getWeekStartISO(d);
      weekCounts[wk] = (weekCounts[wk] || 0) + 1;
    });
    const endWk = getWeekStartISO(refIso);
    let cursor = getWeekStartISO(doneDates[0]);
    let best = 0;
    let cur = 0;
    for (let i = 0; i < 520 && cursor <= endWk; i++) {
      if ((weekCounts[cursor] || 0) >= target) {
        cur++;
        if (cur > best) best = cur;
      } else {
        cur = 0;
      }
      cursor = offsetISO(7, cursor);
    }
    return Math.max(best, getHabitStreak(habit, refIso));
  }

  const minBound = offsetISO(-1095, refIso);
  const startIso = doneDates[0] < minBound ? minBound : doneDates[0];
  let best = 0;
  let cur = 0;
  const totalDays = Math.min(1095, Math.max(0, diffDaysISO(refIso, startIso)));

  for (let i = 0; i <= totalDays; i++) {
    const iso = offsetISO(i, startIso);
    if (isHabitDone(habit, iso)) {
      cur++;
      if (cur > best) best = cur;
    } else if (isHabitScheduled(habit, iso)) {
      cur = 0;
    }
  }
  return Math.max(best, getHabitStreak(habit, refIso));
}

export function getHabitPeriodRate(habit, daysCount = 30, refIso = todayISO()) {
  if (!habit) return { done: 0, scheduled: 0, pct: 0 };
  const createdISO = habit.createdAt ? dateToLocalISO(habit.createdAt) : "";
  if (habit.scheduleType === "weekly") {
    let activeDays = 0;
    let done = 0;
    for (let i = 0; i < daysCount; i++) {
      const iso = offsetISO(-i, refIso);
      const hasLog = Boolean(habit.logs && habit.logs[iso]);
      if (createdISO && iso < createdISO && !hasLog) continue;
      activeDays++;
      if (isHabitDone(habit, iso)) done++;
    }
    if (activeDays === 0) return { done: 0, scheduled: 0, pct: 0 };
    const target = getHabitWeeklyTarget(habit);
    const scheduled = activeDays >= 7
      ? Math.max(1, Math.round(activeDays / 7) * target)
      : Math.min(target, Math.max(1, Math.ceil((activeDays / 7) * target)));
    const pct = Math.min(100, Math.round((done / scheduled) * 100));
    return { done, scheduled, pct };
  }
  let scheduled = 0;
  let done = 0;
  for (let i = 0; i < daysCount; i++) {
    const iso = offsetISO(-i, refIso);
    if (createdISO && iso < createdISO && !(habit.logs && habit.logs[iso])) continue;
    if (isHabitScheduled(habit, iso)) {
      scheduled++;
      if (isHabitDone(habit, iso)) done++;
    }
  }
  return { done, scheduled, pct: scheduled ? Math.round((done / scheduled) * 100) : 0 };
}

export function getHabit30dRate(habit, refIso = todayISO()) {
  return getHabitPeriodRate(habit, 30, refIso);
}

export function getHabit90dRate(habit, refIso = todayISO()) {
  return getHabitPeriodRate(habit, 90, refIso);
}

export function getDayHabitCompletion(habits, iso) {
  let scheduled = 0;
  let done = 0;
  (habits || []).filter(h => h && !h.archived).forEach(h => {
    if (h.scheduleType === "weekly") {
      if (isHabitDone(h, iso)) {
        scheduled++;
        done++;
      }
      return;
    }
    if (isHabitScheduled(h, iso)) {
      scheduled++;
      if (isHabitDone(h, iso)) done++;
    }
  });
  return { done, scheduled, pct: scheduled ? Math.round((done / scheduled) * 100) : 0 };
}

export function getHabitsPeriodCompletion(habits, startIso, endIso, refIso = todayISO()) {
  const effEnd = endIso > refIso ? refIso : endIso;
  if (!startIso || !effEnd || effEnd < startIso) return { done: 0, scheduled: 0, pct: 0 };
  const active = (habits || []).filter(h => h && !h.archived);
  const spanDays = diffDaysISO(effEnd, startIso) + 1;
  let totalSched = 0;
  let totalDone = 0;
  active.forEach(h => {
    const createdISO = h.createdAt ? dateToLocalISO(h.createdAt) : "";
    if (h.scheduleType === "weekly") {
      let activeDays = 0;
      let done = 0;
      for (let i = 0; i < spanDays; i++) {
        const iso = offsetISO(i, startIso);
        const hasLog = Boolean(h.logs && h.logs[iso]);
        if (createdISO && iso < createdISO && !hasLog) continue;
        activeDays++;
        if (isHabitDone(h, iso)) done++;
      }
      if (activeDays > 0) {
        const target = getHabitWeeklyTarget(h);
        const expected = activeDays >= 7
          ? Math.max(1, Math.round((activeDays / 7) * target))
          : Math.min(target, Math.max(1, Math.ceil((activeDays / 7) * target)));
        totalSched += expected;
        totalDone += Math.min(done, expected);
      }
      return;
    }
    for (let i = 0; i < spanDays; i++) {
      const iso = offsetISO(i, startIso);
      if (createdISO && iso < createdISO && !(h.logs && h.logs[iso])) continue;
      if (isHabitScheduled(h, iso)) {
        totalSched++;
        if (isHabitDone(h, iso)) totalDone++;
      }
    }
  });
  return {
    done: totalDone,
    scheduled: totalSched,
    pct: totalSched > 0 ? Math.round((totalDone / totalSched) * 100) : 0
  };
}

export function getTotalsInBase() {
  const base = store.state.settings.baseCurrency;
  const assets = getActiveAccounts().reduce((s, a) => s + convertAmount(a.balance, a.currency, base), 0);
  let debts = 0;
  let receivables = 0;
  (store.state.debts || []).forEach(d => {
    const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
    if (rem <= 0) return;
    const remBase = convertAmount(rem, d.currency, base);
    if (getDebtDirection(d) === "owed") receivables += remBase;
    else debts += remBase;
  });
  return {
    base,
    assets: roundMoney(assets),
    debts: roundMoney(debts),
    receivables: roundMoney(receivables),
    netWorth: roundMoney(assets + receivables - debts)
  };
}

export function getDefaultAccountId() {
  const active = getActiveAccounts();
  const defId = store.state.settings && store.state.settings.defaultAccountId;
  if (defId && active.some(a => a.id === defId)) return defId;
  return active.length ? active[0].id : "";
}

export function getOrderedAccounts(includeArchived = false) {
  const defId = getDefaultAccountId();
  const list = includeArchived ? [...store.state.accounts] : getActiveAccounts();
  return list.sort((a, b) => (a.id === defId ? -1 : b.id === defId ? 1 : 0));
}

export function getOrderedTransactions() {
  return store.state.transactions
    .map((tx, idx) => ({ tx, idx }))
    .sort((a, b) => {
      const dateCmp = (b.tx.date || "").localeCompare(a.tx.date || "");
      if (dateCmp !== 0) return dateCmp;
      const ta = a.tx.createdAt || a.tx.updatedAt || 0;
      const tb = b.tx.createdAt || b.tx.updatedAt || 0;
      if (ta !== tb) return tb - ta;
      return b.idx - a.idx;
    })
    .map(x => x.tx);
}

export function getTodayAndMonthSpend(today = todayISO()) {
  const base = store.state.settings.baseCurrency;
  const curMonth = today.slice(0, 7);
  let todayExp = 0;
  let monthExp = 0;
  (store.state.transactions || []).forEach(tx => {
    if (tx.type !== "expense") return;
    const d = tx.date || "";
    if (!d.startsWith(curMonth)) return;
    const amt = convertAmount(tx.amount, tx.currency, base);
    monthExp += amt;
    if (d === today) todayExp += amt;
  });
  return { base, todayExp: roundMoney(todayExp), monthExp: roundMoney(monthExp) };
}

export function getFreeMoneyStats(today = todayISO()) {
  const base = store.state.settings.baseCurrency;
  const [y, m1, todayDay] = today.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m1, 0)).getUTCDate();
  const daysLeft = Math.max(1, daysInMonth - todayDay + 1);
  const monthEndISO = `${today.slice(0, 7)}-${String(daysInMonth).padStart(2, "0")}`;

  const liquidAssets = getActiveAccounts()
    .filter(a => a.type !== "deposit")
    .reduce((s, a) => s + convertAmount(a.balance, a.currency, base), 0);

  let remainingMandatory = 0;

  (store.state.recurring || []).forEach(r => {
    if (r.type !== "expense") return;
    const freq = getRecurringFrequency(r);
    const amtBase = convertAmount(r.amount, r.currency, base);
    if (freq === "monthly") {
      if (!isRecurringPaidInCurrentPeriod(r, today)) remainingMandatory += amtBase;
    } else {
      const occ = getRecurringOccurrencesInRange(r, today, monthEndISO);
      let count = occ.length;
      if (!isRecurringPaidInCurrentPeriod(r, today) && getRecurringCurrentDueDate(r, today) < today) {
        count += 1;
      }
      remainingMandatory += count * amtBase;
    }
  });

  (store.state.debts || []).forEach(d => {
    if (getDebtDirection(d) !== "owe") return;
    const rem = Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0));
    if (rem <= 0) return;
    if (isDebtPaidThisMonth(d, today)) return;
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

// --- 30-day Cashflow Forecast (S2.4) ---
export function getCashflowForecast(days = 30, startIso = todayISO()) {
  const base = store.state.settings.baseCurrency;
  const endIso = addDaysUtcISO(startIso, Math.max(1, days));
  const startLiquid = roundMoney(
    getActiveAccounts()
      .filter(a => a.type !== "deposit")
      .reduce((s, a) => s + convertAmount(a.balance, a.currency, base), 0)
  );
  const events = [];

  (store.state.recurring || []).forEach(r => {
    const amtBase = roundMoney(convertAmount(r.amount, r.currency, base));
    const delta = r.type === "income" ? amtBase : -amtBase;
    const curDue = getRecurringCurrentDueDate(r, startIso);
    const curPaid = isRecurringPaidInCurrentPeriod(r, startIso);
    const overdueKey = !curPaid && curDue < startIso ? getRecurringPeriodKey(r, curDue) : null;
    if (overdueKey) {
      events.push({
        kind: "recurring",
        id: r.id,
        date: startIso,
        originalDate: curDue,
        overdue: true,
        title: r.name,
        delta,
        amount: r.amount,
        currency: r.currency,
        category: r.category,
        actionable: true
      });
    }
    getRecurringOccurrencesInRange(r, startIso, endIso).forEach(dt => {
      if (overdueKey && getRecurringPeriodKey(r, dt) === overdueKey) return;
      events.push({
        kind: "recurring",
        id: r.id,
        date: dt,
        overdue: false,
        title: r.name,
        delta,
        amount: r.amount,
        currency: r.currency,
        category: r.category,
        actionable: true
      });
    });
  });

  (store.state.debts || []).forEach(d => {
    const rem = Math.max(0, roundMoney((Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)));
    if (rem <= 0) return;
    const isOwed = getDebtDirection(d) === "owed";
    if (d.type === "installment" && d.paymentDay) {
      const payAmt = Math.min(rem, Number(d.monthlyPayment) || rem);
      const payBase = roundMoney(convertAmount(payAmt, d.currency, base));
      const [sy, sm] = startIso.split("-").map(Number);
      for (let i = 0; i <= 2; i++) {
        const yr = sy + Math.floor((sm - 1 + i) / 12);
        const mo = ((sm - 1 + i) % 12) + 1;
        const due = clampDayISO(yr, mo, Number(d.paymentDay));
        if (i === 0 && isDebtPaidThisMonth(d, startIso)) continue;
        if (due < startIso && i === 0) {
          events.push({
            kind: "debt",
            direction: isOwed ? "owed" : "owe",
            id: d.id,
            date: startIso,
            originalDate: due,
            overdue: true,
            title: isOwed ? `Возврат от: ${d.creditor}` : `Долг: ${d.creditor}`,
            delta: isOwed ? payBase : -payBase,
            amount: payAmt,
            currency: d.currency,
            actionable: true
          });
        } else if (due >= startIso && due <= endIso) {
          events.push({
            kind: "debt",
            direction: isOwed ? "owed" : "owe",
            id: d.id,
            date: due,
            overdue: false,
            title: isOwed ? `Возврат от: ${d.creditor}` : `Долг: ${d.creditor}`,
            delta: isOwed ? payBase : -payBase,
            amount: payAmt,
            currency: d.currency,
            actionable: true
          });
        }
      }
    } else if (d.dueDate && d.dueDate <= endIso) {
      const remBase = roundMoney(convertAmount(rem, d.currency, base));
      const overdue = d.dueDate < startIso;
      events.push({
        kind: "debt",
        direction: isOwed ? "owed" : "owe",
        id: d.id,
        date: overdue ? startIso : d.dueDate,
        originalDate: d.dueDate,
        overdue,
        title: isOwed ? `Возврат от: ${d.creditor}` : `Долг: ${d.creditor}`,
        delta: isOwed ? remBase : -remBase,
        amount: rem,
        currency: d.currency,
        actionable: true
      });
    }
  });

  getActiveAccounts().filter(a => a.type === "deposit" && a.endDate).forEach(a => {
    if (a.endDate >= startIso && a.endDate <= endIso) {
      events.push({
        kind: "deposit",
        id: a.id,
        date: a.endDate,
        overdue: false,
        title: `Окончание вклада «${a.name}»`,
        delta: 0,
        maturityAmount: roundMoney(convertAmount(a.balance, a.currency, base)),
        amount: a.balance,
        currency: a.currency,
        actionable: false
      });
    }
  });

  // Sort chronologically; on same date show inflows before outflows
  events.sort((a, b) => a.date.localeCompare(b.date) || (b.delta - a.delta));

  let running = startLiquid;
  let minBalance = startLiquid;
  let minBalanceDate = startIso;
  let totalIn = 0;
  let totalOut = 0;
  events.forEach(ev => {
    running = roundMoney(running + ev.delta);
    ev.balanceAfter = running;
    if (ev.delta > 0) totalIn += ev.delta;
    else if (ev.delta < 0) totalOut += Math.abs(ev.delta);
    if (running < minBalance) {
      minBalance = running;
      minBalanceDate = ev.date;
    }
  });

  return {
    base,
    startLiquid,
    endBalance: running,
    minBalance,
    minBalanceDate,
    totalIn: roundMoney(totalIn),
    totalOut: roundMoney(totalOut),
    hasGap: minBalance < 0,
    events
  };
}

// --- Net Worth History (S2.6) ---
export function getNetWorthHistory(monthsCount = 6, refIso = todayISO()) {
  const count = Math.max(2, Math.min(24, Number(monthsCount) || 6));
  const curMonth = refIso.slice(0, 7);
  const cur = getTotalsInBase();
  const base = cur.base;
  const monthTxNet = {};
  (store.state.transactions || []).forEach(tx => {
    if (tx.type !== "income" && tx.type !== "expense") return;
    const mk = (tx.date || "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(mk)) return;
    const amt = convertAmount(tx.amount, tx.currency, base);
    monthTxNet[mk] = (monthTxNet[mk] || 0) + (tx.type === "income" ? amt : -amt);
  });

  const snapMap = new Map();
  (store.state.netWorthSnapshots || []).forEach(sn => {
    if (sn && /^\d{4}-\d{2}$/.test(sn.month || "")) snapMap.set(sn.month, sn);
  });

  const keys = [];
  let cursor = curMonth;
  for (let i = 0; i < count; i++) {
    keys.push(cursor);
    cursor = prevMonthISO(cursor);
  }

  let runningNetWorth = cur.netWorth;
  let runningAssets = cur.assets;
  const points = [];
  for (const mk of keys) {
    const [yr, mo] = mk.split("-").map(Number);
    const label = new Date(Date.UTC(yr, mo - 1, 1)).toLocaleDateString("ru-RU", { month: "short", year: "2-digit", timeZone: "UTC" });
    const sn = mk !== curMonth ? snapMap.get(mk) : null;
    if (sn) {
      points.push({
        key: mk,
        label,
        netWorth: roundMoney(sn.netWorth),
        assets: roundMoney(sn.assets),
        debts: roundMoney(sn.debts || 0),
        isSnapshot: true
      });
    } else {
      points.push({
        key: mk,
        label,
        netWorth: roundMoney(runningNetWorth),
        assets: roundMoney(runningAssets),
        debts: roundMoney(cur.debts),
        isSnapshot: false
      });
    }
    const delta = monthTxNet[mk] || 0;
    runningNetWorth -= delta;
    runningAssets -= delta;
  }

  return points.reverse();
}

export function getFrequentCategories(txType = "expense") {
  const mode = txType === "income" ? "income" : "expense";
  const counts = {};
  (store.state.transactions || []).forEach(tx => {
    if (tx.type !== mode) return;
    const c = (tx.category || "").trim();
    if (c && c !== "Перевод") counts[c] = (counts[c] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const combined = [...sorted];
  const fallback = mode === "income" ? DEFAULT_INCOME_CATEGORIES : DEFAULT_CATEGORIES;
  fallback.forEach(c => {
    if (!combined.some(x => x.toLowerCase() === c.toLowerCase())) combined.push(c);
  });
  return combined.slice(0, 9);
}

export function filterTransactionsList(list) {
  const f = store.historyFilter;
  const q = (f.query || "").trim().toLowerCase();
  const base = store.state.settings.baseCurrency;
  const hasMin = f.minAmount !== undefined && f.minAmount !== null && String(f.minAmount).trim() !== "" && !isNaN(Number(f.minAmount));
  const hasMax = f.maxAmount !== undefined && f.maxAmount !== null && String(f.maxAmount).trim() !== "" && !isNaN(Number(f.maxAmount));
  const minVal = hasMin ? Number(f.minAmount) : 0;
  const maxVal = hasMax ? Number(f.maxAmount) : Infinity;

  return list.filter(tx => {
    if (f.month === "custom") {
      if (f.dateFrom && tx.date < f.dateFrom) return false;
      if (f.dateTo && tx.date > f.dateTo) return false;
    } else if (f.month !== "all" && !tx.date.startsWith(f.month)) {
      return false;
    }
    if (f.type !== "all" && tx.type !== f.type) return false;
    if (f.accountId !== "all" && tx.accountId !== f.accountId && !(tx.type === "transfer" && tx.toAccountId === f.accountId)) return false;
    if (f.category !== "all" && (tx.category || "").trim() !== f.category) return false;
    if (hasMin || hasMax) {
      const amtBase = convertAmount(tx.amount, tx.currency, base);
      if (hasMin && amtBase < minVal) return false;
      if (hasMax && amtBase > maxVal) return false;
    }
    if (q && !(tx.category || "").toLowerCase().includes(q) && !(tx.note || "").toLowerCase().includes(q)) return false;
    return true;
  });
}

export function getSleepTargetMin() {
  const raw = Number(store.state.settings && store.state.settings.targetSleepMin);
  if (!raw || isNaN(raw)) return 420;
  return Math.min(720, Math.max(240, Math.round(raw)));
}

export function getDepositMonthlyIncome(acc) {
  if (!acc || acc.type !== "deposit") return 0;
  const rate = Number(acc.rate) || 0;
  const bal = Number(acc.balance) || 0;
  if (!(rate > 0) || !(bal > 0)) return 0;
  return roundMoney((bal * rate / 100) / 12);
}

export function getGoalMonthlyNeed(goal) {
  const remaining = Math.max(0, roundMoney((Number(goal?.target) || 0) - (Number(goal?.saved) || 0)));
  if (remaining <= 0) return { status: "done", remaining: 0 };
  if (!goal?.deadline) return { status: "no_deadline", remaining };
  const daysLeft = diffDaysISO(goal.deadline, todayISO());
  if (daysLeft < 0) return { status: "overdue", remaining, daysLeft };
  if (daysLeft === 0) return { status: "today", remaining, daysLeft: 0 };
  if (daysLeft < 30) {
    return { status: "days", remaining, daysLeft, perDay: roundMoney(remaining / daysLeft) };
  }
  const monthsLeft = daysLeft / 30.4375;
  return {
    status: "months",
    remaining,
    daysLeft,
    monthsRounded: Math.max(1, Math.round(monthsLeft)),
    perMonth: roundMoney(remaining / monthsLeft)
  };
}

export function getDebtPayoffEstimate(debt) {
  if (!debt || debt.type !== "installment") return null;
  const rem = Math.max(0, roundMoney((Number(debt.totalAmount) || 0) - (Number(debt.paidAmount) || 0)));
  const monthly = Number(debt.monthlyPayment) || 0;
  if (!(rem > 0) || !(monthly > 0)) return null;
  const paymentsLeft = Math.ceil(rem / monthly);
  if (paymentsLeft > 600) return { paymentsLeft, payoffMonth: "> 50 лет" };
  const offsetMonths = isDebtPaidThisMonth(debt) ? paymentsLeft : Math.max(0, paymentsLeft - 1);
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offsetMonths);
  const payoffMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return { paymentsLeft, payoffMonth };
}

// --- Stage 8: Workouts & Body Selectors (S4.1–S4.5) ---
export function getWeeklyWorkoutTarget() {
  const raw = Number(store.state.settings && store.state.settings.weeklyWorkoutTarget);
  if (!Number.isFinite(raw) || raw < 1) return 3;
  return Math.min(14, Math.max(1, Math.round(raw)));
}

export function getAllExerciseCatalog() {
  const map = new Map();
  const sortedWorkouts = [...(store.state.workouts || [])]
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.updatedAt || 0) - (b.updatedAt || 0));
  sortedWorkouts.forEach(w => {
    (w.exercises || []).forEach(e => {
      const name = normalizeExerciseName(e?.name);
      const key = exerciseNameKey(name);
      if (!key) return;
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
        prev.name = name;
      } else {
        map.set(key, { key, name, count: 1 });
      }
    });
  });
  (store.state.workoutTemplates || []).forEach(tpl => {
    (tpl.exercises || []).forEach(e => {
      const name = normalizeExerciseName(e?.name);
      const key = exerciseNameKey(name);
      if (!key) return;
      if (!map.has(key)) map.set(key, { key, name, count: 0 });
    });
  });
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ru"));
}

export function getWorkoutExerciseNames() {
  const map = new Map();
  const sortedWorkouts = [...(store.state.workouts || [])]
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.updatedAt || 0) - (b.updatedAt || 0));
  sortedWorkouts.forEach(w => {
    (w.exercises || []).forEach(e => {
      const name = normalizeExerciseName(e?.name);
      const key = exerciseNameKey(name);
      if (!key) return;
      map.set(key, { key, name });
    });
  });
  return [...map.values()];
}

export function computeWorkoutPRKeys() {
  const prMap = {};
  const prKeys = new Set();
  const sorted = [...(store.state.workouts || [])]
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.updatedAt || 0) - (b.updatedAt || 0));
  sorted.forEach(w => {
    (w.exercises || []).forEach((e, idx) => {
      const key = exerciseNameKey(e?.name);
      if (!key) return;
      const m = calcExerciseMetrics(e);
      const score = m.kg > 0 ? m.tonnage : m.volume;
      const prKey = `${key}:${m.kg > 0 ? "kg" : m.unit}`;
      if (prMap[prKey] !== undefined && score > prMap[prKey]) {
        prKeys.add(`${w.id}:${idx}`);
      }
      if (prMap[prKey] === undefined || score > prMap[prKey]) {
        prMap[prKey] = score;
      }
    });
  });
  return prKeys;
}

export function getExerciseProgressData(exerciseKeyOrName, metricMode = "auto") {
  const key = exerciseNameKey(exerciseKeyOrName);
  const sorted = [...(store.state.workouts || [])]
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.updatedAt || 0) - (b.updatedAt || 0));
  const entries = [];
  let displayName = normalizeExerciseName(exerciseKeyOrName);
  let latestUnit = "reps";
  sorted.forEach(w => {
    (w.exercises || []).forEach(e => {
      if (exerciseNameKey(e?.name) !== key) return;
      displayName = normalizeExerciseName(e.name);
      const m = calcExerciseMetrics(e);
      latestUnit = m.unit;
      entries.push({ w, e, m });
    });
  });
  const hasWeightData = entries.some(x => x.m.kg > 0);
  const effectiveMetric = metricMode === "auto"
    ? (hasWeightData ? "tonnage" : "volume")
    : (metricMode === "tonnage" || metricMode === "maxWeight" || metricMode === "volume" ? metricMode : (hasWeightData ? "tonnage" : "volume"));

  let points = [];
  let unit = "повт.";
  let isInteger = true;
  if (effectiveMetric === "tonnage") {
    points = entries.filter(x => x.m.kg > 0).map(({ w, e, m }) => ({
      label: (w.date || "").slice(5),
      value: m.tonnage,
      tip: `${w.date}: ${e.sets}×${e.reps} × ${m.kg} кг = ${m.tonnage} кг`
    }));
    unit = "кг";
    isInteger = points.every(p => Number.isInteger(p.value));
  } else if (effectiveMetric === "maxWeight") {
    points = entries.filter(x => x.m.kg > 0).map(({ w, e, m }) => ({
      label: (w.date || "").slice(5),
      value: m.kg,
      tip: `${w.date}: ${m.kg} кг (${e.sets}×${e.reps})`
    }));
    unit = "кг";
    isInteger = false;
  } else {
    points = entries.map(({ w, e, m }) => {
      const uShort = m.unit === "sec" ? "с" : "";
      const uFull = m.unit === "sec" ? "сек." : "повт.";
      return {
        label: (w.date || "").slice(5),
        value: m.volume,
        tip: `${w.date}: ${e.sets}×${e.reps}${uShort} (${m.volume} ${uFull}) ${e.load || ""}`.trim()
      };
    });
    unit = latestUnit === "sec" ? "сек." : "повт.";
    isInteger = true;
  }

  return { key, displayName, effectiveMetric, hasWeightData, unit, isInteger, points };
}

export function getWeekStartISO(iso = todayISO()) {
  const d = new Date((iso || todayISO()) + "T00:00:00");
  const dow = d.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  return offsetISO(diff, iso || todayISO());
}

export function getWorkoutConsistencyStats(refIso = todayISO()) {
  const workouts = store.state.workouts || [];
  const weekCounts = {};
  workouts.forEach(w => {
    if (!w?.date) return;
    const wk = getWeekStartISO(w.date);
    weekCounts[wk] = (weekCounts[wk] || 0) + 1;
  });
  const target = getWeeklyWorkoutTarget();
  const thisWeekKey = getWeekStartISO(refIso);
  const thisWeekCount = weekCounts[thisWeekKey] || 0;
  let cursor = thisWeekCount >= target ? thisWeekKey : offsetISO(-7, thisWeekKey);
  let weekStreak = 0;
  for (let i = 0; i < 520; i++) {
    if ((weekCounts[cursor] || 0) >= target) {
      weekStreak++;
      cursor = offsetISO(-7, cursor);
    } else {
      break;
    }
  }
  const curMonth = (refIso || todayISO()).slice(0, 7);
  const monthWorkouts = workouts.filter(w => (w.date || "").startsWith(curMonth));
  const monthTonnageKg = roundMoney(monthWorkouts.reduce((sum, w) => {
    return sum + (w.exercises || []).reduce((exSum, e) => exSum + calcExerciseMetrics(e).tonnage, 0);
  }, 0));
  return {
    target,
    thisWeekCount,
    weekStreak,
    monthCount: monthWorkouts.length,
    monthTonnageKg,
    totalCount: workouts.length
  };
}

export function getBodyAnalytics() {
  const sorted = [...(store.state.bodyMetrics || [])]
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.updatedAt || 0) - (b.updatedAt || 0));
  const latest = sorted.length ? sorted[sorted.length - 1] : null;
  let delta7 = null;
  let delta30 = null;
  let weeklyRateKg = null;
  if (latest && Number.isFinite(Number(latest.weight)) && Number(latest.weight) > 0) {
    const latestW = Number(latest.weight);
    const findClosest = (minD, maxD, idealD) => {
      let best = null;
      let bestDist = Infinity;
      for (const m of sorted) {
        if (m === latest) continue;
        const mw = Number(m.weight);
        if (!Number.isFinite(mw) || mw <= 0 || !m.date) continue;
        const days = diffDaysISO(latest.date, m.date);
        if (days < minD || days > maxD) continue;
        const dist = Math.abs(days - idealD);
        if (dist < bestDist) {
          bestDist = dist;
          best = m;
        }
      }
      return best;
    };
    const ref7 = findClosest(5, 10, 7);
    if (ref7) delta7 = roundMoney(latestW - Number(ref7.weight));
    const ref30 = findClosest(20, 45, 30);
    if (ref30) delta30 = roundMoney(latestW - Number(ref30.weight));

    let rateBase = null;
    for (const m of sorted) {
      if (m === latest) continue;
      const mw = Number(m.weight);
      if (!Number.isFinite(mw) || mw <= 0 || !m.date) continue;
      const days = diffDaysISO(latest.date, m.date);
      if (days >= 3 && days <= 35) {
        rateBase = m;
        break;
      }
    }
    if (!rateBase && ref30) rateBase = ref30;
    if (rateBase) {
      const spanDays = diffDaysISO(latest.date, rateBase.date);
      if (spanDays > 0) {
        weeklyRateKg = roundMoney(((latestW - Number(rateBase.weight)) / spanDays) * 7);
      }
    }
  }
  const hasFat = sorted.some(m => m.fat !== null && m.fat !== undefined && m.fat !== "" && Number(m.fat) > 0);
  const hasMuscle = sorted.some(m => m.muscle !== null && m.muscle !== undefined && m.muscle !== "" && Number(m.muscle) > 0);
  return { sorted, latest, delta7, delta30, weeklyRateKg, hasFat, hasMuscle };
}

// --- Stage 8: Sleep Selectors (S5.3–S5.4) ---
export function getAllSleepTags() {
  const seen = new Set();
  const out = [];
  SLEEP_TAGS.forEach(tag => {
    const clean = String(tag || "").trim();
    const k = clean.toLowerCase();
    if (!clean || seen.has(k)) return;
    seen.add(k);
    out.push({ tag: clean, isCustom: false });
  });
  const custom = (store.state.settings && Array.isArray(store.state.settings.customSleepTags))
    ? store.state.settings.customSleepTags
    : [];
  custom.forEach(tag => {
    const clean = String(tag || "").trim().replace(/\s+/g, " ");
    const k = clean.toLowerCase();
    if (!clean || seen.has(k)) return;
    seen.add(k);
    out.push({ tag: clean, isCustom: true });
  });
  return out;
}

export function getSleepRegularityStats(logs) {
  const list = Array.isArray(logs) ? logs : [];
  const bedDevMin = calcClockDeviationMin(list.map(l => l.bedtime));
  const wakeDevMin = calcClockDeviationMin(list.map(l => l.waketime));
  if (bedDevMin === null || wakeDevMin === null) {
    return { bedDevMin: null, wakeDevMin: null, avgDevMin: null, level: "none", label: "Нужно ≥ 2 ночей" };
  }
  const avgDevMin = Math.round((bedDevMin + wakeDevMin) / 2);
  let level = "good";
  let label = "Стабильный режим";
  if (avgDevMin > 50) {
    level = "warn";
    label = "Плавающий график";
  } else if (avgDevMin > 25) {
    level = "mid";
    label = "Умеренный разброс";
  }
  return { bedDevMin, wakeDevMin, avgDevMin, level, label };
}

export function getSleepDebt7d(refIso = todayISO()) {
  const endIso = refIso || todayISO();
  const startIso = offsetISO(-6, endIso);
  const logs = (store.state.sleepLogs || []).filter(l => l.date >= startIso && l.date <= endIso);
  const targetMin = getSleepTargetMin();
  let durSum = 0;
  let balance = 0;
  logs.forEach(l => {
    const dur = calcSleepDurationMin(l.bedtime, l.waketime);
    durSum += dur;
    balance += dur - targetMin;
  });
  return {
    startIso,
    endIso,
    loggedNights: logs.length,
    balanceMin: Math.round(balance),
    avgMin: logs.length ? Math.round(durSum / logs.length) : 0,
    targetMin
  };
}

// --- Stage 9: Cross-Analytics 2.0 Selectors (S6.1–S6.4) ---
export function getMonthRangeISO(yyyyMm = todayISO().slice(0, 7)) {
  const m = /^\d{4}-\d{2}$/.test(yyyyMm || "") ? yyyyMm : todayISO().slice(0, 7);
  const [yr, mo] = m.split("-").map(Number);
  const lastDay = new Date(yr, mo, 0).getDate();
  return { startIso: `${m}-01`, endIso: `${m}-${String(lastDay).padStart(2, "0")}` };
}

export function getPeriodReviewMetrics(startIso, endIso, refIso = todayISO()) {
  const state = store.state;
  const base = state.settings.baseCurrency;
  const txs = (state.transactions || []).filter(tx => tx.date >= startIso && tx.date <= endIso);
  let inc = 0;
  let exp = 0;
  const catMap = {};
  let largestExpense = null;

  txs.forEach(tx => {
    const v = convertAmount(tx.amount, tx.currency, base);
    if (tx.type === "income") {
      inc += v;
    } else if (tx.type === "expense") {
      exp += v;
      const cat = (tx.category || "Без категории").trim() || "Без категории";
      catMap[cat] = (catMap[cat] || 0) + v;
      if (!largestExpense || v > largestExpense.amountBase) {
        largestExpense = {
          amountBase: roundMoney(v),
          category: cat,
          date: tx.date,
          note: (tx.note || "").trim()
        };
      }
    }
  });
  inc = roundMoney(inc);
  exp = roundMoney(exp);
  const sav = roundMoney(inc - exp);
  const savRate = inc > 0 ? Math.round((sav / inc) * 100) : 0;
  const topCategories = Object.entries(catMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([category, amount]) => ({
      category,
      amount: roundMoney(amount),
      pct: exp > 0 ? Math.round((amount / exp) * 100) : 0
    }));

  const hab = getHabitsPeriodCompletion(getActiveHabits(state.habits), startIso, endIso, refIso);

  const sleepLogs = (state.sleepLogs || []).filter(s => s.date >= startIso && s.date <= endIso);
  const targetMin = getSleepTargetMin();
  let sleepDurSum = 0;
  let sleepNormNights = 0;
  let sleepQSum = 0;
  let sleepQCount = 0;
  sleepLogs.forEach(s => {
    const dur = calcSleepDurationMin(s.bedtime, s.waketime);
    sleepDurSum += dur;
    if (dur >= targetMin) sleepNormNights++;
    if (s.quality) {
      sleepQSum += Number(s.quality);
      sleepQCount++;
    }
  });
  const sleepNights = sleepLogs.length;
  const avgSleepMin = sleepNights ? sleepDurSum / sleepNights : 0;
  const sleepNormPct = sleepNights ? Math.round((sleepNormNights / sleepNights) * 100) : 0;
  const avgSleepQ = sleepQCount ? roundMoney(sleepQSum / sleepQCount) : null;

  const workouts = (state.workouts || []).filter(w => w.date >= startIso && w.date <= endIso);
  const workoutsCount = workouts.length;
  const tonnageKg = roundMoney(workouts.reduce((sum, w) => {
    return sum + (w.exercises || []).reduce((es, e) => es + calcExerciseMetrics(e).tonnage, 0);
  }, 0));

  const bodyEntries = (state.bodyMetrics || [])
    .filter(bm => bm.date >= startIso && bm.date <= endIso && Number(bm.weight) > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || 0) - (b.updatedAt || 0));
  const weightDelta = bodyEntries.length >= 2
    ? roundMoney(Number(bodyEntries[bodyEntries.length - 1].weight) - Number(bodyEntries[0].weight))
    : null;

  const checkins = Object.entries(state.dailyCheckins || {})
    .filter(([d, c]) => d >= startIso && d <= endIso && c && Number(c.rating) > 0)
    .sort((a, b) => Number(b[1].rating) - Number(a[1].rating) || b[0].localeCompare(a[0]));
  const ratedDays = checkins.length;
  const avgRating = ratedDays
    ? roundMoney(checkins.reduce((s, [_, c]) => s + Number(c.rating), 0) / ratedDays)
    : null;
  const bestDay = ratedDays ? checkins[0] : null;

  return {
    base,
    startIso,
    endIso,
    inc,
    exp,
    sav,
    savRate,
    topCategories,
    largestExpense,
    habitDone: hab.done,
    habitSched: hab.scheduled,
    habitPct: hab.pct,
    sleepNights,
    avgSleepMin,
    sleepNormNights,
    sleepNormPct,
    avgSleepQ,
    workoutsCount,
    tonnageKg,
    weightDelta,
    ratedDays,
    avgRating,
    bestDay
  };
}

function computeReviewDeltas(cur, prev) {
  return {
    incDelta: roundMoney(cur.inc - prev.inc),
    expDelta: roundMoney(cur.exp - prev.exp),
    savDelta: roundMoney(cur.sav - prev.sav),
    habitPctDelta: (cur.habitSched > 0 && prev.habitSched > 0) ? (cur.habitPct - prev.habitPct) : null,
    sleepMinDelta: (cur.sleepNights > 0 && prev.sleepNights > 0) ? Math.round(cur.avgSleepMin - prev.avgSleepMin) : null,
    workoutsDelta: cur.workoutsCount - prev.workoutsCount,
    ratingDelta: (cur.avgRating !== null && prev.avgRating !== null) ? roundMoney(cur.avgRating - prev.avgRating) : null
  };
}

export function getMonthlyReviewWithMoM(monthStr = todayISO().slice(0, 7), refIso = todayISO()) {
  const m = /^\d{4}-\d{2}$/.test(monthStr || "") ? monthStr : todayISO().slice(0, 7);
  const pm = prevMonthISO(m);
  const curRange = getMonthRangeISO(m);
  const prevRange = getMonthRangeISO(pm);
  const cur = getPeriodReviewMetrics(curRange.startIso, curRange.endIso, refIso);
  const prev = getPeriodReviewMetrics(prevRange.startIso, prevRange.endIso, refIso);
  return { month: m, prevMonth: pm, cur, prev, deltas: computeReviewDeltas(cur, prev) };
}

export function getWeeklyReviewWithWoW(weekStartIso = "", refIso = todayISO()) {
  const wkStart = getWeekStartISO(weekStartIso || refIso);
  const wkEnd = offsetISO(6, wkStart);
  const prevStart = offsetISO(-7, wkStart);
  const prevEnd = offsetISO(-1, wkStart);
  const cur = getPeriodReviewMetrics(wkStart, wkEnd, refIso);
  const prev = getPeriodReviewMetrics(prevStart, prevEnd, refIso);
  return { weekStart: wkStart, weekEnd: wkEnd, prevStart, prevEnd, cur, prev, deltas: computeReviewDeltas(cur, prev) };
}

export function getWeekdayPatterns(startIso = null, endIso = null) {
  const base = store.state.settings.baseCurrency;
  const inRange = (d) => !startIso || !endIso || (d >= startIso && d <= endIso);
  const labels = { 1: "Пн", 2: "Вт", 3: "Ср", 4: "Чт", 5: "Пт", 6: "Сб", 0: "Вс" };
  const order = [1, 2, 3, 4, 5, 6, 0];
  const buckets = {};
  order.forEach(dow => {
    buckets[dow] = { dow, label: labels[dow], sleepSum: 0, sleepCount: 0, ratingSum: 0, ratingCount: 0, expByDate: {} };
  });

  (store.state.sleepLogs || []).forEach(s => {
    if (!s?.date || !inRange(s.date)) return;
    const dow = new Date(s.date + "T00:00:00").getDay();
    buckets[dow].sleepSum += calcSleepDurationMin(s.bedtime, s.waketime);
    buckets[dow].sleepCount++;
  });

  Object.entries(store.state.dailyCheckins || {}).forEach(([d, c]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !inRange(d) || !c || !(Number(c.rating) > 0)) return;
    const dow = new Date(d + "T00:00:00").getDay();
    buckets[dow].ratingSum += Number(c.rating);
    buckets[dow].ratingCount++;
  });

  (store.state.transactions || []).forEach(tx => {
    if (tx.type !== "expense" || !tx?.date || !inRange(tx.date)) return;
    const dow = new Date(tx.date + "T00:00:00").getDay();
    const v = convertAmount(tx.amount, tx.currency, base);
    buckets[dow].expByDate[tx.date] = (buckets[dow].expByDate[tx.date] || 0) + v;
  });

  const days = order.map(dow => {
    const b = buckets[dow];
    const expVals = Object.values(b.expByDate);
    const expDaysCount = expVals.length;
    const avgExp = expDaysCount ? roundMoney(expVals.reduce((s, v) => s + v, 0) / expDaysCount) : null;
    return {
      dow,
      label: b.label,
      avgSleepMin: b.sleepCount ? Math.round(b.sleepSum / b.sleepCount) : null,
      sleepCount: b.sleepCount,
      avgRating: b.ratingCount ? roundMoney(b.ratingSum / b.ratingCount) : null,
      ratingCount: b.ratingCount,
      avgExp,
      expDaysCount
    };
  });

  const hasAnyData = days.some(d => d.sleepCount > 0 || d.ratingCount > 0 || d.expDaysCount > 0);
  const sleepDays = days.filter(d => d.avgSleepMin !== null);
  const moodDays = days.filter(d => d.avgRating !== null);
  const expDays = days.filter(d => d.avgExp !== null && d.avgExp > 0);

  return {
    base,
    days,
    hasAnyData,
    highlights: {
      worstSleepDay: sleepDays.length >= 2 ? [...sleepDays].sort((a, b) => a.avgSleepMin - b.avgSleepMin)[0] : null,
      bestMoodDay: moodDays.length >= 2 ? [...moodDays].sort((a, b) => b.avgRating - a.avgRating)[0] : null,
      topSpendDay: expDays.length >= 2 ? [...expDays].sort((a, b) => b.avgExp - a.avgExp)[0] : null
    }
  };
}

export function getLifeBalanceIndex(startIso, endIso, refIso = todayISO()) {
  const m = getPeriodReviewMetrics(startIso, endIso, refIso);
  const effEnd = endIso > refIso ? refIso : endIso;
  const activePeriodDays = effEnd >= startIso ? (diffDaysISO(effEnd, startIso) + 1) : 1;

  // Axis 1: Finance (0..25)
  const hasFinData = m.inc > 0 || m.exp > 0;
  const budgets = store.state.budgets || [];
  let finScore = 0;
  let finDetail = "Нет операций за период";
  if (hasFinData) {
    if (budgets.length > 0) {
      const savSub = m.inc > 0 ? Math.max(0, Math.min(15, Math.round((m.savRate / 20) * 15))) : 0;
      const spentByCat = {};
      (store.state.transactions || []).forEach(tx => {
        if (tx.type !== "expense" || tx.date < startIso || tx.date > endIso) return;
        const cat = (tx.category || "").trim().toLowerCase();
        spentByCat[cat] = (spentByCat[cat] || 0) + convertAmount(tx.amount, tx.currency, m.base);
      });
      const scale = activePeriodDays < 25 ? Math.min(1, activePeriodDays / 30) : 1;
      let within = 0;
      budgets.forEach(b => {
        const limit = convertAmount(b.limit, b.currency || m.base, m.base) * scale;
        const spent = spentByCat[(b.category || "").trim().toLowerCase()] || 0;
        if (spent <= limit) within++;
      });
      const budgetSub = Math.round((within / budgets.length) * 10);
      finScore = savSub + budgetSub;
      finDetail = `Сбережения ${m.savRate}% • лимиты ${within}/${budgets.length}`;
    } else {
      finScore = m.inc > 0 ? Math.max(0, Math.min(25, Math.round((m.savRate / 20) * 25))) : 0;
      finDetail = m.inc > 0 ? `Сбережения ${m.savRate}% (цель 20%)` : "Есть расходы без доходов";
    }
  }

  // Axis 2: Habits (0..25)
  const habScore = m.habitSched > 0 ? Math.round((m.habitPct / 100) * 25) : 0;
  const habDetail = m.habitSched > 0 ? `${m.habitPct}% (${m.habitDone}/${m.habitSched})` : "Нет запланированных привычек";

  // Axis 3: Sport (0..25)
  const weeklyTarget = getWeeklyWorkoutTarget();
  const expectedW = Math.max(1, (activePeriodDays / 7) * weeklyTarget);
  const sportPct = Math.min(100, Math.round((m.workoutsCount / expectedW) * 100));
  const sportScore = Math.round((sportPct / 100) * 25);
  const sportDetail = `${m.workoutsCount} из ~${Math.round(expectedW * 10) / 10} (цель ${weeklyTarget}/нед.)`;

  // Axis 4: Sleep (0..25)
  const sleepScore = m.sleepNights > 0 ? Math.round((m.sleepNormPct / 100) * 25) : 0;
  const sleepDetail = m.sleepNights > 0
    ? `В норме ${m.sleepNormNights}/${m.sleepNights} ночей (${m.sleepNormPct}%)`
    : "Нет записей сна";

  const total = finScore + habScore + sportScore + sleepScore;
  const level = total >= 80
    ? "Отличный баланс"
    : total >= 60
      ? "Хороший ритм"
      : total >= 40
        ? "Есть точки роста"
        : "Нужен фокус";

  return {
    total,
    level,
    axes: [
      { key: "finance", label: "Финансы", score: finScore, max: 25, color: "var(--green)", detail: finDetail },
      { key: "habits", label: "Привычки", score: habScore, max: 25, color: "var(--accent)", detail: habDetail },
      { key: "sport", label: "Спорт", score: sportScore, max: 25, color: "var(--cyan)", detail: sportDetail },
      { key: "sleep", label: "Сон", score: sleepScore, max: 25, color: "var(--amber)", detail: sleepDetail }
    ]
  };
}
