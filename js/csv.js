// =========================================================================
// ЧИСТЫЙ ПАРСЕР CSV (UTF-8 / WINDOWS-1251, ; / , , ДЕДУПЛИКАЦИЯ)
// =========================================================================
import { CURRENCIES } from "./constants.js";
import { roundMoney } from "./utils.js";

export function decodeCsvBuffer(arrayBuffer, encoding = "auto") {
  const bytes = arrayBuffer instanceof Uint8Array
    ? arrayBuffer
    : new Uint8Array(arrayBuffer || new ArrayBuffer(0));
  let text = "";
  let detectedEncoding = "utf-8";

  if (encoding === "windows-1251") {
    text = new TextDecoder("windows-1251").decode(bytes);
    detectedEncoding = "windows-1251";
  } else if (encoding === "utf-8") {
    text = new TextDecoder("utf-8").decode(bytes);
    detectedEncoding = "utf-8";
  } else {
    const hasUtf8Bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    if (hasUtf8Bom) {
      text = new TextDecoder("utf-8").decode(bytes);
      detectedEncoding = "utf-8";
    } else {
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        detectedEncoding = "utf-8";
      } catch {
        text = new TextDecoder("windows-1251").decode(bytes);
        detectedEncoding = "windows-1251";
      }
    }
  }

  return { text: text.replace(/^\uFEFF/, ""), detectedEncoding };
}

export function detectCsvDelimiter(text) {
  const lines = String(text || "").split(/\r\n|\n|\r/).filter(l => l.trim().length > 0).slice(0, 5);
  let semi = 0;
  let comma = 0;
  for (const line of lines) {
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { i++; continue; }
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === ";") semi++;
        else if (ch === ",") comma++;
      }
    }
  }
  if (semi === 0 && comma === 0) return ";";
  return semi >= comma ? ";" : ",";
}

export function parseCsvRows(text, delimiter = null, hasHeader = true) {
  const cleanText = String(text || "").replace(/^\uFEFF/, "");
  const usedDelim = (delimiter === ";" || delimiter === ",") ? delimiter : detectCsvDelimiter(cleanText);
  const parsed = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === usedDelim) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && cleanText[i + 1] === "\n") i++;
      row.push(cell.trim());
      cell = "";
      if (row.some(c => c !== "")) parsed.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }

  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    if (row.some(c => c !== "")) parsed.push(row);
  }

  if (!parsed.length) return { delimiter: usedDelim, headers: [], rows: [] };

  if (hasHeader) {
    const headers = parsed[0].map((h, i) => h || `Колонка ${i + 1}`);
    const rows = parsed.slice(1);
    return { delimiter: usedDelim, headers, rows };
  }

  const maxCols = Math.max(...parsed.map(r => r.length));
  const headers = Array.from({ length: maxCols }, (_, i) => `Колонка ${i + 1}`);
  return { delimiter: usedDelim, headers, rows: parsed };
}

export function guessCsvColumnMapping(headers) {
  const norm = (headers || []).map(h => String(h || "").trim().toLowerCase());
  const used = new Set();
  const findIdx = (patterns) => {
    for (const pat of patterns) {
      const idx = norm.findIndex((h, i) => !used.has(i) && pat.test(h));
      if (idx >= 0) { used.add(idx); return idx; }
    }
    return -1;
  };

  const date = findIdx([/^дата$/, /дата операции|дата платежа|transaction date/, /дата|date/]);
  const amount = findIdx([/^сумма$/, /сумма операции|сумма платежа|сумма по сч/, /сумма|amount|sum|итого/]);
  const type = findIdx([/^тип$/, /тип операции|направление|type/]);
  const currency = findIdx([/^валюта$/, /валюта операции|валюта|currency|curr/]);
  const category = findIdx([/^категория$/, /категория|category|группа|mcc/]);
  const note = findIdx([/^комментарий$/, /описание|назначение|детали|заметка|получатель|merchant|description|note|memo/]);

  return { date, amount, note, category, currency, type };
}

function isValidYMD(y, m, d) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function parseCsvDateToISO(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/);
  if (m) {
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    return isValidYMD(y, mo, d) ? `${m[1]}-${m[2]}-${m[3]}` : "";
  }
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T].*)?$/);
  if (m) {
    const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
    return isValidYMD(y, mo, d)
      ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      : "";
  }
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2})(?:[ T].*)?$/);
  if (m) {
    const d = Number(m[1]), mo = Number(m[2]), y = 2000 + Number(m[3]);
    return isValidYMD(y, mo, d)
      ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      : "";
  }
  return "";
}

export function parseCsvAmount(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return NaN;
  s = s
    .replace(/[\u00A0\u202F\s"']/g, "")
    .replace(/[−–—]/g, "-")
    .replace(/(?:RUB|KZT|USD|EUR|₽|₸|\$|€|руб\.?|тг\.?)/gi, "");
  if (!s || !/^-?[\d.,]+$/.test(s)) return NaN;

  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      // 1.250,50
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      // 1,250.50
      s = s.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = s.split(",");
    if (parts.length === 2 && parts[1].length <= 2) {
      s = parts[0] + "." + parts[1];
    } else if (parts.length > 2 || parts[1].length === 3) {
      s = parts.join("");
    } else {
      s = s.replace(",", ".");
    }
  } else if (hasDot) {
    const parts = s.split(".");
    if (parts.length > 2) {
      const last = parts.pop();
      s = last.length <= 2 ? parts.join("") + "." + last : parts.join("") + last;
    }
  }

  const num = Number(s);
  return Number.isFinite(num) ? num : NaN;
}

export function buildTxDedupKey(date, amount, note) {
  const normNote = String(note ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const amtStr = roundMoney(Math.abs(Number(amount) || 0)).toFixed(2);
  return `${date}|${amtStr}|${normNote}`;
}

export function prepareCsvImportTransactions({
  rows = [],
  mapping = {},
  targetAccount = null,
  existingTxs = [],
  ratesToRUB = {},
  positiveIsExpense = false,
  skipDuplicates = true
} = {}) {
  const existingFreq = new Map();
  (existingTxs || []).forEach(tx => {
    if (!tx || tx.type === "transfer") return;
    const k = buildTxDedupKey(tx.date, tx.amount, tx.note);
    existingFreq.set(k, (existingFreq.get(k) || 0) + 1);
  });

  const accCur = (targetAccount && targetAccount.currency) || "RUB";
  const allParsed = [];
  const toImport = [];
  let duplicatesCount = 0;
  let skippedInvalid = 0;
  let skippedTransfers = 0;

  rows.forEach((cols, rowIdx) => {
    const dateRaw = mapping.date >= 0 ? cols[mapping.date] : "";
    const amtRaw = mapping.amount >= 0 ? cols[mapping.amount] : "";
    const date = parseCsvDateToISO(dateRaw);
    const signedAmt = parseCsvAmount(amtRaw);
    if (!date || !Number.isFinite(signedAmt) || Math.abs(signedAmt) < 0.005) {
      skippedInvalid++;
      return;
    }

    const typeRaw = mapping.type >= 0 ? String(cols[mapping.type] || "").trim().toLowerCase() : "";
    if (/перевод|transfer/.test(typeRaw)) {
      skippedTransfers++;
      return;
    }

    let type;
    if (/доход|пополнен|зачислен|income|credit|deposit/.test(typeRaw)) type = "income";
    else if (/расход|списан|покупк|expense|debit|charge/.test(typeRaw)) type = "expense";
    else if (signedAmt < 0) type = "expense";
    else type = positiveIsExpense ? "expense" : "income";

    const curRaw = mapping.currency >= 0 ? String(cols[mapping.currency] || "").trim().toUpperCase() : "";
    const currency = CURRENCIES[curRaw] ? curRaw : accCur;
    const amount = roundMoney(Math.abs(signedAmt));
    const note = mapping.note >= 0 ? String(cols[mapping.note] || "").trim() : "";
    const catRaw = mapping.category >= 0 ? String(cols[mapping.category] || "").trim() : "";
    const category = catRaw || (type === "income" ? "Прочие доходы" : "Прочее");

    const fromRate = Number(ratesToRUB[currency]) || 1;
    const toRate = Number(ratesToRUB[accCur]) || 1;
    const accountAmount = currency === accCur ? amount : roundMoney((amount * fromRate) / toRate);

    const key = buildTxDedupKey(date, amount, note);
    const prevRem = existingFreq.get(key) || 0;
    const isDuplicate = prevRem > 0;
    if (isDuplicate) {
      existingFreq.set(key, prevRem - 1);
      duplicatesCount++;
    }

    const entry = { rowIdx, date, type, amount, currency, accountAmount, category, note, isDuplicate };
    allParsed.push(entry);
    if (!skipDuplicates || !isDuplicate) {
      toImport.push(entry);
    }
  });

  return {
    toImport,
    allParsed,
    duplicatesCount,
    skippedInvalid,
    skippedTransfers,
    totalValid: allParsed.length
  };
}
