// =========================================================================
// ДЕЙСТВИЯ: ТРЕНИРОВКИ, ШАБЛОНЫ, ТАЙМЕР ОТДЫХА, ЗАМЕРЫ И ЦЕЛЬ ВЕСА
// =========================================================================
import { esc, todayISO, uid, normalizeExerciseName, exerciseNameKey } from "../utils.js";
import {
  store,
  markDeleted,
  saveState,
  captureSnapshot,
  restoreUndoSnapshot
} from "../state.js";
import {
  openModal,
  closeModal,
  openConfirmModal,
  showToast
} from "../ui.js";
import { getAllExerciseCatalog, getWeeklyWorkoutTarget } from "../selectors.js";

let renderFn = () => {};
export function registerWorkoutsRender(fn) {
  if (typeof fn === "function") renderFn = fn;
}

export function setSelectedExercise(n) {
  store.selectedExercise = exerciseNameKey(n);
  store.exerciseMetric = "auto";
  renderFn();
}

export function setExerciseMetric(mode) {
  store.exerciseMetric = mode === "tonnage" || mode === "maxWeight" || mode === "volume" ? mode : "auto";
  renderFn();
}

export function setBodyChartMetric(mode) {
  store.bodyChartMetric = mode === "fat" || mode === "muscle" ? mode : "weight";
  renderFn();
}

// --- Rest Timer ---
let sharedAudioCtx = null;
let restTimerInterval = null;
let restTimerSec = 90;
let restTimerPreset = 90;
let restTimerRunning = false;
let restTimerEndAt = 0;

export function isRestTimerRunning() {
  return restTimerRunning;
}

export function stopRestTimerInternal() {
  if (restTimerInterval) {
    clearInterval(restTimerInterval);
    restTimerInterval = null;
  }
  restTimerRunning = false;
}

function playTimerBeep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    const ctx = sharedAudioCtx;
    [0, 0.22].forEach(delay => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.18, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.19);
    });
  } catch (e) {}
}

function updateRestTimerUI() {
  const disp = document.getElementById("rest-time-disp");
  const btn = document.getElementById("rest-toggle-btn");
  const bar = document.getElementById("rest-timer-bar");
  if (!disp) return;
  const m = Math.floor(restTimerSec / 60);
  const s = restTimerSec % 60;
  disp.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  if (btn) btn.textContent = restTimerRunning ? "⏸ Пауза" : "▶ Старт";
  if (bar) bar.classList.toggle("done", restTimerSec === 0);
}

export function syncRestTimerTick() {
  if (!restTimerRunning) return;
  restTimerSec = Math.max(0, Math.ceil((restTimerEndAt - Date.now()) / 1000));
  if (restTimerSec === 0) {
    stopRestTimerInternal();
    restTimerEndAt = 0;
    playTimerBeep();
    if (navigator.vibrate) {
      try { navigator.vibrate([180, 90, 180]); } catch (e) {}
    }
  }
  updateRestTimerUI();
}

export function setRestPreset(sec) {
  stopRestTimerInternal();
  restTimerPreset = sec;
  restTimerSec = sec;
  restTimerEndAt = 0;
  updateRestTimerUI();
  toggleRestTimer();
}

export function toggleRestTimer() {
  if (restTimerRunning) {
    syncRestTimerTick();
    stopRestTimerInternal();
    restTimerEndAt = 0;
    updateRestTimerUI();
    return;
  }
  if (restTimerSec <= 0) restTimerSec = restTimerPreset;
  restTimerEndAt = Date.now() + restTimerSec * 1000;
  restTimerRunning = true;
  updateRestTimerUI();
  restTimerInterval = setInterval(syncRestTimerTick, 250);
}

export function resetRestTimer() {
  stopRestTimerInternal();
  restTimerSec = restTimerPreset;
  restTimerEndAt = 0;
  updateRestTimerUI();
}

export function adjustRestTimer(deltaSec) {
  const nextSec = Math.min(1800, Math.max(5, restTimerSec + (Number(deltaSec) || 0)));
  restTimerSec = nextSec;
  if (restTimerRunning) {
    restTimerEndAt = Date.now() + nextSec * 1000;
  }
  updateRestTimerUI();
}

function buildSetChipsHTML(setsCount, doneSetIndices) {
  const n = Math.min(20, Math.max(1, Number(setsCount) || 1));
  const doneSet = doneSetIndices instanceof Set ? doneSetIndices : new Set();
  const chips = [];
  for (let i = 1; i <= n; i++) {
    const done = doneSet.has(i);
    chips.push(`<button type="button" class="set-chip ${done ? "done" : ""}" data-set="${i}" onclick="toggleExSetChip(this)">${done ? "✓ " : ""}${i}</button>`);
  }
  return chips.join("");
}

export function syncExSetChips(setsInputEl) {
  const row = setsInputEl && setsInputEl.closest(".ex-row");
  const wrap = row && row.querySelector(".ex-sets-chips");
  if (!wrap) return;
  const doneSet = new Set();
  wrap.querySelectorAll(".set-chip.done").forEach(btn => {
    const idx = Number(btn.dataset.set);
    if (idx > 0) doneSet.add(idx);
  });
  wrap.innerHTML = buildSetChipsHTML(Number(setsInputEl.value) || 1, doneSet);
}

export function toggleExSetChip(btnEl) {
  if (!btnEl) return;
  const num = Number(btnEl.dataset.set) || 1;
  const nowDone = btnEl.classList.toggle("done");
  btnEl.textContent = nowDone ? `✓ ${num}` : String(num);
  const form = btnEl.closest("form");
  if (form) form.dispatchEvent(new Event("input", { bubbles: true }));
  if (nowDone) {
    stopRestTimerInternal();
    restTimerSec = restTimerPreset;
    restTimerEndAt = 0;
    toggleRestTimer();
  }
}

function buildExerciseDatalistHTML() {
  const items = getAllExerciseCatalog();
  return `<datalist id="ex-name-datalist">${items.map(c => `<option value="${esc(c.name)}"></option>`).join("")}</datalist>`;
}

export function startExerciseTimer(btnEl) {
  const row = btnEl.closest(".ex-row");
  const sec = Math.max(5, Number(row?.querySelector(".ex-reps")?.value) || 60);
  setRestPreset(sec);
  const bar = document.getElementById("rest-timer-bar");
  if (bar) bar.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

export function toggleExUnitUI(selEl) {
  const row = selEl.closest(".ex-row");
  const isSec = selEl.value === "sec";
  const repsInput = row.querySelector(".ex-reps");
  const repsLabel = row.querySelector(".ex-reps-label");
  const timerBtn = row.querySelector(".ex-sec-btn");
  if (repsInput) repsInput.placeholder = isSec ? "Секунды" : "Повторы";
  if (repsLabel) repsLabel.textContent = isSec ? "Секунды" : "Повторы";
  if (timerBtn) timerBtn.style.display = isSec ? "inline-flex" : "none";
}

function getLastExerciseResult(exName) {
  const norm = exerciseNameKey(exName);
  if (!norm) return null;
  const sorted = [...store.state.workouts].sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt || 0) - (a.updatedAt || 0));
  for (const w of sorted) {
    const found = (w.exercises || []).find(e => exerciseNameKey(e.name) === norm);
    if (found) return { date: w.date, sets: found.sets, reps: found.reps, unit: found.unit || "reps", load: found.load || "" };
  }
  return null;
}

export function updateExPrevHint(inputEl) {
  const row = inputEl.closest(".ex-row");
  const hint = row && row.querySelector(".ex-prev-hint");
  if (!hint) return;
  const prev = getLastExerciseResult(inputEl.value);
  if (prev) {
    hint.innerHTML = `<span>↩ Прошлый раз (${prev.date}): <b>${prev.sets}×${prev.reps}${prev.unit === "sec" ? "с" : ""}</b>${prev.load ? ` • ${esc(prev.load)}` : ""}</span>`;
    hint.style.display = "flex";
  } else {
    hint.innerHTML = "";
    hint.style.display = "none";
  }
}

export function addExRow(ex = null, containerId = "w-ex-list") {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  const isLogModal = containerId === "w-ex-list";
  const unit = ex?.unit || "reps";
  const isSec = unit === "sec";
  const setsVal = ex?.sets ?? 3;
  const doneSetIndices = new Set();
  if (isLogModal && Array.isArray(ex?.setDetails)) {
    ex.setDetails.forEach((sd, idx) => {
      if (sd && sd.done) doneSetIndices.add(Number(sd.set) || (idx + 1));
    });
  }
  const div = document.createElement("div");
  div.className = "ex-row";
  div.style.cssText = "background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;";
  div.innerHTML = `
    <div style="display:flex;gap:6px;margin-bottom:8px;">
      <input class="ex-name" list="ex-name-datalist" required value="${esc(ex?.name || "")}" placeholder="Упражнение (Отжимания, Планка...)" ${isLogModal ? 'oninput="updateExPrevHint(this)"' : ""} />
      ${isLogModal ? `<button type="button" class="btn btn-xs btn-primary ex-sec-btn" style="display:${isSec ? "inline-flex" : "none"};" onclick="startExerciseTimer(this)" title="Запустить таймер на указанные секунды">⏱ Старт</button>` : ""}
      <button type="button" class="btn btn-xs btn-danger" onclick="this.closest('.ex-row').remove()" aria-label="Удалить упражнение">✕</button>
    </div>
    <div class="ex-fields-grid">
      <div>
        <label>Подходы</label>
        <input class="ex-sets" type="number" min="1" max="20" value="${setsVal}" placeholder="3" title="Подходы" ${isLogModal ? 'oninput="syncExSetChips(this)"' : ""} />
      </div>
      <div>
        <label class="ex-reps-label">${isSec ? "Секунды" : "Повторы"}</label>
        <input class="ex-reps" type="number" min="1" value="${ex?.reps ?? (isSec ? 60 : 15)}" placeholder="${isSec ? "Секунды" : "Повторы"}" title="Повторы или секунды" />
      </div>
      <div>
        <label>Ед. изм.</label>
        <select class="ex-unit" onchange="toggleExUnitUI(this)">
          <option value="reps" ${!isSec ? "selected" : ""}>повт.</option>
          <option value="sec" ${isSec ? "selected" : ""}>сек.</option>
        </select>
      </div>
      <div>
        <label>Нагрузка</label>
        <input class="ex-load" value="${esc(ex?.load || "")}" placeholder="60 кг / резинка" />
      </div>
    </div>
    ${isLogModal ? `
      <div class="ex-sets-tracker">
        <span class="ex-sets-label">Подходы:</span>
        <div class="ex-sets-chips">${buildSetChipsHTML(setsVal, doneSetIndices)}</div>
      </div>
      <div class="ex-prev-hint" style="display:none;"></div>
    ` : ""}
  `;
  wrap.appendChild(div);
  if (isLogModal && ex && ex.name) {
    updateExPrevHint(div.querySelector(".ex-name"));
  }
}

// --- Workouts (create + edit + duplicate + save template + delete with Undo) ---
export function openWorkoutModal(templateId = null, preserveDate = null, editId = null, copyFromId = null) {
  stopRestTimerInternal();
  restTimerPreset = 90;
  restTimerSec = 90;
  restTimerEndAt = 0;
  const editW = editId ? store.state.workouts.find(w => w.id === editId) : null;
  const copyW = !editW && copyFromId ? store.state.workouts.find(w => w.id === copyFromId) : null;
  const tpl = !editW && !copyW && templateId ? (store.state.workoutTemplates || []).find(t => t.id === templateId) : null;
  const dateVal = editW ? editW.date : (preserveDate || todayISO());
  const titleVal = editW ? editW.title : (copyW ? copyW.title : (tpl?.title || "Тренировка"));
  const noteVal = editW ? (editW.note || "") : (copyW ? (copyW.note || "") : "");
  const initialExercises = editW
    ? (editW.exercises || [])
    : (copyW ? (copyW.exercises || []).map(ex => ({ ...ex, setDetails: undefined })) : (tpl ? (tpl.exercises || []).map(ex => ({ ...ex, setDetails: undefined })) : []));

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${editW ? "Редактировать тренировку" : copyW ? "Повтор тренировки" : tpl ? "Тренировка по шаблону" : "Записать тренировку"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <div class="rest-timer-bar" id="rest-timer-bar">
      <div style="display:flex;align-items:center;gap:10px;">
        <span style="font-size:12px;color:var(--text-muted);">⏱ Отдых</span>
        <span class="rest-time-disp" id="rest-time-disp">01:30</span>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn btn-xs" onclick="adjustRestTimer(-15)" title="Уменьшить на 15 сек.">−15с</button>
        <button type="button" class="btn btn-xs" onclick="adjustRestTimer(15)" title="Увеличить на 15 сек.">+15с</button>
        <button type="button" class="btn btn-xs" onclick="setRestPreset(60)">60с</button>
        <button type="button" class="btn btn-xs" onclick="setRestPreset(90)">90с</button>
        <button type="button" class="btn btn-xs" onclick="setRestPreset(120)">120с</button>
        <button type="button" class="btn btn-xs btn-primary" id="rest-toggle-btn" onclick="toggleRestTimer()">▶ Старт</button>
        <button type="button" class="btn btn-xs" onclick="resetRestTimer()" title="Сброс">↺</button>
      </div>
    </div>
    <form onsubmit="saveWorkout(event, '${editId || ""}')">
      ${buildExerciseDatalistHTML()}
      ${!editW && (store.state.workoutTemplates || []).length ? `
        <div class="field">
          <label>Шаблон тренировки (необязательно)</label>
          <select onchange="openWorkoutModal(this.value || null, document.getElementById('w-date')?.value)">
            <option value="" ${!tpl ? "selected" : ""}>— Без шаблона —</option>
            ${store.state.workoutTemplates.map(t => `<option value="${t.id}" ${tpl && tpl.id === t.id ? "selected" : ""}>${esc(t.title)}</option>`).join("")}
          </select>
        </div>
      ` : ""}
      <div class="form-row">
        <div class="field"><label>Название</label><input id="w-title" required value="${esc(titleVal)}" /></div>
        <div class="field"><label>Дата</label><input id="w-date" type="date" value="${dateVal}" required /></div>
      </div>
      <div class="field"><label>Заметка (необязательно)</label><input id="w-note" value="${esc(noteVal)}" placeholder="Самочувствие, темп, комментарии..." /></div>
      <div id="w-ex-list" class="stack" style="gap:8px;margin-bottom:10px;"></div>
      <button type="button" class="btn btn-sm" style="margin-bottom:12px;" onclick="addExRow()">+ Добавить упражнение</button>
      <button class="btn btn-primary" style="width:100%;">${editW ? "Сохранить изменения" : "Сохранить тренировку"}</button>
    </form>
  `);
  if (initialExercises.length) {
    initialExercises.forEach(ex => addExRow(ex));
  } else {
    addExRow();
  }
}

export function saveWorkout(e, editId = "") {
  e.preventDefault();
  const exercises = [...document.querySelectorAll("#w-ex-list .ex-row")].map(r => {
    const chips = [...r.querySelectorAll(".ex-sets-chips .set-chip")];
    const hasDone = chips.some(c => c.classList.contains("done"));
    const item = {
      name: normalizeExerciseName(r.querySelector(".ex-name").value),
      sets: Number(r.querySelector(".ex-sets").value) || 1,
      reps: Number(r.querySelector(".ex-reps").value) || 1,
      unit: r.querySelector(".ex-unit")?.value || "reps",
      load: r.querySelector(".ex-load").value.trim()
    };
    if (hasDone) {
      item.setDetails = chips.map((c, idx) => ({
        set: Number(c.dataset.set) || (idx + 1),
        done: c.classList.contains("done")
      }));
    }
    return item;
  }).filter(x => x.name);
  if (!exercises.length) {
    showToast("Добавьте хотя бы одно упражнение.", { type: "error" });
    return;
  }
  const obj = {
    id: editId || uid(),
    title: document.getElementById("w-title").value.trim(),
    date: document.getElementById("w-date").value,
    note: (document.getElementById("w-note")?.value || "").trim(),
    exercises,
    updatedAt: Date.now()
  };
  if (editId) store.state.workouts = store.state.workouts.map(w => w.id === editId ? obj : w);
  else store.state.workouts.push(obj);
  store.selectedExercise = exerciseNameKey(exercises[0].name);
  store.exerciseMetric = "auto";
  closeModal();
  saveState();
}

export function duplicateWorkout(id) {
  openWorkoutModal(null, todayISO(), null, id);
}

export function saveWorkoutAsTemplate(id) {
  const w = store.state.workouts.find(x => x.id === id);
  if (!w) return;
  if (!Array.isArray(store.state.workoutTemplates)) store.state.workoutTemplates = [];
  const snap = captureSnapshot();
  const tplId = uid();
  store.state.workoutTemplates.push({
    id: tplId,
    title: w.title || "Шаблон тренировки",
    exercises: (w.exercises || []).map(ex => ({
      name: ex.name,
      sets: Number(ex.sets) || 1,
      reps: Number(ex.reps) || 1,
      unit: ex.unit || "reps",
      load: ex.load || ""
    })),
    updatedAt: Date.now()
  });
  saveState();
  showToast(`Сохранён шаблон «${w.title}»`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap, [tplId])
  });
}

export function deleteWorkout(id) {
  const w = store.state.workouts.find(x => x.id === id);
  if (!w) return;
  const snap = captureSnapshot();
  markDeleted(id);
  store.state.workouts = store.state.workouts.filter(x => x.id !== id);
  saveState();
  showToast(`Тренировка «${w.title}» удалена`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

// --- Templates ---
export function openTemplateModal(editId = null) {
  const tpl = editId ? (store.state.workoutTemplates || []).find(t => t.id === editId) : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${tpl ? "Редактировать шаблон" : "Новый шаблон тренировки"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveTemplate(event, '${editId || ""}')">
      ${buildExerciseDatalistHTML()}
      <div class="field"><label>Название шаблона</label><input id="tpl-title" required value="${esc(tpl?.title || "")}" placeholder="Например: День А — Верх тела" /></div>
      <div id="tpl-ex-list" class="stack" style="gap:8px;margin-bottom:10px;"></div>
      <button type="button" class="btn btn-sm" style="margin-bottom:12px;" onclick="addExRow(null, 'tpl-ex-list')">+ Добавить упражнение</button>
      <button class="btn btn-primary" style="width:100%;">Сохранить шаблон</button>
    </form>
  `);
  if (tpl && tpl.exercises.length) tpl.exercises.forEach(ex => addExRow(ex, "tpl-ex-list"));
  else addExRow(null, "tpl-ex-list");
}

export function saveTemplate(e, editId = "") {
  e.preventDefault();
  if (!Array.isArray(store.state.workoutTemplates)) store.state.workoutTemplates = [];
  const exercises = [...document.querySelectorAll("#tpl-ex-list .ex-row")].map(r => ({
    name: normalizeExerciseName(r.querySelector(".ex-name").value),
    sets: Number(r.querySelector(".ex-sets").value) || 1,
    reps: Number(r.querySelector(".ex-reps").value) || 1,
    unit: r.querySelector(".ex-unit")?.value || "reps",
    load: r.querySelector(".ex-load").value.trim()
  })).filter(x => x.name);
  if (!exercises.length) {
    showToast("Добавьте хотя бы одно упражнение.", { type: "error" });
    return;
  }
  const obj = { id: editId || uid(), title: document.getElementById("tpl-title").value.trim(), exercises, updatedAt: Date.now() };
  if (editId) store.state.workoutTemplates = store.state.workoutTemplates.map(t => t.id === editId ? obj : t);
  else store.state.workoutTemplates.push(obj);
  closeModal();
  saveState();
}

export function deleteTemplate(id) {
  const tpl = (store.state.workoutTemplates || []).find(t => t.id === id);
  if (!tpl) return;
  openConfirmModal({
    title: "Удалить шаблон?",
    message: `Шаблон «${tpl.title}» будет удалён. Вы сможете отменить удаление в течение нескольких секунд.`,
    confirmText: "Удалить",
    danger: true,
    onConfirm: () => {
      const snap = captureSnapshot();
      markDeleted(id);
      store.state.workoutTemplates = (store.state.workoutTemplates || []).filter(t => t.id !== id);
      saveState();
      showToast(`Шаблон «${tpl.title}» удалён`, {
        type: "info",
        undo: () => restoreUndoSnapshot(snap)
      });
    }
  });
}

// --- Body Metrics (create + edit + delete with Undo) ---
export function openBodyModal(editId = null) {
  const m = editId ? store.state.bodyMetrics.find(x => x.id === editId) : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${m ? "Редактировать замер тела" : "Замер веса и состава тела"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveBodyMetric(event, '${editId || ""}')">
      <div class="form-row">
        <div class="field"><label>Дата</label><input id="bm-date" type="date" value="${m?.date || todayISO()}" required /></div>
        <div class="field"><label>Вес (кг)</label><input id="bm-weight" type="number" step="0.1" required value="${m?.weight ?? ""}" placeholder="80.0" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>% жира (необяз.)</label><input id="bm-fat" type="number" step="0.1" value="${m?.fat ?? ""}" placeholder="16.0" /></div>
        <div class="field"><label>% мышц (необяз.)</label><input id="bm-muscle" type="number" step="0.1" value="${m?.muscle ?? ""}" placeholder="42.0" /></div>
      </div>
      <div class="form-row-3">
        <div class="field"><label>Талия (см)</label><input id="bm-waist" type="number" step="0.1" min="20" max="250" value="${m?.waist ?? ""}" placeholder="82" /></div>
        <div class="field"><label>Грудь (см)</label><input id="bm-chest" type="number" step="0.1" min="30" max="250" value="${m?.chest ?? ""}" placeholder="100" /></div>
        <div class="field"><label>Рука (см)</label><input id="bm-arm" type="number" step="0.1" min="10" max="100" value="${m?.arm ?? ""}" placeholder="36" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">${m ? "Сохранить изменения" : "Сохранить замер"}</button>
    </form>
  `);
}

function parseOptionalPosNum(id) {
  const el = document.getElementById(id);
  const raw = (el?.value || "").trim().replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function saveBodyMetric(e, editId = "") {
  e.preventDefault();
  const obj = {
    id: editId || uid(),
    date: document.getElementById("bm-date").value,
    weight: Number(document.getElementById("bm-weight").value),
    fat: parseOptionalPosNum("bm-fat"),
    muscle: parseOptionalPosNum("bm-muscle"),
    waist: parseOptionalPosNum("bm-waist"),
    chest: parseOptionalPosNum("bm-chest"),
    arm: parseOptionalPosNum("bm-arm"),
    updatedAt: Date.now()
  };
  if (editId) store.state.bodyMetrics = store.state.bodyMetrics.map(x => x.id === editId ? obj : x);
  else store.state.bodyMetrics.push(obj);
  closeModal();
  saveState();
}

export function deleteBodyMetric(id) {
  const m = store.state.bodyMetrics.find(x => x.id === id);
  if (!m) return;
  const snap = captureSnapshot();
  markDeleted(id);
  store.state.bodyMetrics = store.state.bodyMetrics.filter(x => x.id !== id);
  saveState();
  showToast(`Замер веса (${m.date}) удалён`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

// --- Weekly Workout Goal Modal (S4.5) ---
export function openWorkoutGoalModal() {
  const cur = getWeeklyWorkoutTarget();
  const presets = [2, 3, 4, 5, 6];
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">🎯 Недельная цель тренировок</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveWorkoutGoal(event)">
      <div class="field">
        <label>Тренировок в неделю (от 1 до 14)</label>
        <input id="wg-input" type="number" step="1" min="1" max="14" required value="${cur}" />
        <div class="chip-row">
          ${presets.map(p => `<button type="button" class="cat-chip" onclick="document.getElementById('wg-input').value='${p}'">${p} / нед.</button>`).join("")}
        </div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить цель</button>
    </form>
  `);
}

export function saveWorkoutGoal(e) {
  e.preventDefault();
  const num = Math.round(Number(document.getElementById("wg-input")?.value));
  if (!Number.isFinite(num) || num < 1 || num > 14) {
    showToast("Введите целое число от 1 до 14.", { type: "error" });
    return;
  }
  store.state.settings.weeklyWorkoutTarget = num;
  store.state.settingsUpdatedAt = Date.now();
  closeModal();
  saveState();
  showToast(`Цель тренировок: ${num} в неделю`, { type: "success", duration: 2800 });
}

// --- Target Weight Custom Modal ---
export function openTargetWeightModal() {
  const cur = store.state.settings.targetWeight || "";
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">🎯 Целевой вес</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveTargetWeight(event)">
      <div class="field">
        <label>Целевой вес (кг)</label>
        <input id="tw-input" type="number" step="0.1" min="20" max="300" value="${cur}" placeholder="Например: 75.0" />
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" style="flex:1;">Сохранить цель</button>
        ${cur ? `<button type="button" class="btn btn-danger" onclick="clearTargetWeight()">Убрать цель</button>` : ""}
      </div>
    </form>
  `);
}

export function saveTargetWeight(e) {
  e.preventDefault();
  const raw = (document.getElementById("tw-input")?.value || "").trim().replace(",", ".");
  if (!raw) {
    clearTargetWeight();
    return;
  }
  const num = Number(raw);
  if (isNaN(num) || num <= 0) {
    showToast("Введите корректный вес в кг.", { type: "error" });
    return;
  }
  store.state.settings.targetWeight = num;
  store.state.settingsUpdatedAt = Date.now();
  closeModal();
  saveState();
  showToast(`Целевой вес установлен: ${num} кг`, { type: "success", duration: 2800 });
}

export function clearTargetWeight() {
  store.state.settings.targetWeight = null;
  store.state.settingsUpdatedAt = Date.now();
  closeModal();
  saveState();
  showToast("Целевой вес убран", { type: "info", duration: 2500 });
}

export const setTargetWeightPrompt = openTargetWeightModal;
