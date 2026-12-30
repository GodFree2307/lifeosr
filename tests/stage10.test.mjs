import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

import {
  decodeCsvBuffer,
  parseCsvRows,
  guessCsvColumnMapping,
  parseCsvDateToISO,
  parseCsvAmount,
  prepareCsvImportTransactions
} from "../js/csv.js";
import { parseActionHash, utf8ByteLength } from "../js/utils.js";
import { store, normalizeState } from "../js/state.js";
import {
  getTotalsInBase,
  getOrderedTransactions,
  getCashflowForecast,
  getNetWorthHistory,
  getLifeBalanceIndex
} from "../js/selectors.js";

// Encode minimal Russian string into real Windows-1251 bytes (ASCII + Cyrillic А-я + Ё/ё)
function encodeWin1251(str) {
  const bytes = [];
  for (const ch of str) {
    const code = ch.charCodeAt(0);
    if (code < 0x80) bytes.push(code);
    else if (code >= 0x0410 && code <= 0x044f) bytes.push(code - 0x0410 + 0xc0);
    else if (code === 0x0401) bytes.push(0xa8);
    else if (code === 0x0451) bytes.push(0xb8);
    else bytes.push(0x3f);
  }
  return new Uint8Array(bytes);
}

test("decodeCsvBuffer decodes UTF-8 (with/without BOM) and real Windows-1251 Russian text", () => {
  const sample = "Дата;Сумма;Описание\r\n2026-12-30;-500;Кофе и ёж";
  const utf8 = new TextEncoder().encode(sample);
  const res1 = decodeCsvBuffer(utf8, "auto");
  assert.equal(res1.detectedEncoding, "utf-8");
  assert.equal(res1.text, sample);

  const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
  const resBom = decodeCsvBuffer(withBom, "auto");
  assert.equal(resBom.detectedEncoding, "utf-8");
  assert.equal(resBom.text, sample);

  const win1251 = encodeWin1251(sample);
  const resWin = decodeCsvBuffer(win1251, "auto");
  assert.equal(resWin.detectedEncoding, "windows-1251");
  assert.equal(resWin.text, sample);
});

test("parseCsvRows handles semicolon and comma delimiters with quotes and escaped quotes", () => {
  const semi = 'Дата;Сумма;Описание\r\n2026-12-30;-1200,50;"Кафе ""Уют""; центр"';
  const r1 = parseCsvRows(semi, null, true);
  assert.equal(r1.delimiter, ";");
  assert.deepEqual(r1.headers, ["Дата", "Сумма", "Описание"]);
  assert.deepEqual(r1.rows[0], ["2026-12-30", "-1200,50", 'Кафе "Уют"; центр']);

  const comma = 'Date,Amount,Note\n2026-12-30,"-1,250.50","Food, market"\n\n';
  const r2 = parseCsvRows(comma, null, true);
  assert.equal(r2.delimiter, ",");
  assert.equal(r2.rows.length, 1);
  assert.deepEqual(r2.rows[0], ["2026-12-30", "-1,250.50", "Food, market"]);
});

test("guessCsvColumnMapping, parseCsvDateToISO, and parseCsvAmount parse bank formats", () => {
  const m = guessCsvColumnMapping(["Дата операции", "Сумма операции", "Валюта", "Категория", "Описание", "Тип"]);
  assert.deepEqual(m, { date: 0, amount: 1, currency: 2, category: 3, note: 4, type: 5 });

  assert.equal(parseCsvDateToISO("2026-12-30 14:22:10"), "2026-12-30");
  assert.equal(parseCsvDateToISO("05.01.2026"), "2026-01-05");
  assert.equal(parseCsvDateToISO("5/1/26"), "2026-01-05");
  assert.equal(parseCsvDateToISO("31.02.2026"), "");

  assert.equal(parseCsvAmount("−1 250,50 ₽"), -1250.5);
  assert.equal(parseCsvAmount("1,250.50 USD"), 1250.5);
  assert.equal(parseCsvAmount("1.250,50 €"), 1250.5);
  assert.ok(Number.isNaN(parseCsvAmount("abc")));
});

test("prepareCsvImportTransactions deduplicates via multiset and converts currency", () => {
  const res = prepareCsvImportTransactions({
    rows: [
      ["2026-12-29", "-3400", "RUB", "Продукты", "Супермаркет", ""], // matches existing tx -> duplicate
      ["2026-12-30", "-200", "RUB", "Кафе", "Кофе", ""],              // new twin #1 -> import
      ["2026-12-30", "-200", "RUB", "Кафе", "Кофе", ""],              // new twin #2 -> import (not dropped!)
      ["2026-12-30", "10", "USD", "Кэшбэк", "Бонус", "Доход"],        // USD -> 1000 RUB
      ["2026-12-30", "-500", "RUB", "Перевод", "Между", "Перевод"],   // skipped transfer
      ["bad-date", "-100", "RUB", "Прочее", "Ошибка", ""]             // skipped invalid
    ],
    mapping: { date: 0, amount: 1, currency: 2, category: 3, note: 4, type: 5 },
    targetAccount: { id: "acc1", currency: "RUB" },
    existingTxs: [{ id: "tx2", date: "2026-12-29", type: "expense", amount: 3400, currency: "RUB", note: "  супермаркет " }],
    ratesToRUB: { RUB: 1, USD: 100, EUR: 110, KZT: 0.2 },
    positiveIsExpense: false,
    skipDuplicates: true
  });
  assert.equal(res.duplicatesCount, 1);
  assert.equal(res.skippedTransfers, 1);
  assert.equal(res.skippedInvalid, 1);
  assert.equal(res.totalValid, 4);
  assert.equal(res.toImport.length, 3);
  assert.equal(res.toImport[2].accountAmount, 1000);
  assert.equal(res.toImport[2].type, "income");
});

test("parseActionHash parses valid PWA shortcut actions and ignores others", () => {
  assert.deepEqual(parseActionHash("#action/tx"), { page: "finance", action: "tx" });
  assert.deepEqual(parseActionHash("#/action/sleep"), { page: "sleep", action: "sleep" });
  assert.deepEqual(parseActionHash("#ACTION/WORKOUT"), { page: "workouts", action: "workout" });
  assert.equal(parseActionHash("#finance/history"), null);
  assert.equal(parseActionHash("#action/unknown"), null);
});

test("manifest.json defines valid PWA shortcuts", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length === 3);
  assert.deepEqual(
    manifest.shortcuts.map(s => s.url),
    ["./#action/tx", "./#action/sleep", "./#action/workout"]
  );
  manifest.shortcuts.forEach(s => {
    assert.ok(s.name && s.icons && s.icons[0]?.src);
    assert.ok(fs.existsSync(path.join(ROOT, s.icons[0].src.replace(/^\.\//, ""))));
  });
});

test("normalizeState defaults alwaysStartPrivate to false and preserves legacy v15 balances", () => {
  const v15 = normalizeState({
    updatedAt: 1000,
    settings: { baseCurrency: "RUB", ratesToRUB: { RUB: 1 } },
    accounts: [{ id: "a1", balance: 45000, currency: "RUB" }]
  });
  assert.equal(v15.accounts[0].balance, 45000);
  assert.equal(v15.settings.alwaysStartPrivate, false);
});

test("size and performance audit on 1,200 transactions (< 950 KB UTF-8, < 500 ms)", () => {
  const backup = JSON.parse(JSON.stringify(store.state));
  try {
    const txs = [];
    for (let i = 0; i < 1200; i++) {
      const m = String((i % 12) + 1).padStart(2, "0");
      const d = String((i % 28) + 1).padStart(2, "0");
      txs.push({
        id: `perf_${i}`,
        date: `2026-${m}-${d}`,
        type: i % 10 === 0 ? "income" : "expense",
        accountId: "acc1",
        amount: 100 + (i % 50) * 25,
        currency: "RUB",
        accountAmount: 100 + (i % 50) * 25,
        category: i % 10 === 0 ? "Зарплата" : "Продукты",
        note: `Операция №${i}`,
        createdAt: 1700000000000 + i,
        updatedAt: 1700000000000 + i
      });
    }
    store.state.transactions = txs;
    const bytes = utf8ByteLength(JSON.stringify(store.state));
    assert.ok(bytes < 950000, `State exceeded 950 KB: ${bytes} bytes`);

    const t0 = performance.now();
    getTotalsInBase();
    getOrderedTransactions();
    getCashflowForecast(30, "2026-12-30");
    getNetWorthHistory(12, "2026-12-30");
    getLifeBalanceIndex("2026-12-01", "2026-12-31", "2026-12-30");
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 500, `Selectors too slow on 1200 txs: ${elapsedMs.toFixed(1)} ms`);
    console.log(`Audit 1200 tx: ${(bytes / 1024).toFixed(1)} KB UTF-8, ${elapsedMs.toFixed(1)} ms`);
  } finally {
    store.state = backup;
  }
});

test("sw.js uses lifeos-cache-v20 and caches js/csv.js", () => {
  const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.match(swSrc, /const CACHE_NAME = "lifeos-cache-v20";/);
  assert.ok(swSrc.includes('"./js/csv.js"'));
});
