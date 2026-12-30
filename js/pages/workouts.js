// =========================================================================
// СТРАНИЦА: ТРЕНИРОВКИ И ТЕЛО
// =========================================================================
import { esc, todayISO, roundMoney, exerciseNameKey } from "../utils.js";
import { store } from "../state.js";
import {
  getWorkoutExerciseNames,
  computeWorkoutPRKeys,
  getExerciseProgressData,
  getWorkoutConsistencyStats,
  getBodyAnalytics
} from "../selectors.js";
import { renderLineChart } from "../charts.js";

function fmtSigned(val, unit) {
  if (val === null || val === undefined || isNaN(val)) return "—";
  const sign = val > 0 ? "+" : val < 0 ? "−" : "";
  return `${sign}${Math.abs(val)} ${unit}`;
}

export function renderWorkouts() {
  const state = store.state;
  const curMonth = todayISO().slice(0, 7);
  const cs = getWorkoutConsistencyStats();
  const bodyStats = getBodyAnalytics();
  const sortedMetrics = bodyStats.sorted;
  const latestW = bodyStats.latest ? Number(bodyStats.latest.weight) : null;
  const weekPct = Math.min(100, Math.round((cs.thisWeekCount / Math.max(1, cs.target)) * 100));

  const exCatalog = getWorkoutExerciseNames();
  const selectedKey = exerciseNameKey(store.selectedExercise);
  if ((!selectedKey || !exCatalog.some(x => x.key === selectedKey)) && exCatalog.length) {
    store.selectedExercise = exCatalog[0].key;
  } else if (!exCatalog.length) {
    store.selectedExercise = "";
  }
  const activeKey = exerciseNameKey(store.selectedExercise);

  const targetW = state.settings && state.settings.targetWeight ? Number(state.settings.targetWeight) : null;
  let weightGoalSub = "Нажми «Задать цель» на графике";
  if (targetW !== null && latestW !== null) {
    const diff = roundMoney(latestW - targetW);
    if (Math.abs(diff) < 0.05) weightGoalSub = "✓ Цель достигнута!";
    else weightGoalSub = diff > 0 ? `Осталось сбросить: ${diff} кг` : `Осталось набрать: ${Math.abs(diff)} кг`;
  } else if (targetW !== null) {
    weightGoalSub = "Добавь замер веса для прогресса";
  }

  // Body chart metric switching (S4.4)
  const bodyMetric = store.bodyChartMetric === "fat" || store.bodyChartMetric === "muscle" ? store.bodyChartMetric : "weight";
  let bodyPoints = [];
  let bodyUnit = "кг";
  let bodyColor = "var(--cyan)";
  let bodyTarget = null;
  if (bodyMetric === "fat") {
    bodyPoints = sortedMetrics
      .filter(m => m.fat !== null && m.fat !== undefined && m.fat !== "" && Number(m.fat) > 0)
      .map(m => ({ label: m.date.slice(5), value: Number(m.fat), tip: `${m.date}: жир ${m.fat}% (вес ${m.weight} кг)` }));
    bodyUnit = "%";
    bodyColor = "var(--amber)";
  } else if (bodyMetric === "muscle") {
    bodyPoints = sortedMetrics
      .filter(m => m.muscle !== null && m.muscle !== undefined && m.muscle !== "" && Number(m.muscle) > 0)
      .map(m => ({ label: m.date.slice(5), value: Number(m.muscle), tip: `${m.date}: мышцы ${m.muscle}% (вес ${m.weight} кг)` }));
    bodyUnit = "%";
    bodyColor = "var(--green)";
  } else {
    bodyPoints = sortedMetrics
      .filter(m => Number(m.weight) > 0)
      .map(m => ({ label: m.date.slice(5), value: Number(m.weight), tip: `${m.date}: ${m.weight} кг${m.fat ? `, жир ${m.fat}%` : ""}${m.muscle ? `, мышцы ${m.muscle}%` : ""}` }));
    bodyUnit = "кг";
    bodyColor = "var(--cyan)";
    bodyTarget = targetW;
  }
  const bodySvg = renderLineChart(bodyPoints, bodyColor, bodyUnit, bodyTarget, false);

  // Normalized PR keys & exercise progress chart (S4.1, S4.2)
  const prKeys = computeWorkoutPRKeys();
  const progress = activeKey
    ? getExerciseProgressData(activeKey, store.exerciseMetric || "auto")
    : { key: "", displayName: "", effectiveMetric: "volume", hasWeightData: false, unit: "повт.", isInteger: true, points: [] };
  const exSvg = renderLineChart(progress.points, "var(--accent)", progress.unit, null, progress.isInteger);
  const exEmptyMsg = !activeKey
    ? "Нет данных по выбранному упражнению"
    : (progress.effectiveMetric === "tonnage" || progress.effectiveMetric === "maxWeight") && !progress.hasWeightData
      ? "У этого упражнения нет записей с весом (кг) — выберите «Объём»"
      : "Нет данных по выбранному упражнению";

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Тренировки и тело</h1>
        <div class="page-sub">Шаблоны, трекер подходов, тоннаж, состав тела и обхваты</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" onclick="openWorkoutModal()">+ Тренировка</button>
        <button class="btn" onclick="openTemplateModal()">📋 + Шаблон</button>
        <button class="btn" onclick="openBodyModal()">⚖️ Замер тела</button>
      </div>
    </div>

    <div class="grid-4" style="margin-bottom:16px;">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <div class="kpi-label">На этой неделе</div>
          <button type="button" class="btn btn-xs" onclick="openWorkoutGoalModal()" title="Изменить недельную цель" aria-label="Изменить недельную цель">🎯</button>
        </div>
        <div class="kpi-value ${cs.thisWeekCount >= cs.target ? "text-green" : ""}">${cs.thisWeekCount} / ${cs.target}</div>
        <div class="progress-bar" style="margin-top:6px;">
          <div class="progress-fill" style="width:${weekPct}%;background:${cs.thisWeekCount >= cs.target ? "var(--green)" : "var(--accent)"};"></div>
        </div>
        <div class="kpi-sub" style="margin-top:4px;">Цель: ${cs.target} трен./нед.</div>
      </div>
      <div class="card">
        <div class="kpi-label">Серия недель</div>
        <div class="kpi-value ${cs.weekStreak > 0 ? "text-green" : ""}">${cs.weekStreak} нед.</div>
        <div class="kpi-sub">В ${curMonth}: ${cs.monthCount} • Всего: ${cs.totalCount}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Тоннаж за месяц</div>
        <div class="kpi-value">${cs.monthTonnageKg > 0 ? `${Math.round(cs.monthTonnageKg).toLocaleString("ru-RU")} кг` : "—"}</div>
        <div class="kpi-sub">Период: ${curMonth} • Шаблонов: ${(state.workoutTemplates || []).length}</div>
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
          <h2 class="card-title">⚖️ Динамика тела</h2>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <div class="seg-pills">
              <button type="button" class="seg-pill ${bodyMetric === "weight" ? "active" : ""}" onclick="setBodyChartMetric('weight')">Вес</button>
              <button type="button" class="seg-pill ${bodyMetric === "fat" ? "active" : ""}" onclick="setBodyChartMetric('fat')">% жира</button>
              <button type="button" class="seg-pill ${bodyMetric === "muscle" ? "active" : ""}" onclick="setBodyChartMetric('muscle')">% мышц</button>
            </div>
            <button type="button" class="btn btn-xs" onclick="openTargetWeightModal()">🎯 ${targetW ? `${targetW} кг` : "Цель"}</button>
          </div>
        </div>
        ${sortedMetrics.length ? `
          <div class="body-analytics-strip">
            <span class="body-analytics-pill">7д: <b>${fmtSigned(bodyStats.delta7, "кг")}</b></span>
            <span class="body-analytics-pill">30д: <b>${fmtSigned(bodyStats.delta30, "кг")}</b></span>
            <span class="body-analytics-pill">Темп: <b>${bodyStats.weeklyRateKg !== null ? `${fmtSigned(bodyStats.weeklyRateKg, "кг/нед")}` : "—"}</b></span>
          </div>
        ` : ""}
        ${bodyPoints.length ? bodySvg : `<div class="empty-state">${bodyMetric === "weight" ? "Добавьте хотя бы один замер веса" : `Нет замеров для «${bodyMetric === "fat" ? "% жира" : "% мышц"}»`}</div>`}
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📈 Прогресс упражнения</h2>
          ${exCatalog.length ? `<select style="width:auto;max-width:210px;" onchange="setSelectedExercise(this.value)">
            ${exCatalog.map(item => `<option value="${esc(item.key)}" ${item.key === activeKey ? "selected" : ""}>${esc(item.name)}</option>`).join("")}
          </select>` : ""}
        </div>
        ${exCatalog.length ? `
          <div class="seg-pills" style="margin-bottom:8px;">
            <button type="button" class="seg-pill ${progress.effectiveMetric === "tonnage" ? "active" : ""}" onclick="setExerciseMetric('tonnage')">Тоннаж (кг)</button>
            <button type="button" class="seg-pill ${progress.effectiveMetric === "maxWeight" ? "active" : ""}" onclick="setExerciseMetric('maxWeight')">Макс. вес</button>
            <button type="button" class="seg-pill ${progress.effectiveMetric === "volume" ? "active" : ""}" onclick="setExerciseMetric('volume')">Объём</button>
          </div>
        ` : ""}
        ${progress.points.length ? exSvg : `<div class="empty-state">${exEmptyMsg}</div>`}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h2 class="card-title">История тренировок</h2></div>
        ${state.workouts.length ? [...state.workouts].sort((a,b) => b.date.localeCompare(a.date) || (b.updatedAt || 0) - (a.updatedAt || 0)).map(w => `
          <div class="list-item" style="align-items:flex-start;">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;">${esc(w.title)} <span class="text-muted" style="font-weight:400;">(${w.date})</span></div>
              <div style="margin-top:5px;display:flex;flex-direction:column;gap:3px;font-size:13px;">
                ${(w.exercises || []).map((e, idx) => {
                  const doneCount = Array.isArray(e.setDetails) ? e.setDetails.filter(sd => sd && sd.done).length : 0;
                  const totalSets = Array.isArray(e.setDetails) && e.setDetails.length ? e.setDetails.length : (Number(e.sets) || 1);
                  const setsBadge = doneCount > 0 ? `<span class="badge badge-green" style="padding:1px 6px;font-size:10.5px;">✓ ${doneCount}/${totalSets}</span>` : "";
                  return `<span>• ${esc(e.name)}: <b>${e.sets}×${e.reps}${e.unit === "sec" ? "с" : ""}</b> ${e.load ? `<span class="text-muted">(${esc(e.load)})</span>` : ""} ${setsBadge} ${prKeys.has(`${w.id}:${idx}`) ? `<span class="badge badge-amber" style="padding:1px 6px;font-size:10.5px;">🏆 Рекорд</span>` : ""}</span>`;
                }).join("")}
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
        ${state.bodyMetrics.length ? [...state.bodyMetrics].sort((a,b) => b.date.localeCompare(a.date)).map(m => {
          const extras = [
            m.fat ? `Жир: ${m.fat}%` : "",
            m.muscle ? `Мышцы: ${m.muscle}%` : "",
            m.waist ? `Талия: ${m.waist} см` : "",
            m.chest ? `Грудь: ${m.chest} см` : "",
            m.arm ? `Рука: ${m.arm} см` : ""
          ].filter(Boolean).join(" • ");
          return `
          <div class="list-item">
            <div style="min-width:0;flex:1;">
              <strong>${m.weight} кг</strong>
              ${extras ? `<span class="text-muted" style="font-size:12px;"> • ${extras}</span>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <span class="text-muted" style="font-size:12px;">${m.date}</span>
              <button class="btn btn-xs" onclick="openBodyModal('${m.id}')" title="Редактировать" aria-label="Редактировать замер">✎</button>
              <button class="btn btn-xs btn-danger" onclick="deleteBodyMetric('${m.id}')" aria-label="Удалить замер">✕</button>
            </div>
          </div>`;
        }).join("") : `<div class="empty-state">Замеров пока нет</div>`}
      </div>
    </div>
  `;
}
