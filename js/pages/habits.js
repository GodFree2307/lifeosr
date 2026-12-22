// =========================================================================
// СТРАНИЦА: ПРИВЫЧКИ, ИТОГ ДНЯ И ТЕПЛОВАЯ КАРТА
// =========================================================================
import { DAY_RATINGS } from "../constants.js";
import { esc, todayISO, offsetISO } from "../utils.js";
import { store } from "../state.js";
import { isHabitScheduled, isHabitDone, getHabitStreak, getHabitBestStreak, getHabit30dRate } from "../selectors.js";

export function renderHabitRow(h, iso, isOffDay = false) {
  const val = (h.logs && h.logs[iso]) || 0;
  const done = isHabitDone(h, iso);
  const streak = getHabitStreak(h);
  const best = getHabitBestStreak(h);
  const rate30 = getHabit30dRate(h);
  const schedLabel = h.scheduleType === "cycle"
    ? `Цикл ${h.cycleOn}/${h.cycleOff}`
    : (h.days && h.days.length === 7 ? "Каждый день" : "По дням недели");

  let control = "";
  if (h.type === "counter") {
    control = `
      <div class="counter-box">
        <button class="counter-btn" onclick="stepHabit('${h.id}','${iso}',-1)" aria-label="Уменьшить">−</button>
        <span class="money-nowrap" style="min-width:74px;text-align:center;font-weight:600;color:${done ? "var(--green)" : "var(--text)"};">
          ${val} / ${h.target} ${esc(h.unit || "")}
        </span>
        <button class="counter-btn" onclick="stepHabit('${h.id}','${iso}',1)" aria-label="Увеличить">+</button>
        <button class="btn btn-xs ${done ? "btn-green" : ""}" onclick="completeHabitCounter('${h.id}','${iso}')" title="${done ? "Сбросить до 0" : "Выполнить дневную цель"}" aria-label="Заполнить цель">${done ? "✓" : "⚡"}</button>
      </div>
    `;
  } else {
    control = `<button class="habit-check ${done ? "done" : ""}" onclick="toggleHabit('${h.id}','${iso}')" aria-label="Отметить выполнение">✓</button>`;
  }

  return `
    <div class="list-item habit-row">
      <div class="habit-row-info">
        <span style="font-size:20px;flex-shrink:0;">${esc(h.emoji || "⚡")}</span>
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(h.name)}</div>
          <div class="text-muted" style="font-size:12px;">${schedLabel} • 🔥 <b>${streak}</b>${best > streak ? ` (рекорд ${best})` : ""} • ${rate30.pct}% за 30д</div>
          ${isOffDay ? `<div class="habit-off-note">Выходной по графику • можно отметить дополнительно</div>` : ""}
        </div>
      </div>
      <div class="habit-row-actions">
        ${control}
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <button class="btn btn-xs" onclick="openHabitModal('${h.id}')" title="Редактировать" aria-label="Редактировать привычку">✎</button>
          <button class="btn btn-xs btn-danger" onclick="deleteHabit('${h.id}')" title="Удалить" aria-label="Удалить привычку">✕</button>
        </div>
      </div>
    </div>
  `;
}

export function renderHabitsHeatmap() {
  const state = store.state;
  const heatmapMode = store.heatmapMode;
  const habitDate = store.habitDate;
  const t = todayISO();
  const todayD = new Date(t + "T00:00:00");
  const dow = (todayD.getDay() + 6) % 7; // Mon=0..Sun=6
  const totalCols = 18;
  const startOffset = -(dow + (totalCols - 1) * 7);
  const cells = [];

  for (let i = startOffset; i <= (6 - dow); i++) {
    const iso = offsetISO(i);
    const isFuture = iso > t;
    let bg = "var(--bg-hover)";
    let tip = iso;

    if (!isFuture) {
      if (heatmapMode === "habits") {
        const sched = state.habits.filter(h => isHabitScheduled(h, iso));
        const done = sched.filter(h => isHabitDone(h, iso)).length;
        const pct = sched.length ? Math.round((done / sched.length) * 100) : 0;
        tip = `${iso}: ${done}/${sched.length} (${pct}%)`;
        if (sched.length && done > 0) {
          if (pct >= 100) bg = "#10b981";
          else if (pct >= 70) bg = "rgba(16, 185, 129, 0.72)";
          else if (pct >= 40) bg = "rgba(16, 185, 129, 0.45)";
          else bg = "rgba(16, 185, 129, 0.25)";
        }
      } else {
        const ch = state.dailyCheckins && state.dailyCheckins[iso];
        const r = ch ? Number(ch.rating || 0) : 0;
        tip = `${iso}: ${r ? `Оценка ${r}/5` : "Нет оценки"}${ch && ch.note ? ` — ${ch.note}` : ""}`;
        if (r === 1) bg = "#ef4444";
        else if (r === 2) bg = "#f97316";
        else if (r === 3) bg = "#f59e0b";
        else if (r === 4) bg = "#6366f1";
        else if (r === 5) bg = "#10b981";
      }
    }

    const cls = "hm-cell" + (iso === habitDate ? " hm-today" : "");
    if (isFuture) {
      cells.push(`<div class="hm-cell" style="opacity:0.18;cursor:default;"></div>`);
    } else {
      cells.push(`<div class="${cls}" style="background:${bg};" title="${esc(tip)}" onclick="setHabitDate('${iso}')"></div>`);
    }
  }

  const legend = heatmapMode === "habits"
    ? `<span>Меньше</span>
       <span class="sq" style="background:var(--bg-hover);"></span>
       <span class="sq" style="background:rgba(16,185,129,0.25);"></span>
       <span class="sq" style="background:rgba(16,185,129,0.45);"></span>
       <span class="sq" style="background:rgba(16,185,129,0.72);"></span>
       <span class="sq" style="background:#10b981;"></span>
       <span>Больше</span>`
    : `<span>Оценка:</span>
       <span class="sq" style="background:#ef4444;" title="1"></span>
       <span class="sq" style="background:#f97316;" title="2"></span>
       <span class="sq" style="background:#f59e0b;" title="3"></span>
       <span class="sq" style="background:#6366f1;" title="4"></span>
       <span class="sq" style="background:#10b981;" title="5"></span>
       <span>(1 → 5)</span>`;

  return `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">🟩 Тепловая карта (последние 4 месяца)</h2>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-xs ${heatmapMode === "habits" ? "btn-primary" : ""}" onclick="setHeatmapMode('habits')">⚡ Привычки</button>
          <button class="btn btn-xs ${heatmapMode === "rating" ? "btn-primary" : ""}" onclick="setHeatmapMode('rating')">⭐ Оценка дня</button>
        </div>
      </div>
      <div class="heatmap-wrap">
        <div style="display:flex;gap:6px;align-items:flex-start;">
          <div style="display:grid;grid-template-rows:repeat(7,13px);gap:3px;font-size:9.5px;color:var(--text-muted);line-height:13px;padding-right:2px;">
            <span>Пн</span><span></span><span>Ср</span><span></span><span>Пт</span><span></span><span>Вс</span>
          </div>
          <div class="heatmap-grid">${cells.join("")}</div>
        </div>
      </div>
      <div class="hm-legend">${legend}<span style="margin-left:auto;">Клик по ячейке открывает день</span></div>
    </div>
  `;
}

export function renderHabits() {
  const state = store.state;
  const habitDate = store.habitDate;
  const habitChartDays = store.habitChartDays;
  const t = todayISO();
  const yest = offsetISO(-1);
  const dateBadge = habitDate === t ? "Сегодня" : habitDate === yest ? "Вчера" : habitDate;
  const checkin = (state.dailyCheckins && state.dailyCheckins[habitDate]) || { rating: 0, note: "" };

  // Completion chart
  const days = [];
  for (let i = habitChartDays - 1; i >= 0; i--) {
    const iso = offsetISO(-i);
    const sched = state.habits.filter(h => isHabitScheduled(h, iso));
    const done = sched.filter(h => isHabitDone(h, iso)).length;
    const pct = sched.length ? Math.round((done / sched.length) * 100) : 0;
    days.push({ iso, label: iso.slice(8), pct, done, total: sched.length });
  }

  const W = 720, H = 200, padL = 38, padR = 12, padT = 18, padB = 30;
  const cw = W - padL - padR, ch = H - padT - padB;
  const bw = Math.max(8, cw / days.length - 5);

  const bars = days.map((d, idx) => {
    const x = padL + (idx / days.length) * cw + 2;
    const h = (d.pct / 100) * ch;
    const color = d.pct >= 80 ? "var(--green)" : d.pct >= 40 ? "var(--accent)" : "var(--amber)";
    return `
      <rect x="${x}" y="${padT + ch - h}" width="${bw}" height="${Math.max(2, h)}" rx="4" fill="${d.total ? color : "var(--border)"}" style="cursor:pointer;" onclick="setHabitDate('${d.iso}')">
        <title>${d.iso}: ${d.done}/${d.total} (${d.pct}%)</title>
      </rect>
      ${(habitChartDays <= 14 || idx % 2 === 0) ? `<text x="${x + bw / 2}" y="${H - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${d.label}</text>` : ""}
    `;
  }).join("");

  const recentCheckins = Object.entries(state.dailyCheckins || {})
    .filter(([_, c]) => c && (c.rating || (c.note && c.note.trim())))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 7);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Привычки и итог дня</h1>
        <div class="page-sub">Отмечай за сегодня, вчера или любой день • оценивай качество дня</div>
      </div>
      <button class="btn btn-primary" onclick="openHabitModal()">+ Новая привычка</button>
    </div>

    <div class="stack">
      <div class="card">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="card-title">Список на</h2>
            <div class="date-switcher">
              <button class="btn btn-xs" onclick="shiftHabitDate(-1)" title="Предыдущий день">←</button>
              <input type="date" value="${habitDate}" max="${t}" onchange="setHabitDate(this.value)" />
              <button class="btn btn-xs" onclick="shiftHabitDate(1)" ${habitDate >= t ? "disabled" : ""} title="Следующий день">→</button>
            </div>
            <span class="badge badge-accent">${dateBadge}</span>
            ${habitDate !== t ? `<button class="btn btn-xs" onclick="setHabitDate('${t}')">К сегодня</button>` : `<button class="btn btn-xs" onclick="setHabitDate('${yest}')">За вчера</button>`}
          </div>
        </div>
        ${state.habits.length ? state.habits.map(h => {
          const sched = isHabitScheduled(h, habitDate);
          return `<div style="${sched ? "" : "opacity:0.6;"}">
            ${renderHabitRow(h, habitDate, !sched)}
          </div>`;
        }).join("") : `<div class="empty-state">Создайте первую привычку</div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📝 Итог дня (${dateBadge})</h2>
          <span class="text-muted" style="font-size:12px;" id="day-note-counter">${(checkin.note || "").length} / 100</span>
        </div>
        <div class="field">
          <label>Оценка качества дня</label>
          <div class="rating-row">
            ${DAY_RATINGS.map(r => `
              <button type="button" class="rating-btn ${checkin.rating === r.v ? "active" : ""}" onclick="setDayRating('${habitDate}', ${r.v})">
                <span>${r.emoji}</span><span>${r.label}</span>
              </button>
            `).join("")}
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="day-note-input" data-iso="${habitDate}" maxlength="100" value="${esc(checkin.note || "")}" placeholder="Коротко о дне (до 100 символов)..."
            oninput="onDayNoteInput('${habitDate}', this.value)"
            onkeydown="if(event.key==='Enter'){saveDayNote('${habitDate}');}" />
          <button class="btn btn-primary" onclick="saveDayNote('${habitDate}')">Сохранить</button>
        </div>
        ${recentCheckins.length ? `
          <div style="margin-top:14px;border-top:1px solid var(--border);padding-top:10px;">
            <div class="kpi-label" style="margin-bottom:6px;">Последние заметки</div>
            ${recentCheckins.map(([d, c]) => {
              const em = (DAY_RATINGS.find(r => r.v === c.rating) || {}).emoji || "•";
              return `<div style="display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:3px 0;cursor:pointer;" onclick="setHabitDate('${d}')">
                <span class="text-muted" style="flex-shrink:0;">${d}</span>
                <span>${em} ${c.rating ? `<b>${c.rating}/5</b>` : ""}</span>
                <span style="color:var(--text);">${esc(c.note || "")}</span>
              </div>`;
            }).join("")}
          </div>
        ` : ""}
      </div>

      ${renderHabitsHeatmap()}

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">График выполнения (нажми на столбец, чтобы открыть день)</h2>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-xs ${habitChartDays === 14 ? "btn-primary" : ""}" onclick="setHabitChartDays(14)">14 дней</button>
            <button class="btn btn-xs ${habitChartDays === 30 ? "btn-primary" : ""}" onclick="setHabitChartDays(30)">30 дней</button>
          </div>
        </div>
        <div class="chart-wrap">
          <svg class="svg-chart" viewBox="0 0 ${W} ${H}">
            <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3,3" />
            <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">100%</text>
            <line x1="${padL}" y1="${padT + ch / 2}" x2="${W - padR}" y2="${padT + ch / 2}" stroke="var(--border)" stroke-dasharray="3,3" opacity="0.7" />
            <text x="${padL - 6}" y="${padT + ch / 2 + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">50%</text>
            <line x1="${padL}" y1="${padT + ch}" x2="${W - padR}" y2="${padT + ch}" stroke="var(--border)" />
            <text x="${padL - 6}" y="${padT + ch + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">0%</text>
            ${bars}
          </svg>
        </div>
      </div>
    </div>
  `;
}
