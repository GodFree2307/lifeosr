// =========================================================================
// ДЕЙСТВИЯ: ПРИВЫЧКИ PRO, ИТОГ ДНЯ (ДО 500 СИМВОЛОВ) И ЗАДАЧИ
// =========================================================================
import { esc, todayISO, offsetISO, uid } from "../utils.js";
import {
  store,
  markDeleted,
  saveState,
  saveStateSilent,
  captureSnapshot,
  restoreUndoSnapshot
} from "../state.js";
import {
  openModal,
  closeModal,
  openConfirmModal,
  showToast
} from "../ui.js";
import {
  isHabitDone,
  isHabitScheduled,
  getActiveHabits,
  getHabitTimeOfDay,
  getHabitWeeklyTarget,
  getHabitWeekProgress,
  getHabitStreak,
  getHabitBestStreak,
  getHabit30dRate,
  getHabit90dRate
} from "../selectors.js";

const DAY_NOTE_MAX = 500;

let renderFn = () => {};
export function registerHabitsRender(fn) {
  if (typeof fn === "function") renderFn = fn;
}

let dayNoteAutoTimer = null;

function autoGrowNoteTextarea(el) {
  if (!el || el.tagName !== "TEXTAREA") return;
  el.style.height = "auto";
  el.style.height = Math.min(260, Math.max(54, el.scrollHeight)) + "px";
}

export function flushUnsavedDayNote() {
  if (dayNoteAutoTimer) {
    clearTimeout(dayNoteAutoTimer);
    dayNoteAutoTimer = null;
  }
  const input = document.getElementById("day-note-input");
  if (!input) return;
  const iso = input.dataset.iso || store.habitDate;
  const cur = (store.state.dailyCheckins && store.state.dailyCheckins[iso]) || { rating: 0, note: "" };
  const nextNote = input.value.trim().slice(0, DAY_NOTE_MAX);
  if (nextNote === (cur.note || "")) return;
  if (!store.state.dailyCheckins) store.state.dailyCheckins = {};
  store.state.dailyCheckins[iso] = { ...cur, note: nextNote, updatedAt: Date.now() };
  saveStateSilent(true);
}

export function onDayNoteInput(iso, val) {
  const input = document.getElementById("day-note-input");
  if (input) autoGrowNoteTextarea(input);
  const counter = document.getElementById("day-note-counter");
  if (counter) counter.textContent = `${val.length} / ${DAY_NOTE_MAX}`;
  if (dayNoteAutoTimer) clearTimeout(dayNoteAutoTimer);
  dayNoteAutoTimer = setTimeout(() => {
    dayNoteAutoTimer = null;
    if (!store.state.dailyCheckins) store.state.dailyCheckins = {};
    const cur = store.state.dailyCheckins[iso] || { rating: 0, note: "" };
    const nextNote = val.trim().slice(0, DAY_NOTE_MAX);
    if (nextNote === (cur.note || "")) return;
    store.state.dailyCheckins[iso] = { ...cur, note: nextNote, updatedAt: Date.now() };
    saveStateSilent(true);
  }, 500);
}

export function setDiaryFilter(key, val) {
  if (!store.diaryFilter || typeof store.diaryFilter !== "object") {
    store.diaryFilter = { month: "all", rating: "all" };
  }
  store.diaryFilter[key] = val;
  renderFn();
}

export function setHabitDate(iso) {
  if (!iso) return;
  flushUnsavedDayNote();
  const t = todayISO();
  store.habitDate = iso > t ? t : iso;
  renderFn();
}

export function shiftHabitDate(delta) {
  flushUnsavedDayNote();
  const next = offsetISO(delta, store.habitDate);
  if (next <= todayISO()) {
    store.habitDate = next;
    renderFn();
  }
}

export function toggleHabit(id, iso) {
  flushUnsavedDayNote();
  const h = store.state.habits.find(x => x.id === id);
  if (!h) return;
  if (!h.logs) h.logs = {};
  if (!h.logUpdatedAt) h.logUpdatedAt = {};
  h.logs[iso] = h.logs[iso] ? 0 : 1;
  h.logUpdatedAt[iso] = Date.now();
  delete h._demo;
  h.updatedAt = Date.now();
  saveState();
}

export function stepHabit(id, iso, dir) {
  flushUnsavedDayNote();
  const h = store.state.habits.find(x => x.id === id);
  if (!h) return;
  if (!h.logs) h.logs = {};
  if (!h.logUpdatedAt) h.logUpdatedAt = {};
  h.logs[iso] = Math.max(0, (Number(h.logs[iso]) || 0) + dir * (Number(h.step) || 1));
  h.logUpdatedAt[iso] = Date.now();
  delete h._demo;
  h.updatedAt = Date.now();
  saveState();
}

export function completeHabitCounter(id, iso) {
  flushUnsavedDayNote();
  const h = store.state.habits.find(x => x.id === id);
  if (!h) return;
  if (!h.logs) h.logs = {};
  if (!h.logUpdatedAt) h.logUpdatedAt = {};
  h.logs[iso] = isHabitDone(h, iso) ? 0 : (Number(h.target) || 1);
  h.logUpdatedAt[iso] = Date.now();
  delete h._demo;
  h.updatedAt = Date.now();
  saveState();
}

export function toggleArchiveHabit(id) {
  flushUnsavedDayNote();
  const h = store.state.habits.find(x => x.id === id);
  if (!h) return;
  const snap = captureSnapshot();
  const willArchive = !h.archived;
  h.archived = willArchive;
  delete h._demo;
  h.updatedAt = Date.now();
  saveState();
  showToast(willArchive ? `Привычка «${h.name}» перенесена в архив` : `Привычка «${h.name}» возвращена из архива`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

export function moveHabitOrder(id, dir) {
  flushUnsavedDayNote();
  const active = getActiveHabits();
  const target = active.find(h => h.id === id);
  if (!target) return;
  const hasGrouping = active.some(h => getHabitTimeOfDay(h) !== "any");
  const targetGroup = getHabitTimeOfDay(target);
  const group = hasGrouping ? active.filter(h => getHabitTimeOfDay(h) === targetGroup) : active;
  const idx = group.findIndex(h => h.id === id);
  const nextIdx = idx + (dir < 0 ? -1 : 1);
  if (idx < 0 || nextIdx < 0 || nextIdx >= group.length) return;
  const now = Date.now();
  group.forEach((h, i) => { h.order = i; });
  const tmp = group[idx].order;
  group[idx].order = group[nextIdx].order;
  group[nextIdx].order = tmp;
  delete group[idx]._demo;
  delete group[nextIdx]._demo;
  group[idx].updatedAt = now;
  group[nextIdx].updatedAt = now;
  saveState();
}

export function deleteHabit(id) {
  const h = store.state.habits.find(x => x.id === id);
  if (!h) return;
  openConfirmModal({
    title: "Удалить привычку?",
    message: `Привычка «${h.name}» и её история будут удалены. Вы сможете отменить удаление в течение нескольких секунд.`,
    confirmText: "Удалить",
    danger: true,
    onConfirm: () => {
      const snap = captureSnapshot();
      markDeleted(id);
      store.state.habits = store.state.habits.filter(x => x.id !== id);
      saveState();
      showToast(`Привычка «${h.name}» удалена`, {
        type: "info",
        undo: () => restoreUndoSnapshot(snap)
      });
    }
  });
}

export function setHabitChartDays(d) {
  flushUnsavedDayNote();
  store.habitChartDays = d;
  renderFn();
}

export function setDayRating(iso, val) {
  if (dayNoteAutoTimer) { clearTimeout(dayNoteAutoTimer); dayNoteAutoTimer = null; }
  if (!store.state.dailyCheckins) store.state.dailyCheckins = {};
  const cur = store.state.dailyCheckins[iso] || { rating: 0, note: "" };
  const noteEl = document.getElementById("day-note-input");
  const curNote = (noteEl && (!noteEl.dataset.iso || noteEl.dataset.iso === iso)) ? noteEl.value.trim().slice(0, DAY_NOTE_MAX) : (cur.note || "");
  store.state.dailyCheckins[iso] = { ...cur, note: curNote, rating: cur.rating === val ? 0 : val, updatedAt: Date.now() };
  saveState();
}

export function saveDayNote(iso) {
  if (dayNoteAutoTimer) { clearTimeout(dayNoteAutoTimer); dayNoteAutoTimer = null; }
  const input = document.getElementById("day-note-input");
  if (!input) return;
  if (!store.state.dailyCheckins) store.state.dailyCheckins = {};
  const cur = store.state.dailyCheckins[iso] || { rating: 0, note: "" };
  store.state.dailyCheckins[iso] = { ...cur, note: input.value.trim().slice(0, DAY_NOTE_MAX), updatedAt: Date.now() };
  saveState();
  showToast("Заметка за день сохранена", { type: "success", duration: 2500 });
}

export function setHeatmapMode(m) {
  store.heatmapMode = m;
  renderFn();
}

export function onHabitSchedChange() {
  const val = document.getElementById("h-sched")?.value || "days";
  const dBox = document.getElementById("h-days-box");
  const cBox = document.getElementById("h-cycle-box");
  const wBox = document.getElementById("h-weekly-box");
  if (dBox) dBox.style.display = val === "days" ? "block" : "none";
  if (cBox) cBox.style.display = val === "cycle" ? "grid" : "none";
  if (wBox) wBox.style.display = val === "weekly" ? "block" : "none";
}

export function openHabitModal(editId = null) {
  const h = editId ? store.state.habits.find(x => x.id === editId) : null;
  const dayNames = [{d:1,l:"Пн"},{d:2,l:"Вт"},{d:3,l:"Ср"},{d:4,l:"Чт"},{d:5,l:"Пт"},{d:6,l:"Сб"},{d:0,l:"Вс"}];
  const selDays = h ? (h.days || [0,1,2,3,4,5,6]) : [0,1,2,3,4,5,6];
  const isCounter = h ? h.type === "counter" : false;
  const sched = h ? (h.scheduleType || "days") : "days";
  const timeOfDay = h ? getHabitTimeOfDay(h) : "any";
  const weeklyTarget = h ? getHabitWeeklyTarget(h) : 3;

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${h ? "Редактировать привычку" : "Новая привычка"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveHabit(event, '${editId || ""}')">
      <div class="form-row">
        <div class="field"><label>Название</label><input id="h-name" required value="${esc(h?.name || "")}" placeholder="Вода, Чтение, Зарядка..." /></div>
        <div class="field"><label>Эмодзи</label><input id="h-emoji" value="${esc(h?.emoji || "⚡")}" /></div>
      </div>
      <div class="form-row">
        <div class="field">
          <label>Формат учёта</label>
          <select id="h-type" onchange="document.getElementById('h-counter-fields').style.display=this.value==='counter'?'grid':'none'">
            <option value="boolean" ${!isCounter ? "selected" : ""}>Галочка (Выполнил / Нет)</option>
            <option value="counter" ${isCounter ? "selected" : ""}>Счётчик (мл, страницы...)</option>
          </select>
        </div>
        <div class="field">
          <label>Время дня (группировка)</label>
          <select id="h-time-of-day">
            <option value="any" ${timeOfDay === "any" ? "selected" : ""}>⚡ В любое время</option>
            <option value="morning" ${timeOfDay === "morning" ? "selected" : ""}>🌅 Утро</option>
            <option value="day" ${timeOfDay === "day" ? "selected" : ""}>☀️ День</option>
            <option value="evening" ${timeOfDay === "evening" ? "selected" : ""}>🌙 Вечер</option>
          </select>
        </div>
      </div>
      <div id="h-counter-fields" class="form-row-3" style="display:${isCounter ? "grid" : "none"};">
        <div class="field"><label>Цель</label><input id="h-target" type="number" value="${h?.target ?? 2000}" /></div>
        <div class="field"><label>Шаг (+ / −)</label><input id="h-step" type="number" value="${h?.step ?? 250}" /></div>
        <div class="field"><label>Ед. изм.</label><input id="h-unit" value="${esc(h?.unit ?? "мл")}" /></div>
      </div>
      <div class="field">
        <label>График</label>
        <select id="h-sched" onchange="onHabitSchedChange()">
          <option value="days" ${sched === "days" ? "selected" : ""}>По дням недели</option>
          <option value="weekly" ${sched === "weekly" ? "selected" : ""}>N раз в неделю в любые дни</option>
          <option value="cycle" ${sched === "cycle" ? "selected" : ""}>Сменный цикл (например, 2/2)</option>
        </select>
      </div>
      <div id="h-days-box" class="field" style="display:${sched === "days" ? "block" : "none"};">
        <label>Выберите дни</label>
        <div class="day-pills" id="h-day-pills">
          ${dayNames.map(x => `<button type="button" class="day-pill ${selDays.includes(x.d) ? "selected" : ""}" data-day="${x.d}" onclick="this.classList.toggle('selected')">${x.l}</button>`).join("")}
        </div>
      </div>
      <div id="h-weekly-box" class="field" style="display:${sched === "weekly" ? "block" : "none"};">
        <label>Сколько раз в неделю (Пн–Вс, 1–7)</label>
        <input id="h-weekly-target" type="number" min="1" max="7" value="${weeklyTarget}" />
        <div class="chip-row">
          ${[1,2,3,4,5,6,7].map(n => `<button type="button" class="cat-chip" onclick="document.getElementById('h-weekly-target').value='${n}'">${n}×</button>`).join("")}
        </div>
      </div>
      <div id="h-cycle-box" class="form-row-3" style="display:${sched === "cycle" ? "grid" : "none"};">
        <div class="field"><label>Активных дней</label><input id="h-on" type="number" min="1" value="${h?.cycleOn ?? 2}" /></div>
        <div class="field"><label>Выходных дней</label><input id="h-off" type="number" min="1" value="${h?.cycleOff ?? 2}" /></div>
        <div class="field"><label>Дата старта цикла</label><input id="h-start" type="date" value="${h?.cycleStart || todayISO()}" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">${h ? "Сохранить изменения" : "Создать привычку"}</button>
    </form>
  `);
}

export function saveHabit(e, editId = "") {
  e.preventDefault();
  const days = [...document.querySelectorAll("#h-day-pills .day-pill.selected")].map(b => Number(b.dataset.day));
  const existing = editId ? store.state.habits.find(x => x.id === editId) : null;
  const maxOrder = (store.state.habits || []).reduce((mx, h) => Math.max(mx, Number.isFinite(Number(h?.order)) ? Number(h.order) : -1), -1);
  const wTargetRaw = Number(document.getElementById("h-weekly-target")?.value) || 3;
  const timeVal = document.getElementById("h-time-of-day")?.value || "any";
  const obj = {
    id: editId || uid(),
    name: document.getElementById("h-name").value.trim(),
    emoji: document.getElementById("h-emoji").value.trim() || "⚡",
    type: document.getElementById("h-type").value,
    target: Number(document.getElementById("h-target").value) || 1,
    step: Number(document.getElementById("h-step").value) || 1,
    unit: document.getElementById("h-unit").value.trim(),
    scheduleType: document.getElementById("h-sched").value,
    days: days.length ? days : [0,1,2,3,4,5,6],
    weeklyTarget: Math.min(7, Math.max(1, Math.round(wTargetRaw))),
    cycleOn: Number(document.getElementById("h-on").value) || 2,
    cycleOff: Number(document.getElementById("h-off").value) || 2,
    cycleStart: document.getElementById("h-start").value || todayISO(),
    timeOfDay: (timeVal === "morning" || timeVal === "day" || timeVal === "evening") ? timeVal : "any",
    archived: Boolean(existing?.archived),
    order: existing && Number.isFinite(Number(existing.order)) ? Number(existing.order) : maxOrder + 1,
    logs: existing ? (existing.logs || {}) : {},
    logUpdatedAt: existing ? (existing.logUpdatedAt || {}) : {},
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  if (editId) store.state.habits = store.state.habits.map(x => x.id === editId ? obj : x);
  else store.state.habits.push(obj);
  closeModal();
  saveState();
}

export function openHabitDetailModal(id, month = todayISO().slice(0, 7)) {
  const h = (store.state.habits || []).find(x => x.id === id);
  if (!h) return;
  const safeM = /^\d{4}-\d{2}$/.test(month || "") ? month : todayISO().slice(0, 7);
  const [yr, mo] = safeM.split("-").map(Number);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const firstDow = (new Date(yr, mo - 1, 1).getDay() + 6) % 7; // Mon=0..Sun=6
  const prevM = mo === 1 ? `${yr - 1}-12` : `${yr}-${String(mo - 1).padStart(2, "0")}`;
  const nextM = mo === 12 ? `${yr + 1}-01` : `${yr}-${String(mo + 1).padStart(2, "0")}`;
  const t = todayISO();
  const streak = getHabitStreak(h);
  const best = getHabitBestStreak(h);
  const r30 = getHabit30dRate(h);
  const r90 = getHabit90dRate(h);
  const isWeekly = h.scheduleType === "weekly";
  const streakUnit = isWeekly ? " нед." : " дн.";
  const wp = isWeekly ? getHabitWeekProgress(h, t) : null;

  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(`<div class="habit-cal-cell empty"></div>`);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${safeM}-${String(d).padStart(2, "0")}`;
    const done = isHabitDone(h, iso);
    const sched = isHabitScheduled(h, iso);
    const isFuture = iso > t;
    const cls = ["habit-cal-cell"];
    if (iso === t) cls.push("today");
    if (isFuture) cls.push("future");
    else if (done) cls.push("done");
    else if (sched && !isWeekly) cls.push("missed");
    const tip = `${iso}: ${done ? "Выполнено" : isFuture ? "Будущий день" : isWeekly ? "Отдых/свободный день" : sched ? "Пропущено" : "Выходной"}`;
    const clickAttr = isFuture ? "" : `onclick="closeModal();setHabitDate('${iso}')"`;
    cells.push(`<button type="button" class="${cls.join(" ")}" title="${esc(tip)}" ${clickAttr}>${d}</button>`);
  }

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${esc(h.emoji || "⚡")} ${esc(h.name)}${h.archived ? ` <span class="badge badge-amber">Архив</span>` : ""}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <div class="habit-detail-kpis">
      <div class="backup-stats" style="margin:0;padding:10px;">
        <div class="kpi-label">Серия</div>
        <div style="font-size:18px;font-weight:700;">🔥 ${streak}${streakUnit}</div>
      </div>
      <div class="backup-stats" style="margin:0;padding:10px;">
        <div class="kpi-label">Лучшая</div>
        <div style="font-size:18px;font-weight:700;">🏆 ${best}${streakUnit}</div>
      </div>
      <div class="backup-stats" style="margin:0;padding:10px;">
        <div class="kpi-label">За 30 дн.</div>
        <div style="font-size:18px;font-weight:700;">${r30.pct}%</div>
        <div class="text-muted" style="font-size:11px;">${r30.done} / ${r30.scheduled}</div>
      </div>
      <div class="backup-stats" style="margin:0;padding:10px;">
        <div class="kpi-label">За 90 дн.</div>
        <div style="font-size:18px;font-weight:700;">${r90.pct}%</div>
        <div class="text-muted" style="font-size:11px;">${r90.done} / ${r90.scheduled}</div>
      </div>
    </div>
    ${wp ? `<div class="text-muted" style="font-size:12.5px;margin:10px 0;">Текущая неделя: <b>${wp.done} / ${wp.target}</b> ${wp.met ? "✓ цель недели выполнена" : ""}</div>` : ""}
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0 8px;">
      <button type="button" class="btn btn-xs" onclick="openHabitDetailModal('${h.id}','${prevM}')">← ${prevM}</button>
      <b style="font-size:13.5px;">${safeM}</b>
      <button type="button" class="btn btn-xs" onclick="openHabitDetailModal('${h.id}','${nextM}')" ${safeM >= t.slice(0, 7) ? "disabled" : ""}>${nextM} →</button>
    </div>
    <div class="habit-cal-head">
      <span>Пн</span><span>Вт</span><span>Ср</span><span>Чт</span><span>Пт</span><span>Сб</span><span>Вс</span>
    </div>
    <div class="habit-cal-grid">${cells.join("")}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
      <button type="button" class="btn btn-primary" style="flex:1;" onclick="openHabitModal('${h.id}')">✎ Редактировать</button>
      <button type="button" class="btn" onclick="closeModal();toggleArchiveHabit('${h.id}')">${h.archived ? "↩ Вернуть" : "📦 В архив"}</button>
    </div>
  `);
}

// --- Tasks ---
export function addTask() {
  const input = document.getElementById("new-task-input");
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  const preset = document.getElementById("new-task-due-preset")?.value || "";
  const t = todayISO();
  const dueDate = preset === "today" ? t : preset === "tomorrow" ? offsetISO(1, t) : "";
  if (!Array.isArray(store.state.tasks)) store.state.tasks = [];
  store.state.tasks.push({ id: uid(), text, done: false, priority: false, date: t, dueDate, updatedAt: Date.now() });
  saveState();
  requestAnimationFrame(() => document.getElementById("new-task-input")?.focus());
}

export function rescheduleOverdueTasks() {
  const t = todayISO();
  const overdue = (store.state.tasks || []).filter(tk => !tk.done && tk.dueDate && tk.dueDate < t);
  if (!overdue.length) return;
  const snap = captureSnapshot();
  const now = Date.now();
  overdue.forEach(tk => {
    tk.dueDate = t;
    delete tk._demo;
    tk.updatedAt = now;
  });
  saveState();
  showToast(`Перенесено на сегодня задач: ${overdue.length}`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap)
  });
}

export function toggleTask(id) {
  const tk = (store.state.tasks || []).find(t => t.id === id);
  if (!tk) return;
  tk.done = !tk.done;
  delete tk._demo;
  tk.updatedAt = Date.now();
  saveState();
}

export function toggleTaskPriority(id) {
  const tk = (store.state.tasks || []).find(t => t.id === id);
  if (!tk) return;
  tk.priority = !tk.priority;
  delete tk._demo;
  tk.updatedAt = Date.now();
  saveState();
}

export function openTaskEditModal(id) {
  const tk = (store.state.tasks || []).find(t => t.id === id);
  if (!tk) return;
  const t = todayISO();
  const tomorrow = offsetISO(1, t);
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Редактировать задачу</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveTaskEdit(event, '${tk.id}')">
      <div class="field">
        <label>Текст задачи</label>
        <input id="tk-text" required value="${esc(tk.text || "")}" />
      </div>
      <div class="field">
        <label>Срок (необязательно)</label>
        <input id="tk-due" type="date" value="${esc(tk.dueDate || "")}" />
        <div class="chip-row">
          <button type="button" class="cat-chip" onclick="document.getElementById('tk-due').value='${t}'">Сегодня</button>
          <button type="button" class="cat-chip" onclick="document.getElementById('tk-due').value='${tomorrow}'">Завтра</button>
          <button type="button" class="cat-chip" onclick="document.getElementById('tk-due').value=''">Убрать срок</button>
        </div>
      </div>
      <div class="field">
        <label style="display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
          <input id="tk-prio" type="checkbox" style="width:auto;" ${tk.priority ? "checked" : ""} />
          <span>⭐ Приоритетная задача (отображать выше)</span>
        </label>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить</button>
    </form>
  `);
}

export function saveTaskEdit(e, id) {
  e.preventDefault();
  const tk = (store.state.tasks || []).find(t => t.id === id);
  if (!tk) return;
  const text = (document.getElementById("tk-text")?.value || "").trim();
  if (!text) return showToast("Введите текст задачи.", { type: "error" });
  tk.text = text;
  tk.dueDate = (document.getElementById("tk-due")?.value || "").trim();
  tk.priority = Boolean(document.getElementById("tk-prio")?.checked);
  delete tk._demo;
  tk.updatedAt = Date.now();
  closeModal();
  saveState();
}

export function deleteTask(id) {
  const tk = (store.state.tasks || []).find(t => t.id === id);
  if (!tk) return;
  const snap = captureSnapshot();
  markDeleted(id);
  store.state.tasks = (store.state.tasks || []).filter(t => t.id !== id);
  saveState();
  showToast(`Задача «${tk.text}» удалена`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

export function clearDoneTasks() {
  const doneTasks = (store.state.tasks || []).filter(t => t.done);
  if (!doneTasks.length) return;
  const snap = captureSnapshot();
  doneTasks.forEach(t => markDeleted(t.id));
  store.state.tasks = (store.state.tasks || []).filter(t => !t.done);
  saveState();
  showToast(`Удалено выполненных задач: ${doneTasks.length}`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}
