// =========================================================================
// ДЕЙСТВИЯ: ПРИВЫЧКИ, ИТОГ ДНЯ И ЗАДАЧИ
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
import { isHabitDone } from "../selectors.js";

let renderFn = () => {};
export function registerHabitsRender(fn) {
  if (typeof fn === "function") renderFn = fn;
}

let dayNoteAutoTimer = null;

export function flushUnsavedDayNote() {
  if (dayNoteAutoTimer) {
    clearTimeout(dayNoteAutoTimer);
    dayNoteAutoTimer = null;
  }
  const input = document.getElementById("day-note-input");
  if (!input) return;
  const iso = input.dataset.iso || store.habitDate;
  const cur = (store.state.dailyCheckins && store.state.dailyCheckins[iso]) || { rating: 0, note: "" };
  const nextNote = input.value.trim().slice(0, 100);
  if (nextNote === (cur.note || "")) return;
  if (!store.state.dailyCheckins) store.state.dailyCheckins = {};
  store.state.dailyCheckins[iso] = { ...cur, note: nextNote, updatedAt: Date.now() };
  saveStateSilent(true);
}

export function onDayNoteInput(iso, val) {
  const counter = document.getElementById("day-note-counter");
  if (counter) counter.textContent = val.length + " / 100";
  if (dayNoteAutoTimer) clearTimeout(dayNoteAutoTimer);
  dayNoteAutoTimer = setTimeout(() => {
    dayNoteAutoTimer = null;
    if (!store.state.dailyCheckins) store.state.dailyCheckins = {};
    const cur = store.state.dailyCheckins[iso] || { rating: 0, note: "" };
    const nextNote = val.trim().slice(0, 100);
    if (nextNote === (cur.note || "")) return;
    store.state.dailyCheckins[iso] = { ...cur, note: nextNote, updatedAt: Date.now() };
    saveStateSilent(true);
  }, 500);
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
  const curNote = (noteEl && (!noteEl.dataset.iso || noteEl.dataset.iso === iso)) ? noteEl.value.trim().slice(0, 100) : (cur.note || "");
  store.state.dailyCheckins[iso] = { ...cur, note: curNote, rating: cur.rating === val ? 0 : val, updatedAt: Date.now() };
  saveState();
}

export function saveDayNote(iso) {
  if (dayNoteAutoTimer) { clearTimeout(dayNoteAutoTimer); dayNoteAutoTimer = null; }
  const input = document.getElementById("day-note-input");
  if (!input) return;
  if (!store.state.dailyCheckins) store.state.dailyCheckins = {};
  const cur = store.state.dailyCheckins[iso] || { rating: 0, note: "" };
  store.state.dailyCheckins[iso] = { ...cur, note: input.value.trim().slice(0, 100), updatedAt: Date.now() };
  saveState();
  showToast("Заметка за день сохранена", { type: "success", duration: 2500 });
}

export function setHeatmapMode(m) {
  store.heatmapMode = m;
  renderFn();
}

export function openHabitModal(editId = null) {
  const h = editId ? store.state.habits.find(x => x.id === editId) : null;
  const dayNames = [{d:1,l:"Пн"},{d:2,l:"Вт"},{d:3,l:"Ср"},{d:4,l:"Чт"},{d:5,l:"Пт"},{d:6,l:"Сб"},{d:0,l:"Вс"}];
  const selDays = h ? (h.days || [0,1,2,3,4,5,6]) : [0,1,2,3,4,5,6];
  const isCounter = h ? h.type === "counter" : false;
  const isCycle = h ? h.scheduleType === "cycle" : false;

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
      <div class="field">
        <label>Формат учёта</label>
        <select id="h-type" onchange="document.getElementById('h-counter-fields').style.display=this.value==='counter'?'grid':'none'">
          <option value="boolean" ${!isCounter ? "selected" : ""}>Галочка (Выполнил / Нет)</option>
          <option value="counter" ${isCounter ? "selected" : ""}>Счётчик (например, мл воды, страницы)</option>
        </select>
      </div>
      <div id="h-counter-fields" class="form-row-3" style="display:${isCounter ? "grid" : "none"};">
        <div class="field"><label>Цель</label><input id="h-target" type="number" value="${h?.target ?? 2000}" /></div>
        <div class="field"><label>Шаг (+ / −)</label><input id="h-step" type="number" value="${h?.step ?? 250}" /></div>
        <div class="field"><label>Ед. изм.</label><input id="h-unit" value="${esc(h?.unit ?? "мл")}" /></div>
      </div>
      <div class="field">
        <label>График</label>
        <select id="h-sched" onchange="document.getElementById('h-days-box').style.display=this.value==='days'?'block':'none';document.getElementById('h-cycle-box').style.display=this.value==='cycle'?'grid':'none'">
          <option value="days" ${!isCycle ? "selected" : ""}>По дням недели</option>
          <option value="cycle" ${isCycle ? "selected" : ""}>Сменный цикл (например, 2/2)</option>
        </select>
      </div>
      <div id="h-days-box" class="field" style="display:${isCycle ? "none" : "block"};">
        <label>Выберите дни</label>
        <div class="day-pills" id="h-day-pills">
          ${dayNames.map(x => `<button type="button" class="day-pill ${selDays.includes(x.d) ? "selected" : ""}" data-day="${x.d}" onclick="this.classList.toggle('selected')">${x.l}</button>`).join("")}
        </div>
      </div>
      <div id="h-cycle-box" class="form-row-3" style="display:${isCycle ? "grid" : "none"};">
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
    cycleOn: Number(document.getElementById("h-on").value) || 2,
    cycleOff: Number(document.getElementById("h-off").value) || 2,
    cycleStart: document.getElementById("h-start").value || todayISO(),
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
