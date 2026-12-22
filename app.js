// =========================================================================
// LifeOS — Точка входа (ES-модули, zero-build)
// =========================================================================
import { THEME_KEY, ACCENT_KEY } from "./js/constants.js";
import { todayISO } from "./js/utils.js";
import { store, registerStateHooks } from "./js/state.js";
import {
  registerOnCloseModal,
  registerUiRender,
  closeModal,
  executePendingConfirm,
  toggleFab,
  applyAccent,
  toggleTheme,
  updatePrivacyUI,
  togglePrivacy,
  showSleepTip,
  hideSleepTip
} from "./js/ui.js";
import {
  registerSyncRender,
  updateSyncUI,
  initSync,
  scheduleCloudPush,
  setSyncModalTab,
  openSyncModal,
  signInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  resetPasswordEmail,
  signOutAccount,
  migrateLegacyCodeToAccount,
  applySyncCode,
  disconnectSync,
  syncNow,
  generateStrongSyncCode
} from "./js/sync.js";

import { renderDashboard } from "./js/pages/dashboard.js";
import { renderFinance } from "./js/pages/finance.js";
import { renderHabits } from "./js/pages/habits.js";
import { renderWorkouts } from "./js/pages/workouts.js";
import { renderSleep } from "./js/pages/sleep.js";
import { renderInsights } from "./js/pages/insights.js";

import * as financeActions from "./js/actions/financeActions.js";
import * as habitsActions from "./js/actions/habitsActions.js";
import * as workoutsActions from "./js/actions/workoutsActions.js";
import * as sleepActions from "./js/actions/sleepActions.js";
import * as settingsActions from "./js/actions/settingsActions.js";

// --- Offline Service Worker ---
if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(err => console.warn("SW register skipped:", err));
  });
}

// --- Core Render & Navigation ---
function render() {
  const main = document.getElementById("app-main");
  if (!main) return;
  if (store.currentPage === "dashboard") main.innerHTML = renderDashboard();
  else if (store.currentPage === "finance") main.innerHTML = renderFinance();
  else if (store.currentPage === "habits") main.innerHTML = renderHabits();
  else if (store.currentPage === "workouts") main.innerHTML = renderWorkouts();
  else if (store.currentPage === "sleep") main.innerHTML = renderSleep();
  else if (store.currentPage === "insights") main.innerHTML = renderInsights();
}

function goPage(page) {
  habitsActions.flushUnsavedDayNote();
  hideSleepTip();
  store.currentPage = page;
  document.querySelectorAll(".nav-btn, .mobile-nav-btn").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// --- Register cross-module hooks (keeps import graph acyclic) ---
registerStateHooks({ onRender: render, onSaveCloud: scheduleCloudPush });
registerOnCloseModal(workoutsActions.stopRestTimerInternal);
registerUiRender(render);
registerSyncRender(render);
financeActions.registerFinanceRender(render);
habitsActions.registerHabitsRender(render);
workoutsActions.registerWorkoutsRender(render);
sleepActions.registerSleepRender(render);
settingsActions.registerSettingsRender(render);

// --- Bind inline DOM handlers on window ---
Object.assign(window, {
  goPage,
  closeModal,
  executePendingConfirm,
  toggleFab,
  toggleTheme,
  togglePrivacy,
  showSleepTip,
  hideSleepTip,

  // Sync & Auth
  openSyncModal,
  setSyncModalTab,
  syncNow,
  signInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  resetPasswordEmail,
  signOutAccount,
  migrateLegacyCodeToAccount,
  applySyncCode,
  disconnectSync,
  generateStrongSyncCode,
  initFirebaseSync: initSync,

  // Finance
  setFinanceTab: financeActions.setFinanceTab,
  setAnalyticsMonth: financeActions.setAnalyticsMonth,
  setHistoryFilter: financeActions.setHistoryFilter,
  changeBaseCurrency: financeActions.changeBaseCurrency,
  toggleArchivedAccounts: financeActions.toggleArchivedAccounts,
  toggleArchiveAccount: financeActions.toggleArchiveAccount,
  setDefaultAccount: financeActions.setDefaultAccount,
  openAccountModal: financeActions.openAccountModal,
  saveAccount: financeActions.saveAccount,
  deleteAccount: financeActions.deleteAccount,
  openTxModal: financeActions.openTxModal,
  onTxTypeChange: financeActions.onTxTypeChange,
  updateTxConversion: financeActions.updateTxConversion,
  updateTxConvFromRate: financeActions.updateTxConvFromRate,
  saveTx: financeActions.saveTx,
  deleteTx: financeActions.deleteTx,
  fetchLiveRates: financeActions.fetchLiveRates,
  openRatesModal: financeActions.openRatesModal,
  saveRates: financeActions.saveRates,
  openBudgetModal: financeActions.openBudgetModal,
  saveBudget: financeActions.saveBudget,
  deleteBudget: financeActions.deleteBudget,
  openGoalModal: financeActions.openGoalModal,
  saveGoal: financeActions.saveGoal,
  openTopUpGoalModal: financeActions.openTopUpGoalModal,
  confirmTopUpGoal: financeActions.confirmTopUpGoal,
  deleteGoal: financeActions.deleteGoal,
  openRecurringModal: financeActions.openRecurringModal,
  saveRecurring: financeActions.saveRecurring,
  runRecurring: financeActions.runRecurring,
  deleteRecurring: financeActions.deleteRecurring,
  openDebtModal: financeActions.openDebtModal,
  saveDebt: financeActions.saveDebt,
  openPayDebtModal: financeActions.openPayDebtModal,
  confirmPayDebt: financeActions.confirmPayDebt,
  deleteDebt: financeActions.deleteDebt,
  openQuickExpenseModal: financeActions.openQuickExpenseModal,
  saveQuickExpense: financeActions.saveQuickExpense,
  runQuickExpense: financeActions.runQuickExpense,
  deleteQuickExpense: financeActions.deleteQuickExpense,
  exportTransactionsCSV: financeActions.exportTransactionsCSV,

  // Habits & Tasks
  onDayNoteInput: habitsActions.onDayNoteInput,
  setHabitDate: habitsActions.setHabitDate,
  shiftHabitDate: habitsActions.shiftHabitDate,
  toggleHabit: habitsActions.toggleHabit,
  stepHabit: habitsActions.stepHabit,
  deleteHabit: habitsActions.deleteHabit,
  setHabitChartDays: habitsActions.setHabitChartDays,
  setDayRating: habitsActions.setDayRating,
  saveDayNote: habitsActions.saveDayNote,
  setHeatmapMode: habitsActions.setHeatmapMode,
  openHabitModal: habitsActions.openHabitModal,
  saveHabit: habitsActions.saveHabit,
  addTask: habitsActions.addTask,
  toggleTask: habitsActions.toggleTask,
  deleteTask: habitsActions.deleteTask,
  clearDoneTasks: habitsActions.clearDoneTasks,

  // Workouts & Body
  setSelectedExercise: workoutsActions.setSelectedExercise,
  setRestPreset: workoutsActions.setRestPreset,
  toggleRestTimer: workoutsActions.toggleRestTimer,
  resetRestTimer: workoutsActions.resetRestTimer,
  startExerciseTimer: workoutsActions.startExerciseTimer,
  toggleExUnitUI: workoutsActions.toggleExUnitUI,
  updateExPrevHint: workoutsActions.updateExPrevHint,
  addExRow: workoutsActions.addExRow,
  openWorkoutModal: workoutsActions.openWorkoutModal,
  saveWorkout: workoutsActions.saveWorkout,
  deleteWorkout: workoutsActions.deleteWorkout,
  openTemplateModal: workoutsActions.openTemplateModal,
  saveTemplate: workoutsActions.saveTemplate,
  deleteTemplate: workoutsActions.deleteTemplate,
  openBodyModal: workoutsActions.openBodyModal,
  saveBodyMetric: workoutsActions.saveBodyMetric,
  deleteBodyMetric: workoutsActions.deleteBodyMetric,
  openTargetWeightModal: workoutsActions.openTargetWeightModal,
  saveTargetWeight: workoutsActions.saveTargetWeight,
  clearTargetWeight: workoutsActions.clearTargetWeight,
  setTargetWeightPrompt: workoutsActions.setTargetWeightPrompt,

  // Sleep
  setSleepMonth: sleepActions.setSleepMonth,
  selectSleepQuality: sleepActions.selectSleepQuality,
  scrollWheelTo: sleepActions.scrollWheelTo,
  onWheelScroll: sleepActions.onWheelScroll,
  openSleepModal: sleepActions.openSleepModal,
  saveSleep: sleepActions.saveSleep,
  deleteSleep: sleepActions.deleteSleep,

  // Settings, Insights, Backup & Notifications
  setInsightsMonth: settingsActions.setInsightsMonth,
  setInsightsScope: settingsActions.setInsightsScope,
  openAppearanceModal: settingsActions.openAppearanceModal,
  setAccentColor: settingsActions.setAccentColor,
  requestNotifPermission: settingsActions.requestNotifPermission,
  saveDailyReminderSettings: settingsActions.saveDailyReminderSettings,
  testDailyReminder: settingsActions.testDailyReminder,
  openBackupModal: settingsActions.openBackupModal,
  exportJSON: settingsActions.exportJSON,
  importJSON: settingsActions.importJSON,
  clearDemoNow: settingsActions.clearDemoNow,
  resetDemoData: settingsActions.resetDemoData
});

// --- Navigation listeners ---
document.querySelectorAll(".nav-btn, .mobile-nav-btn").forEach(b => {
  b.addEventListener("click", () => goPage(b.dataset.page));
});

// --- Restore saved theme, accent, privacy ---
const savedTheme = localStorage.getItem(THEME_KEY);
if (savedTheme) {
  document.documentElement.dataset.theme = savedTheme;
  const meta = document.getElementById("meta-theme-color");
  if (meta) meta.content = savedTheme === "dark" ? "#0f1117" : "#f3f5fa";
}
applyAccent(localStorage.getItem(ACCENT_KEY) || "indigo");
updatePrivacyUI();

// --- Global keyboard, tooltip dismiss & midnight rollover ---
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const modal = document.getElementById("modal-backdrop");
    if (modal && modal.classList.contains("open")) closeModal();
    else {
      const fabMenu = document.getElementById("fab-menu");
      if (fabMenu && fabMenu.classList.contains("open")) toggleFab(false);
    }
    hideSleepTip();
  }
});
document.addEventListener("pointerdown", (e) => {
  if (!e.target || !e.target.closest || !e.target.closest("[data-tip]")) hideSleepTip();
});
window.addEventListener("scroll", hideSleepTip, { passive: true });

let lastKnownToday = todayISO();
function checkMidnightRollover() {
  const nowToday = todayISO();
  if (nowToday === lastKnownToday) return;
  const oldMonth = lastKnownToday.slice(0, 7);
  const newMonth = nowToday.slice(0, 7);
  if (store.habitDate === lastKnownToday) store.habitDate = nowToday;
  if (store.sleepMonth === oldMonth) store.sleepMonth = newMonth;
  if (store.analyticsMonth === oldMonth) store.analyticsMonth = newMonth;
  if (store.insightsMonth === oldMonth) store.insightsMonth = newMonth;
  lastKnownToday = nowToday;
  render();
  settingsActions.checkBrowserNotifications();
}

// --- Start app ---
render();
updateSyncUI();
settingsActions.checkBrowserNotifications();
settingsActions.checkDailyReportReminder();
setInterval(() => {
  checkMidnightRollover();
  settingsActions.checkDailyReportReminder();
}, 60000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    checkMidnightRollover();
    settingsActions.checkDailyReportReminder();
    if (workoutsActions.isRestTimerRunning()) workoutsActions.syncRestTimerTick();
  }
});
initSync();
