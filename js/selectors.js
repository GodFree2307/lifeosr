// =========================================================================
// СЕЛЕКТОРЫ И ПРОИЗВОДНЫЕ РАСЧЁТЫ
// =========================================================================
import { CURRENCIES, DEFAULT_CATEGORIES } from "./constants.js";
import { todayISO, offsetISO, diffDaysISO, dateToLocalISO, roundMoney } from "./utils.js";
import { store } from "./state.js";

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

export function isRecurringPaidThisMonth(r) {
  const curMonth = todayISO().slice(0, 7);
  if (r.lastPaidMonth === curMonth) return true;
  return store.state.transactions.some(tx =>
    tx.date.startsWith(curMonth) &&
    (tx.recurringId === r.id || (!tx.recurringId && tx.type === r.type && (tx.note || "").toLowerCase() === (r.name || "").toLowerCase()))
  );
}

export function isDebtPaidThisMonth(d) {
  const curMonth = todayISO().slice(0, 7);
  return store.state.transactions.some(tx =>
    tx.date.startsWith(curMonth) &&
    tx.type === "expense" &&
    (tx.debtId === d.id || (!tx.debtId && tx.category === "Погашение долга" && (tx.note || "").toLowerCase() === (d.creditor || "").toLowerCase()))
  );
}

export function getActiveAccounts() {
  return (store.state.accounts || []).filter(a => !a.archived);
}

export function getUpcomingAlerts() {
  const alerts = [];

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

  (store.state.recurring || []).forEach(r => {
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

  (store.state.debts || []).forEach(d => {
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

export function isHabitScheduled(habit, isoDate) {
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
  const val = (habit.logs && habit.logs[isoDate]) || 0;
  if (habit.type === "counter") return val >= (habit.target || 1);
  return Boolean(val);
}

export function getHabitStreak(habit) {
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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

export function getHabitBestStreak(habit) {
  const t = todayISO();
  const doneDates = Object.keys(habit.logs || {})
    .filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= t && isHabitDone(habit, k))
    .sort();
  if (!doneDates.length) return 0;

  const minBound = offsetISO(-1095, t);
  let startIso = doneDates[0] < minBound ? minBound : doneDates[0];
  let best = 0;
  let cur = 0;
  const totalDays = Math.min(1095, Math.max(0, diffDaysISO(t, startIso)));

  for (let i = 0; i <= totalDays; i++) {
    const iso = offsetISO(i, startIso);
    if (isHabitDone(habit, iso)) {
      cur++;
      if (cur > best) best = cur;
    } else if (isHabitScheduled(habit, iso)) {
      cur = 0;
    }
  }
  return Math.max(best, getHabitStreak(habit));
}

export function getHabit30dRate(habit) {
  const createdISO = habit.createdAt ? dateToLocalISO(habit.createdAt) : "";
  let scheduled = 0;
  let done = 0;
  for (let i = 0; i < 30; i++) {
    const iso = offsetISO(-i);
    if (createdISO && iso < createdISO && !(habit.logs && habit.logs[iso])) continue;
    if (isHabitScheduled(habit, iso)) {
      scheduled++;
      if (isHabitDone(habit, iso)) done++;
    }
  }
  return { done, scheduled, pct: scheduled ? Math.round((done / scheduled) * 100) : 0 };
}

export function getTotalsInBase() {
  const base = store.state.settings.baseCurrency;
  const assets = getActiveAccounts().reduce((s, a) => s + convertAmount(a.balance, a.currency, base), 0);
  const debts = (store.state.debts || []).reduce((s, d) => s + convertAmount(Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)), d.currency, base), 0);
  return { base, assets, debts, netWorth: assets - debts };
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

export function getFreeMoneyStats() {
  const base = store.state.settings.baseCurrency;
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

  (store.state.recurring || []).forEach(r => {
    if (r.type !== "expense" || isRecurringPaidThisMonth(r)) return;
    remainingMandatory += convertAmount(r.amount, r.currency, base);
  });

  (store.state.debts || []).forEach(d => {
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

export function getFrequentCategories() {
  const counts = {};
  (store.state.transactions || []).forEach(tx => {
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

export function filterTransactionsList(list) {
  const f = store.historyFilter;
  const q = (f.query || "").trim().toLowerCase();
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
