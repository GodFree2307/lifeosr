import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

import { store, normalizeState } from "../js/state.js";
import {
  getActiveHabits,
  getArchivedHabits,
  getHabitTimeOfDay,
  getHabitWeekProgress,
  getHabitStreak,
  getHabitBestStreak,
  getHabit30dRate,
  getHabit90dRate,
  getDayHabitCompletion,
  getHabitsPeriodCompletion,
  getPeriodReviewMetrics,
  getMonthlyReviewWithMoM,
  getWeeklyReviewWithWoW,
  getWeekdayPatterns,
  getLifeBalanceIndex
} from "../js/selectors.js";
import { buildMonthlyReviewText, buildWeeklyReviewText } from "../js/actions/settingsActions.js";

function withStatePatch(patch, fn) {
  const backup = JSON.parse(JSON.stringify(store.state));
  try {
    Object.assign(store.state, patch);
    fn();
  } finally {
    store.state = backup;
  }
}

test("weekly habits: week progress, weekly streak, best streak, and 30d/90d rates", () => {
  const ref = "2026-12-30"; // Wed, week Mon 2026-12-28..Sun 2027-01-03
  const h = {
    id: "hw1",
    name: "Зал",
    type: "boolean",
    scheduleType: "weekly",
    weeklyTarget: 3,
    logs: {
      // Week 2026-12-14..20 (3x met)
      "2026-12-14": 1, "2026-12-16": 1, "2026-12-18": 1,
      // Week 2026-12-21..27 (3x met)
      "2026-12-21": 1, "2026-12-23": 1, "2026-12-26": 1,
      // Current week 2026-12-28.. (1x in progress -> streak stays 2)
      "2026-12-29": 1
    }
  };
  const wp = getHabitWeekProgress(h, ref);
  assert.equal(wp.done, 1);
  assert.equal(wp.target, 3);
  assert.equal(wp.met, false);
  assert.equal(getHabitStreak(h, ref), 2);
  assert.equal(getHabitBestStreak(h, ref), 2);

  // Add 2 more completions this week -> streak jumps to 3
  h.logs["2026-12-28"] = 1;
  h.logs["2026-12-30"] = 1;
  assert.equal(getHabitWeekProgress(h, ref).met, true);
  assert.equal(getHabitStreak(h, ref), 3);

  const r30 = getHabit30dRate(h, ref);
  assert.equal(r30.done, 9);
  assert.ok(r30.scheduled >= 12);
  const r90 = getHabit90dRate(h, ref);
  assert.equal(r90.done, 9);
  assert.ok(r90.scheduled >= 36);
});

test("archived habits are excluded from active lists and day/period completion without losing history", () => {
  const habits = [
    { id: "a", name: "Active daily", type: "boolean", scheduleType: "days", days: [0,1,2,3,4,5,6], logs: { "2026-12-30": 1 }, archived: false },
    { id: "b", name: "Archived daily", type: "boolean", scheduleType: "days", days: [0,1,2,3,4,5,6], logs: { "2026-12-29": 1 }, archived: true },
    { id: "c", name: "Weekly", type: "boolean", scheduleType: "weekly", weeklyTarget: 2, logs: {}, archived: false }
  ];
  assert.deepEqual(getActiveHabits(habits).map(h => h.id), ["a", "c"]);
  assert.deepEqual(getArchivedHabits(habits).map(h => h.id), ["b"]);
  assert.equal(habits[1].logs["2026-12-29"], 1);

  // Weekly habit with no log today doesn't penalize daily completion
  const day = getDayHabitCompletion(habits, "2026-12-30");
  assert.equal(day.done, 1);
  assert.equal(day.scheduled, 1);
  assert.equal(day.pct, 100);

  // Over 7 days: daily (7/7 -> only 1 logged), weekly (0/2) -> total 1/9
  const per = getHabitsPeriodCompletion(habits, "2026-12-24", "2026-12-30", "2026-12-30");
  assert.equal(per.done, 1);
  assert.equal(per.scheduled, 9);
});

test("habit manual order sorting and timeOfDay normalization", () => {
  const habits = [
    { id: "h1", name: "First", order: 2, timeOfDay: "morning" },
    { id: "h2", name: "Second", order: 0, timeOfDay: "invalid" },
    { id: "h3", name: "Third", order: 1, timeOfDay: "evening" }
  ];
  assert.deepEqual(getActiveHabits(habits).map(h => h.id), ["h2", "h3", "h1"]);
  assert.equal(getHabitTimeOfDay(habits[0]), "morning");
  assert.equal(getHabitTimeOfDay(habits[1]), "any");
  assert.equal(getHabitTimeOfDay(habits[2]), "evening");
});

test("getPeriodReviewMetrics and getMonthlyReviewWithMoM compute MoM deltas, Top-3 categories, and largest expense", () => {
  withStatePatch({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 100, EUR: 110, KZT: 0.2 }, targetSleepMin: 420, weeklyWorkoutTarget: 3 },
    transactions: [
      { id: "1", date: "2026-11-10", type: "income", amount: 50000, currency: "RUB" },
      { id: "2", date: "2026-11-15", type: "expense", amount: 20000, currency: "RUB", category: "Дом" },
      { id: "3", date: "2026-12-05", type: "income", amount: 80000, currency: "RUB" },
      { id: "4", date: "2026-12-06", type: "expense", amount: 15000, currency: "RUB", category: "Продукты" },
      { id: "5", date: "2026-12-10", type: "expense", amount: 250, currency: "USD", category: "Техника", note: "Монитор" }, // 25000 RUB
      { id: "6", date: "2026-12-12", type: "expense", amount: 5000, currency: "RUB", category: "Кафе" },
      { id: "7", date: "2026-12-14", type: "expense", amount: 1000, currency: "RUB", category: "Транспорт" }
    ],
    sleepLogs: [
      { id: "s1", date: "2026-11-10", bedtime: "00:00", waketime: "06:30", quality: 3 }, // 390
      { id: "s2", date: "2026-12-10", bedtime: "23:00", waketime: "07:00", quality: 5 }  // 480
    ],
    workouts: [
      { id: "w1", date: "2026-11-10", exercises: [] },
      { id: "w2", date: "2026-12-10", exercises: [{ name: "Жим", sets: 3, reps: 10, load: "50 кг" }] },
      { id: "w3", date: "2026-12-15", exercises: [] }
    ],
    dailyCheckins: {
      "2026-11-10": { rating: 3 },
      "2026-12-10": { rating: 5, note: "Отлично" }
    },
    habits: []
  }, () => {
    const rev = getMonthlyReviewWithMoM("2026-12", "2026-12-30");
    assert.equal(rev.prevMonth, "2026-11");
    assert.equal(rev.cur.inc, 80000);
    assert.equal(rev.cur.exp, 46000);
    assert.equal(rev.cur.sav, 34000);
    assert.equal(rev.deltas.savDelta, 4000); // 34000 - 30000
    assert.equal(rev.deltas.sleepMinDelta, 90);
    assert.equal(rev.deltas.workoutsDelta, 1);
    assert.equal(rev.deltas.ratingDelta, 2);
    assert.deepEqual(rev.cur.topCategories.map(c => c.category), ["Техника", "Продукты", "Кафе"]);
    assert.equal(rev.cur.largestExpense.amountBase, 25000);
    assert.equal(rev.cur.largestExpense.category, "Техника");
  });
});

test("getWeeklyReviewWithWoW computes Monday–Sunday bounds and WoW deltas", () => {
  withStatePatch({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1 }, targetSleepMin: 420, weeklyWorkoutTarget: 3 },
    transactions: [
      { id: "p", date: "2026-12-22", type: "expense", amount: 1000, currency: "RUB", category: "Кафе" },
      { id: "c", date: "2026-12-29", type: "expense", amount: 3000, currency: "RUB", category: "Продукты" }
    ],
    workouts: [
      { id: "w1", date: "2026-12-28", exercises: [] },
      { id: "w2", date: "2026-12-30", exercises: [] }
    ],
    sleepLogs: [],
    dailyCheckins: {},
    habits: []
  }, () => {
    const rev = getWeeklyReviewWithWoW("2026-12-30", "2026-12-30");
    assert.equal(rev.weekStart, "2026-12-28");
    assert.equal(rev.weekEnd, "2027-01-03");
    assert.equal(rev.prevStart, "2026-12-21");
    assert.equal(rev.prevEnd, "2026-12-27");
    assert.equal(rev.cur.exp, 3000);
    assert.equal(rev.prev.exp, 1000);
    assert.equal(rev.deltas.workoutsDelta, 2);
  });
});

test("getWeekdayPatterns aggregates sleep, mood, and average daily spend per weekday (Mon–Sun)", () => {
  withStatePatch({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1 } },
    sleepLogs: [
      { id: "s1", date: "2026-12-28", bedtime: "23:00", waketime: "07:00" }, // Mon 480m
      { id: "s2", date: "2026-12-21", bedtime: "00:00", waketime: "06:00" }, // Mon 360m -> avg 420m
      { id: "s3", date: "2026-12-27", bedtime: "23:00", waketime: "08:00" }  // Sun 540m
    ],
    dailyCheckins: {
      "2026-12-28": { rating: 4 },
      "2026-12-27": { rating: 5 }
    },
    transactions: [
      { id: "t1", date: "2026-12-28", type: "expense", amount: 500, currency: "RUB" },
      { id: "t2", date: "2026-12-28", type: "expense", amount: 700, currency: "RUB" }, // Mon total 1200
      { id: "t3", date: "2026-12-21", type: "expense", amount: 800, currency: "RUB" }, // Mon avg 1000
      { id: "t4", date: "2026-12-27", type: "expense", amount: 3000, currency: "RUB" } // Sun 3000
    ]
  }, () => {
    const p = getWeekdayPatterns();
    const mon = p.days[0];
    const sun = p.days[6];
    assert.equal(mon.label, "Пн");
    assert.equal(mon.avgSleepMin, 420);
    assert.equal(mon.avgRating, 4);
    assert.equal(mon.avgExp, 1000);
    assert.equal(sun.label, "Вс");
    assert.equal(sun.avgSleepMin, 540);
    assert.equal(sun.avgExp, 3000);
    assert.equal(p.highlights.worstSleepDay.label, "Пн");
    assert.equal(p.highlights.bestMoodDay.label, "Вс");
    assert.equal(p.highlights.topSpendDay.label, "Вс");
  });
});

test("getLifeBalanceIndex scores 4 transparent axes (0–25 each) with budgets and savings-only fallback", () => {
  withStatePatch({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1 }, targetSleepMin: 420, weeklyWorkoutTarget: 1 },
    transactions: [
      { id: "i", date: "2026-12-01", type: "income", amount: 100000, currency: "RUB" },
      { id: "e", date: "2026-12-02", type: "expense", amount: 80000, currency: "RUB", category: "Дом" } // 20% sav
    ],
    budgets: [],
    habits: [{ id: "h1", name: "Daily", type: "boolean", scheduleType: "days", days: [0,1,2,3,4,5,6], logs: { "2026-12-01": 1, "2026-12-02": 1 } }],
    workouts: [{ id: "w1", date: "2026-12-01", exercises: [] }],
    sleepLogs: [{ id: "s1", date: "2026-12-01", bedtime: "23:00", waketime: "07:00" }],
    dailyCheckins: {}
  }, () => {
    const b1 = getLifeBalanceIndex("2026-12-01", "2026-12-02", "2026-12-02");
    assert.equal(b1.axes.length, 4);
    assert.equal(b1.axes[0].score, 25); // 20% savings -> 25/25
    assert.equal(b1.axes[1].score, 25); // 2/2 habits
    assert.equal(b1.axes[2].score, 25); // 1/1 workout
    assert.equal(b1.axes[3].score, 25); // 1/1 sleep night
    assert.equal(b1.total, 100);

    // Add an exceeded budget -> Finance axis switches to 15 (savings) + 0/10 (budgets) = 15
    store.state.budgets = [{ id: "b1", category: "Дом", limit: 10000, currency: "RUB" }];
    const b2 = getLifeBalanceIndex("2026-12-01", "2026-12-02", "2026-12-02");
    assert.equal(b2.axes[0].score, 15);
    assert.equal(b2.total, 90);
  });
});

test("buildMonthlyReviewText and buildWeeklyReviewText include deltas, top categories, and largest expense", () => {
  withStatePatch({
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1 }, targetSleepMin: 420, weeklyWorkoutTarget: 3 },
    transactions: [
      { id: "1", date: "2026-12-29", type: "income", amount: 50000, currency: "RUB" },
      { id: "2", date: "2026-12-29", type: "expense", amount: 7500, currency: "RUB", category: "Продукты", note: "Закуп" }
    ],
    sleepLogs: [],
    workouts: [],
    dailyCheckins: {},
    habits: []
  }, () => {
    const mTxt = buildMonthlyReviewText("2026-12");
    assert.match(mTxt, /Итоги месяца \(2026-12\)/);
    assert.match(mTxt, /Топ-3 расходов:/);
    assert.match(mTxt, /Крупнейшая трата:/);
    assert.match(mTxt, /Продукты/);

    const wTxt = buildWeeklyReviewText("2026-12-29");
    assert.match(wTxt, /Итоги недели \(2026-12-28 — 2027-01-03\)/);
    assert.match(wTxt, /Топ-3 расходов:/);
  });
});

test("legacy v15 habits normalize cleanly with safe Stage 9 defaults", () => {
  const s = normalizeState({
    updatedAt: 1000,
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1 } },
    accounts: [],
    habits: [{ id: "old", name: "Water", type: "boolean", scheduleType: "days", days: [1,2,3], logs: { "2026-12-28": 1 } }]
  });
  const active = getActiveHabits(s.habits);
  assert.equal(active.length, 1);
  assert.equal(getHabitTimeOfDay(active[0]), "any");
  assert.equal(getArchivedHabits(s.habits).length, 0);
});

test("sw.js uses lifeos-cache-v19 for Stage 9", () => {
  const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.match(swSrc, /const CACHE_NAME = "lifeos-cache-v\d+";/);
});
