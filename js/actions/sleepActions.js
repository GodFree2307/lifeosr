// =========================================================================
// ДЕЙСТВИЯ: ТРЕКЕР СНА (ТРЕКЕР ОТБОЯ/ПОДЪЁМА, ТЕГИ, МОДАЛКА + UNDO)
// =========================================================================
import { esc, todayISO, uid, calcSleepDurationMin, fmtDuration, formatClockFromDate, dateToLocalISO } from "../utils.js";
import {
  store,
  markDeleted,
  saveState,
  saveStateSilent,
  captureSnapshot,
  restoreUndoSnapshot
} from "../state.js";
import { openModal, closeModal, showToast, hideSleepTip } from "../ui.js";
import { getSleepTargetMin, getAllSleepTags } from "../selectors.js";

export const WHEEL_ITEM_H = 38;
export const WHEEL_COPIES = 5;
export const WHEEL_MID_COPY = 2;

export function wrapWheelValue(rawIdx, baseCount) {
  return ((Math.round(rawIdx) % baseCount) + baseCount) % baseCount;
}

export function getRecenteredWheelIndex(rawIdx, baseCount, copies = WHEEL_COPIES, idle = false) {
  const midCopy = Math.floor(copies / 2);
  const lowBound = idle ? midCopy * baseCount : baseCount;
  const highBound = idle ? (midCopy + 1) * baseCount : baseCount * (copies - 1);
  if (rawIdx < lowBound || rawIdx >= highBound) {
    return midCopy * baseCount + wrapWheelValue(rawIdx, baseCount);
  }
  return rawIdx;
}

let renderFn = () => {};
export function registerSleepRender(fn) {
  if (typeof fn === "function") renderFn = fn;
}

let tempSleepQuality = 4;
const wheelIdleTimers = {};
const wheelSuppress = new Set();

function clearWheelTimers() {
  Object.keys(wheelIdleTimers).forEach(k => {
    clearTimeout(wheelIdleTimers[k]);
    delete wheelIdleTimers[k];
  });
  wheelSuppress.clear();
}

export function setSleepMonth(m) {
  store.sleepMonth = /^\d{4}-\d{2}$/.test(m || "") ? m : todayISO().slice(0, 7);
  renderFn();
}

export function setSleepAxisMode(mode) {
  store.sleepAxisMode = mode === "full" ? "full" : "night";
  renderFn();
}

export function openSleepModalForDate(iso) {
  openSleepModal(null, { date: iso });
}

export function startSleepTracking() {
  const now = Date.now();
  store.state.settings.activeSleepStart = now;
  store.state.settingsUpdatedAt = now;
  saveState();
  showToast(`😴 Спокойной ночи! Зафиксирован отбой в ${formatClockFromDate(now)}`, {
    type: "success",
    duration: 5000,
    undo: () => {
      store.state.settings.activeSleepStart = null;
      store.state.settingsUpdatedAt = Date.now();
      saveState();
    }
  });
}

export function finishSleepTracking() {
  const startMs = Number(store.state.settings && store.state.settings.activeSleepStart);
  if (!Number.isFinite(startMs) || startMs <= 0) {
    openSleepModal();
    return;
  }
  const now = Date.now();
  openSleepModal(null, {
    date: dateToLocalISO(now),
    bedtime: formatClockFromDate(startMs),
    waketime: formatClockFromDate(now),
    fromTracker: true
  });
}

export function cancelSleepTracking() {
  const prev = store.state.settings && store.state.settings.activeSleepStart;
  if (!prev) return;
  store.state.settings.activeSleepStart = null;
  store.state.settingsUpdatedAt = Date.now();
  saveState();
  showToast("Трекер сна отменён", {
    type: "info",
    duration: 4500,
    undo: () => {
      store.state.settings.activeSleepStart = prev;
      store.state.settingsUpdatedAt = Date.now();
      saveState();
    }
  });
}

function renderSleepTagsBoxHTML(selTagsSet) {
  const tags = getAllSleepTags();
  return tags.map(({ tag, isCustom }) => {
    const selected = selTagsSet.has(tag) ? "selected" : "";
    const btn = `<button type="button" class="tag-pill ${selected}" data-tag="${esc(tag)}" onclick="this.classList.toggle('selected')">${esc(tag)}</button>`;
    if (!isCustom) return btn;
    return `<span class="tag-pill-wrap">${btn}<button type="button" class="tag-pill-del" data-tag="${esc(tag)}" onclick="removeCustomSleepTag(this.dataset.tag)" title="Удалить свой тег" aria-label="Удалить свой тег">×</button></span>`;
  }).join("");
}

export function addCustomSleepTag() {
  const input = document.getElementById("custom-sleep-tag-input");
  const box = document.getElementById("sleep-tags-box");
  if (!input || !box) return;
  const clean = input.value.trim().replace(/\s+/g, " ");
  if (!clean) {
    showToast("Введите название тега.", { type: "error", duration: 2500 });
    return;
  }
  if (clean.length > 24) {
    showToast("Тег не длиннее 24 символов.", { type: "error", duration: 2500 });
    return;
  }
  const existing = getAllSleepTags();
  if (existing.some(t => t.tag.toLowerCase() === clean.toLowerCase())) {
    showToast(`Тег «${clean}» уже существует.`, { type: "warn", duration: 2600 });
    return;
  }
  if (!Array.isArray(store.state.settings.customSleepTags)) store.state.settings.customSleepTags = [];
  store.state.settings.customSleepTags.push(clean);
  store.state.settingsUpdatedAt = Date.now();
  saveStateSilent(true);

  const sel = new Set([...box.querySelectorAll(".tag-pill.selected")].map(b => b.dataset.tag));
  sel.add(clean);
  box.innerHTML = renderSleepTagsBoxHTML(sel);
  input.value = "";
  showToast(`Добавлен тег «${clean}»`, { type: "success", duration: 2200 });
}

export function removeCustomSleepTag(tagName) {
  const box = document.getElementById("sleep-tags-box");
  const key = String(tagName || "").trim().toLowerCase();
  if (!key || !Array.isArray(store.state.settings.customSleepTags)) return;
  store.state.settings.customSleepTags = store.state.settings.customSleepTags.filter(t => String(t || "").trim().toLowerCase() !== key);
  store.state.settingsUpdatedAt = Date.now();
  saveStateSilent(true);

  if (box) {
    const sel = new Set([...box.querySelectorAll(".tag-pill.selected")].map(b => b.dataset.tag).filter(t => t.toLowerCase() !== key));
    box.innerHTML = renderSleepTagsBoxHTML(sel);
  }
  showToast(`Тег «${tagName}» удалён`, { type: "info", duration: 2500 });
}

export function selectSleepQuality(q) {
  tempSleepQuality = q;
  document.querySelectorAll("#sleep-qual-row .rating-btn").forEach(b => b.classList.toggle("active", Number(b.dataset.q) === q));
}

function setActiveWheelItem(col, activeIdx) {
  const prev = col.querySelector(".wheel-item.active");
  const next = col.children[activeIdx];
  if (prev === next) return;
  if (prev) prev.classList.remove("active");
  if (next) next.classList.add("active");
}

function silentSetWheelScrollTop(col, top) {
  wheelSuppress.add(col.id);
  const prevSnap = col.style.scrollSnapType;
  col.style.scrollSnapType = "none";
  col.scrollTop = top;
  void col.scrollTop;
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      col.style.scrollSnapType = prevSnap;
      wheelSuppress.delete(col.id);
    });
  } else {
    col.style.scrollSnapType = prevSnap;
    wheelSuppress.delete(col.id);
  }
}

function updateSleepModalDurationPreview() {
  const el = document.getElementById("sleep-dur-preview");
  const bed = document.getElementById("s-bed")?.value;
  const wake = document.getElementById("s-wake")?.value;
  if (!el || !bed || !wake) return;
  const durMin = calcSleepDurationMin(bed, wake);
  const target = getSleepTargetMin();
  const cls = durMin >= target ? "text-green" : durMin >= Math.max(180, target - 60) ? "" : "text-red";
  el.innerHTML = `Длительность сна: <b class="${cls}">${fmtDuration(durMin)}</b> <span class="text-muted">(${esc(bed)} → ${esc(wake)})</span>`;
}

function buildWheelColumnHTML(colId, prefix, baseCount, initVal) {
  const items = [];
  const total = baseCount * WHEEL_COPIES;
  const activeGlobalIdx = WHEEL_MID_COPY * baseCount + initVal;
  for (let i = 0; i < total; i++) {
    const valStr = String(i % baseCount).padStart(2, "0");
    items.push(`<div class="wheel-item ${i === activeGlobalIdx ? "active" : ""}" onclick="scrollWheelTo('${colId}', ${i})">${valStr}</div>`);
  }
  return `<div class="wheel-col" id="${colId}" data-base="${baseCount}" onscroll="onWheelScroll('${prefix}')">${items.join("")}</div>`;
}

function buildWheelHTML(prefix, initH, initM) {
  return `
    <div class="wheel-picker" id="${prefix}-wheel">
      ${buildWheelColumnHTML(`${prefix}-h`, prefix, 24, initH)}
      <div class="wheel-colon">:</div>
      ${buildWheelColumnHTML(`${prefix}-m`, prefix, 60, initM)}
    </div>
    <input type="hidden" id="${prefix}" value="${String(initH).padStart(2, "0")}:${String(initM).padStart(2, "0")}" />
  `;
}

export function scrollWheelTo(colId, idx, instant = false) {
  const col = document.getElementById(colId);
  if (!col) return;
  const top = idx * WHEEL_ITEM_H;
  if (instant) {
    silentSetWheelScrollTop(col, top);
    setActiveWheelItem(col, idx);
    return;
  }
  col.scrollTo({ top, behavior: "smooth" });
}

function syncWheelColumn(col, baseCount, prefix) {
  if (!col || wheelSuppress.has(col.id)) return null;
  const cyclePx = baseCount * WHEEL_ITEM_H;
  if (col.scrollTop < cyclePx) {
    silentSetWheelScrollTop(col, col.scrollTop + cyclePx * 2);
  } else if (col.scrollTop >= cyclePx * (WHEEL_COPIES - 1)) {
    silentSetWheelScrollTop(col, col.scrollTop - cyclePx * 2);
  }
  const maxIdx = baseCount * WHEEL_COPIES - 1;
  const rawIdx = Math.min(maxIdx, Math.max(0, Math.round(col.scrollTop / WHEEL_ITEM_H)));
  const val = wrapWheelValue(rawIdx, baseCount);
  setActiveWheelItem(col, rawIdx);

  if (wheelIdleTimers[col.id]) clearTimeout(wheelIdleTimers[col.id]);
  wheelIdleTimers[col.id] = setTimeout(() => {
    delete wheelIdleTimers[col.id];
    const liveCol = document.getElementById(col.id);
    if (!liveCol) return;
    const curRaw = Math.min(maxIdx, Math.max(0, Math.round(liveCol.scrollTop / WHEEL_ITEM_H)));
    const recentered = getRecenteredWheelIndex(curRaw, baseCount, WHEEL_COPIES, true);
    if (recentered !== curRaw) {
      silentSetWheelScrollTop(liveCol, recentered * WHEEL_ITEM_H);
      setActiveWheelItem(liveCol, recentered);
    }
    updateSleepModalDurationPreview();
  }, 150);

  return val;
}

export function onWheelScroll(prefix) {
  const hCol = document.getElementById(prefix + "-h");
  const mCol = document.getElementById(prefix + "-m");
  if (!hCol || !mCol) return;
  const hVal = syncWheelColumn(hCol, 24, prefix);
  const mVal = syncWheelColumn(mCol, 60, prefix);
  const hidden = document.getElementById(prefix);
  if (hidden) {
    const [curH, curM] = (hidden.value || "00:00").split(":").map(Number);
    const nextH = hVal !== null ? hVal : (isNaN(curH) ? 0 : curH);
    const nextM = mVal !== null ? mVal : (isNaN(curM) ? 0 : curM);
    hidden.value = `${String(nextH).padStart(2, "0")}:${String(nextM).padStart(2, "0")}`;
  }
  updateSleepModalDurationPreview();
}

function parseClock(hhmm, fallbackH, fallbackM) {
  if (!hhmm || !hhmm.includes(":")) return [fallbackH, fallbackM];
  const [h, m] = hhmm.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return [fallbackH, fallbackM];
  return [Math.min(23, Math.max(0, h)), Math.min(59, Math.max(0, m))];
}

export function openSleepModal(editId = null, prefill = null) {
  hideSleepTip();
  clearWheelTimers();
  const existing = editId ? store.state.sleepLogs.find(l => l.id === editId) : null;
  const dateVal = existing?.date || prefill?.date || todayISO();
  const [bh, bm] = parseClock(existing?.bedtime || prefill?.bedtime, 23, 30);
  const [wh, wm] = parseClock(existing?.waketime || prefill?.waketime, 7, 30);
  tempSleepQuality = existing ? (Number(existing.quality) || 0) : 4;
  const selTags = new Set(existing?.tags || []);
  const fromTracker = !existing && Boolean(prefill?.fromTracker);

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${existing ? "Редактировать запись сна" : fromTracker ? "☀️ Доброе утро! Сохранить сон" : "Запись сна"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveSleep(event, '${editId || ""}')">
      <input type="hidden" id="s-from-tracker" value="${fromTracker ? "1" : ""}" />
      <div class="field"><label>Дата пробуждения</label><input id="s-date" type="date" value="${dateVal}" required /></div>
      <div class="form-row wheel-row">
        <div class="field">
          <label>Отбой (лёг)</label>
          ${buildWheelHTML("s-bed", bh, bm)}
        </div>
        <div class="field">
          <label>Подъём (встал)</label>
          ${buildWheelHTML("s-wake", wh, wm)}
        </div>
      </div>
      <div id="sleep-dur-preview" class="sleep-dur-preview"></div>
      <div class="field">
        <label>Оценка качества сна (1–5)</label>
        <div class="rating-row" id="sleep-qual-row">
          ${[1,2,3,4,5].map(q => `<button type="button" class="rating-btn ${q === tempSleepQuality ? "active" : ""}" data-q="${q}" onclick="selectSleepQuality(${q})">⭐ ${q}</button>`).join("")}
        </div>
      </div>
      <div class="field">
        <label>Теги (необязательно)</label>
        <div class="tag-pills" id="sleep-tags-box">${renderSleepTagsBoxHTML(selTags)}</div>
        <div class="custom-tag-add-row">
          <input id="custom-sleep-tag-input" maxlength="24" placeholder="Свой тег (например: Магний, Шум)..." onkeydown="if(event.key==='Enter'){event.preventDefault();addCustomSleepTag();}" />
          <button type="button" class="btn btn-sm" onclick="addCustomSleepTag()">+ Тег</button>
        </div>
      </div>
      <div class="field">
        <label>Заметка (необязательно)</label>
        <input id="s-note" value="${esc(existing?.note || "")}" placeholder="Самочувствие, сны, пробуждения..." />
      </div>
      <button class="btn btn-primary" style="width:100%;">${existing ? "Сохранить изменения" : "Сохранить сон"}</button>
    </form>
  `);
  requestAnimationFrame(() => {
    scrollWheelTo("s-bed-h", WHEEL_MID_COPY * 24 + bh, true);
    scrollWheelTo("s-bed-m", WHEEL_MID_COPY * 60 + bm, true);
    scrollWheelTo("s-wake-h", WHEEL_MID_COPY * 24 + wh, true);
    scrollWheelTo("s-wake-m", WHEEL_MID_COPY * 60 + wm, true);
    updateSleepModalDurationPreview();
  });
}

export function saveSleep(e, editId = "") {
  e.preventDefault();
  const state = store.state;
  const date = document.getElementById("s-date").value;
  const tags = [...document.querySelectorAll("#sleep-tags-box .tag-pill.selected")].map(b => b.dataset.tag);
  const fromTracker = !editId && document.getElementById("s-from-tracker")?.value === "1";
  const obj = {
    id: editId || uid(),
    date,
    bedtime: document.getElementById("s-bed").value,
    waketime: document.getElementById("s-wake").value,
    quality: tempSleepQuality,
    tags,
    note: (document.getElementById("s-note")?.value || "").trim(),
    updatedAt: Date.now()
  };
  // Tombstone duplicate logs on the target date (excluding the record being edited)
  state.sleepLogs.filter(l => l.date === date && l.id !== obj.id).forEach(l => markDeleted(l.id));
  state.sleepLogs = state.sleepLogs.filter(l => l.date !== date && l.id !== obj.id);
  state.sleepLogs.push(obj);
  if (fromTracker) {
    state.settings.activeSleepStart = null;
    state.settingsUpdatedAt = Date.now();
  }
  store.sleepMonth = date.slice(0, 7);
  closeModal();
  saveState();
}

export function deleteSleep(id) {
  const l = store.state.sleepLogs.find(x => x.id === id);
  if (!l) return;
  const snap = captureSnapshot();
  markDeleted(id);
  store.state.sleepLogs = store.state.sleepLogs.filter(s => s.id !== id);
  saveState();
  showToast(`Запись сна (${l.date}) удалена`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

export function openSleepGoalModal() {
  const curHours = (getSleepTargetMin() / 60).toFixed(1).replace(/\.0$/, "");
  const presets = [6.5, 7, 7.5, 8, 8.5];
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">🎯 Цель сна (норма за ночь)</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveSleepGoal(event)">
      <div class="field">
        <label>Целевая длительность (часов, от 4 до 12)</label>
        <input id="sg-hours" type="number" step="0.5" min="4" max="12" required value="${curHours}" />
        <div class="chip-row">
          ${presets.map(p => `<button type="button" class="cat-chip" onclick="document.getElementById('sg-hours').value='${p}'">${p}ч</button>`).join("")}
        </div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить цель</button>
    </form>
  `);
}

export function saveSleepGoal(e) {
  e.preventDefault();
  const hrs = Number((document.getElementById("sg-hours")?.value || "").replace(",", "."));
  if (isNaN(hrs) || hrs < 4 || hrs > 12) {
    showToast("Введите значение от 4 до 12 часов.", { type: "error" });
    return;
  }
  store.state.settings.targetSleepMin = Math.round(hrs * 60);
  store.state.settingsUpdatedAt = Date.now();
  closeModal();
  saveState();
  showToast(`Цель сна установлена: ${hrs} ч`, { type: "success", duration: 2800 });
}
