// =========================================================================
// СТРАНИЦА: КРОСС-АНАЛИТИКА И ИТОГИ МЕСЯЦА
// =========================================================================
import { esc, todayISO, offsetISO, dateToLocalISO, calcSleepDurationMin, fmtDuration } from "../utils.js";
import { store } from "../state.js";
import { convertAmount, fmtMoney, isHabitScheduled, isHabitDone, getSleepTargetMin } from "../selectors.js";

export function getSleepThresholdLabels(targetMin = 420) {
  const safeTarget = Math.min(720, Math.max(240, Math.round(Number(targetMin) || 420)));
  const warnMin = Math.max(180, safeTarget - 60);
  const fmtShort = (min) => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h}ч ${m}м` : `${h}ч`;
  };
  return {
    targetMin: safeTarget,
    warnMin,
    targetLabel: fmtShort(safeTarget),
    warnLabel: fmtShort(warnMin)
  };
}

export function renderInsights() {
  const base = store.state.settings.baseCurrency;
  if (!/^\d{4}-\d{2}$/.test(store.insightsMonth || "")) store.insightsMonth = todayISO().slice(0, 7);
  const m = store.insightsMonth;
  const sleepTh = getSleepThresholdLabels(getSleepTargetMin());

  const mTx = store.state.transactions.filter(tx => tx.date.startsWith(m));
  const mInc = mTx.filter(tx => tx.type === "income").reduce((s, tx) => s + convertAmount(tx.amount, tx.currency, base), 0);
  const mExp = mTx.filter(tx => tx.type === "expense").reduce((s, tx) => s + convertAmount(tx.amount, tx.currency, base), 0);
  const mSav = mInc - mExp;
  const savRate = mInc > 0 ? Math.round((mSav / mInc) * 100) : 0;

  const mSleep = store.state.sleepLogs.filter(s => s.date.startsWith(m));
  const avgSleepMin = mSleep.length ? mSleep.reduce((s, l) => s + calcSleepDurationMin(l.bedtime, l.waketime), 0) / mSleep.length : 0;
  const mSleepRated = mSleep.filter(l => l.quality);
  const avgSleepQ = mSleepRated.length ? (mSleepRated.reduce((s, l) => s + Number(l.quality), 0) / mSleepRated.length).toFixed(1) : null;

  const mWorkouts = store.state.workouts.filter(w => w.date.startsWith(m));
  const mMetrics = store.state.bodyMetrics.filter(bm => bm.date.startsWith(m)).sort((a, b) => a.date.localeCompare(b.date));
  const weightDelta = mMetrics.length >= 2 ? (Number(mMetrics[mMetrics.length - 1].weight) - Number(mMetrics[0].weight)).toFixed(1) : null;

  const [yr, mo] = m.split("-").map(Number);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const tIso = todayISO();
  let totalSched = 0, totalDone = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${m}-${String(d).padStart(2, "0")}`;
    if (iso > tIso) break;
    const sched = store.state.habits.filter(h => {
      const createdISO = h.createdAt ? dateToLocalISO(h.createdAt) : "";
      if (createdISO && iso < createdISO && !(h.logs && h.logs[iso])) return false;
      return isHabitScheduled(h, iso);
    });
    totalSched += sched.length;
    totalDone += sched.filter(h => isHabitDone(h, iso)).length;
  }
  const habitPct = totalSched > 0 ? Math.round((totalDone / totalSched) * 100) : 0;

  const mCheckins = Object.entries(store.state.dailyCheckins || {})
    .filter(([d, c]) => d.startsWith(m) && c && c.rating > 0)
    .sort((a, b) => b[1].rating - a[1].rating || b[0].localeCompare(a[0]));
  const avgMonthRating = mCheckins.length
    ? (mCheckins.reduce((s, [_, c]) => s + Number(c.rating), 0) / mCheckins.length).toFixed(2) : null;
  const bestDay = mCheckins.length ? mCheckins[0] : null;

  const checkinsMap = store.state.dailyCheckins || {};
  const sleepFiltered = store.insightsScope === "month" ? mSleep : store.state.sleepLogs;
  const sleepBuckets = {
    low: { label: `Недосып (< ${sleepTh.warnLabel})`, ratings: [], color: "var(--red)" },
    mid: { label: `Средне (${sleepTh.warnLabel}–${sleepTh.targetLabel})`, ratings: [], color: "var(--amber)" },
    good: { label: `Хороший сон (≥ ${sleepTh.targetLabel})`, ratings: [], color: "var(--green)" }
  };
  const sleepQualBuckets = {
    low: { label: "Качество сна 1–3 ⭐", ratings: [], color: "var(--amber)" },
    high: { label: "Качество сна 4–5 ⭐", ratings: [], color: "var(--green)" }
  };
  let sleepPairsCount = 0;
  sleepFiltered.forEach(s => {
    const ch = checkinsMap[s.date];
    if (!ch || !ch.rating) return;
    sleepPairsCount++;
    const dur = calcSleepDurationMin(s.bedtime, s.waketime);
    const r = Number(ch.rating);
    if (dur < sleepTh.warnMin) sleepBuckets.low.ratings.push(r);
    else if (dur < sleepTh.targetMin) sleepBuckets.mid.ratings.push(r);
    else sleepBuckets.good.ratings.push(r);

    if (s.quality) {
      if (Number(s.quality) >= 4) sleepQualBuckets.high.ratings.push(r);
      else sleepQualBuckets.low.ratings.push(r);
    }
  });

  const avgArr = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  const avgGoodSleep = avgArr(sleepBuckets.good.ratings);
  const avgLowSleep = avgArr(sleepBuckets.low.ratings);
  let sleepInsightText = "";
  if (avgGoodSleep !== null && avgLowSleep !== null) {
    const rawDiff = avgGoodSleep - avgLowSleep;
    const diffNum = Math.round(rawDiff * 10) / 10;
    const diffStr = Math.abs(diffNum) < 0.05 ? "0.0" : diffNum.toFixed(1);
    sleepInsightText = diffNum > 0
      ? `В дни со сном ≥ ${sleepTh.targetLabel} твоя оценка дня в среднем выше на <b>+${diffStr}</b> балла по сравнению с недосыпом (&lt; ${sleepTh.warnLabel}).`
      : `Существенной разницы между недосыпом и сном ≥ ${sleepTh.targetLabel} пока не выявлено (${diffStr} балла).`;
  } else if (sleepPairsCount > 0) {
    sleepInsightText = `Собрано ${sleepPairsCount} совпадений сна и оценки дня. Записывай сон и оценку дня чаще для точного сравнения всех диапазонов.`;
  }

  const ratedDates = Object.entries(checkinsMap)
    .filter(([d, c]) => c && c.rating > 0 && (store.insightsScope === "all" || d.startsWith(m)));

  const habitCorrs = store.state.habits.map(h => {
    const doneRatings = [];
    const missRatings = [];
    ratedDates.forEach(([d, c]) => {
      if (isHabitDone(h, d)) doneRatings.push(Number(c.rating));
      else if (isHabitScheduled(h, d)) missRatings.push(Number(c.rating));
    });
    const avgDone = avgArr(doneRatings);
    const avgMiss = avgArr(missRatings);
    const delta = (avgDone !== null && avgMiss !== null) ? (avgDone - avgMiss) : null;
    return {
      id: h.id, name: h.name, emoji: h.emoji || "⚡",
      doneCount: doneRatings.length, missCount: missRatings.length,
      avgDone, avgMiss, delta
    };
  }).filter(x => x.doneCount > 0 || x.missCount > 0)
    .sort((a, b) => (b.delta ?? -99) - (a.delta ?? -99));

  // Cross-analytics: Workouts <-> Mood & Sleep
  const workoutDates = new Set(store.state.workouts.map(w => w.date));
  const wDayRatings = [];
  const restDayRatings = [];
  ratedDates.forEach(([d, c]) => {
    if (workoutDates.has(d)) wDayRatings.push(Number(c.rating));
    else restDayRatings.push(Number(c.rating));
  });
  const afterWorkoutSleepDur = [];
  const afterWorkoutSleepQ = [];
  const restSleepDur = [];
  const restSleepQ = [];
  sleepFiltered.forEach(s => {
    const prevDay = offsetISO(-1, s.date);
    const dur = calcSleepDurationMin(s.bedtime, s.waketime);
    if (workoutDates.has(prevDay)) {
      afterWorkoutSleepDur.push(dur);
      if (s.quality) afterWorkoutSleepQ.push(Number(s.quality));
    } else {
      restSleepDur.push(dur);
      if (s.quality) restSleepQ.push(Number(s.quality));
    }
  });
  const hasWorkoutCorr = (wDayRatings.length + restDayRatings.length > 0 && workoutDates.size > 0)
    || (afterWorkoutSleepDur.length > 0);

  // Cross-analytics: Sleep & Mood <-> Spending
  const dailyExpMap = {};
  store.state.transactions.forEach(tx => {
    if (tx.type !== "expense") return;
    if (store.insightsScope === "month" && !tx.date.startsWith(m)) return;
    const v = convertAmount(tx.amount, tx.currency, base);
    dailyExpMap[tx.date] = (dailyExpMap[tx.date] || 0) + v;
  });
  const lowSleepExp = [];
  const goodSleepExp = [];
  sleepFiltered.forEach(s => {
    const dur = calcSleepDurationMin(s.bedtime, s.waketime);
    const exp = dailyExpMap[s.date] || 0;
    if (dur < sleepTh.warnMin) lowSleepExp.push(exp);
    else if (dur >= sleepTh.targetMin) goodSleepExp.push(exp);
  });
  const lowMoodExp = [];
  const highMoodExp = [];
  ratedDates.forEach(([d, c]) => {
    const r = Number(c.rating);
    const exp = dailyExpMap[d] || 0;
    if (r <= 2) lowMoodExp.push(exp);
    else if (r >= 4) highMoodExp.push(exp);
  });
  const hasSpendCorr = (lowSleepExp.length + goodSleepExp.length > 0) || (lowMoodExp.length + highMoodExp.length > 0);

  const avgLowSleepExp = avgArr(lowSleepExp);
  const avgGoodSleepExp = avgArr(goodSleepExp);
  const avgLowMoodExp = avgArr(lowMoodExp);
  const avgHighMoodExp = avgArr(highMoodExp);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Кросс-аналитика и итоги</h1>
        <div class="page-sub">Связь сна, привычек, настроения и финансового результата</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input type="month" value="${store.insightsMonth}" style="width:auto;" onchange="setInsightsMonth(this.value)" />
        <div style="display:flex;gap:4px;">
          <button class="btn btn-sm ${store.insightsScope === "all" ? "btn-primary" : ""}" onclick="setInsightsScope('all')">За всё время</button>
          <button class="btn btn-sm ${store.insightsScope === "month" ? "btn-primary" : ""}" onclick="setInsightsScope('month')">За ${store.insightsMonth}</button>
        </div>
      </div>
    </div>

    <div class="stack">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📅 Итоги месяца (${store.insightsMonth})</h2>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-xs" onclick="copyMonthlyReview()">📋 Скопировать итоги</button>
            <span class="badge badge-accent">Monthly Review</span>
          </div>
        </div>
        <div class="grid-4" style="margin-bottom:12px;">
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Финансовый итог</div>
            <div class="kpi-value money-nowrap ${mSav >= 0 ? "text-green" : "text-red"}" style="font-size:18px;">${mSav >= 0 ? "+" : "−"}${fmtMoney(Math.abs(mSav), base)}</div>
            <div class="kpi-sub">Доходы: ${fmtMoney(mInc, base)}<br/>Расходы: ${fmtMoney(mExp, base)}${mInc > 0 ? `<br/>Сбережения: <b>${savRate}%</b>` : ""}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Привычки</div>
            <div class="kpi-value" style="font-size:18px;">${habitPct}%</div>
            <div class="progress-bar" style="margin:6px 0;"><div class="progress-fill" style="width:${habitPct}%;background:var(--green);"></div></div>
            <div class="kpi-sub">Выполнено: ${totalDone} из ${totalSched}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Сон и восстановление</div>
            <div class="kpi-value" style="font-size:18px;">${mSleep.length ? fmtDuration(avgSleepMin) : "—"}</div>
            <div class="kpi-sub">Ночей: ${mSleep.length}${avgSleepQ ? `<br/>Качество: <b>⭐ ${avgSleepQ}/5</b>` : ""}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Спорт и настроение</div>
            <div class="kpi-value" style="font-size:18px;">🏋️ ${mWorkouts.length} • ${avgMonthRating ? `⭐ ${avgMonthRating}` : "—"}</div>
            <div class="kpi-sub">
              Тренировок: ${mWorkouts.length}${weightDelta !== null ? ` • Вес: <b>${Number(weightDelta) > 0 ? "+" : ""}${weightDelta} кг</b>` : ""}
              <br/>Оценённых дней: ${mCheckins.length}
            </div>
          </div>
        </div>
        ${bestDay ? `
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font-size:13px;">
            🏆 <b>Лучший день месяца:</b> ${bestDay[0]} (⭐ ${bestDay[1].rating}/5)${bestDay[1].note ? ` — «${esc(bestDay[1].note)}»` : ""}
          </div>
        ` : ""}
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">🌙 Сон ↔ Оценка дня</h2>
            <span class="text-muted" style="font-size:12px;">Совпадений: ${sleepPairsCount}</span>
          </div>
          ${sleepPairsCount > 0 ? `
            ${sleepInsightText ? `<div style="background:var(--accent-soft);border:1px solid var(--accent);border-radius:10px;padding:10px 12px;font-size:12.5px;margin-bottom:12px;">💡 ${sleepInsightText}</div>` : ""}
            <div class="stack" style="gap:10px;">
              ${Object.values(sleepBuckets).map(b => {
                const avg = avgArr(b.ratings);
                const pct = avg !== null ? Math.round((avg / 5) * 100) : 0;
                return `
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px;">
                      <span><b>${b.label}</b> <span class="text-muted">(${b.ratings.length} дн.)</span></span>
                      <span>${avg !== null ? `<b>⭐ ${avg.toFixed(2)} / 5</b>` : `<span class="text-muted">нет данных</span>`}</span>
                    </div>
                    <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${b.color};"></div></div>
                  </div>
                `;
              }).join("")}
            </div>
            <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12.5px;">
              ${Object.values(sleepQualBuckets).map(b => {
                const avg = avgArr(b.ratings);
                return `<span>${b.label}: <b>${avg !== null ? `${avg.toFixed(1)}/5` : "—"}</b> <span class="text-muted">(${b.ratings.length})</span></span>`;
              }).join("")}
            </div>
          ` : `<div class="empty-state">Записывай и сон, и оценку дня в «Привычках» — здесь автоматически появится зависимость настроения от длительности сна.</div>`}
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">⚡ Привычки ↔ Настроение</h2>
            <span class="text-muted" style="font-size:12px;">Оценённых дней: ${ratedDates.length}</span>
          </div>
          ${habitCorrs.length ? `
            <div class="stack" style="gap:10px;">
              ${habitCorrs.map(hc => {
                const badge = hc.delta !== null
                  ? `<span class="badge ${hc.delta > 0.05 ? "badge-green" : hc.delta < -0.05 ? "badge-red" : "badge-accent"}">${hc.delta > 0 ? "+" : ""}${hc.delta.toFixed(2)} к оценке</span>`
                  : `<span class="badge badge-accent">мало данных</span>`;
                return `
                  <div style="padding-bottom:10px;border-bottom:1px solid var(--border);">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap;">
                      <span>${esc(hc.emoji || "⚡")} <b>${esc(hc.name)}</b></span>
                      ${badge}
                    </div>
                    <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted);flex-wrap:wrap;gap:6px;">
                      <span>Выполнена (${hc.doneCount} дн.): <b style="color:var(--green);">${hc.avgDone !== null ? `⭐ ${hc.avgDone.toFixed(2)}` : "—"}</b></span>
                      <span>Пропущена (${hc.missCount} дн.): <b style="color:var(--text);">${hc.avgMiss !== null ? `⭐ ${hc.avgMiss.toFixed(2)}` : "—"}</b></span>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          ` : `<div class="empty-state">Оценивай качество дня в разделе «Привычки» — система покажет, какие привычки сильнее всего поднимают твоё настроение.</div>`}
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">🏋️ Тренировки ↔ Настроение и Сон</h2>
            <span class="text-muted" style="font-size:12px;">${store.insightsScope === "month" ? m : "за всё время"}</span>
          </div>
          ${hasWorkoutCorr ? `
            <div class="stack" style="gap:10px;font-size:13px;">
              <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div class="kpi-label">Оценка дня</div>
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <span>День тренировки (${wDayRatings.length}): <b>${wDayRatings.length ? `⭐ ${avgArr(wDayRatings).toFixed(2)}` : "—"}</b></span>
                  <span>Без тренировки (${restDayRatings.length}): <b>${restDayRatings.length ? `⭐ ${avgArr(restDayRatings).toFixed(2)}` : "—"}</b></span>
                </div>
              </div>
              <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div class="kpi-label">Сон после дня тренировки</div>
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <span>После тренировки (${afterWorkoutSleepDur.length}): <b>${afterWorkoutSleepDur.length ? fmtDuration(avgArr(afterWorkoutSleepDur)) : "—"}</b>${afterWorkoutSleepQ.length ? ` <span class="text-muted">(${avgArr(afterWorkoutSleepQ).toFixed(1)}/5)</span>` : ""}</span>
                  <span>После отдыха (${restSleepDur.length}): <b>${restSleepDur.length ? fmtDuration(avgArr(restSleepDur)) : "—"}</b>${restSleepQ.length ? ` <span class="text-muted">(${avgArr(restSleepQ).toFixed(1)}/5)</span>` : ""}</span>
                </div>
              </div>
            </div>
          ` : `<div class="empty-state">Записывай тренировки, сон и оценку дня — здесь появится связь восстановления и настроения со спортом.</div>`}
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">💸 Сон и настроение ↔ Расходы</h2>
            <span class="text-muted" style="font-size:12px;">${store.insightsScope === "month" ? m : "за всё время"}</span>
          </div>
          ${hasSpendCorr ? `
            <div class="stack" style="gap:10px;font-size:13px;">
              <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div class="kpi-label">Средние расходы в день по длительности сна</div>
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <span>Недосып &lt; ${sleepTh.warnLabel} (${lowSleepExp.length}): <b>${avgLowSleepExp !== null ? fmtMoney(avgLowSleepExp, base) : "—"}</b></span>
                  <span>Сон ≥ ${sleepTh.targetLabel} (${goodSleepExp.length}): <b>${avgGoodSleepExp !== null ? fmtMoney(avgGoodSleepExp, base) : "—"}</b></span>
                </div>
              </div>
              <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div class="kpi-label">Средние расходы в день по настроению</div>
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <span>Низкая оценка 1–2 (${lowMoodExp.length}): <b>${avgLowMoodExp !== null ? fmtMoney(avgLowMoodExp, base) : "—"}</b></span>
                  <span>Высокая 4–5 (${highMoodExp.length}): <b>${avgHighMoodExp !== null ? fmtMoney(avgHighMoodExp, base) : "—"}</b></span>
                </div>
              </div>
            </div>
          ` : `<div class="empty-state">Отмечай сон, настроение и траты — здесь отобразится связь импульсивных расходов со сном и самочувствием.</div>`}
        </div>
      </div>
    </div>
  `;
}
