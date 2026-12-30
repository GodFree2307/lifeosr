// =========================================================================
// ДЕЙСТВИЯ: ИНСАЙТЫ, ВНЕШНИЙ ВИД, УВЕДОМЛЕНИЯ, БЭКАП И СБРОС
// =========================================================================
import { ACCENT_KEY, ACCENT_PRESETS, DATA_COLLECTIONS, LAST_BACKUP_KEY, BACKUP_REMIND_SNOOZE_KEY, PRIVACY_KEY, ALWAYS_PRIVACY_KEY } from "../constants.js";
import { todayISO, dateToLocalISO, calcSleepDurationMin, fmtDuration, utf8ByteLength, fmtBytes } from "../utils.js";
import {
  store,
  createEmptyState,
  stripDemoData,
  hasRealUserData,
  normalizeState,
  saveState,
  captureSnapshot,
  restoreUndoSnapshot
} from "../state.js";
import {
  getUpcomingAlerts,
  getWeekStartISO,
  getMonthlyReviewWithMoM,
  getWeeklyReviewWithWoW,
  fmtMoney
} from "../selectors.js";
import {
  openModal,
  closeModal,
  openConfirmModal,
  showToast,
  applyAccent,
  updatePrivacyUI
} from "../ui.js";

let renderFn = () => {};
export function registerSettingsRender(fn) {
  if (typeof fn === "function") renderFn = fn;
}

export function setInsightsMonth(m) {
  store.insightsMonth = /^\d{4}-\d{2}$/.test(m || "") ? m : todayISO().slice(0, 7);
  renderFn();
}

export function setInsightsScope(sc) {
  store.insightsScope = sc;
  renderFn();
}

export function setInsightsPeriodMode(mode) {
  store.insightsPeriodMode = mode === "week" ? "week" : "month";
  if (store.insightsPeriodMode === "week" && !/^\d{4}-\d{2}-\d{2}$/.test(store.insightsWeekStart || "")) {
    store.insightsWeekStart = getWeekStartISO(todayISO());
  }
  renderFn();
}

export function shiftInsightsWeek(deltaDays) {
  const curWk = getWeekStartISO(store.insightsWeekStart || todayISO());
  const d = new Date(curWk + "T00:00:00");
  d.setDate(d.getDate() + (Number(deltaDays) || 0));
  const nextIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const maxWk = getWeekStartISO(todayISO());
  store.insightsWeekStart = nextIso > maxWk ? maxWk : nextIso;
  renderFn();
}

function formatReviewLines(title, deltaLabel, review) {
  const { cur, deltas } = review;
  const base = cur.base;
  const fmtMoneyDelta = (v) => v === 0 ? "0" : `${v > 0 ? "+" : "−"}${fmtMoney(Math.abs(v), base)}`;
  const fmtPctDelta = (v) => v === null ? "" : ` (${v > 0 ? "+" : ""}${v}% ${deltaLabel})`;
  const fmtSleepDelta = (v) => v === null ? "" : ` (${v > 0 ? "+" : "−"}${Math.abs(v)}м ${deltaLabel})`;
  const fmtCountDelta = (v) => v === 0 ? "" : ` (${v > 0 ? "+" : ""}${v} ${deltaLabel})`;
  const fmtRatingDelta = (v) => v === null ? "" : ` (${v > 0 ? "+" : ""}${v.toFixed(2)} ${deltaLabel})`;

  const lines = [
    title,
    `Финансы: ${cur.sav >= 0 ? "+" : "−"}${fmtMoney(Math.abs(cur.sav), base)} (${fmtMoneyDelta(deltas.savDelta)} ${deltaLabel}) • Доходы: ${fmtMoney(cur.inc, base)}, Расходы: ${fmtMoney(cur.exp, base)}${cur.inc > 0 ? `, сбережения: ${cur.savRate}%` : ""}`,
    `Привычки: ${cur.habitPct}% (${cur.habitDone}/${cur.habitSched})${fmtPctDelta(deltas.habitPctDelta)}`,
    `Сон: ${cur.sleepNights ? fmtDuration(cur.avgSleepMin) : "—"} (ночей: ${cur.sleepNights}${cur.avgSleepQ ? `, качество: ${cur.avgSleepQ}/5` : ""})${fmtSleepDelta(deltas.sleepMinDelta)}`,
    `Спорт: ${cur.workoutsCount} трен.${fmtCountDelta(deltas.workoutsDelta)}${cur.tonnageKg > 0 ? `, тоннаж: ${Math.round(cur.tonnageKg)} кг` : ""}${cur.weightDelta !== null ? `, вес: ${cur.weightDelta > 0 ? "+" : ""}${cur.weightDelta} кг` : ""}`,
    `Настроение: ${cur.avgRating !== null ? `${cur.avgRating}/5` : "—"} (дней: ${cur.ratedDays})${fmtRatingDelta(deltas.ratingDelta)}`
  ];
  if (cur.topCategories && cur.topCategories.length) {
    lines.push(`Топ-3 расходов: ${cur.topCategories.map(c => `${c.category} — ${fmtMoney(c.amount, base)} (${c.pct}%)`).join("; ")}`);
  }
  if (cur.largestExpense) {
    const le = cur.largestExpense;
    lines.push(`Крупнейшая трата: ${fmtMoney(le.amountBase, base)} (${le.category}, ${le.date}${le.note ? ` — ${le.note}` : ""})`);
  }
  if (cur.bestDay) {
    lines.push(`Лучший день: ${cur.bestDay[0]} (${cur.bestDay[1].rating}/5)${cur.bestDay[1].note ? ` — «${cur.bestDay[1].note}»` : ""}`);
  }
  return lines.join("\n");
}

export function buildMonthlyReviewText(month = store.insightsMonth) {
  const review = getMonthlyReviewWithMoM(month);
  return formatReviewLines(`LifeOS — Итоги месяца (${review.month})`, "к пред. мес.", review);
}

export function buildWeeklyReviewText(weekStart = store.insightsWeekStart) {
  const review = getWeeklyReviewWithWoW(weekStart || todayISO());
  return formatReviewLines(`LifeOS — Итоги недели (${review.weekStart} — ${review.weekEnd})`, "к пред. нед.", review);
}

async function copyTextWithToast(text, successMsg, errMsg) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      throw new Error("Clipboard API unavailable");
    }
    showToast(successMsg, { type: "success", duration: 2800 });
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (!ok) throw new Error("execCommand failed");
      showToast(successMsg, { type: "success", duration: 2800 });
    } catch {
      showToast(errMsg, { type: "error" });
    }
  }
}

export async function copyInsightsReview() {
  if (store.insightsPeriodMode === "week") {
    await copyTextWithToast(buildWeeklyReviewText(store.insightsWeekStart), "Итоги недели скопированы", "Не удалось скопировать итоги недели");
  } else {
    await copyTextWithToast(buildMonthlyReviewText(store.insightsMonth), "Итоги месяца скопированы", "Не удалось скопировать итоги месяца");
  }
}

export async function copyMonthlyReview() {
  await copyTextWithToast(buildMonthlyReviewText(store.insightsMonth), "Итоги месяца скопированы", "Не удалось скопировать итоги месяца");
}

// --- Appearance & Accent Color ---
export function setAccentColor(key) {
  localStorage.setItem(ACCENT_KEY, key);
  applyAccent(key);
  openAppearanceModal();
}

async function sendLocalNotification(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.showNotification) {
        await reg.showNotification(title, { body, tag: "lifeos-daily-report", renotify: true });
        return true;
      }
    }
    new Notification(title, { body });
    return true;
  } catch (e) {
    try { new Notification(title, { body }); return true; } catch (e2) { return false; }
  }
}

export function checkBrowserNotifications() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const alerts = getUpcomingAlerts();
  const key = "lifeos_notified_v3_" + todayISO();
  if (alerts.length && !localStorage.getItem(key)) {
    alerts.slice(0, 4).forEach(al => {
      new Notification("LifeOS — Напоминание", { body: `${al.title}: ${al.text} (${al.amount})` });
    });
    localStorage.setItem(key, "1");
  }
}

export async function requestNotifPermission() {
  if (!("Notification" in window)) {
    showToast("Браузер не поддерживает уведомления.", { type: "error" });
    return;
  }
  const res = await Notification.requestPermission();
  if (res === "granted") {
    checkBrowserNotifications();
    renderFn();
    showToast("Уведомления включены!", { type: "success" });
  } else {
    showToast("Разрешение на уведомления не выдано.", { type: "warn" });
  }
}

export function checkDailyReportReminder() {
  const state = store.state;
  const enabled = Boolean(state.settings && state.settings.dailyReminderEnabled);
  if (!enabled) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const remTime = (state.settings && state.settings.dailyReminderTime) || "21:00";
  const [rh, rm] = remTime.split(":").map(Number);
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const targetMin = rh * 60 + rm;
  const t = todayISO();
  const notifKey = "lifeos_daily_report_notified_" + t;
  if (localStorage.getItem(notifKey)) return;
  if (nowMin >= targetMin) {
    const ch = state.dailyCheckins && state.dailyCheckins[t];
    const alreadyRated = ch && (ch.rating > 0 || (ch.note && ch.note.trim()));
    if (!alreadyRated) {
      sendLocalNotification("LifeOS — Отчёт за день", "Пора отметить привычки, записать сон и оценить сегодняшний день!");
      localStorage.setItem(notifKey, "1");
    }
  }
}

export async function saveDailyReminderSettings() {
  const enabled = document.getElementById("rem-enabled")?.checked || false;
  const time = document.getElementById("rem-time")?.value || "21:00";
  if (enabled && "Notification" in window && Notification.permission !== "granted") {
    const res = await Notification.requestPermission();
    if (res !== "granted") {
      showToast("Разрешите уведомления в настройках браузера, чтобы напоминания приходили.", { type: "warn" });
    }
  }
  store.state.settings.dailyReminderEnabled = enabled;
  store.state.settings.dailyReminderTime = time;
  store.state.settingsUpdatedAt = Date.now();
  saveState();
  checkDailyReportReminder();
  openAppearanceModal();
}

export async function testDailyReminder() {
  if (!("Notification" in window)) {
    showToast("Браузер не поддерживает уведомления.", { type: "error" });
    return;
  }
  if (Notification.permission !== "granted") {
    const res = await Notification.requestPermission();
    if (res !== "granted") {
      showToast("Нет разрешения на уведомления.", { type: "warn" });
      return;
    }
  }
  const ok = await sendLocalNotification("LifeOS — Тест отчёта за день", "Уведомления работают! Не забудь оценить сегодняшний день.");
  if (ok) showToast("Тестовое уведомление отправлено", { type: "success", duration: 2800 });
  else showToast("Не удалось показать уведомление — проверь настройки уведомлений для браузера.", { type: "error" });
}

export function setAlwaysStartPrivate(enabled) {
  const flag = Boolean(enabled);
  try { localStorage.setItem(ALWAYS_PRIVACY_KEY, flag ? "1" : "0"); } catch {}
  if (!store.state.settings) store.state.settings = {};
  store.state.settings.alwaysStartPrivate = flag;
  store.state.settingsUpdatedAt = Date.now();
  if (flag && !store.privacyMode) {
    store.privacyMode = true;
    try { localStorage.setItem(PRIVACY_KEY, "1"); } catch {}
    updatePrivacyUI();
  }
  saveState();
  openAppearanceModal();
}

export function openHotkeysModal() {
  const rows = [
    ["Ctrl/⌘ + K", "Глобальный поиск по разделам и записям"],
    ["↑ / ↓ и Enter", "Выбор и переход в результатах поиска"],
    ["1 – 6", "Переключение разделов (Обзор … Инсайты)"],
    ["N", "Новая финансовая операция"],
    ["P", "Включить / выключить режим приватности"],
    ["?", "Открыть эту шпаргалку"],
    ["Esc", "Закрыть модалку или меню быстрого добавления"]
  ];
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">⌨️ Горячие клавиши</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <div class="hotkeys-list">
      ${rows.map(([k, desc]) => `
        <div class="hotkey-row">
          <span style="font-size:13px;">${desc}</span>
          <kbd class="kbd-hint">${k}</kbd>
        </div>
      `).join("")}
    </div>
    <div class="text-muted" style="font-size:11.5px;margin-top:12px;">
      Хоткеи <kbd class="kbd-hint">1–6</kbd>, <kbd class="kbd-hint">N</kbd>, <kbd class="kbd-hint">P</kbd>, <kbd class="kbd-hint">?</kbd> работают вне полей ввода и при закрытых модалках.
    </div>
  `);
}

export function openAppearanceModal() {
  const curAccent = localStorage.getItem(ACCENT_KEY) || "indigo";
  const isDark = document.documentElement.dataset.theme === "dark";
  const remEnabled = Boolean(store.state.settings && store.state.settings.dailyReminderEnabled);
  const remTime = (store.state.settings && store.state.settings.dailyReminderTime) || "21:00";
  const alwaysPriv = Boolean(
    (typeof localStorage !== "undefined" && localStorage.getItem(ALWAYS_PRIVACY_KEY) === "1")
    || (store.state.settings && store.state.settings.alwaysStartPrivate)
  );
  const perm = ("Notification" in window) ? Notification.permission : "unsupported";

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">🎨 Внешний вид и уведомления</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <div class="field">
      <label>Тема оформления</label>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn ${isDark ? "btn-primary" : ""}" style="flex:1;" onclick="if(document.documentElement.dataset.theme!=='dark') toggleTheme(); openAppearanceModal();">🌙 Тёмная</button>
        <button type="button" class="btn ${!isDark ? "btn-primary" : ""}" style="flex:1;" onclick="if(document.documentElement.dataset.theme==='dark') toggleTheme(); openAppearanceModal();">☀️ Светлая</button>
      </div>
    </div>
    <div class="field">
      <label>Акцентный цвет</label>
      <div class="swatch-row">
        ${Object.entries(ACCENT_PRESETS).map(([k, p]) => `
          <button type="button" class="swatch-btn ${curAccent === k ? "active" : ""}" style="background:${isDark ? p.dark : p.light};" title="${p.name}" aria-label="${p.name}" onclick="setAccentColor('${k}')">
            ${curAccent === k ? "✓" : ""}
          </button>
        `).join("")}
      </div>
    </div>
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
      <div style="font-weight:600;margin-bottom:8px;">🙈 Приватность и удобство</div>
      <label style="margin:0 0 10px;display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
        <input type="checkbox" id="always-private-cb" style="width:auto;" ${alwaysPriv ? "checked" : ""} onchange="setAlwaysStartPrivate(this.checked)" />
        <span>Всегда запускать в режиме приватности</span>
      </label>
      <button type="button" class="btn btn-sm" onclick="openHotkeysModal()">⌨️ Горячие клавиши (?)</button>
    </div>
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
      <div style="font-weight:600;margin-bottom:8px;">🔔 Напоминание об отчёте за день</div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">
        <label style="margin:0;display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
          <input type="checkbox" id="rem-enabled" style="width:auto;" ${remEnabled ? "checked" : ""} onchange="saveDailyReminderSettings()" />
          <span>Напоминать каждый день</span>
        </label>
        <input type="time" id="rem-time" value="${remTime}" style="width:auto;" onchange="saveDailyReminderSettings()" />
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm" onclick="testDailyReminder()">🔔 Тест уведомления</button>
        <span class="text-muted" style="font-size:11.5px;">Статус браузера: <b>${perm === "granted" ? "Разрешено" : perm === "denied" ? "Заблокировано" : "Не запрошено"}</b></span>
      </div>
      <div class="text-muted" style="font-size:11.5px;margin-top:8px;line-height:1.4;">
        Срабатывает после выбранного времени, если отчёт за день ещё не заполнен (пока приложение открыто или при его открытии).
      </div>
    </div>
  `);
}

// --- Backup, Import & Reset ---
export function openBackupModal() {
  const s = store.state;
  const bytes = utf8ByteLength(JSON.stringify(s));
  const maxBytes = 950000;
  const pct = Math.min(100, Math.round((bytes / maxBytes) * 100));
  const barColor = pct >= 90 ? "var(--red)" : pct >= 70 ? "var(--amber)" : "var(--green)";
  const cutoff = Date.now() - 30 * 86400000;
  const staleDeletedCount = Object.values(s.deletedIds || {}).filter(ts => Number(ts) > 0 && Number(ts) < cutoff).length;
  const lastBackupTs = Number((typeof localStorage !== "undefined" && localStorage.getItem(LAST_BACKUP_KEY)) || 0);
  const lastBackupStr = lastBackupTs > 0 ? new Date(lastBackupTs).toLocaleString("ru-RU") : "Ещё не делался";

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">💾 Резервная копия (JSON)</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <div class="backup-stats">
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <span>Размер данных (облако): <b>${fmtBytes(bytes)}</b> / 950 КБ</span>
        <span class="text-muted">${pct}%</span>
      </div>
      <div class="progress-bar" style="margin-bottom:8px;">
        <div class="progress-fill" style="width:${pct}%;background:${barColor};"></div>
      </div>
      <div class="text-muted" style="font-size:12px;margin-bottom:4px;">
        Счетов: <b>${(s.accounts || []).length}</b> • Операций: <b>${(s.transactions || []).length}</b> • Привычек: <b>${(s.habits || []).length}</b> • Тренировок: <b>${(s.workouts || []).length}</b> • Снов: <b>${(s.sleepLogs || []).length}</b>
      </div>
      <div class="text-muted" style="font-size:12px;">Последний бэкап JSON: <b>${lastBackupStr}</b></div>
      ${staleDeletedCount > 0 ? `<button type="button" class="btn btn-xs" style="margin-top:8px;" onclick="pruneDeletedIds()">🧹 Очистить старые метки (${staleDeletedCount})</button>` : ""}
    </div>
    <p style="margin-top:0;color:var(--text-muted);font-size:13px;">Можно скачать все данные в файл или восстановить из бэкапа.</p>
    <div class="stack" style="gap:10px;">
      <button class="btn btn-primary" onclick="exportJSON()">⬇️ Скачать бэкап (JSON)</button>
      <button class="btn" onclick="openCsvImportModal()">📥 Импорт операций (CSV)</button>
      <button class="btn" onclick="exportTransactionsCSV(false)">📊 Экспорт операций (CSV для Excel)</button>
      <div>
        <label>Восстановить из файла JSON</label>
        <input type="file" accept=".json" onchange="importJSON(event)" />
      </div>
      <button class="btn btn-danger" onclick="resetDemoData()">🗑️ Очистить все данные</button>
    </div>
  `);
}

export function pruneDeletedIds() {
  const cutoff = Date.now() - 30 * 86400000;
  const del = store.state.deletedIds || {};
  let removed = 0;
  Object.keys(del).forEach(k => {
    if (Number(del[k]) > 0 && Number(del[k]) < cutoff) {
      delete del[k];
      removed++;
    }
  });
  store.state.deletedIds = del;
  if (removed > 0) saveState(true);
  openBackupModal();
  showToast(removed > 0 ? `Очищено старых меток удаления: ${removed}` : "Старых меток удаления нет", { type: "info", duration: 2800 });
}

export function snoozeBackupReminder() {
  try {
    localStorage.setItem(BACKUP_REMIND_SNOOZE_KEY, String(Date.now() + 7 * 86400000));
  } catch {}
  renderFn();
  showToast("Напоминание о бэкапе отложено на 7 дней", { type: "info", duration: 2800 });
}

export function exportJSON() {
  const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `lifeos-backup-${todayISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.now())); } catch {}
  renderFn();
  showToast("Резервная копия JSON скачана", { type: "success", duration: 2800 });
}

export function importJSON(e) {
  const input = e.target;
  const file = input.files && input.files[0];
  if (!file) return;
  input.value = "";

  openConfirmModal({
    title: "Восстановить из JSON?",
    message: `Текущие данные будут заменены данными из файла «${file.name}». После восстановления можно отменить замену.`,
    confirmText: "Восстановить",
    danger: true,
    onConfirm: () => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.settings || !Array.isArray(parsed.accounts)) {
            throw new Error("Неверный формат файла");
          }
          const snap = captureSnapshot();
          const now = Date.now();
          const next = normalizeState(parsed);
          const deletedIds = { ...(store.state.deletedIds || {}), ...(next.deletedIds || {}) };
          DATA_COLLECTIONS.forEach(k => {
            const nextIds = new Set((next[k] || []).map(item => item.id));
            (store.state[k] || []).forEach(oldItem => {
              if (oldItem && oldItem.id && !nextIds.has(oldItem.id)) {
                deletedIds[oldItem.id] = now;
              }
            });
            (next[k] || []).forEach(item => {
              item.updatedAt = Math.max(item.updatedAt || 0, now);
              if (k === "habits" && item.logs) {
                if (!item.logUpdatedAt || typeof item.logUpdatedAt !== "object") item.logUpdatedAt = {};
                Object.keys(item.logs).forEach(d => {
                  item.logUpdatedAt[d] = Math.max(item.logUpdatedAt[d] || 0, now);
                });
              }
            });
          });
          next.deletedIds = deletedIds;
          next.isDemo = false;
          next.settingsUpdatedAt = now;
          store.state = next;
          saveState();
          showToast("Данные успешно восстановлены из JSON", {
            type: "success",
            undo: () => restoreUndoSnapshot(snap)
          });
        } catch (err) {
          showToast("Ошибка импорта: " + err.message, { type: "error" });
        }
      };
      reader.onerror = () => {
        showToast("Не удалось прочитать файл.", { type: "error" });
      };
      reader.readAsText(file);
    }
  });
}

export function clearDemoNow() {
  const snap = captureSnapshot();
  if (hasRealUserData(store.state)) {
    store.state = stripDemoData(store.state);
    saveState(true);
  } else {
    store.state = createEmptyState(store.state.settings);
    saveState(false);
  }
  showToast("Демо-данные очищены", {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

export function resetDemoData() {
  openConfirmModal({
    title: "Очистить все данные?",
    message: "Все счета, операции, привычки, тренировки, замеры и записи сна будут удалены. Вы сможете отменить это действие сразу после очистки.",
    confirmText: "Очистить всё",
    danger: true,
    onConfirm: () => {
      const snap = captureSnapshot();
      const now = Date.now();
      const deletedIds = { ...(store.state.deletedIds || {}) };
      DATA_COLLECTIONS.forEach(k => {
        (store.state[k] || []).forEach(item => {
          if (item && item.id) deletedIds[item.id] = now;
        });
      });
      const clearedCheckins = {};
      Object.keys(store.state.dailyCheckins || {}).forEach(d => {
        clearedCheckins[d] = { rating: 0, note: "", updatedAt: now };
      });
      const cleanSettings = { ...(store.state.settings || {}), defaultAccountId: "" };
      const next = createEmptyState(cleanSettings);
      next.deletedIds = deletedIds;
      next.dailyCheckins = clearedCheckins;
      next.settingsUpdatedAt = now;
      next.updatedAt = now;
      store.state = next;
      saveState();
      showToast("Все данные очищены", {
        type: "info",
        undo: () => restoreUndoSnapshot(snap)
      });
    }
  });
}
