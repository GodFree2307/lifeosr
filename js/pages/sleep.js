// =========================================================================
// СТРАНИЦА: ТРЕКЕР СНА
// =========================================================================
import {
  esc,
  todayISO,
  timeToSleepAxisMin,
  calcSleepDurationMin,
  fmtDuration,
  avgClockTime,
  formatClockFromDate
} from "../utils.js";
import { store } from "../state.js";
import { getSleepTargetMin, getSleepRegularityStats, getSleepDebt7d } from "../selectors.js";

export function renderSleep() {
  const state = store.state;
  if (!/^\d{4}-\d{2}$/.test(store.sleepMonth || "")) store.sleepMonth = todayISO().slice(0, 7);
  const sleepMonth = store.sleepMonth;
  const [yr, mo] = sleepMonth.split("-").map(Number);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const monthLogs = state.sleepLogs.filter(s => s.date.startsWith(sleepMonth));
  const targetMin = getSleepTargetMin();
  const warnMin = Math.max(180, targetMin - 60);
  const metGoal = monthLogs.filter(l => calcSleepDurationMin(l.bedtime, l.waketime) >= targetMin).length;
  const balanceMin = Math.round(monthLogs.reduce((s, l) => s + (calcSleepDurationMin(l.bedtime, l.waketime) - targetMin), 0));

  const avgDur = monthLogs.length
    ? monthLogs.reduce((s, l) => s + calcSleepDurationMin(l.bedtime, l.waketime), 0) / monthLogs.length : 0;
  const avgBedStr = avgClockTime(monthLogs.map(l => l.bedtime));
  const avgWakeStr = avgClockTime(monthLogs.map(l => l.waketime));
  const ratedLogs = monthLogs.filter(l => l.quality);
  const avgQual = ratedLogs.length
    ? (ratedLogs.reduce((s, l) => s + Number(l.quality), 0) / ratedLogs.length).toFixed(1) : null;

  const debt7 = getSleepDebt7d();
  const reg = getSleepRegularityStats(monthLogs);
  const activeStart = Number(state.settings && state.settings.activeSleepStart) || 0;
  const activeElapsedMin = activeStart > 0 ? Math.max(1, Math.round((Date.now() - activeStart) / 60000)) : 0;

  // Chart Y-axis mode (S5.2)
  const W = 780, H = 310, padL = 52, padR = 16, padT = 18, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB;
  const axisMode = store.sleepAxisMode === "full" ? "full" : "night";
  const axisMin = axisMode === "night" ? timeToSleepAxisMin("20:00") : 0;
  const axisMax = 1439;
  const axisSpan = axisMax - axisMin;
  const toY = (ax) => padT + ch - ((ax - axisMin) / axisSpan) * ch;
  const yTicksData = axisMode === "night"
    ? [
        { label: "20:00", min: timeToSleepAxisMin("20:00") },
        { label: "22:00", min: timeToSleepAxisMin("22:00") },
        { label: "00:00", min: timeToSleepAxisMin("00:00") },
        { label: "02:00", min: timeToSleepAxisMin("02:00") },
        { label: "04:00", min: timeToSleepAxisMin("04:00") },
        { label: "06:00", min: timeToSleepAxisMin("06:00") },
        { label: "08:00", min: timeToSleepAxisMin("08:00") },
        { label: "10:00", min: timeToSleepAxisMin("10:00") },
        { label: "12:00", min: 1439 }
      ]
    : [
        { label: "12:01", min: 0 },
        { label: "16:00", min: timeToSleepAxisMin("16:00") },
        { label: "20:00", min: timeToSleepAxisMin("20:00") },
        { label: "00:00", min: timeToSleepAxisMin("00:00") },
        { label: "04:00", min: timeToSleepAxisMin("04:00") },
        { label: "08:00", min: timeToSleepAxisMin("08:00") },
        { label: "12:00", min: 1439 }
      ];

  const yGrid = yTicksData.map(tk => {
    const y = toY(tk.min);
    const isMidnight = tk.label === "00:00";
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${isMidnight ? "var(--accent)" : "var(--border)"}" stroke-dasharray="${isMidnight ? "4,3" : "2,3"}" opacity="${isMidnight ? "0.7" : "1"}" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="${isMidnight ? "var(--accent)" : "var(--text-muted)"}" font-size="10.5">${tk.label}</text>
    `;
  }).join("");

  const colW = cw / daysInMonth;
  const barW = Math.max(7, colW * 0.56);
  let barsSvg = "";
  let clippedCount = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${sleepMonth}-${String(d).padStart(2, "0")}`;
    const cx = padL + (d - 0.5) * colW;
    if (d === 1 || d % 2 === 0 || d === daysInMonth) {
      barsSvg += `<text x="${cx}" y="${H - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${d}</text>`;
    }
    const log = monthLogs.find(l => l.date === iso);
    if (log) {
      const bedAx = timeToSleepAxisMin(log.bedtime);
      const wakeAx = timeToSleepAxisMin(log.waketime);
      const dur = calcSleepDurationMin(log.bedtime, log.waketime);
      const color = dur >= targetMin ? "var(--green)" : dur >= warnMin ? "var(--accent)" : "var(--amber)";
      const qStr = log.quality ? ` | Качество: ${log.quality}/5` : "";
      const tStr = (log.tags && log.tags.length) ? ` | ${log.tags.join(", ")}` : "";
      const tipData = esc(`${log.date} | ${log.bedtime}→${log.waketime} (${fmtDuration(dur)})${qStr}${tStr} | Клик — изменить`);

      const segs = wakeAx >= bedAx ? [[bedAx, wakeAx]] : [[bedAx, 1439], [0, wakeAx]];
      let wasClipped = false;
      segs.forEach(([sLo, sHi]) => {
        if (sLo < axisMin) wasClipped = true;
        const cLo = Math.max(axisMin, sLo);
        const cHi = Math.min(axisMax, sHi);
        if (cHi < axisMin || cLo > axisMax || cHi < cLo) return;
        const yTop = toY(cHi);
        const yBot = toY(cLo);
        barsSvg += `<rect x="${cx - barW / 2}" y="${yTop}" width="${barW}" height="${Math.max(4, yBot - yTop)}" rx="4" fill="${color}" style="cursor:pointer;" data-tip="${tipData}" onmousemove="showSleepTip(event,this.dataset.tip)" onmouseleave="hideSleepTip()" onclick="openSleepModal('${log.id}')"></rect>`;
      });
      if (axisMode === "night" && wasClipped) clippedCount++;
    } else {
      const emptyTip = esc(`${iso} | Нет записи — нажмите, чтобы добавить`);
      barsSvg += `<rect class="sleep-empty-col" x="${cx - colW / 2}" y="${padT}" width="${colW}" height="${ch}" fill="transparent" data-tip="${emptyTip}" onmousemove="showSleepTip(event,this.dataset.tip)" onmouseleave="hideSleepTip()" onclick="openSleepModalForDate('${iso}')"></rect>`;
    }
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Трекер сна</h1>
        <div class="page-sub">Клик по столбцу — изменить, по пустому дню — добавить • регулярность и 7д долг</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input type="month" value="${sleepMonth}" style="width:auto;" onchange="setSleepMonth(this.value)" />
        <button class="btn" onclick="openSleepGoalModal()">🎯 Цель: ${fmtDuration(targetMin)}</button>
        ${!activeStart ? `<button class="btn" onclick="startSleepTracking()">😴 Ложусь спать</button>` : ""}
        <button class="btn btn-primary" onclick="openSleepModal()">+ Запись сна</button>
      </div>
    </div>

    ${activeStart > 0 ? `
      <div class="sleep-tracker-banner">
        <div>
          <b>😴 Идёт запись сна</b> — отбой в <b>${formatClockFromDate(activeStart)}</b> • прошло <b>${fmtDuration(activeElapsedMin)}</b>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn-sm btn-primary" onclick="finishSleepTracking()">☀️ Проснулся</button>
          <button type="button" class="btn btn-sm" onclick="cancelSleepTracking()">✕ Отменить</button>
        </div>
      </div>
    ` : ""}

    <div class="grid-4" style="margin-bottom:16px;">
      <div class="card">
        <div class="kpi-label">Средняя длительность</div>
        <div class="kpi-value">${monthLogs.length ? fmtDuration(avgDur) : "—"}</div>
        <div class="kpi-sub">${monthLogs.length ? `Норма: ${metGoal}/${monthLogs.length} • Месяц: <b class="${balanceMin >= 0 ? "text-green" : "text-red"}">${balanceMin >= 0 ? "+" : "−"}${fmtDuration(Math.abs(balanceMin))}</b>` : "Записей: 0"}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Баланс сна (7 дн.)</div>
        <div class="kpi-value ${debt7.loggedNights ? (debt7.balanceMin >= 0 ? "text-green" : "text-red") : ""}">${debt7.loggedNights ? `${debt7.balanceMin >= 0 ? "+" : "−"}${fmtDuration(Math.abs(debt7.balanceMin))}` : "—"}</div>
        <div class="kpi-sub">За ${debt7.loggedNights}/7 ночей • ср. ${debt7.loggedNights ? fmtDuration(debt7.avgMin) : "—"}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Регулярность режима</div>
        <div class="kpi-value ${reg.level === "good" ? "text-green" : reg.level === "warn" ? "text-red" : ""}">${reg.avgDevMin !== null ? `±${reg.avgDevMin} мин` : "—"}</div>
        <div class="kpi-sub">${reg.avgDevMin !== null ? `Отбой ±${reg.bedDevMin}м • Подъём ±${reg.wakeDevMin}м • ${reg.label}` : reg.label}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Средний режим и качество</div>
        <div class="kpi-value" style="font-size:20px;">${avgBedStr} → ${avgWakeStr}</div>
        <div class="kpi-sub">Качество: ${avgQual ? `⭐ ${avgQual}/5 (${ratedLogs.length} ноч.)` : "нет оценок"}</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h2 class="card-title">График сна за месяц (${sleepMonth})</h2>
        <div style="display:flex;gap:10px;font-size:12px;flex-wrap:wrap;align-items:center;">
          <div class="seg-pills">
            <button type="button" class="seg-pill ${axisMode === "night" ? "active" : ""}" onclick="setSleepAxisMode('night')">Ночной (20:00–12:00)</button>
            <button type="button" class="seg-pill ${axisMode === "full" ? "active" : ""}" onclick="setSleepAxisMode('full')">24ч</button>
          </div>
          <span style="color:var(--green);">■ ≥ ${fmtDuration(targetMin)}</span>
          <span style="color:var(--accent);">■ ${fmtDuration(warnMin)}–${fmtDuration(targetMin)}</span>
          <span style="color:var(--amber);">■ &lt; ${fmtDuration(warnMin)}</span>
        </div>
      </div>
      <div class="chart-wrap chart-wrap-wide">
        <svg class="svg-chart" viewBox="0 0 ${W} ${H}">${yGrid}${barsSvg}</svg>
      </div>
      ${axisMode === "night" && clippedCount > 0 ? `
        <div class="text-muted" style="font-size:12px;margin-top:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span>ℹ️ Часть дневного сна (${clippedCount} зап.) выходит за окно 20:00–12:00.</span>
          <button type="button" class="btn btn-xs" onclick="setSleepAxisMode('full')">Показать 24ч</button>
        </div>
      ` : ""}
    </div>

    ${(() => {
      const monthTagged = monthLogs.filter(l => l.tags && l.tags.length);
      const srcLogs = monthTagged.length ? monthTagged : state.sleepLogs.filter(l => l.tags && l.tags.length);
      if (!srcLogs.length) return "";
      const scopeLabel = monthTagged.length ? sleepMonth : "за всё время";
      const tagMap = {};
      srcLogs.forEach(l => {
        const dur = calcSleepDurationMin(l.bedtime, l.waketime);
        (l.tags || []).forEach(tg => {
          if (!tagMap[tg]) tagMap[tg] = { tag: tg, count: 0, durSum: 0, qSum: 0, qCount: 0 };
          tagMap[tg].count++;
          tagMap[tg].durSum += dur;
          if (l.quality) { tagMap[tg].qSum += Number(l.quality); tagMap[tg].qCount++; }
        });
      });
      const stats = Object.values(tagMap)
        .map(x => ({ ...x, avgDur: x.durSum / x.count, avgQ: x.qCount ? (x.qSum / x.qCount).toFixed(1) : null }))
        .sort((a, b) => b.count - a.count || b.avgDur - a.avgDur);
      return `
        <div class="card" style="margin-bottom:16px;">
          <div class="card-header">
            <h2 class="card-title">🏷️ Влияние тегов на сон</h2>
            <span class="text-muted" style="font-size:12px;">${scopeLabel}</span>
          </div>
          <div class="grid-3" style="gap:10px;">
            ${stats.map(st => `
              <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                  <span class="badge badge-cyan">${esc(st.tag)}</span>
                  <span class="text-muted" style="font-size:11.5px;">${st.count} ноч.</span>
                </div>
                <div style="display:flex;gap:10px;align-items:center;font-size:13px;flex-wrap:wrap;">
                  <b>${fmtDuration(st.avgDur)}</b>
                  ${st.avgQ ? `<span class="badge badge-amber">⭐ ${st.avgQ}/5</span>` : ""}
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    })()}

    <div class="card">
      <div class="card-header"><h2 class="card-title">Записи за ${sleepMonth}</h2></div>
      ${monthLogs.length ? [...monthLogs].sort((a,b) => b.date.localeCompare(a.date)).map(l => `
        <div class="list-item">
          <div style="min-width:0;flex:1;">
            <div><strong>${l.date}</strong> • <span class="text-muted">${l.bedtime} → ${l.waketime}</span></div>
            ${(l.tags && l.tags.length) ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">${l.tags.map(tg => `<span class="badge badge-cyan">${esc(tg)}</span>`).join("")}</div>` : ""}
            ${l.note ? `<div class="workout-note">📝 ${esc(l.note)}</div>` : ""}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
            ${l.quality ? `<span class="badge badge-amber">⭐ ${l.quality}/5</span>` : ""}
            <span class="badge badge-accent">${fmtDuration(calcSleepDurationMin(l.bedtime, l.waketime))}</span>
            <button class="btn btn-xs" onclick="openSleepModal('${l.id}')" title="Редактировать" aria-label="Редактировать запись сна">✎</button>
            <button class="btn btn-xs btn-danger" onclick="deleteSleep('${l.id}')" aria-label="Удалить запись сна">✕</button>
          </div>
        </div>
      `).join("") : `<div class="empty-state">За этот месяц записей сна нет</div>`}
    </div>
  `;
}
