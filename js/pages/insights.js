// =========================================================================
// СТРАНИЦА: КРОСС-АНАЛИТИКА 2.0, ИТОГИ И ИНДЕКС БАЛАНСА ЖИЗНИ
// =========================================================================
import { esc, todayISO, offsetISO, calcSleepDurationMin, fmtDuration } from "../utils.js";
import { store } from "../state.js";
import {
  convertAmount,
  fmtMoney,
  isHabitScheduled,
  isHabitDone,
  getActiveHabits,
  getSleepTargetMin,
  getWeekStartISO,
  getMonthlyReviewWithMoM,
  getWeeklyReviewWithWoW,
  getWeekdayPatterns,
  getLifeBalanceIndex
} from "../selectors.js";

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

function fmtDeltaPill(val, formatted, positiveIsGood = true) {
  if (val === null || val === undefined || isNaN(val)) return "";
  if (val === 0) return `<span class="mom-delta flat">0</span>`;
  const isPos = val > 0;
  const cls = (isPos && positiveIsGood) || (!isPos && !positiveIsGood) ? "pos" : "neg";
  return `<span class="mom-delta ${cls}">${isPos ? "▲" : "▼"} ${formatted}</span>`;
}

export function renderInsights() {
  const state = store.state;
  const base = state.settings.baseCurrency;
  const tIso = todayISO();
  if (!/^\d{4}-\d{2}$/.test(store.insightsMonth || "")) store.insightsMonth = tIso.slice(0, 7);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(store.insightsWeekStart || "")) store.insightsWeekStart = getWeekStartISO(tIso);
  const periodMode = store.insightsPeriodMode === "week" ? "week" : "month";
  const isWeek = periodMode === "week";
  const maxWeekStart = getWeekStartISO(tIso);

  const review = isWeek
    ? getWeeklyReviewWithWoW(store.insightsWeekStart, tIso)
    : getMonthlyReviewWithMoM(store.insightsMonth, tIso);
  const { cur, deltas } = review;
  const periodStart = cur.startIso;
  const periodEnd = cur.endIso;
  const periodLabel = isWeek
    ? `${review.weekStart.slice(5)} — ${review.weekEnd.slice(5)}`
    : store.insightsMonth;
  const cmpHint = isWeek ? "к пред. нед." : "к пред. мес.";

  const scopeStart = store.insightsScope === "month" ? periodStart : null;
  const scopeEnd = store.insightsScope === "month" ? periodEnd : null;
  const inScope = (d) => !scopeStart || !scopeEnd || (d >= scopeStart && d <= scopeEnd);
  const scopeLabel = store.insightsScope === "month" ? periodLabel : "за всё время";

  const balance = getLifeBalanceIndex(periodStart, periodEnd, tIso);
  const ringR = 46;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.max(0, Math.min(100, balance.total)) / 100);
  const ringColor = balance.total >= 80 ? "var(--green)" : balance.total >= 60 ? "var(--accent)" : balance.total >= 40 ? "var(--amber)" : "var(--red)";

  const dow = getWeekdayPatterns(scopeStart, scopeEnd);
  const maxDowSleep = Math.max(1, ...dow.days.map(d => d.avgSleepMin || 0));
  const maxDowExp = Math.max(1, ...dow.days.map(d => d.avgExp || 0));

  const sleepTh = getSleepThresholdLabels(getSleepTargetMin());
  const checkinsMap = state.dailyCheckins || {};
  const sleepFiltered = (state.sleepLogs || []).filter(s => inScope(s.date));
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
    .filter(([d, c]) => c && c.rating > 0 && inScope(d));

  const habitCorrs = getActiveHabits(state.habits).map(h => {
    const doneRatings = [];
    const missRatings = [];
    ratedDates.forEach(([d, c]) => {
      if (isHabitDone(h, d)) doneRatings.push(Number(c.rating));
      else if (h.scheduleType !== "weekly" && isHabitScheduled(h, d)) missRatings.push(Number(c.rating));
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
  const workoutDates = new Set((state.workouts || []).map(w => w.date));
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
  (state.transactions || []).forEach(tx => {
    if (tx.type !== "expense") return;
    if (!inScope(tx.date)) return;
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
        <div class="page-sub">Индекс баланса, MoM/WoW итоги, паттерны Пн–Вс и связи сфер жизни</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <div class="seg-pills">
          <button type="button" class="seg-pill ${!isWeek ? "active" : ""}" onclick="setInsightsPeriodMode('month')">Месяц</button>
          <button type="button" class="seg-pill ${isWeek ? "active" : ""}" onclick="setInsightsPeriodMode('week')">Неделя</button>
        </div>
        ${isWeek ? `
          <div class="date-switcher">
            <button type="button" class="btn btn-xs" onclick="shiftInsightsWeek(-7)" title="Предыдущая неделя">←</button>
            <span style="font-size:12.5px;font-weight:600;padding:0 6px;white-space:nowrap;">${periodLabel}</span>
            <button type="button" class="btn btn-xs" onclick="shiftInsightsWeek(7)" ${review.weekStart >= maxWeekStart ? "disabled" : ""} title="Следующая неделя">→</button>
          </div>
        ` : `<input type="month" value="${store.insightsMonth}" style="width:auto;" onchange="setInsightsMonth(this.value)" />`}
        <div style="display:flex;gap:4px;">
          <button class="btn btn-sm ${store.insightsScope === "all" ? "btn-primary" : ""}" onclick="setInsightsScope('all')">За всё время</button>
          <button class="btn btn-sm ${store.insightsScope === "month" ? "btn-primary" : ""}" onclick="setInsightsScope('month')">За период</button>
        </div>
      </div>
    </div>

    <div class="stack">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">⚖️ Индекс баланса жизни (${periodLabel})</h2>
          <span class="badge ${balance.total >= 80 ? "badge-green" : balance.total >= 60 ? "badge-accent" : "badge-amber"}">${balance.level}</span>
        </div>
        <div class="balance-grid">
          <div class="balance-ring-wrap">
            <svg width="116" height="116" viewBox="0 0 116 116" aria-label="Индекс баланса ${balance.total} из 100">
              <circle cx="58" cy="58" r="${ringR}" fill="none" stroke="var(--border)" stroke-width="10" />
              <circle cx="58" cy="58" r="${ringR}" fill="none" stroke="${ringColor}" stroke-width="10" stroke-linecap="round"
                stroke-dasharray="${ringC.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}" transform="rotate(-90 58 58)" />
              <text x="58" y="57" text-anchor="middle" fill="var(--text)" font-size="26" font-weight="800">${balance.total}</text>
              <text x="58" y="74" text-anchor="middle" fill="var(--text-muted)" font-size="11">из 100</text>
            </svg>
            <div class="text-muted" style="font-size:11px;text-align:center;">4 оси × 25 баллов</div>
          </div>
          <div class="balance-axes">
            ${balance.axes.map(ax => `
              <div class="balance-axis-row">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;margin-bottom:3px;">
                  <b>${ax.label}</b>
                  <span class="money-nowrap"><b>${ax.score}</b> <span class="text-muted">/ ${ax.max}</span></span>
                </div>
                <div class="progress-bar"><div class="progress-fill" style="width:${Math.round((ax.score / ax.max) * 100)}%;background:${ax.color};"></div></div>
                <div class="text-muted" style="font-size:11px;margin-top:2px;">${ax.detail}</div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📅 ${isWeek ? "Итоги недели" : "Итоги месяца"} (${periodLabel})</h2>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-xs" onclick="copyInsightsReview()">📋 Скопировать итоги</button>
            <span class="badge badge-accent">${isWeek ? "Weekly Review" : "Monthly Review"}</span>
          </div>
        </div>
        <div class="grid-4" style="margin-bottom:12px;">
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Финансовый итог</div>
            <div class="kpi-value money-nowrap ${cur.sav >= 0 ? "text-green" : "text-red"}" style="font-size:18px;">${cur.sav >= 0 ? "+" : "−"}${fmtMoney(Math.abs(cur.sav), base)}</div>
            <div style="margin:4px 0;">${fmtDeltaPill(deltas.savDelta, `${fmtMoney(Math.abs(deltas.savDelta), base)} ${cmpHint}`, true)}</div>
            <div class="kpi-sub">Доходы: ${fmtMoney(cur.inc, base)}<br/>Расходы: ${fmtMoney(cur.exp, base)}${cur.inc > 0 ? `<br/>Сбережения: <b>${cur.savRate}%</b>` : ""}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Привычки</div>
            <div class="kpi-value" style="font-size:18px;">${cur.habitPct}%</div>
            <div style="margin:4px 0;">${fmtDeltaPill(deltas.habitPctDelta, `${Math.abs(deltas.habitPctDelta)}% ${cmpHint}`, true)}</div>
            <div class="progress-bar" style="margin:6px 0;"><div class="progress-fill" style="width:${cur.habitPct}%;background:var(--green);"></div></div>
            <div class="kpi-sub">Выполнено: ${cur.habitDone} из ${cur.habitSched}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Сон и восстановление</div>
            <div class="kpi-value" style="font-size:18px;">${cur.sleepNights ? fmtDuration(cur.avgSleepMin) : "—"}</div>
            <div style="margin:4px 0;">${fmtDeltaPill(deltas.sleepMinDelta, `${Math.abs(deltas.sleepMinDelta)}м ${cmpHint}`, true)}</div>
            <div class="kpi-sub">Ночей: ${cur.sleepNights} • В норме: ${cur.sleepNormPct}%${cur.avgSleepQ ? `<br/>Качество: <b>⭐ ${cur.avgSleepQ}/5</b>` : ""}</div>
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;">
            <div class="kpi-label">Спорт и настроение</div>
            <div class="kpi-value" style="font-size:18px;">🏋️ ${cur.workoutsCount} • ${cur.avgRating !== null ? `⭐ ${cur.avgRating}` : "—"}</div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin:4px 0;">
              ${fmtDeltaPill(deltas.workoutsDelta, `${Math.abs(deltas.workoutsDelta)} трен.`, true)}
              ${fmtDeltaPill(deltas.ratingDelta, `${Math.abs(deltas.ratingDelta).toFixed(2)} ⭐`, true)}
            </div>
            <div class="kpi-sub">
              ${cur.tonnageKg > 0 ? `Тоннаж: <b>${Math.round(cur.tonnageKg).toLocaleString("ru-RU")} кг</b>` : `Тренировок: ${cur.workoutsCount}`}${cur.weightDelta !== null ? ` • Вес: <b>${cur.weightDelta > 0 ? "+" : ""}${cur.weightDelta} кг</b>` : ""}
              <br/>Оценённых дней: ${cur.ratedDays}
            </div>
          </div>
        </div>
        ${(cur.topCategories.length || cur.largestExpense) ? `
          <div class="review-top-expenses">
            ${cur.topCategories.length ? `
              <div>
                <div class="kpi-label" style="margin-bottom:4px;">Топ-3 категории расходов</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;font-size:12.5px;">
                  ${cur.topCategories.map((c, i) => `<span class="badge badge-accent">${i + 1}. ${esc(c.category)}: ${fmtMoney(c.amount, base)} (${c.pct}%)</span>`).join("")}
                </div>
              </div>
            ` : ""}
            ${cur.largestExpense ? `
              <div style="font-size:12.5px;">
                <div class="kpi-label" style="margin-bottom:4px;">Крупнейшая трата</div>
                <span><b>${fmtMoney(cur.largestExpense.amountBase, base)}</b> • ${esc(cur.largestExpense.category)} (${cur.largestExpense.date})${cur.largestExpense.note ? ` — ${esc(cur.largestExpense.note)}` : ""}</span>
              </div>
            ` : ""}
          </div>
        ` : ""}
        ${cur.bestDay ? `
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font-size:13px;margin-top:10px;">
            🏆 <b>Лучший день:</b> ${cur.bestDay[0]} (⭐ ${cur.bestDay[1].rating}/5)${cur.bestDay[1].note ? ` — «${esc(cur.bestDay[1].note)}»` : ""}
          </div>
        ` : ""}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📊 Паттерны по дням недели (Пн–Вс)</h2>
          <span class="text-muted" style="font-size:12px;">${scopeLabel}</span>
        </div>
        ${dow.hasAnyData ? `
          <div class="dow-grid">
            ${dow.days.map(d => {
              const sPct = d.avgSleepMin !== null ? Math.round((d.avgSleepMin / maxDowSleep) * 100) : 0;
              const mPct = d.avgRating !== null ? Math.round((d.avgRating / 5) * 100) : 0;
              const ePct = d.avgExp !== null ? Math.round((d.avgExp / maxDowExp) * 100) : 0;
              return `
                <div class="dow-card">
                  <div class="dow-card-head">${d.label}</div>
                  <div class="dow-metric">
                    <div class="dow-metric-label"><span>🌙</span><b>${d.avgSleepMin !== null ? fmtDuration(d.avgSleepMin) : "—"}</b></div>
                    <div class="dow-metric-bar"><span style="width:${sPct}%;background:var(--cyan);"></span></div>
                  </div>
                  <div class="dow-metric">
                    <div class="dow-metric-label"><span>⭐</span><b>${d.avgRating !== null ? d.avgRating.toFixed(1) : "—"}</b></div>
                    <div class="dow-metric-bar"><span style="width:${mPct}%;background:var(--green);"></span></div>
                  </div>
                  <div class="dow-metric">
                    <div class="dow-metric-label"><span>💸</span><b class="money-nowrap">${d.avgExp !== null ? fmtMoney(d.avgExp, base) : "—"}</b></div>
                    <div class="dow-metric-bar"><span style="width:${ePct}%;background:var(--amber);"></span></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
          ${(dow.highlights.worstSleepDay || dow.highlights.bestMoodDay || dow.highlights.topSpendDay) ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;font-size:12px;">
              ${dow.highlights.worstSleepDay ? `<span class="badge badge-amber">Меньше сна: ${dow.highlights.worstSleepDay.label} (${fmtDuration(dow.highlights.worstSleepDay.avgSleepMin)})</span>` : ""}
              ${dow.highlights.bestMoodDay ? `<span class="badge badge-green">Лучшее настроение: ${dow.highlights.bestMoodDay.label} (⭐ ${dow.highlights.bestMoodDay.avgRating.toFixed(1)})</span>` : ""}
              ${dow.highlights.topSpendDay ? `<span class="badge badge-red">Выше траты: ${dow.highlights.topSpendDay.label} (${fmtMoney(dow.highlights.topSpendDay.avgExp, base)})</span>` : ""}
            </div>
          ` : ""}
        ` : `<div class="empty-state">Накопите записи сна, оценок дня или расходов — здесь появятся паттерны по дням недели.</div>`}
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
            <span class="text-muted" style="font-size:12px;">${scopeLabel}</span>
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
            <span class="text-muted" style="font-size:12px;">${scopeLabel}</span>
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
