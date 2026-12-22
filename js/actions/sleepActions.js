// =========================================================================
// ДЕЙСТВИЯ: ТРЕКЕР СНА (ДОБАВЛЕНИЕ, РЕДАКТИРОВАНИЕ, УДАЛЕНИЕ + UNDO)
// =========================================================================
import { SLEEP_TAGS } from "../constants.js";
import { esc, todayISO, uid } from "../utils.js";
import {
  store,
  markDeleted,
  saveState,
  captureSnapshot,
  restoreUndoSnapshot
} from "../state.js";
import { openModal, closeModal, showToast } from "../ui.js";
import { getSleepTargetMin } from "../selectors.js";

let renderFn = () => {};
export function registerSleepRender(fn) {
  if (typeof fn === "function") renderFn = fn;
}

let tempSleepQuality = 4;

export function setSleepMonth(m) {
  store.sleepMonth = /^\d{4}-\d{2}$/.test(m || "") ? m : todayISO().slice(0, 7);
  renderFn();
}

export function selectSleepQuality(q) {
  tempSleepQuality = q;
  document.querySelectorAll("#sleep-qual-row .rating-btn").forEach(b => b.classList.toggle("active", Number(b.dataset.q) === q));
}

function buildWheelHTML(prefix, initH, initM) {
  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
  const mins = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
  return `
    <div class="wheel-picker" id="${prefix}-wheel">
      <div class="wheel-col" id="${prefix}-h" onscroll="onWheelScroll('${prefix}')">
        ${hours.map((h, i) => `<div class="wheel-item ${i === initH ? "active" : ""}" onclick="scrollWheelTo('${prefix}-h', ${i})">${h}</div>`).join("")}
      </div>
      <div class="wheel-colon">:</div>
      <div class="wheel-col" id="${prefix}-m" onscroll="onWheelScroll('${prefix}')">
        ${mins.map((m, i) => `<div class="wheel-item ${i === initM ? "active" : ""}" onclick="scrollWheelTo('${prefix}-m', ${i})">${m}</div>`).join("")}
      </div>
    </div>
    <input type="hidden" id="${prefix}" value="${String(initH).padStart(2, "0")}:${String(initM).padStart(2, "0")}" />
  `;
}

export function scrollWheelTo(colId, idx, instant = false) {
  const col = document.getElementById(colId);
  if (!col) return;
  col.scrollTo({ top: idx * 38, behavior: instant ? "auto" : "smooth" });
}

export function onWheelScroll(prefix) {
  const hCol = document.getElementById(prefix + "-h");
  const mCol = document.getElementById(prefix + "-m");
  if (!hCol || !mCol) return;
  const hIdx = Math.min(23, Math.max(0, Math.round(hCol.scrollTop / 38)));
  const mIdx = Math.min(59, Math.max(0, Math.round(mCol.scrollTop / 38)));
  hCol.querySelectorAll(".wheel-item").forEach((el, i) => el.classList.toggle("active", i === hIdx));
  mCol.querySelectorAll(".wheel-item").forEach((el, i) => el.classList.toggle("active", i === mIdx));
  const hidden = document.getElementById(prefix);
  if (hidden) hidden.value = `${String(hIdx).padStart(2, "0")}:${String(mIdx).padStart(2, "0")}`;
}

function parseClock(hhmm, fallbackH, fallbackM) {
  if (!hhmm || !hhmm.includes(":")) return [fallbackH, fallbackM];
  const [h, m] = hhmm.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return [fallbackH, fallbackM];
  return [Math.min(23, Math.max(0, h)), Math.min(59, Math.max(0, m))];
}

export function openSleepModal(editId = null) {
  const existing = editId ? store.state.sleepLogs.find(l => l.id === editId) : null;
  const [bh, bm] = parseClock(existing?.bedtime, 23, 30);
  const [wh, wm] = parseClock(existing?.waketime, 7, 30);
  tempSleepQuality = existing ? (Number(existing.quality) || 0) : 4;
  const selTags = new Set(existing?.tags || []);

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${existing ? "Редактировать запись сна" : "Запись сна"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveSleep(event, '${editId || ""}')">
      <div class="field"><label>Дата пробуждения</label><input id="s-date" type="date" value="${existing?.date || todayISO()}" required /></div>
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
      <div class="field">
        <label>Оценка качества сна (1–5)</label>
        <div class="rating-row" id="sleep-qual-row">
          ${[1,2,3,4,5].map(q => `<button type="button" class="rating-btn ${q === tempSleepQuality ? "active" : ""}" data-q="${q}" onclick="selectSleepQuality(${q})">⭐ ${q}</button>`).join("")}
        </div>
      </div>
      <div class="field">
        <label>Теги (необязательно)</label>
        <div class="tag-pills" id="sleep-tags-box">
          ${SLEEP_TAGS.map(tg => `<button type="button" class="tag-pill ${selTags.has(tg) ? "selected" : ""}" data-tag="${esc(tg)}" onclick="this.classList.toggle('selected')">${esc(tg)}</button>`).join("")}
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
    scrollWheelTo("s-bed-h", bh, true);
    scrollWheelTo("s-bed-m", bm, true);
    scrollWheelTo("s-wake-h", wh, true);
    scrollWheelTo("s-wake-m", wm, true);
  });
}

export function saveSleep(e, editId = "") {
  e.preventDefault();
  const state = store.state;
  const date = document.getElementById("s-date").value;
  const tags = [...document.querySelectorAll("#sleep-tags-box .tag-pill.selected")].map(b => b.dataset.tag);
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
