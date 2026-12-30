// =========================================================================
// СТРАНИЦА: ПРИВЫЧКИ PRO, ДНЕВНИК ДНЯ (500 СИМВ.) И ТЕПЛОВАЯ КАРТА
// =========================================================================
import { DAY_RATINGS } from "../constants.js";
import { esc, todayISO, offsetISO } from "../utils.js";
import { store } from "../state.js";
import {
  isHabitScheduled,
  isHabitDone,
  getActiveHabits,
  getArchivedHabits,
  getHabitTimeOfDay,
  getHabitWeeklyTarget,
  getHabitWeekProgress,
  getHabitStreak,
  getHabitBestStreak,
  getHabit30dRate,
  getDayHabitCompletion
} from "../selectors.js";

const TIME_GROUPS = [
  { key: "morning", label: "🌅 Утро" },
  { key: "day", label: "☀️ День" },
  { key: "evening", label: "🌙 Вечер" },
  { key: "any", label: "⚡ В любое время" }
];

export function renderHabitRow(h, iso, isOffDay = false, opts = {}) {
  const val = (h.logs && h.logs[iso]) || 0;
  const done = isHabitDone(h, iso);
  const isWeekly = h.scheduleType === "weekly";
  const streak = getHabitStreak(h);
  const best = getHabitBestStreak(h);
  const rate30 = getHabit30dRate(h);
  const wp = isWeekly ? getHabitWeekProgress(h, iso) : null;
  const schedLabel = isWeekly
    ? `${getHabitWeeklyTarget(h)}× в нед.`
    : h.scheduleType === "cycle"
      ? `Цикл ${h.cycleOn}/${h.cycleOff}`
      : (h.days && h.days.length === 7 ? "Каждый день" : "По дням недели");
  const streakSuffix = isWeekly ? " нед." : "";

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

  const orderBtns = opts.showOrderControls ? `
    <div class="habit-order-btns">
      <button type="button" class="btn btn-xs" onclick="moveHabitOrder('${h.id}', -1)" ${opts.isFirst ? "disabled" : ""} title="Выше" aria-label="Переместить выше">↑</button>
      <button type="button" class="btn btn-xs" onclick="moveHabitOrder('${h.id}', 1)" ${opts.isLast ? "disabled" : ""} title="Ниже" aria-label="Переместить ниже">↓</button>
    </div>
  ` : "";

  return `
    <div class="list-item habit-row">
      <div class="habit-row-info">
        <span style="font-size:20px;flex-shrink:0;">${esc(h.emoji || "⚡")}</span>
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;">
            <button type="button" class="habit-title-btn" onclick="openHabitDetailModal('${h.id}')" title="Статистика и календарь привычки">${esc(h.name)}</button>
            ${wp ? `<span class="badge ${wp.met ? "badge-green" : "badge-accent"}" style="font-size:10.5px;padding:1px 6px;">Неделя: ${wp.done}/${wp.target}</span>` : ""}
          </div>
          <div class="text-muted" style="font-size:12px;">${schedLabel} • 🔥 <b>${streak}</b>${streakSuffix}${best > streak ? ` (рекорд ${best}${streakSuffix})` : ""} • ${rate30.pct}% за 30д</div>
          ${isOffDay ? `<div class="habit-off-note">Выходной по графику • можно отметить дополнительно</div>` : ""}
        </div>
      </div>
      <div class="habit-row-actions">
        ${control}
        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
          ${orderBtns}
          <button class="btn btn-xs" onclick="toggleArchiveHabit('${h.id}')" title="В архив" aria-label="Архивировать привычку">📦</button>
          <button class="btn btn-xs" onclick="openHabitModal('${h.id}')" title="Редактировать" aria-label="Редактировать привычку">✎</button>
          <button class="btn btn-xs btn-danger" onclick="deleteHabit('${h.id}')" title="Удалить" aria-label="Удалить привычку">✕</button>
        </div>
      </div>
    </div>
  `;
}

export function renderHabitsHeatmap() {
  const state = store.state;
  const activeHabits = getActiveHabits(state.habits);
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
        const comp = getDayHabitCompletion(activeHabits, iso);
        tip = `${iso}: ${comp.done}/${comp.scheduled} (${comp.pct}%)`;
        if (comp.scheduled && comp.done > 0) {
          if (comp.pct >= 100) bg = "#10b981";
          else if (comp.pct >= 70) bg = "rgba(16, 185, 129, 0.72)";
          else if (comp.pct >= 40) bg = "rgba(16, 185, 129, 0.45)";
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
  const activeHabits = getActiveHabits(state.habits);
  const archivedHabits = getArchivedHabits(state.habits);
  const hasTimeGrouping = activeHabits.some(h => getHabitTimeOfDay(h) !== "any");
  const habitDate = store.habitDate;
  const habitChartDays = store.habitChartDays;
  const t = todayISO();
  const yest = offsetISO(-1);
  const dateBadge = habitDate === t ? "Сегодня" : habitDate === yest ? "Вчера" : habitDate;
  const checkin = (state.dailyCheckins && state.dailyCheckins[habitDate]) || { rating: 0, note: "" };

  // Completion chart (active habits only, weekly habits never penalize rest days)
  const days = [];
  for (let i = habitChartDays - 1; i >= 0; i--) {
    const iso = offsetISO(-i);
    const comp = getDayHabitCompletion(activeHabits, iso);
    days.push({ iso, label: iso.slice(8), pct: comp.pct, done: comp.done, total: comp.scheduled });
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

  // Habits list HTML (with optional soft grouping by timeOfDay)
  let habitsListHTML = `<div class="empty-state">${archivedHabits.length ? "Все привычки в архиве — восстановите нужные ниже или создайте новую" : "Создайте первую привычку"}</div>`;
  if (activeHabits.length) {
    if (hasTimeGrouping) {
      habitsListHTML = TIME_GROUPS.map(g => {
        const items = activeHabits.filter(h => getHabitTimeOfDay(h) === g.key);
        if (!items.length) return "";
        return `
          <div class="habit-group-header">${g.label} <span class="text-muted">(${items.length})</span></div>
          ${items.map((h, idx) => {
            const sched = isHabitScheduled(h, habitDate);
            return `<div style="${sched ? "" : "opacity:0.6;"}">
              ${renderHabitRow(h, habitDate, !sched, { showOrderControls: items.length > 1, isFirst: idx === 0, isLast: idx === items.length - 1 })}
            </div>`;
          }).join("")}
        `;
      }).join("");
    } else {
      habitsListHTML = activeHabits.map((h, idx) => {
        const sched = isHabitScheduled(h, habitDate);
        return `<div style="${sched ? "" : "opacity:0.6;"}">
          ${renderHabitRow(h, habitDate, !sched, { showOrderControls: activeHabits.length > 1, isFirst: idx === 0, isLast: idx === activeHabits.length - 1 })}
        </div>`;
      }).join("");
    }
  }

  // Diary entries + filters (S3.5)
  const diaryFilter = store.diaryFilter || { month: "all", rating: "all" };
  const allCheckins = Object.entries(state.dailyCheckins || {})
    .filter(([d, c]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && c && (c.rating || (c.note && c.note.trim())))
    .sort((a, b) => b[0].localeCompare(a[0]));
  const checkinMonths = [...new Set(allCheckins.map(([d]) => d.slice(0, 7)))];
  const filteredCheckins = allCheckins.filter(([d, c]) => {
    if (diaryFilter.month && diaryFilter.month !== "all" && !d.startsWith(diaryFilter.month)) return false;
    const r = Number(c.rating || 0);
    if (diaryFilter.rating === "low") return r >= 1 && r <= 2;
    if (diaryFilter.rating === "mid") return r === 3;
    if (diaryFilter.rating === "high") return r >= 4;
    return true;
  }).slice(0, 20);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Привычки и дневник дня</h1>
        <div class="page-sub">Гибкие цели, группировка по времени дня, архив и расширенный дневник</div>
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
          <span class="text-muted" style="font-size:12px;">Клик по названию — статистика</span>
        </div>
        ${habitsListHTML}
        ${archivedHabits.length ? `
          <details class="archived-habits-details">
            <summary>📦 Архив привычек (${archivedHabits.length})</summary>
            <div style="margin-top:8px;">
              ${archivedHabits.map(h => {
                const r30 = getHabit30dRate(h);
                return `
                  <div class="list-item" style="opacity:0.78;">
                    <div class="habit-row-info">
                      <span style="font-size:18px;flex-shrink:0;">${esc(h.emoji || "⚡")}</span>
                      <div style="min-width:0;flex:1;">
                        <button type="button" class="habit-title-btn" onclick="openHabitDetailModal('${h.id}')">${esc(h.name)}</button>
                        <div class="text-muted" style="font-size:11.5px;">История сохранена • ${r30.pct}% за 30д</div>
                      </div>
                    </div>
                    <div style="display:flex;gap:6px;flex-shrink:0;">
                      <button type="button" class="btn btn-xs btn-green" onclick="toggleArchiveHabit('${h.id}')">↩ Вернуть</button>
                      <button type="button" class="btn btn-xs btn-danger" onclick="deleteHabit('${h.id}')" aria-label="Удалить привычку">✕</button>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </details>
        ` : ""}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📝 Итог дня (${dateBadge})</h2>
          <span class="text-muted" style="font-size:12px;" id="day-note-counter">${(checkin.note || "").length} / 500</span>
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
        <div style="display:flex;gap:8px;align-items:flex-end;">
          <textarea id="day-note-input" class="day-note-textarea" rows="2" data-iso="${habitDate}" maxlength="500" placeholder="Подробности дня, мысли, выводы (до 500 символов)..."
            oninput="onDayNoteInput('${habitDate}', this.value)"
            onkeydown="if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){saveDayNote('${habitDate}');}">${esc(checkin.note || "")}</textarea>
          <button class="btn btn-primary" onclick="saveDayNote('${habitDate}')" style="flex-shrink:0;">Сохранить</button>
        </div>
        ${allCheckins.length ? `
          <div style="margin-top:14px;border-top:1px solid var(--border);padding-top:12px;">
            <div class="diary-filters">
              <div class="kpi-label" style="margin:0;">Последние заметки (${filteredCheckins.length})</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <select style="width:auto;padding:4px 8px;font-size:12px;" onchange="setDiaryFilter('month', this.value)" aria-label="Фильтр заметок по месяцу">
                  <option value="all" ${diaryFilter.month === "all" ? "selected" : ""}>Все месяцы</option>
                  ${checkinMonths.map(mo => `<option value="${mo}" ${diaryFilter.month === mo ? "selected" : ""}>${mo}</option>`).join("")}
                </select>
                <div class="seg-pills">
                  <button type="button" class="seg-pill ${diaryFilter.rating === "all" ? "active" : ""}" onclick="setDiaryFilter('rating', 'all')">Все</button>
                  <button type="button" class="seg-pill ${diaryFilter.rating === "low" ? "active" : ""}" onclick="setDiaryFilter('rating', 'low')">1–2</button>
                  <button type="button" class="seg-pill ${diaryFilter.rating === "mid" ? "active" : ""}" onclick="setDiaryFilter('rating', 'mid')">3</button>
                  <button type="button" class="seg-pill ${diaryFilter.rating === "high" ? "active" : ""}" onclick="setDiaryFilter('rating', 'high')">4–5</button>
                </div>
              </div>
            </div>
            ${filteredCheckins.length ? filteredCheckins.map(([d, c]) => {
              const em = (DAY_RATINGS.find(r => r.v === c.rating) || {}).emoji || "•";
              return `<div class="diary-entry" onclick="setHabitDate('${d}')">
                <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                  <span class="text-muted">${d}</span>
                  <span>${em} ${c.rating ? `<b>${c.rating}/5</b>` : ""}</span>
                </div>
                <span class="diary-entry-note">${esc(c.note || "")}</span>
              </div>`;
            }).join("") : `<div class="text-muted" style="font-size:12.5px;padding:6px 0;">По выбранным фильтрам заметок нет</div>`}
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
