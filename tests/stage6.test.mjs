import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

import {
  WHEEL_COPIES,
  WHEEL_MID_COPY,
  wrapWheelValue,
  getRecenteredWheelIndex
} from "../js/actions/sleepActions.js";
import {
  getOrderedTransactions,
  filterTransactionsList,
  getTodayAndMonthSpend,
  getSleepTargetMin
} from "../js/selectors.js";
import { getSleepThresholdLabels } from "../js/pages/insights.js";
import { store } from "../js/state.js";

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

test("wrapWheelValue wraps hours (24) and minutes (60) cleanly in both directions", () => {
  assert.equal(wrapWheelValue(0, 24), 0);
  assert.equal(wrapWheelValue(23, 24), 23);
  assert.equal(wrapWheelValue(24, 24), 0);
  assert.equal(wrapWheelValue(25, 24), 1);
  assert.equal(wrapWheelValue(-1, 24), 23);
  assert.equal(wrapWheelValue(-25, 24), 23);
  assert.equal(wrapWheelValue(60, 60), 0);
  assert.equal(wrapWheelValue(59, 60), 59);
  assert.equal(wrapWheelValue(119, 60), 59);
  assert.equal(wrapWheelValue(-1, 60), 59);
});

test("getRecenteredWheelIndex recenters edge and idle indices into middle copy preserving value", () => {
  assert.equal(WHEEL_COPIES, 5);
  assert.equal(WHEEL_MID_COPY, 2);

  // Hard-edge check (copies 0 and 4 trigger recenter; copies 1..3 stay)
  assert.equal(getRecenteredWheelIndex(23, 24, 5, false), 2 * 24 + 23);
  assert.equal(getRecenteredWheelIndex(0, 24, 5, false), 2 * 24 + 0);
  assert.equal(getRecenteredWheelIndex(4 * 24 + 5, 24, 5, false), 2 * 24 + 5);
  assert.equal(getRecenteredWheelIndex(1 * 24 + 10, 24, 5, false), 1 * 24 + 10);
  assert.equal(getRecenteredWheelIndex(3 * 24 + 10, 24, 5, false), 3 * 24 + 10);

  // Idle check (anything outside copy 2 recenters into copy 2)
  assert.equal(getRecenteredWheelIndex(1 * 24 + 23, 24, 5, true), 2 * 24 + 23);
  assert.equal(getRecenteredWheelIndex(3 * 24 + 0, 24, 5, true), 2 * 24 + 0);
  assert.equal(getRecenteredWheelIndex(2 * 24 + 15, 24, 5, true), 2 * 24 + 15);

  // Minutes wheel check
  assert.equal(getRecenteredWheelIndex(59, 60, 5, false), 2 * 60 + 59);
  assert.equal(getRecenteredWheelIndex(4 * 60 + 12, 60, 5, false), 2 * 60 + 12);
});

test("getOrderedTransactions sorts by date DESC, then createdAt DESC", () => {
  const prevTxs = store.state.transactions;
  try {
    store.state.transactions = [
      { id: "old-late-add", date: "2026-12-20", createdAt: 9999 },
      { id: "today-early", date: "2026-12-30", createdAt: 1000 },
      { id: "today-late", date: "2026-12-30", createdAt: 2000 },
      { id: "mid", date: "2026-12-25", createdAt: 5000 }
    ];
    assert.deepEqual(
      getOrderedTransactions().map(t => t.id),
      ["today-late", "today-early", "mid", "old-late-add"]
    );
  } finally {
    store.state.transactions = prevTxs;
  }
});

test("filterTransactionsList includes incoming transfers when filtering by destination account", () => {
  const prevFilter = { ...store.historyFilter };
  try {
    store.historyFilter = { month: "all", type: "all", accountId: "accB", category: "all", dateFrom: "", dateTo: "", query: "" };
    const sample = [
      { id: "t1", date: "2026-12-30", type: "expense", accountId: "accA", amount: 100, category: "Еда", note: "" },
      { id: "t2", date: "2026-12-30", type: "transfer", accountId: "accA", toAccountId: "accB", amount: 500, category: "Перевод", note: "" },
      { id: "t3", date: "2026-12-30", type: "income", accountId: "accB", amount: 1000, category: "Зарплата", note: "" },
      { id: "t4", date: "2026-12-30", type: "transfer", accountId: "accB", toAccountId: "accC", amount: 200, category: "Перевод", note: "" }
    ];
    assert.deepEqual(filterTransactionsList(sample).map(t => t.id), ["t2", "t3", "t4"]);
  } finally {
    store.historyFilter = prevFilter;
  }
});

test("getTodayAndMonthSpend sums converted expenses only", () => {
  const prevSettings = store.state.settings;
  const prevTxs = store.state.transactions;
  try {
    store.state.settings = { baseCurrency: "RUB", ratesToRUB: { RUB: 1, USD: 100, EUR: 110, KZT: 0.2 } };
    store.state.transactions = [
      { id: "1", date: "2026-12-30", type: "expense", amount: 500, currency: "RUB" },
      { id: "2", date: "2026-12-30", type: "expense", amount: 2, currency: "USD" },
      { id: "3", date: "2026-12-30", type: "income", amount: 5000, currency: "RUB" },
      { id: "4", date: "2026-12-30", type: "transfer", amount: 300, currency: "RUB" },
      { id: "5", date: "2026-12-10", type: "expense", amount: 1000, currency: "RUB" },
      { id: "6", date: "2026-11-30", type: "expense", amount: 9000, currency: "RUB" }
    ];
    const res = getTodayAndMonthSpend("2026-12-30");
    assert.equal(res.base, "RUB");
    assert.equal(res.todayExp, 700);
    assert.equal(res.monthExp, 1700);
  } finally {
    store.state.settings = prevSettings;
    store.state.transactions = prevTxs;
  }
});

test("getSleepThresholdLabels follows getSleepTargetMin dynamically", () => {
  const prevTarget = store.state.settings.targetSleepMin;
  try {
    store.state.settings.targetSleepMin = 480;
    assert.equal(getSleepTargetMin(), 480);
    const th8 = getSleepThresholdLabels(getSleepTargetMin());
    assert.equal(th8.targetMin, 480);
    assert.equal(th8.warnMin, 420);
    assert.equal(th8.targetLabel, "8ч");
    assert.equal(th8.warnLabel, "7ч");

    const th75 = getSleepThresholdLabels(450);
    assert.equal(th75.targetLabel, "7ч 30м");
    assert.equal(th75.warnLabel, "6ч 30м");

    const thMin = getSleepThresholdLabels(240);
    assert.equal(thMin.warnMin, 180);
  } finally {
    store.state.settings.targetSleepMin = prevTarget;
  }
});

test("no native alert/prompt/confirm calls exist in app.js or js/**/*.js", () => {
  const files = [path.join(ROOT, "app.js"), ...walkJs(path.join(ROOT, "js"))];
  const forbidden = /\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/;
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    const stripped = src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.equal(forbidden.test(stripped), false, `Found native dialog in ${path.relative(ROOT, f)}`);
  }
});

test("every inline handler function in index.html & js/**/*.js is bound on window in app.js", () => {
  const appSrc = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
  const winBlockMatch = appSrc.match(/Object\.assign\(\s*window\s*,\s*\{([\s\S]*?)\}\s*\);/);
  assert.ok(winBlockMatch, "Object.assign(window, {...}) block not found in app.js");
  const winBlock = winBlockMatch[1];

  const scanFiles = [path.join(ROOT, "index.html"), ...walkJs(path.join(ROOT, "js"))];
  const handlerRe = /\bon(?:click|change|input|submit|keydown|mousemove|mouseleave|scroll)="([^"]+)"/g;
  const ignore = new Set(["if", "event", "this", "document", "window", "true", "false", "null", "return", "console"]);
  const missing = new Set();

  for (const f of scanFiles) {
    const src = fs.readFileSync(f, "utf8");
    let m;
    while ((m = handlerRe.exec(src))) {
      const code = m[1].replace(/'[^']*'/g, "''");
      const fnRe = /(?:^|[;({\s!])([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
      let fm;
      while ((fm = fnRe.exec(code))) {
        const fn = fm[1];
        if (ignore.has(fn)) continue;
        const propRe = new RegExp(`\\b${fn}\\b`);
        if (!propRe.test(winBlock)) {
          missing.add(`${fn} (${path.relative(ROOT, f)})`);
        }
      }
    }
  }
  assert.deepEqual([...missing], [], `Unbound inline handlers: ${[...missing].join(", ")}`);
});

test("sw.js CORE_ASSETS match disk files, include all js/**/*.js, and use v16", () => {
  const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.match(swSrc, /const CACHE_NAME = "lifeos-cache-v16";/);
  const assetsMatch = swSrc.match(/const CORE_ASSETS = \[([\s\S]*?)\];/);
  assert.ok(assetsMatch, "CORE_ASSETS not found in sw.js");
  const assets = [...assetsMatch[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  for (const a of assets) {
    if (a === "./") continue;
    const disk = path.join(ROOT, a.replace(/^\.\//, ""));
    assert.ok(fs.existsSync(disk), `Missing asset in sw.js: ${a}`);
  }
  const diskJs = walkJs(path.join(ROOT, "js")).map(f => "./" + path.relative(ROOT, f).replace(/\\/g, "/"));
  for (const j of diskJs) {
    assert.ok(assets.includes(j), `JS file missing from sw.js CORE_ASSETS: ${j}`);
  }
});

test("JSON config files are valid", () => {
  for (const rel of ["manifest.json", "firebase.json", ".firebaserc"]) {
    const raw = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.doesNotThrow(() => JSON.parse(raw), `Invalid JSON in ${rel}`);
  }
});
