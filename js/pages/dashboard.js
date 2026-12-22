// =========================================================================
// СТРАНИЦА: ОБЗОР (DASHBOARD)
// =========================================================================
import { DAY_RATINGS } from "../constants.js";
import { esc, todayISO, offsetISO, calcSleepDurationMin, fmtDuration } from "../utils.js";
import { store, hasRealUserData, hasDemoItems } from "../state.js";
import { getTotalsInBase, getActiveAccounts, getUpcomingAlerts, getFreeMoneyStats, isHabitScheduled, isHabitDone, fmtMoney, getSleepTargetMin } from "../selectors.js";
import { renderHabitRow } from "./habits.js";

export function renderDashboard() {
  const { base, assets } = getTotalsInBase();
  const t = todayISO();
  const todayHabits = store.state.habits.filter(h => isHabitScheduled(h, t));
  const doneToday = todayHabits.filter(h => isHabitDone(h, t)).length;
  const alerts = getUpcomingAlerts();
  const lastSleep = [...store.state.sleepLogs].sort((a, b) => b.date.localeCompare(a.date))[0];
  const lastWorkout = [...store.state.workouts].sort((a, b) => b.date.localeCompare(a.date))[0];
  const todayCheckin = (store.state.dailyCheckins && store.state.dailyCheckins[t]) || { rating: 0, note: "" };
  const sleepTarget = getSleepTargetMin();
  const shortDow = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  const weekDays = [];
  for (let i = -6; i <= 0; i++) {
    const iso = offsetISO(i, t);
    const dObj = new Date(iso + "T00:00:00");
    const ch = store.state.dailyCheckins && store.state.dailyCheckins[iso];
    const mood = ch && ch.rating ? ((DAY_RATINGS.find(r => r.v === ch.rating) || {}).emoji || "") : "";
    const sched = store.state.habits.filter(h => isHabitScheduled(h, iso));
    const hDone = sched.filter(h => isHabitDone(h, iso)).length;
    const hPct = sched.length ? (hDone / sched.length) : 0;
    const sLog = store.state.sleepLogs.find(s => s.date === iso);
    const goodSleep = sLog && calcSleepDurationMin(sLog.bedtime, sLog.waketime) >= sleepTarget;
    const hasW = store.state.workouts.some(w => w.date === iso);
    weekDays.push({ iso, dow: shortDow[dObj.getDay()], dayNum: iso.slice(8), mood, hPct, hasSched: sched.length > 0, goodSleep, hasW, isToday: iso === t });
  }

  let banners = "";
  if (alerts.length) {
    const notifBtn = ("Notification" in window && Notification.permission !== "granted")
      ? `<button class="btn btn-sm btn-primary" onclick="requestNotifPermission()">🔔 Включить пуш-уведомления</button>` : "";
    banners = alerts.map((al, i) => {
      let actionBtn = "";
      if (al.kind === "recurring") actionBtn = `<button class="btn btn-xs btn-primary" onclick="runRecurring('${al.id}')">Провести</button>`;
      else if (al.kind === "debt") actionBtn = `<button class="btn btn-xs btn-green" onclick="openPayDebtModal('${al.id}')">Внести платёж</button>`;
      return `
        <div class="alert-banner ${al.urgent ? "urgent" : ""}">
          <div><strong>${esc(al.title)}</strong> — ${esc(al.text)} • <b>${al.amount}</b></div>
          <div style="display:flex;gap:8px;align-items:center;">${actionBtn}${i === 0 ? notifBtn : ""}</div>
        </div>
      `;
    }).join("");
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Обзор</h1>
        <div class="page-sub">Сегодня, ${new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" })}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" onclick="openTxModal()">+ Операция</button>
        <button class="btn" onclick="openSleepModal()">🌙 Сон</button>
        <button class="btn" onclick="openWorkoutModal()">🏋️ Тренировка</button>
      </div>
    </div>

    ${(store.state.isDemo || hasDemoItems(store.state)) ? `
      <div class="alert-banner" style="background:var(--accent-soft);border-color:var(--accent);">
        <div><b>🧪 Демо-примеры.</b> Показаны тестовые записи — они <b>не попадут</b> в облачную базу.${hasRealUserData(store.state) ? " Ваши собственные записи сохранятся." : ""}</div>
        <button class="btn btn-xs btn-primary" onclick="clearDemoNow()">${hasRealUserData(store.state) ? "Убрать демо-примеры" : "Начать с чистого листа"}</button>
      </div>
    ` : ""}

    ${banners}

    <div class="grid-4" style="margin-bottom:16px;">
      <div class="card">
        <div class="kpi-label">Деньги на счетах</div>
        <div class="kpi-value money-nowrap">${fmtMoney(assets, base)}</div>
        <div class="kpi-sub">Активных счетов и вкладов: ${getActiveAccounts().length}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Свободно на день</div>
        ${(() => {
          const fm = getFreeMoneyStats();
          return `
            <div class="kpi-value money-nowrap ${fm.freePerDay < 0 ? "text-red" : "text-green"}">${fmtMoney(fm.freePerDay, base)}</div>
            <div class="kpi-sub">Осталось ${fm.daysLeft} дн. • Всего: <b>${fmtMoney(fm.freeTotal, base)}</b></div>
          `;
        })()}
      </div>
      <div class="card">
        <div class="kpi-label">Привычки на сегодня</div>
        <div class="kpi-value">${doneToday} / ${todayHabits.length}</div>
        <div class="progress-bar" style="margin-top:8px;">
          <div class="progress-fill" style="width:${todayHabits.length ? Math.round(doneToday / todayHabits.length * 100) : 0}%;background:var(--green);"></div>
        </div>
      </div>
      <div class="card">
        <div class="kpi-label">Последний сон</div>
        <div class="kpi-value">${lastSleep ? fmtDuration(calcSleepDurationMin(lastSleep.bedtime, lastSleep.waketime)) : "—"}</div>
        <div class="kpi-sub">
          ${lastSleep ? `${lastSleep.bedtime} → ${lastSleep.waketime}${lastSleep.quality ? ` • ⭐ ${lastSleep.quality}/5` : ""}` : "Нет записей"}
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header" style="margin-bottom:10px;">
        <h2 class="card-title">✨ Настроение и неделя (7 дней)</h2>
        <button class="btn btn-xs" onclick="openDayInHabits('${t}')">📝 Заметка</button>
      </div>
      <div class="rating-row" style="margin-bottom:12px;">
        ${DAY_RATINGS.map(r => `
          <button type="button" class="rating-btn ${todayCheckin.rating === r.v ? "active" : ""}" onclick="setDayRating('${t}', ${r.v})" title="Оценка дня ${r.v}/5">
            <span>${r.emoji}</span><span>${r.label}</span>
          </button>
        `).join("")}
      </div>
      <div class="week-strip">
        ${weekDays.map(wd => {
          const habitDot = !wd.hasSched ? "" : wd.hPct >= 0.8 ? `<span class="w-dot dot-green" title="Привычки ≥80%"></span>` : wd.hPct > 0 ? `<span class="w-dot dot-amber" title="Привычки частично"></span>` : "";
          const sleepDot = wd.goodSleep ? `<span class="w-dot dot-cyan" title="Сон в норме"></span>` : "";
          const workDot = wd.hasW ? `<span class="w-dot dot-accent" title="Тренировка"></span>` : "";
          return `
            <button type="button" class="week-day-btn ${wd.isToday ? "today" : ""}" onclick="openDayInHabits('${wd.iso}')" title="${wd.iso}">
              <span class="week-dow">${wd.dow}</span>
              <span class="week-num">${wd.dayNum}</span>
              <span class="week-mood">${wd.mood || "·"}</span>
              <span class="week-dots">${habitDot}${sleepDot}${workDot}</span>
            </button>
          `;
        }).join("")}
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h2 class="card-title">✅ Задачи на сегодня</h2>
        ${(store.state.tasks || []).some(tk => tk.done) ? `<button class="btn btn-xs" onclick="clearDoneTasks()">Очистить выполненные</button>` : ""}
      </div>
      <div style="display:flex;gap:8px;margin-bottom:10px;">
        <input id="new-task-input" placeholder="Добавить задачу (например: купить продукты, позвонить...)" onkeydown="if(event.key==='Enter'){addTask();}" />
        <button class="btn btn-primary" onclick="addTask()" aria-label="Добавить задачу">+</button>
      </div>
      ${(store.state.tasks || []).length ? [...store.state.tasks]
        .sort((a, b) => Number(a.done) - Number(b.done) || Number(Boolean(b.priority)) - Number(Boolean(a.priority)) || (b.updatedAt || 0) - (a.updatedAt || 0))
        .map(tk => `
          <div class="list-item" style="padding:8px 0;">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
              <button class="habit-check ${tk.done ? "done" : ""}" style="width:26px;height:26px;border-radius:7px;font-size:13px;" onclick="toggleTask('${tk.id}')" aria-label="Отметить задачу">✓</button>
              <span class="${tk.done ? "task-done-text" : ""}" style="word-break:break-word;${tk.priority && !tk.done ? "font-weight:600;" : ""}">${esc(tk.text)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
              <button class="btn btn-xs task-prio-btn ${tk.priority ? "active" : ""}" onclick="toggleTaskPriority('${tk.id}')" title="${tk.priority ? "Снять приоритет" : "Отметить приоритетом"}" aria-label="Приоритет задачи">${tk.priority ? "⭐" : "☆"}</button>
              <button class="btn btn-xs" onclick="openTaskEditModal('${tk.id}')" title="Редактировать" aria-label="Редактировать задачу">✎</button>
              <button class="btn btn-xs btn-danger" onclick="deleteTask('${tk.id}')" title="Удалить" aria-label="Удалить задачу">✕</button>
            </div>
          </div>
        `).join("") : `<div class="text-muted" style="font-size:12.5px;padding:4px 0;">Задач пока нет — добавь пару дел на день</div>`}
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">⚡ Привычки на сегодня</h2>
          <button class="btn btn-xs" onclick="goPage('habits')">Все / Вчера</button>
        </div>
        ${todayHabits.length ? todayHabits.map(h => renderHabitRow(h, t)).join("") : `<div class="empty-state">На сегодня привычек не запланировано</div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🏋️ Последняя тренировка и вес</h2>
          <button class="btn btn-xs" onclick="goPage('workouts')">Открыть</button>
        </div>
        ${lastWorkout ? `
          <div style="margin-bottom:10px;">
            <strong>${esc(lastWorkout.title)}</strong> <span class="text-muted">(${lastWorkout.date})</span>
            <div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">
              ${lastWorkout.exercises.map(ex => `<div style="font-size:13px;">• ${esc(ex.name)}: <b>${ex.sets}×${ex.reps}${ex.unit === "sec" ? "с" : ""}</b> ${ex.load ? `(${esc(ex.load)})` : ""}</div>`).join("")}
            </div>
          </div>
        ` : `<div class="empty-state">Пока нет тренировок</div>`}
        ${store.state.bodyMetrics.length ? (() => {
          const bm = [...store.state.bodyMetrics].sort((a,b) => b.date.localeCompare(a.date))[0];
          return `<div style="border-top:1px solid var(--border);padding-top:10px;display:flex;gap:14px;flex-wrap:wrap;font-size:13px;">
            <span>⚖️ Вес: <b>${bm.weight} кг</b></span>
            ${bm.fat ? `<span>Жир: <b>${bm.fat}%</b></span>` : ""}
            ${bm.muscle ? `<span>Мышцы: <b>${bm.muscle}%</b></span>` : ""}
            <span class="text-muted">(${bm.date})</span>
          </div>`;
        })() : ""}
      </div>
    </div>
  `;
}
