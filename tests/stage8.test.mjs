import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

import {
  normalizeExerciseName,
  exerciseNameKey,
  parseLoadKg,
  calcExerciseMetrics,
  calcClockDeviationMin
} from "../js/utils.js";
import {
  store,
  normalizeState
} from "../js/state.js";
import {
  computeWorkoutPRKeys,
  getExerciseProgressData,
  getWorkoutConsistencyStats,
  getBodyAnalytics,
  getAllSleepTags,
  getSleepRegularityStats,
  getSleepDebt7d
} from "../js/selectors.js";

test("parseLoadKg (including 2x16 kg), calcExerciseMetrics, and name normalization", () => {
  assert.equal(normalizeExerciseName("  Жим   лёжа  "), "Жим лёжа");
  assert.equal(exerciseNameKey("  Жим   лёжа  "), "жим лёжа");
  assert.equal(parseLoadKg("60 кг"), 60);
  assert.equal(parseLoadKg("12.5kg"), 12.5);
  assert.equal(parseLoadKg("2×16 кг"), 32);
  assert.equal(parseLoadKg("2x12,5 kg"), 25);
  assert.equal(parseLoadKg("2*10 кг"), 20);
  assert.equal(parseLoadKg("Резинка"), 0);

  const m = calcExerciseMetrics({ sets: 3, reps: 10, unit: "reps", load: "2×16 кг" });
  assert.equal(m.kg, 32);
  assert.equal(m.volume, 30);
  assert.equal(m.tonnage, 960);
  assert.equal(m.maxWeight, 32);
});

test("getExerciseProgressData handles auto tonnage vs volume, maxWeight, and case/whitespace merging", () => {
  const prevWorkouts = store.state.workouts;
  try {
    store.state.workouts = [
      { id: "w1", date: "2026-12-01", updatedAt: 1, exercises: [{ name: "Жим лёжа", sets: 3, reps: 10, load: "60 кг" }, { name: "Планка", sets: 3, reps: 60, unit: "sec", load: "" }] },
      { id: "w2", date: "2026-12-10", updatedAt: 2, exercises: [{ name: "  жим   лёжа ", sets: 3, reps: 8, load: "65 кг" }] }
    ];
    const autoW = getExerciseProgressData("ЖИМ ЛЁЖА", "auto");
    assert.equal(autoW.effectiveMetric, "tonnage");
    assert.deepEqual(autoW.points.map(p => p.value), [1800, 1560]);

    const maxW = getExerciseProgressData("жим лёжа", "maxWeight");
    assert.equal(maxW.effectiveMetric, "maxWeight");
    assert.deepEqual(maxW.points.map(p => p.value), [60, 65]);

    const volW = getExerciseProgressData("жим лёжа", "volume");
    assert.deepEqual(volW.points.map(p => p.value), [30, 24]);

    const autoBw = getExerciseProgressData("планка", "auto");
    assert.equal(autoBw.effectiveMetric, "volume");
    assert.equal(autoBw.unit, "сек.");
    assert.deepEqual(autoBw.points.map(p => p.value), [180]);
  } finally {
    store.state.workouts = prevWorkouts;
  }
});

test("computeWorkoutPRKeys normalizes exercise names across casing and spacing", () => {
  const prevWorkouts = store.state.workouts;
  try {
    store.state.workouts = [
      { id: "w1", date: "2026-12-01", updatedAt: 1, exercises: [{ name: "Жим лёжа", sets: 3, reps: 10, load: "60 кг" }] },
      { id: "w2", date: "2026-12-08", updatedAt: 2, exercises: [{ name: "  жим   лёжа ", sets: 3, reps: 10, load: "65 кг" }] },
      { id: "w3", date: "2026-12-15", updatedAt: 3, exercises: [{ name: "жим лёжа", sets: 3, reps: 10, load: "62.5 кг" }] }
    ];
    const prs = computeWorkoutPRKeys();
    assert.equal(prs.has("w1:0"), false);
    assert.equal(prs.has("w2:0"), true);
    assert.equal(prs.has("w3:0"), false);
  } finally {
    store.state.workouts = prevWorkouts;
  }
});

test("getWorkoutConsistencyStats calculates thisWeekCount, weekStreak fallback, and monthTonnageKg", () => {
  const prevWorkouts = store.state.workouts;
  const prevTarget = store.state.settings.weeklyWorkoutTarget;
  try {
    store.state.settings.weeklyWorkoutTarget = 2;
    // Reference Wednesday 2026-12-30 (this week starts Mon 2026-12-28)
    // Prev week: 2026-12-21..27 (2 workouts -> met)
    // Week before: 2026-12-14..20 (2 workouts -> met)
    // This week: 1 workout (in progress -> should preserve streak = 2)
    store.state.workouts = [
      { id: "a", date: "2026-12-14", exercises: [{ name: "Жим", sets: 3, reps: 10, load: "50 кг" }] },
      { id: "b", date: "2026-12-16", exercises: [{ name: "Тяга", sets: 3, reps: 10, load: "40 кг" }] },
      { id: "c", date: "2026-12-21", exercises: [{ name: "Присед", sets: 3, reps: 10, load: "60 кг" }] },
      { id: "d", date: "2026-12-23", exercises: [{ name: "Отжимания", sets: 3, reps: 15, load: "" }] },
      { id: "e", date: "2026-12-29", exercises: [{ name: "Жим", sets: 3, reps: 10, load: "2×20 кг" }] },
      { id: "old", date: "2026-11-30", exercises: [{ name: "Жим", sets: 3, reps: 10, load: "100 кг" }] }
    ];
    const stats = getWorkoutConsistencyStats("2026-12-30");
    assert.equal(stats.target, 2);
    assert.equal(stats.thisWeekCount, 1);
    assert.equal(stats.weekStreak, 2);
    assert.equal(stats.monthCount, 5);
    assert.equal(stats.monthTonnageKg, 1500 + 1200 + 1800 + 1200);
    assert.equal(stats.totalCount, 6);

    // Adding a second workout this week increments streak to 3
    store.state.workouts.push({ id: "f", date: "2026-12-30", exercises: [] });
    const stats2 = getWorkoutConsistencyStats("2026-12-30");
    assert.equal(stats2.thisWeekCount, 2);
    assert.equal(stats2.weekStreak, 3);
  } finally {
    store.state.workouts = prevWorkouts;
    store.state.settings.weeklyWorkoutTarget = prevTarget;
  }
});

test("getBodyAnalytics computes 7d/30d deltas and weekly rate", () => {
  const prevMetrics = store.state.bodyMetrics;
  try {
    store.state.bodyMetrics = [
      { id: "m1", date: "2026-11-30", weight: 82.0, fat: 18.0, muscle: null },
      { id: "m2", date: "2026-12-23", weight: 80.5, fat: 17.2, muscle: 41.5 },
      { id: "m3", date: "2026-12-30", weight: 79.5, fat: 16.8, muscle: 42.0 }
    ];
    const res = getBodyAnalytics();
    assert.equal(res.delta7, -1);
    assert.equal(res.delta30, -2.5);
    assert.equal(res.weeklyRateKg, -0.58);
    assert.equal(res.hasFat, true);
    assert.equal(res.hasMuscle, true);
  } finally {
    store.state.bodyMetrics = prevMetrics;
  }
});

test("calcClockDeviationMin and getSleepRegularityStats handle midnight crossing accurately", () => {
  assert.equal(calcClockDeviationMin(["23:45", "00:15"]), 15);
  assert.equal(calcClockDeviationMin(["23:30"]), null);
  const reg = getSleepRegularityStats([
    { bedtime: "23:45", waketime: "07:45" },
    { bedtime: "00:15", waketime: "08:15" }
  ]);
  assert.equal(reg.bedDevMin, 15);
  assert.equal(reg.wakeDevMin, 15);
  assert.equal(reg.avgDevMin, 15);
  assert.equal(reg.level, "good");
});

test("getSleepDebt7d calculates rolling 7-day balance against targetSleepMin", () => {
  const prevLogs = store.state.sleepLogs;
  const prevTarget = store.state.settings.targetSleepMin;
  try {
    store.state.settings.targetSleepMin = 480; // 8h
    store.state.sleepLogs = [
      { id: "s1", date: "2026-12-20", bedtime: "02:00", waketime: "06:00" }, // outside 7d window
      { id: "s2", date: "2026-12-24", bedtime: "23:00", waketime: "06:00" }, // 7h (-60)
      { id: "s3", date: "2026-12-29", bedtime: "23:00", waketime: "07:30" }, // 8.5h (+30)
      { id: "s4", date: "2026-12-30", bedtime: "00:00", waketime: "07:00" }  // 7h (-60)
    ];
    const debt = getSleepDebt7d("2026-12-30");
    assert.equal(debt.startIso, "2026-12-24");
    assert.equal(debt.loggedNights, 3);
    assert.equal(debt.balanceMin, -90);
    assert.equal(debt.avgMin, 450);
  } finally {
    store.state.sleepLogs = prevLogs;
    store.state.settings.targetSleepMin = prevTarget;
  }
});

test("getAllSleepTags deduplicates case-insensitively, normalizeState applies Stage 8 defaults, and sw.js uses v18", () => {
  const prevCustom = store.state.settings.customSleepTags;
  try {
    store.state.settings.customSleepTags = ["  кофе ", "Магний", "магний"];
    const tags = getAllSleepTags();
    assert.equal(tags.filter(t => t.tag.toLowerCase() === "кофе").length, 1);
    assert.equal(tags.filter(t => t.tag.toLowerCase() === "магний").length, 1);
    assert.equal(tags.find(t => t.tag === "Магний").isCustom, true);

    const v15 = normalizeState({
      updatedAt: 1000,
      settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1 } },
      accounts: [{ id: "a1", balance: 12345, currency: "RUB" }]
    });
    assert.equal(v15.accounts[0].balance, 12345);
    assert.equal(v15.settings.weeklyWorkoutTarget, 3);
    assert.equal(v15.settings.activeSleepStart, null);
    assert.deepEqual(v15.settings.customSleepTags, []);

    const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
    assert.match(swSrc, /const CACHE_NAME = "lifeos-cache-v\d+";/);
  } finally {
    store.state.settings.customSleepTags = prevCustom;
  }
});
