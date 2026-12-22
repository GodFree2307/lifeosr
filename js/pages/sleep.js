// =========================================================================
// СТРАНИЦА: ТРЕКЕР СНА
// =========================================================================
import {
  esc,
  todayISO,
  timeToSleepAxisMin,
  calcSleepDurationMin,
  fmtDuration,
  avgClockTime
} from "../utils.js";
import { store } from "../state.js";
import { getSleepTargetMin } from "../selectors.js";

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

  const W = 780, H = 310, padL = 52, padR = 16, padT = 18, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB;
  const yTicksData = [
    { label: "12:01", min: 0 },
    { label: "16:00", min: timeToSleepAxisMin("16:00") },
    { label: "20:00", min: timeToSleepAxisMin("20:00") },
    { label: "00:00", min: timeToSleepAxisMin("00:00") },
    { label: "04:00", min: timeToSleepAxisMin("04:00") },
    { label: "08:00", min: timeToSleepAxisMin("08:00") },
    { label: "12:00", min: 1439 }
  ];

  const yGrid = yTicksData.map(tk => {
    const y = padT + ch - (tk.min / 1439) * ch;
    const isMidnight = tk.label === "00:00";
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${isMidnight ? "var(--accent)" : "var(--border)"}" stroke-dasharray="${isMidnight ? "4,3" : "2,3"}" opacity="${isMidnight ? "0.7" : "1"}" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="${isMidnight ? "var(--accent)" : "var(--text-muted)"}" font-size="10.5">${tk.label}</text>
    `;
  }).join("");

  const colW = cw / daysInMonth;
  const barW = Math.max(7, colW * 0.56);
  let barsSvg = "";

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
      const tipData = esc(`${log.date} | ${log.bedtime}→${log.waketime} (${fmtDuration(dur)})${qStr}${tStr}`);

      if (wakeAx >= bedAx) {
        const yTop = padT + ch - (wakeAx / 1439) * ch;
        const yBot = padT + ch - (bedAx / 1439) * ch;
        barsSvg += `<rect x="${cx - barW / 2}" y="${yTop}" width="${barW}" height="${Math.max(4, yBot - yTop)}" rx="4" fill="${color}" style="cursor:pointer;" data-tip="${tipData}" onmousemove="showSleepTip(event,this.dataset.tip)" onmouseleave="hideSleepTip()" onclick="showSleepTip(event,this.dataset.tip)"></rect>`;
      } else {
        const y1Top = padT, y1Bot = padT + ch - (bedAx / 1439) * ch;
        const y2Top = padT + ch - (wakeAx / 1439) * ch, y2Bot = padT + ch;
        barsSvg += `
          <rect x="${cx - barW / 2}" y="${y1Top}" width="${barW}" height="${Math.max(3, y1Bot - y1Top)}" rx="3" fill="${color}" data-tip="${tipData}" onmousemove="showSleepTip(event,this.dataset.tip)" onmouseleave="hideSleepTip()" onclick="showSleepTip(event,this.dataset.tip)"></rect>
          <rect x="${cx - barW / 2}" y="${y2Top}" width="${barW}" height="${Math.max(3, y2Bot - y2Top)}" rx="3" fill="${color}" data-tip="${tipData}" onmousemove="showSleepTip(event,this.dataset.tip)" onmouseleave="hideSleepTip()" onclick="showSleepTip(event,this.dataset.tip)"></rect>
        `;
      }
    }
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Трекер сна</h1>
        <div class="page-sub">Ось Y: снизу 12:01 → центр 00:00 → верх 12:00 • оценки качества и теги</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input type="month" value="${sleepMonth}" style="width:auto;" onchange="setSleepMonth(this.value)" />
        <button class="btn" onclick="openSleepGoalModal()">🎯 Цель: ${fmtDuration(targetMin)}</button>
        <button class="btn btn-primary" onclick="openSleepModal()">+ Запись сна</button>
      </div>
    </div>

    <div class="grid-4" style="margin-bottom:16px;">
      <div class="card">
        <div class="kpi-label">Средняя длительность</div>
        <div class="kpi-value">${monthLogs.length ? fmtDuration(avgDur) : "—"}</div>
        <div class="kpi-sub">${monthLogs.length ? `Норма: ${metGoal}/${monthLogs.length} • Баланс: <b class="${balanceMin >= 0 ? "text-green" : "text-red"}">${balanceMin >= 0 ? "+" : "−"}${fmtDuration(Math.abs(balanceMin))}</b>` : "Записей: 0"}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Среднее качество</div>
        <div class="kpi-value">${avgQual ? `⭐ ${avgQual} / 5` : "—"}</div>
        <div class="kpi-sub">Оценено ночей: ${ratedLogs.length}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Средний отбой</div>
        <div class="kpi-value">${avgBedStr}</div>
        <div class="kpi-sub">Время засыпания</div>
      </div>
      <div class="card">
        <div class="kpi-label">Средний подъём</div>
        <div class="kpi-value">${avgWakeStr}</div>
        <div class="kpi-sub">Время пробуждения</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h2 class="card-title">График сна за месяц (${sleepMonth})</h2>
        <div style="display:flex;gap:10px;font-size:12px;flex-wrap:wrap;">
          <span style="color:var(--green);">■ ≥ ${fmtDuration(targetMin)}</span>
          <span style="color:var(--accent);">■ ${fmtDuration(warnMin)}–${fmtDuration(targetMin)}</span>
          <span style="color:var(--amber);">■ &lt; ${fmtDuration(warnMin)}</span>
        </div>
      </div>
      <div class="chart-wrap chart-wrap-wide">
        <svg class="svg-chart" viewBox="0 0 ${W} ${H}">${yGrid}${barsSvg}</svg>
      </div>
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
