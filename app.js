// =========================================================================
// LifeOS — Точка входа (ES-модули, zero-build)
// =========================================================================
import { THEME_KEY, ACCENT_KEY } from "./js/constants.js";
import { todayISO, parseActionHash } from "./js/utils.js";
import { store, registerStateHooks } from "./js/state.js";
import {
  registerOnCloseModal,
  registerUiRender,
  requestCloseModal,
  dismissModalDirtyPrompt,
  closeModal,
  executePendingConfirm,
  showToast,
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

import * as financeMetaActions from "./js/actions/financeMetaActions.js";
import * as financeAccountActions from "./js/actions/financeAccountActions.js";
import * as financeTxActions from "./js/actions/financeTxActions.js";
import * as financePlanActions from "./js/actions/financePlanActions.js";
import * as habitsActions from "./js/actions/habitsActions.js";
import * as workoutsActions from "./js/actions/workoutsActions.js";
import * as sleepActions from "./js/actions/sleepActions.js";
import * as settingsActions from "./js/actions/settingsActions.js";
import * as searchActions from "./js/actions/searchActions.js";

// --- Offline Service Worker + update toast ---
if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then(reg => {
      reg.addEventListener("updatefound", () => {
        const nextWorker = reg.installing;
        if (!nextWorker) return;
        nextWorker.addEventListener("statechange", () => {
          if (nextWorker.state === "installed" && navigator.serviceWorker.controller) {
            showToast("Доступно обновление LifeOS — обновите страницу", { type: "info", duration: 8000 });
          }
        });
      });
    }).catch(err => console.warn("SW register skipped:", err));
  });
}

const VALID_PAGES = new Set(["dashboard", "finance", "habits", "workouts", "sleep", "insights"]);
const VALID_FINANCE_TABS = new Set(["overview", "history", "analytics", "calendar", "goals", "recurring", "debts"]);

// --- URL Hash Routing ---
function getCurrentRouteHash() {
  if (store.currentPage === "finance") {
    return `#finance/${store.financeTab || "overview"}`;
  }
  return `#${store.currentPage || "dashboard"}`;
}

function syncUrlHash(replace = false) {
  const target = getCurrentRouteHash();
  if (window.location.hash === target) return;
  if (replace && window.history && window.history.replaceState) {
    window.history.replaceState(null, "", target);
  } else if (window.history && window.history.pushState) {
    window.history.pushState(null, "", target);
  } else {
    window.location.hash = target;
  }
}

function updateActiveNavButtons() {
  document.querySelectorAll(".nav-btn, .mobile-nav-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.page === store.currentPage);
  });
}

let pendingShortcutAction = null;

function runShortcutAction(action) {
  if (action === "tx") financeTxActions.openTxModal();
  else if (action === "sleep") sleepActions.openSleepModal();
  else if (action === "workout") workoutsActions.openWorkoutModal();
}

function applyHashRoute() {
  const act = parseActionHash(window.location.hash);
  if (act) {
    store.currentPage = act.page;
    pendingShortcutAction = act.action;
    updateActiveNavButtons();
    syncUrlHash(true);
    return true;
  }
  const raw = (window.location.hash || "").replace(/^#\/?/, "").trim().toLowerCase();
  if (!raw) return false;
  const [page, tab] = raw.split("/");
  if (!VALID_PAGES.has(page)) return false;
  store.currentPage = page;
  if (page === "finance" && tab && VALID_FINANCE_TABS.has(tab)) {
    store.financeTab = tab;
  }
  updateActiveNavButtons();
  return true;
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

function goPage(page, pushHash = true) {
  if (!VALID_PAGES.has(page)) return;
  habitsActions.flushUnsavedDayNote();
  hideSleepTip();
  store.currentPage = page;
  updateActiveNavButtons();
  if (pushHash) syncUrlHash(false);
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openDayInHabits(iso) {
  goPage("habits");
  habitsActions.setHabitDate(iso);
}

function setFinanceTabAndHash(t) {
  if (!VALID_FINANCE_TABS.has(t)) return;
  financeMetaActions.setFinanceTab(t);
  syncUrlHash(false);
}

function openHistoryForCategoryAndHash(cat, month) {
  financeMetaActions.openHistoryForCategory(cat, month);
  syncUrlHash(false);
}

// --- Register cross-module hooks (keeps import graph acyclic) ---
registerStateHooks({ onRender: render, onSaveCloud: scheduleCloudPush });
registerOnCloseModal(workoutsActions.stopRestTimerInternal);
registerUiRender(render);
registerSyncRender(render);
financeMetaActions.registerFinanceRender(render);
habitsActions.registerHabitsRender(render);
workoutsActions.registerWorkoutsRender(render);
sleepActions.registerSleepRender(render);
settingsActions.registerSettingsRender(render);
searchActions.registerSearchNav({
  goPage,
  setFinanceTab: setFinanceTabAndHash,
  setHabitDate: habitsActions.setHabitDate
});

// --- Bind inline DOM handlers on window ---
Object.assign(window, {
  goPage,
  openDayInHabits,
  closeModal,
  requestCloseModal,
  dismissModalDirtyPrompt,
  executePendingConfirm,
  toggleFab,
  toggleTheme,
  togglePrivacy,
  showSleepTip,
  hideSleepTip,

  // Global Search
  openSearchModal: searchActions.openSearchModal,
  onSearchInput: searchActions.onSearchInput,
  onSearchKeyDown: searchActions.onSearchKeyDown,
  searchJump: searchActions.searchJump,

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
  setFinanceTab: setFinanceTabAndHash,
  setAnalyticsMonth: financeMetaActions.setAnalyticsMonth,
  setNetWorthMonths: financeMetaActions.setNetWorthMonths,
  setHistoryFilter: financeMetaActions.setHistoryFilter,
  resetHistoryFilters: financeMetaActions.resetHistoryFilters,
  showMoreHistory: financeMetaActions.showMoreHistory,
  showAllHistory: financeMetaActions.showAllHistory,
  openHistoryForCategory: openHistoryForCategoryAndHash,
  openCategoryManagerModal: financeMetaActions.openCategoryManagerModal,
  renameCategory: financeMetaActions.renameCategory,
  changeBaseCurrency: financeMetaActions.changeBaseCurrency,
  toggleArchivedAccounts: financeAccountActions.toggleArchivedAccounts,
  toggleArchiveAccount: financeAccountActions.toggleArchiveAccount,
  setDefaultAccount: financeAccountActions.setDefaultAccount,
  openAccountModal: financeAccountActions.openAccountModal,
  saveAccount: financeAccountActions.saveAccount,
  deleteAccount: financeAccountActions.deleteAccount,
  openReconcileModal: financeAccountActions.openReconcileModal,
  onReconcileInput: financeAccountActions.onReconcileInput,
  confirmReconcileAccount: financeAccountActions.confirmReconcileAccount,
  openTxModal: financeTxActions.openTxModal,
  duplicateTx: financeTxActions.duplicateTx,
  onTxTypeChange: financeTxActions.onTxTypeChange,
  updateTxConversion: financeTxActions.updateTxConversion,
  updateTxConvFromRate: financeTxActions.updateTxConvFromRate,
  saveTx: financeTxActions.saveTx,
  deleteTx: financeTxActions.deleteTx,
  fetchLiveRates: financeAccountActions.fetchLiveRates,
  openRatesModal: financeAccountActions.openRatesModal,
  saveRates: financeAccountActions.saveRates,
  openBudgetModal: financePlanActions.openBudgetModal,
  saveBudget: financePlanActions.saveBudget,
  deleteBudget: financePlanActions.deleteBudget,
  openGoalModal: financePlanActions.openGoalModal,
  saveGoal: financePlanActions.saveGoal,
  openTopUpGoalModal: financePlanActions.openTopUpGoalModal,
  confirmTopUpGoal: financePlanActions.confirmTopUpGoal,
  deleteGoal: financePlanActions.deleteGoal,
  onRecurringFreqChange: financePlanActions.onRecurringFreqChange,
  openRecurringModal: financePlanActions.openRecurringModal,
  saveRecurring: financePlanActions.saveRecurring,
  runRecurring: financePlanActions.runRecurring,
  runDueRecurring: financePlanActions.runDueRecurring,
  deleteRecurring: financePlanActions.deleteRecurring,
  onDebtDirectionChange: financePlanActions.onDebtDirectionChange,
  openDebtModal: financePlanActions.openDebtModal,
  saveDebt: financePlanActions.saveDebt,
  openPayDebtModal: financePlanActions.openPayDebtModal,
  confirmPayDebt: financePlanActions.confirmPayDebt,
  deleteDebt: financePlanActions.deleteDebt,
  openQuickExpenseModal: financePlanActions.openQuickExpenseModal,
  saveQuickExpense: financePlanActions.saveQuickExpense,
  runQuickExpense: financePlanActions.runQuickExpense,
  deleteQuickExpense: financePlanActions.deleteQuickExpense,
  exportTransactionsCSV: financeTxActions.exportTransactionsCSV,
  openCsvImportModal: financeTxActions.openCsvImportModal,
  onCsvFileSelected: financeTxActions.onCsvFileSelected,
  updateCsvWizardOption: financeTxActions.updateCsvWizardOption,
  updateCsvColumnMap: financeTxActions.updateCsvColumnMap,
  confirmCsvImport: financeTxActions.confirmCsvImport,

  // Habits & Tasks
  onDayNoteInput: habitsActions.onDayNoteInput,
  setDiaryFilter: habitsActions.setDiaryFilter,
  setHabitDate: habitsActions.setHabitDate,
  shiftHabitDate: habitsActions.shiftHabitDate,
  toggleHabit: habitsActions.toggleHabit,
  stepHabit: habitsActions.stepHabit,
  completeHabitCounter: habitsActions.completeHabitCounter,
  toggleArchiveHabit: habitsActions.toggleArchiveHabit,
  moveHabitOrder: habitsActions.moveHabitOrder,
  openHabitDetailModal: habitsActions.openHabitDetailModal,
  onHabitSchedChange: habitsActions.onHabitSchedChange,
  deleteHabit: habitsActions.deleteHabit,
  setHabitChartDays: habitsActions.setHabitChartDays,
  setDayRating: habitsActions.setDayRating,
  saveDayNote: habitsActions.saveDayNote,
  setHeatmapMode: habitsActions.setHeatmapMode,
  openHabitModal: habitsActions.openHabitModal,
  saveHabit: habitsActions.saveHabit,
  addTask: habitsActions.addTask,
  rescheduleOverdueTasks: habitsActions.rescheduleOverdueTasks,
  toggleTask: habitsActions.toggleTask,
  toggleTaskPriority: habitsActions.toggleTaskPriority,
  openTaskEditModal: habitsActions.openTaskEditModal,
  saveTaskEdit: habitsActions.saveTaskEdit,
  deleteTask: habitsActions.deleteTask,
  clearDoneTasks: habitsActions.clearDoneTasks,

  // Workouts & Body
  setSelectedExercise: workoutsActions.setSelectedExercise,
  setExerciseMetric: workoutsActions.setExerciseMetric,
  setBodyChartMetric: workoutsActions.setBodyChartMetric,
  setRestPreset: workoutsActions.setRestPreset,
  toggleRestTimer: workoutsActions.toggleRestTimer,
  resetRestTimer: workoutsActions.resetRestTimer,
  adjustRestTimer: workoutsActions.adjustRestTimer,
  syncExSetChips: workoutsActions.syncExSetChips,
  toggleExSetChip: workoutsActions.toggleExSetChip,
  startExerciseTimer: workoutsActions.startExerciseTimer,
  toggleExUnitUI: workoutsActions.toggleExUnitUI,
  updateExPrevHint: workoutsActions.updateExPrevHint,
  addExRow: workoutsActions.addExRow,
  openWorkoutModal: workoutsActions.openWorkoutModal,
  saveWorkout: workoutsActions.saveWorkout,
  duplicateWorkout: workoutsActions.duplicateWorkout,
  saveWorkoutAsTemplate: workoutsActions.saveWorkoutAsTemplate,
  deleteWorkout: workoutsActions.deleteWorkout,
  openTemplateModal: workoutsActions.openTemplateModal,
  saveTemplate: workoutsActions.saveTemplate,
  deleteTemplate: workoutsActions.deleteTemplate,
  openBodyModal: workoutsActions.openBodyModal,
  saveBodyMetric: workoutsActions.saveBodyMetric,
  deleteBodyMetric: workoutsActions.deleteBodyMetric,
  openWorkoutGoalModal: workoutsActions.openWorkoutGoalModal,
  saveWorkoutGoal: workoutsActions.saveWorkoutGoal,
  openTargetWeightModal: workoutsActions.openTargetWeightModal,
  saveTargetWeight: workoutsActions.saveTargetWeight,
  clearTargetWeight: workoutsActions.clearTargetWeight,
  setTargetWeightPrompt: workoutsActions.setTargetWeightPrompt,

  // Sleep
  setSleepMonth: sleepActions.setSleepMonth,
  setSleepAxisMode: sleepActions.setSleepAxisMode,
  openSleepModalForDate: sleepActions.openSleepModalForDate,
  startSleepTracking: sleepActions.startSleepTracking,
  finishSleepTracking: sleepActions.finishSleepTracking,
  cancelSleepTracking: sleepActions.cancelSleepTracking,
  addCustomSleepTag: sleepActions.addCustomSleepTag,
  removeCustomSleepTag: sleepActions.removeCustomSleepTag,
  selectSleepQuality: sleepActions.selectSleepQuality,
  scrollWheelTo: sleepActions.scrollWheelTo,
  onWheelScroll: sleepActions.onWheelScroll,
  openSleepModal: sleepActions.openSleepModal,
  saveSleep: sleepActions.saveSleep,
  deleteSleep: sleepActions.deleteSleep,
  openSleepGoalModal: sleepActions.openSleepGoalModal,
  saveSleepGoal: sleepActions.saveSleepGoal,

  // Settings, Insights, Backup & Notifications
  setInsightsMonth: settingsActions.setInsightsMonth,
  setInsightsScope: settingsActions.setInsightsScope,
  setInsightsPeriodMode: settingsActions.setInsightsPeriodMode,
  shiftInsightsWeek: settingsActions.shiftInsightsWeek,
  copyInsightsReview: settingsActions.copyInsightsReview,
  copyMonthlyReview: settingsActions.copyMonthlyReview,
  openAppearanceModal: settingsActions.openAppearanceModal,
  setAlwaysStartPrivate: settingsActions.setAlwaysStartPrivate,
  openHotkeysModal: settingsActions.openHotkeysModal,
  setAccentColor: settingsActions.setAccentColor,
  requestNotifPermission: settingsActions.requestNotifPermission,
  saveDailyReminderSettings: settingsActions.saveDailyReminderSettings,
  testDailyReminder: settingsActions.testDailyReminder,
  openBackupModal: settingsActions.openBackupModal,
  snoozeBackupReminder: settingsActions.snoozeBackupReminder,
  pruneDeletedIds: settingsActions.pruneDeletedIds,
  exportJSON: settingsActions.exportJSON,
  importJSON: settingsActions.importJSON,
  clearDemoNow: settingsActions.clearDemoNow,
  resetDemoData: settingsActions.resetDemoData
});

// --- Navigation listeners ---
document.querySelectorAll(".nav-btn, .mobile-nav-btn").forEach(b => {
  b.addEventListener("click", () => goPage(b.dataset.page));
});
const onBrowserRouteChange = () => {
  if (applyHashRoute()) {
    habitsActions.flushUnsavedDayNote();
    hideSleepTip();
    render();
    if (pendingShortcutAction) {
      const act = pendingShortcutAction;
      pendingShortcutAction = null;
      requestAnimationFrame(() => runShortcutAction(act));
    }
  }
};
window.addEventListener("hashchange", onBrowserRouteChange);
window.addEventListener("popstate", onBrowserRouteChange);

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
const HOTKEY_PAGES = ["dashboard", "finance", "habits", "workouts", "sleep", "insights"];
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === "k") {
    e.preventDefault();
    searchActions.openSearchModal();
    return;
  }
  if (e.key === "Escape") {
    const modal = document.getElementById("modal-backdrop");
    if (modal && modal.classList.contains("open")) requestCloseModal(true);
    else {
      const fabMenu = document.getElementById("fab-menu");
      if (fabMenu && fabMenu.classList.contains("open")) toggleFab(false);
    }
    hideSleepTip();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const modalOpen = document.getElementById("modal-backdrop")?.classList.contains("open");
  if (modalOpen) return;
  const tgt = e.target;
  const tag = tgt && tgt.tagName ? tgt.tagName.toUpperCase() : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (tgt && tgt.isContentEditable)) return;

  if (/^[1-6]$/.test(e.key)) {
    e.preventDefault();
    goPage(HOTKEY_PAGES[Number(e.key) - 1]);
  } else if (e.code === "KeyN") {
    e.preventDefault();
    financeTxActions.openTxModal();
  } else if (e.code === "KeyP") {
    e.preventDefault();
    togglePrivacy();
  } else if (e.key === "?" || (e.shiftKey && e.code === "Slash")) {
    e.preventDefault();
    settingsActions.openHotkeysModal();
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
if (!applyHashRoute()) {
  updateActiveNavButtons();
}
render();
updateSyncUI();
if (pendingShortcutAction) {
  const act = pendingShortcutAction;
  pendingShortcutAction = null;
  requestAnimationFrame(() => runShortcutAction(act));
}
financeMetaActions.recordCurrentNetWorthSnapshot();
financeAccountActions.maybeAutoRefreshRates();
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
