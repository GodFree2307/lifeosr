// =========================================================================
// СТРАНИЦА: ТРЕНИРОВКИ И ТЕЛО
// =========================================================================
import { esc, todayISO, roundMoney, parseLoadKg } from "../utils.js";
import { store } from "../state.js";
import { renderLineChart } from "../charts.js";

export function renderWorkouts() {
  const state = store.state;
  const sortedMetrics = [...state.bodyMetrics].sort((a, b) => a.date.localeCompare(b.date));
  const curMonth = todayISO().slice(0, 7);
  const monthWorkoutsCount = state.workouts.filter(w => (w.date || "").startsWith(curMonth)).length;
  const latestW = sortedMetrics.length ? Number(sortedMetrics[sortedMetrics.length - 1].weight) : null;
  const allExNames = [...new Set(state.workouts.flatMap(w => (w.exercises || []).map(e => e.name)))];
  if ((!store.selectedExercise || !allExNames.includes(store.selectedExercise)) && allExNames.length) {
    store.selectedExercise = allExNames[0];
  } else if (!allExNames.length) {
    store.selectedExercise = "";
  }
  const selectedExercise = store.selectedExercise;

  const targetW = state.settings && state.settings.targetWeight ? Number(state.settings.targetWeight) : null;
  let weightGoalSub = "Нажми «Задать цель» на графике";
  if (targetW !== null && latestW !== null) {
    const diff = roundMoney(latestW - targetW);
    if (Math.abs(diff) < 0.05) weightGoalSub = "✓ Цель достигнута!";
    else weightGoalSub = diff > 0 ? `Осталось сбросить: ${diff} кг` : `Осталось набрать: ${Math.abs(diff)} кг`;
  } else if (targetW !== null) {
    weightGoalSub = "Добавь замер веса для прогресса";
  }

  const weightSvg = renderLineChart(
    sortedMetrics.map(m => ({ label: m.date.slice(5), value: Number(m.weight), tip: `${m.date}: ${m.weight} кг${m.fat ? `, жир ${m.fat}%` : ""}` })),
    "var(--cyan)", "кг", targetW, false
  );

  // Compute Personal Records (PR) chronologically by exercise volume (and weight kg if specified)
  const prMap = {};
  const prKeys = new Set();
  [...state.workouts].sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || 0) - (b.updatedAt || 0)).forEach(w => {
    (w.exercises || []).forEach((e, idx) => {
      const key = (e.name || "").trim().toLowerCase();
      if (!key) return;
      const kg = parseLoadKg(e.load);
      const baseVol = (Number(e.sets) || 1) * (Number(e.reps) || 1);
      const score = kg > 0 ? baseVol * kg : baseVol;
      const prKey = key + (kg > 0 ? ":kg" : (e.unit === "sec" ? ":sec" : ":reps"));
      if (prMap[prKey] !== undefined && score > prMap[prKey]) {
        prKeys.add(`${w.id}:${idx}`);
      }
      if (prMap[prKey] === undefined || score > prMap[prKey]) {
        prMap[prKey] = score;
      }
    });
  });

  const sortedWorkoutsAsc = [...state.workouts].sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || 0) - (b.updatedAt || 0));
  let latestEx = null;
  const exEntries = [];
  sortedWorkoutsAsc.forEach(w => {
    (w.exercises || []).filter(e => e.name === selectedExercise).forEach(e => {
      latestEx = e;
      exEntries.push({ w, e });
    });
  });
  const exUnit = latestEx && latestEx.unit === "sec" ? "сек." : "повт.";
  const exPoints = exEntries.map(({ w, e }) => {
    const vol = (Number(e.sets) || 1) * (Number(e.reps) || 1);
    const uShort = e.unit === "sec" ? "с" : "";
    const uFull = e.unit === "sec" ? "сек." : "повт.";
    return {
      label: w.date.slice(5),
      value: vol,
      tip: `${w.date}: ${e.sets}×${e.reps}${uShort} (${vol} ${uFull}) ${e.load || ""}`.trim()
    };
  });
  const exSvg = renderLineChart(exPoints, "var(--accent)", exUnit, null, true);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Тренировки и тело</h1>
        <div class="page-sub">Шаблоны тренировок, лог упражнений, вес и состав тела</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" onclick="openWorkoutModal()">+ Тренировка</button>
        <button class="btn" onclick="openTemplateModal()">📋 + Шаблон</button>
        <button class="btn" onclick="openBodyModal()">⚖️ Замер тела</button>
      </div>
    </div>

    <div class="grid-3" style="margin-bottom:16px;">
      <div class="card">
        <div class="kpi-label">Тренировок в этом месяце</div>
        <div class="kpi-value">${monthWorkoutsCount}</div>
        <div class="kpi-sub">Период: ${curMonth}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Всего тренировок</div>
        <div class="kpi-value">${state.workouts.length}</div>
        <div class="kpi-sub">Активных шаблонов: ${(state.workoutTemplates || []).length}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Цель по весу</div>
        <div class="kpi-value">${targetW !== null ? `${latestW !== null ? `${latestW} → ` : ""}${targetW} кг` : (latestW !== null ? `${latestW} кг` : "—")}</div>
        <div class="kpi-sub">${weightGoalSub}</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h2 class="card-title">📋 Шаблоны тренировок (запуск в 1 клик)</h2>
        <button class="btn btn-xs" onclick="openTemplateModal()">+ Создать шаблон</button>
      </div>
      ${(state.workoutTemplates || []).length ? `
        <div class="grid-3">
          ${state.workoutTemplates.map(tpl => `
            <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
              <div>
                <div style="font-weight:600;margin-bottom:4px;">${esc(tpl.title)}</div>
                <div class="text-muted" style="font-size:12px;">
                  ${tpl.exercises.map(e => `${esc(e.name)} (${e.sets}×${e.reps}${e.unit === "sec" ? "с" : ""})`).join(" • ")}
                </div>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn btn-xs btn-primary" style="flex:1;" onclick="openWorkoutModal('${tpl.id}')">▶ Начать</button>
                <button class="btn btn-xs" onclick="openTemplateModal('${tpl.id}')" aria-label="Редактировать шаблон">✎</button>
                <button class="btn btn-xs btn-danger" onclick="deleteTemplate('${tpl.id}')" aria-label="Удалить шаблон">✕</button>
              </div>
            </div>
          `).join("")}
        </div>
      ` : `<div class="empty-state" style="padding:12px;">Создайте шаблон, чтобы не вводить упражнения вручную каждый раз</div>`}
    </div>

    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">⚖️ Динамика веса</h2>
          <button class="btn btn-xs" onclick="openTargetWeightModal()">🎯 ${targetW ? `Цель: ${targetW} кг` : "Задать цель"}</button>
        </div>
        ${sortedMetrics.length ? weightSvg : `<div class="empty-state">Добавьте хотя бы один замер веса</div>`}
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📈 Прогресс упражнения</h2>
          ${allExNames.length ? `<select style="width:auto;" onchange="setSelectedExercise(this.value)">
            ${allExNames.map(n => `<option value="${esc(n)}" ${n === selectedExercise ? "selected" : ""}>${esc(n)}</option>`).join("")}
          </select>` : ""}
        </div>
        ${exPoints.length ? exSvg : `<div class="empty-state">Нет данных по выбранному упражнению</div>`}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h2 class="card-title">История тренировок</h2></div>
        ${state.workouts.length ? [...state.workouts].sort((a,b) => b.date.localeCompare(a.date)).map(w => `
          <div class="list-item" style="align-items:flex-start;">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;">${esc(w.title)} <span class="text-muted" style="font-weight:400;">(${w.date})</span></div>
              <div style="margin-top:5px;display:flex;flex-direction:column;gap:3px;font-size:13px;">
                ${(w.exercises || []).map((e, idx) => `<span>• ${esc(e.name)}: <b>${e.sets}×${e.reps}${e.unit === "sec" ? "с" : ""}</b> ${e.load ? `<span class="text-muted">(${esc(e.load)})</span>` : ""} ${prKeys.has(`${w.id}:${idx}`) ? `<span class="badge badge-amber" style="padding:1px 6px;font-size:10.5px;">🏆 Рекорд</span>` : ""}</span>`).join("")}
              </div>
              ${w.note ? `<div class="workout-note">📝 ${esc(w.note)}</div>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
              <button class="btn btn-xs" onclick="duplicateWorkout('${w.id}')" title="Повторить сегодня" aria-label="Повторить тренировку сегодня">📋</button>
              <button class="btn btn-xs" onclick="saveWorkoutAsTemplate('${w.id}')" title="Сохранить как шаблон" aria-label="Сохранить как шаблон">💾</button>
              <button class="btn btn-xs" onclick="openWorkoutModal(null, null, '${w.id}')" title="Редактировать" aria-label="Редактировать тренировку">✎</button>
              <button class="btn btn-xs btn-danger" onclick="deleteWorkout('${w.id}')" aria-label="Удалить тренировку">✕</button>
            </div>
          </div>
        `).join("") : `<div class="empty-state">Тренировок пока нет</div>`}
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Замеры тела</h2></div>
        ${state.bodyMetrics.length ? [...state.bodyMetrics].sort((a,b) => b.date.localeCompare(a.date)).map(m => `
          <div class="list-item">
            <div>
              <strong>${m.weight} кг</strong>
              <span class="text-muted" style="font-size:12px;">
                ${m.fat ? ` • Жир: ${m.fat}%` : ""}${m.muscle ? ` • Мышцы: ${m.muscle}%` : ""}
              </span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <span class="text-muted" style="font-size:12px;">${m.date}</span>
              <button class="btn btn-xs" onclick="openBodyModal('${m.id}')" title="Редактировать" aria-label="Редактировать замер">✎</button>
              <button class="btn btn-xs btn-danger" onclick="deleteBodyMetric('${m.id}')" aria-label="Удалить замер">✕</button>
            </div>
          </div>
        `).join("") : `<div class="empty-state">Замеров пока нет</div>`}
      </div>
    </div>
  `;
}
