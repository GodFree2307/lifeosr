// =========================================================================
// ЧИСТЫЕ УТИЛИТЫ (БЕЗ ЗАВИСИМОСТЕЙ ОТ DOM)
// =========================================================================
import { WEAK_SYNC_CODES } from "./constants.js";

export function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  }[m]));
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function offsetISO(days, fromIso = null) {
  const d = fromIso ? new Date(fromIso + "T00:00:00") : new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isoToUtcDay(iso) {
  const [y, m, d] = (iso || todayISO()).split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function diffDaysISO(targetIso, baseIso = todayISO()) {
  return isoToUtcDay(targetIso) - isoToUtcDay(baseIso);
}

export function dateToLocalISO(dateOrMs) {
  if (dateOrMs === null || dateOrMs === undefined || dateOrMs === "") return "";
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function prevMonthISO(yyyyMm) {
  const m = String(yyyyMm || todayISO().slice(0, 7)).match(/^(\d{4})-(\d{2})$/);
  if (!m) return todayISO().slice(0, 7);
  let y = Number(m[1]);
  let mo = Number(m[2]) - 1;
  if (mo < 1) {
    mo = 12;
    y -= 1;
  }
  return `${y}-${String(mo).padStart(2, "0")}`;
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function roundMoney(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

export function isWeakSyncCode(code) {
  const c = (code || "").trim().toLowerCase();
  return c.length < 8 || WEAK_SYNC_CODES.has(c) || /^(.)\1+$/.test(c);
}

export function sha256Hex(str) {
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

export function toSafeSyncId(syncCode) {
  const trimmed = (syncCode || "").trim();
  if (/^[a-zA-Z0-9_-]+$/.test(trimmed)) return trimmed.toLowerCase().slice(0, 64);
  return "u_" + sha256Hex(trimmed.toLowerCase()).slice(0, 48);
}

export function generateStrongSyncCode() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const arr = new Uint8Array(20);
  crypto.getRandomValues(arr);
  const chars = Array.from(arr, b => alphabet[b % alphabet.length]);
  return [0, 5, 10, 15].map(i => chars.slice(i, i + 5).join("")).join("-");
}

export function timeToSleepAxisMin(hhmm) {
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  return ((h * 60 + m) - 721 + 1440) % 1440;
}

export function calcSleepDurationMin(bedtime, waketime) {
  const [bh, bm] = (bedtime || "00:00").split(":").map(Number);
  const [wh, wm] = (waketime || "00:00").split(":").map(Number);
  let diff = (wh * 60 + wm) - (bh * 60 + bm);
  if (diff <= 0) diff += 1440;
  return diff;
}

export function fmtDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${h}ч ${String(m).padStart(2, "0")}м`;
}

export function avgClockTime(hhmmList) {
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

export function normalizeExerciseName(name) {
  return String(name ?? "").trim().replace(/\s+/g, " ");
}

export function exerciseNameKey(name) {
  return normalizeExerciseName(name).toLowerCase();
}

export function parseLoadKg(loadStr) {
  if (!loadStr) return 0;
  const s = String(loadStr);
  const mult = s.match(/(\d+)\s*[xх×*]\s*(\d+(?:[.,]\d+)?)\s*(?:кг|kg)(?![а-яёa-z])/i);
  if (mult) {
    const cnt = parseInt(mult[1], 10);
    const w = parseFloat(mult[2].replace(",", "."));
    return cnt > 0 && w > 0 ? roundMoney(cnt * w) : 0;
  }
  const m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:кг|kg)(?![а-яёa-z])/i);
  return m ? (parseFloat(m[1].replace(",", ".")) || 0) : 0;
}

export function calcExerciseMetrics(ex) {
  const sets = Math.max(1, Number(ex?.sets) || 1);
  const reps = Math.max(1, Number(ex?.reps) || 1);
  const unit = ex?.unit === "sec" ? "sec" : "reps";
  const kg = parseLoadKg(ex?.load);
  const volume = sets * reps;
  const tonnage = kg > 0 ? roundMoney(volume * kg) : 0;
  return { sets, reps, unit, kg, volume, tonnage, maxWeight: kg };
}

export function formatClockFromDate(dateOrMs) {
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
  if (isNaN(d.getTime())) return "00:00";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function calcClockDeviationMin(hhmmList) {
  if (!hhmmList || !hhmmList.length) return null;
  const mins = [];
  let sumSin = 0, sumCos = 0;
  hhmmList.forEach(str => {
    if (!str || !String(str).includes(":")) return;
    const [h, m] = String(str).split(":").map(Number);
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return;
    const tMin = h * 60 + m;
    const angle = (tMin / 1440) * 2 * Math.PI;
    sumSin += Math.sin(angle);
    sumCos += Math.cos(angle);
    mins.push(tMin);
  });
  if (mins.length < 2 || Math.hypot(sumSin, sumCos) < 1e-9) return null;
  let avgAngle = Math.atan2(sumSin, sumCos);
  if (avgAngle < 0) avgAngle += 2 * Math.PI;
  const meanMin = ((avgAngle / (2 * Math.PI)) * 1440 + 1440) % 1440;
  const sumDiff = mins.reduce((acc, tMin) => {
    let d = Math.abs(tMin - meanMin);
    if (d > 720) d = 1440 - d;
    return acc + d;
  }, 0);
  return Math.round(sumDiff / mins.length);
}

export function fmtCompactAxis(val) {
  const n = Math.round(val);
  if (n >= 1000000) return (n / 1000000).toFixed(n >= 10000000 ? 0 : 1).replace(/\.0$/, "") + "M";
  if (n >= 10000) return Math.round(n / 1000) + "k";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

export function escapeCsvCell(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

export function utf8ByteLength(str) {
  return new TextEncoder().encode(String(str ?? "")).length;
}

export function fmtBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${Math.round(n)} Б`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace(/\.0$/, "")} КБ`;
  return `${(n / (1024 * 1024)).toFixed(2)} МБ`;
}

export function parseActionHash(hash) {
  const raw = String(hash || "").replace(/^#\/?/, "").trim().toLowerCase();
  if (raw === "action/tx") return { page: "finance", action: "tx" };
  if (raw === "action/sleep") return { page: "sleep", action: "sleep" };
  if (raw === "action/workout") return { page: "workouts", action: "workout" };
  return null;
}
