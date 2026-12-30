import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

import {
  getDebtDirection,
  getTotalsInBase,
  getFreeMoneyStats,
  getRecurringFrequency,
  getRecurringPeriodKey,
  getRecurringCurrentDueDate,
  isRecurringPaidInCurrentPeriod,
  isRecurringDueNow,
  getRecurringOccurrencesInRange,
  getRecurringMonthlyFactor,
  getCashflowForecast,
  getNetWorthHistory,
  getFrequentCategories,
  filterTransactionsList
} from "../js/selectors.js";
import { store, mergeStates, createEmptyState } from "../js/state.js";

function withState(patch, fn) {
  const prevState = store.state;
  const prevFilter = { ...store.historyFilter };
  try {
    store.state = { ...createEmptyState(), ...patch };
    return fn();
  } finally {
    store.state = prevState;
    store.historyFilter = prevFilter;
  }
}

test("two-way debts: Net Worth adds receivables (owed) and subtracts liabilities (owe)", () => {
  withState({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 100, EUR: 110, KZT: 0.2 } },
    accounts: [{ id: "a1", name: "Карта", type: "account", currency: "RUB", balance: 10000 }],
    debts: [
      { id: "d1", creditor: "Кредит", type: "installment", currency: "RUB", totalAmount: 30000, paidAmount: 10000, monthlyPayment: 5000, paymentDay: 20 },
      { id: "d2", direction: "owed", creditor: "Друг", type: "lump", currency: "RUB", totalAmount: 15000, paidAmount: 5000, dueDate: "2026-12-31" }
    ],
    recurring: [],
    transactions: []
  }, () => {
    assert.equal(getDebtDirection(store.state.debts[0]), "owe");
    assert.equal(getDebtDirection(store.state.debts[1]), "owed");
    const totals = getTotalsInBase();
    assert.equal(totals.assets, 10000);
    assert.equal(totals.debts, 20000);
    assert.equal(totals.receivables, 10000);
    assert.equal(totals.netWorth, 0);

    const fm = getFreeMoneyStats("2026-12-10");
    // Only d1 (owe installment 5000) should count in remainingMandatory, NOT d2 (owed)
    assert.equal(fm.remainingMandatory, 5000);
    assert.equal(fm.freeTotal, 5000);
  });
});

test("flexible recurring schedules: monthly, weekly, biweekly, yearly", () => {
  withState({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 100, EUR: 110, KZT: 0.2 } },
    transactions: []
  }, () => {
    const rMonthly = { id: "rm", name: "Связь", type: "expense", dayOfMonth: 31, amount: 1000, currency: "RUB" };
    assert.equal(getRecurringFrequency(rMonthly), "monthly");
    assert.equal(getRecurringCurrentDueDate(rMonthly, "2026-02-10"), "2026-02-28");
    assert.equal(getRecurringMonthlyFactor(rMonthly), 1);

    const rWeekly = { id: "rw", name: "Уборка", type: "expense", frequency: "weekly", dayOfWeek: 5, amount: 2000, currency: "RUB" };
    // 2026-12-30 is Wednesday; Friday of same week is 2027-01-01
    assert.equal(getRecurringCurrentDueDate(rWeekly, "2026-12-30"), "2027-01-01");
    assert.equal(getRecurringPeriodKey(rWeekly, "2026-12-30"), "2026-12-28");
    assert.equal(isRecurringDueNow(rWeekly, "2026-12-30"), false);
    assert.equal(isRecurringDueNow(rWeekly, "2027-01-01"), true);
    const wOcc = getRecurringOccurrencesInRange(rWeekly, "2026-12-30", "2027-01-20");
    assert.deepEqual(wOcc, ["2027-01-01", "2027-01-08", "2027-01-15"]);
    assert.ok(Math.abs(getRecurringMonthlyFactor(rWeekly) - 52 / 12) < 1e-6);

    const rBi = { id: "rb", name: "Зал", type: "expense", frequency: "biweekly", startDate: "2026-12-01", amount: 3000, currency: "RUB" };
    assert.equal(getRecurringPeriodKey(rBi, "2026-12-10"), "2026-12-01");
    assert.equal(getRecurringPeriodKey(rBi, "2026-12-15"), "2026-12-15");
    assert.deepEqual(getRecurringOccurrencesInRange(rBi, "2026-12-15", "2027-01-15"), ["2026-12-15", "2026-12-29", "2027-01-12"]);

    const rYearly = { id: "ry", name: "Домен", type: "expense", frequency: "yearly", yearlyDate: "02-29", amount: 1200, currency: "RUB" };
    assert.equal(getRecurringCurrentDueDate(rYearly, "2026-06-01"), "2026-02-28");
    assert.equal(getRecurringPeriodKey(rYearly, "2026-06-01"), "2026");
    assert.equal(isRecurringPaidInCurrentPeriod({ ...rYearly, lastPaidPeriod: "2026" }, "2026-06-01"), true);
    assert.ok(Math.abs(getRecurringMonthlyFactor(rYearly) - 1 / 12) < 1e-6);
  });
});

test("getCashflowForecast computes running balance, detects cashflow gap, and includes deposits", () => {
  withState({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 100, EUR: 110, KZT: 0.2 } },
    accounts: [
      { id: "a1", name: "Карта", type: "account", currency: "RUB", balance: 5000 },
      { id: "a2", name: "Вклад", type: "deposit", currency: "RUB", balance: 100000, endDate: "2027-01-10" }
    ],
    recurring: [
      { id: "r1", name: "Аренда", type: "expense", frequency: "monthly", dayOfMonth: 5, amount: 12000, currency: "RUB", accountId: "a1" },
      { id: "r2", name: "Аванс", type: "income", frequency: "monthly", dayOfMonth: 5, amount: 10000, currency: "RUB", accountId: "a1" }
    ],
    debts: [
      { id: "d1", direction: "owed", creditor: "Коллега", type: "lump", currency: "RUB", totalAmount: 8000, paidAmount: 0, dueDate: "2027-01-15" }
    ],
    transactions: []
  }, () => {
    const fc = getCashflowForecast(30, "2027-01-01");
    assert.equal(fc.startLiquid, 5000);
    // On 2027-01-05: inflow (+10000 -> 15000) before outflow (-12000 -> 3000)
    assert.equal(fc.events[0].date, "2027-01-05");
    assert.equal(fc.events[0].delta, 10000);
    assert.equal(fc.events[0].balanceAfter, 15000);
    assert.equal(fc.events[1].delta, -12000);
    assert.equal(fc.events[1].balanceAfter, 3000);
    // Deposit event on 2027-01-10 has delta 0
    const depEv = fc.events.find(e => e.kind === "deposit");
    assert.ok(depEv);
    assert.equal(depEv.delta, 0);
    // Receivable inflow on 2027-01-15 -> 11000
    assert.equal(fc.endBalance, 11000);
    assert.equal(fc.hasGap, false);

    // Trigger cashflow gap by increasing rent
    store.state.recurring[0].amount = 20000;
    const fcGap = getCashflowForecast(30, "2027-01-01");
    assert.equal(fcGap.hasGap, true);
    assert.equal(fcGap.minBalance, -5000);
    assert.equal(fcGap.minBalanceDate, "2027-01-05");
  });
});

test("getNetWorthHistory reconstructs backwards and honors past snapshots", () => {
  withState({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 100, EUR: 110, KZT: 0.2 } },
    accounts: [{ id: "a1", name: "Карта", type: "account", currency: "RUB", balance: 50000 }],
    debts: [],
    transactions: [
      { id: "t1", date: "2026-12-10", type: "income", amount: 20000, currency: "RUB" },
      { id: "t2", date: "2026-12-12", type: "expense", amount: 5000, currency: "RUB" },
      { id: "t3", date: "2026-11-10", type: "expense", amount: 10000, currency: "RUB" }
    ],
    netWorthSnapshots: [
      { month: "2026-10", assets: 42000, debts: 0, netWorth: 42000, updatedAt: 100 }
    ]
  }, () => {
    const hist = getNetWorthHistory(3, "2026-12-30");
    assert.equal(hist.length, 3);
    assert.equal(hist[2].key, "2026-12");
    assert.equal(hist[2].netWorth, 50000);
    assert.equal(hist[1].key, "2026-11");
    assert.equal(hist[1].netWorth, 35000); // 50000 - (20000 - 5000)
    assert.equal(hist[0].key, "2026-10");
    assert.equal(hist[0].netWorth, 42000); // snapshot override
    assert.equal(hist[0].isSnapshot, true);
  });
});

test("filterTransactionsList supports minAmount and maxAmount in base currency", () => {
  withState({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 100, EUR: 110, KZT: 0.2 } }
  }, () => {
    store.historyFilter = {
      month: "all", type: "all", accountId: "all", category: "all",
      dateFrom: "", dateTo: "", minAmount: "500", maxAmount: "1500", sortBy: "date_desc", query: ""
    };
    const sample = [
      { id: "small", date: "2026-12-30", type: "expense", accountId: "a1", amount: 200, currency: "RUB" },
      { id: "midRub", date: "2026-12-30", type: "expense", accountId: "a1", amount: 1000, currency: "RUB" },
      { id: "midUsd", date: "2026-12-30", type: "expense", accountId: "a1", amount: 10, currency: "USD" }, // 1000 RUB
      { id: "bigUsd", date: "2026-12-30", type: "expense", accountId: "a1", amount: 20, currency: "USD" } // 2000 RUB
    ];
    assert.deepEqual(filterTransactionsList(sample).map(t => t.id), ["midRub", "midUsd"]);
  });
});

test("getFrequentCategories separates income and expense categories", () => {
  withState({
    transactions: [
      { id: "1", type: "expense", category: "Кофе" },
      { id: "2", type: "expense", category: "Кофе" },
      { id: "3", type: "income", category: "Фриланс" }
    ]
  }, () => {
    const exp = getFrequentCategories("expense");
    const inc = getFrequentCategories("income");
    assert.equal(exp[0], "Кофе");
    assert.ok(!exp.includes("Фриланс"));
    assert.equal(inc[0], "Фриланс");
    assert.ok(!inc.includes("Кофе"));
  });
});

test("mergeStates merges netWorthSnapshots by newest updatedAt and preserves legacy v15 balances", () => {
  const local = {
    isDemo: false,
    updatedAt: 1000,
    settingsUpdatedAt: 1000,
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 90, EUR: 100, KZT: 0.2 } },
    accounts: [{ id: "a1", name: "Card", type: "account", currency: "RUB", balance: 10000, updatedAt: 1000 }],
    transactions: [{ id: "t1", date: "2026-12-01", type: "income", accountId: "a1", amount: 10000, currency: "RUB", accountAmount: 10000, updatedAt: 1000 }],
    netWorthSnapshots: [{ month: "2026-11", assets: 8000, debts: 0, netWorth: 8000, updatedAt: 500 }]
  };
  const remote = {
    isDemo: false,
    updatedAt: 2000,
    settingsUpdatedAt: 1000,
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 90, EUR: 100, KZT: 0.2 } },
    accounts: [{ id: "a1", name: "Card", type: "account", currency: "RUB", balance: 10000, updatedAt: 1000 }],
    transactions: [{ id: "t1", date: "2026-12-01", type: "income", accountId: "a1", amount: 10000, currency: "RUB", accountAmount: 10000, updatedAt: 1000 }],
    netWorthSnapshots: [
      { month: "2026-11", assets: 9000, debts: 0, netWorth: 9000, updatedAt: 1500 },
      { month: "2026-12", assets: 10000, debts: 0, netWorth: 10000, updatedAt: 2000 }
    ]
  };
  const merged = mergeStates(local, remote);
  assert.equal(merged.accounts[0].balance, 10000);
  assert.equal(merged.netWorthSnapshots.length, 2);
  assert.equal(merged.netWorthSnapshots[0].netWorth, 9000);
  assert.equal(merged.netWorthSnapshots[1].month, "2026-12");
});

test("sw.js uses v17 and replaces financeActions.js with 4 refactored modules", () => {
  const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.match(swSrc, /const CACHE_NAME = "lifeos-cache-v\d+";/);
  assert.equal(fs.existsSync(path.join(ROOT, "js/actions/financeActions.js")), false);
  assert.equal(swSrc.includes("financeActions.js"), false);
  for (const mod of ["financeMetaActions.js", "financeAccountActions.js", "financeTxActions.js", "financePlanActions.js"]) {
    assert.ok(fs.existsSync(path.join(ROOT, "js/actions", mod)), `Missing ${mod}`);
    assert.ok(swSrc.includes(`./js/actions/${mod}`), `Missing ${mod} in sw.js`);
  }
});
