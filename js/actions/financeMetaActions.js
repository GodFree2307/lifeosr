// =========================================================================
// ДЕЙСТВИЯ: ФИНАНСЫ — ВКЛАДКИ, ФИЛЬТРЫ, КАТЕГОРИИ И СНИМКИ КАПИТАЛА
// =========================================================================
import { esc, todayISO, roundMoney } from "../utils.js";
import {
  store,
  markDeleted,
  saveState,
  saveStateSilent,
  hasRealUserData,
  captureSnapshot,
  restoreUndoSnapshot
} from "../state.js";
import { convertAmount, getTotalsInBase } from "../selectors.js";
import { openModal, closeModal, showToast } from "../ui.js";
import { renderFinanceHistoryResults } from "../pages/finance.js";

let renderFn = () => {};

export function registerFinanceRender(fn) {
  if (typeof fn === "function") renderFn = fn;
}

export function triggerFinanceRender() {
  renderFn();
}

export function setFinanceTab(t) {
  store.financeTab = t;
  renderFn();
}

export function setAnalyticsMonth(m) {
  store.analyticsMonth = /^\d{4}-\d{2}$/.test(m || "") ? m : todayISO().slice(0, 7);
  renderFn();
}

export function setNetWorthMonths(n) {
  store.netWorthMonths = Number(n) === 12 ? 12 : 6;
  renderFn();
}

export function setHistoryFilter(key, val) {
  store.historyFilter[key] = val;
  store.historyLimit = 50;
  if (key === "query" || key === "minAmount" || key === "maxAmount") {
    const container = document.getElementById("history-results");
    const countEl = document.getElementById("history-count");
    if (container) {
      const res = renderFinanceHistoryResults();
      container.innerHTML = res.html;
      if (countEl) countEl.textContent = res.count;
      return;
    }
  }
  renderFn();
}

export function resetHistoryFilters() {
  store.historyFilter = {
    month: "all",
    type: "all",
    accountId: "all",
    category: "all",
    dateFrom: "",
    dateTo: "",
    minAmount: "",
    maxAmount: "",
    sortBy: "date_desc",
    query: ""
  };
  store.historyLimit = 50;
  renderFn();
}

export function showMoreHistory() {
  store.historyLimit = (Number(store.historyLimit) || 50) + 50;
  renderFn();
}

export function showAllHistory() {
  store.historyLimit = Math.max((store.state.transactions || []).length, 10000);
  renderFn();
}

export function openHistoryForCategory(cat, month) {
  store.financeTab = "history";
  store.historyFilter = {
    month: month || "all",
    type: "expense",
    accountId: "all",
    category: cat || "all",
    dateFrom: "",
    dateTo: "",
    minAmount: "",
    maxAmount: "",
    sortBy: "date_desc",
    query: ""
  };
  store.historyLimit = 50;
  renderFn();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export function changeBaseCurrency(c) {
  store.state.settings.baseCurrency = c;
  store.state.settingsUpdatedAt = Date.now();
  saveState();
}

export function recordCurrentNetWorthSnapshot() {
  if (store.state.isDemo && !hasRealUserData(store.state)) return;
  if (!Array.isArray(store.state.netWorthSnapshots)) store.state.netWorthSnapshots = [];
  const month = todayISO().slice(0, 7);
  const { assets, debts, receivables, netWorth } = getTotalsInBase();
  const existing = store.state.netWorthSnapshots.find(s => s && s.month === month);
  const unchanged = existing &&
    Math.abs((existing.netWorth || 0) - netWorth) <= 0.5 &&
    Math.abs((existing.assets || 0) - assets) <= 0.5 &&
    Math.abs((existing.debts || 0) - debts) <= 0.5 &&
    Math.abs((existing.receivables || 0) - receivables) <= 0.5;
  if (unchanged) return;
  const entry = { month, assets, debts, receivables, netWorth, updatedAt: Date.now() };
  if (existing) {
    Object.assign(existing, entry);
  } else {
    store.state.netWorthSnapshots.push(entry);
    store.state.netWorthSnapshots.sort((a, b) => a.month.localeCompare(b.month));
    if (store.state.netWorthSnapshots.length > 24) {
      store.state.netWorthSnapshots = store.state.netWorthSnapshots.slice(-24);
    }
  }
  saveStateSilent(false);
}

// --- Category Manager (rename / merge with Undo) ---
export function openCategoryManagerModal() {
  const state = store.state;
  const counts = new Map();
  const addCat = (c) => {
    const clean = (c || "").trim();
    if (!clean) return;
    counts.set(clean, (counts.get(clean) || 0) + 1);
  };
  (state.transactions || []).forEach(tx => { if (tx.type !== "transfer") addCat(tx.category); });
  (state.budgets || []).forEach(b => addCat(b.category));
  (state.recurring || []).forEach(r => addCat(r.category));
  (state.quickExpenses || []).forEach(qe => addCat(qe.category));
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"));

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">🏷️ Управление категориями</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    ${entries.length ? `
      <p style="margin-top:0;color:var(--text-muted);font-size:13px;">
        Переименуйте категорию или введите уже существующее название, чтобы объединить их в операциях, лимитах, регулярных платежах и быстрых тратах.
      </p>
      <form onsubmit="renameCategory(event)">
        <div class="field">
          <label>Исходная категория</label>
          <select id="cat-from">
            ${entries.map(([name, cnt]) => `<option value="${esc(name)}">${esc(name)} (${cnt})</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Новое название (или существующее для слияния)</label>
          <input id="cat-to" required placeholder="Новое или существующее название..." />
        </div>
        <button class="btn btn-primary" style="width:100%;">Переименовать / объединить</button>
      </form>
    ` : `<div class="empty-state">Категорий пока нет</div>`}
  `);
}

export function renameCategory(e) {
  e.preventDefault();
  const from = document.getElementById("cat-from")?.value || "";
  const to = (document.getElementById("cat-to")?.value || "").trim();
  if (!from || !to) {
    showToast("Укажите исходное и новое название категории.", { type: "error" });
    return;
  }
  const fromLow = from.toLowerCase();
  const toLow = to.toLowerCase();
  if (fromLow === toLow) {
    showToast("Новое название совпадает с исходным.", { type: "error" });
    return;
  }

  const state = store.state;
  const base = state.settings.baseCurrency;
  const snap = captureSnapshot();
  const now = Date.now();
  let changed = 0;

  (state.transactions || []).forEach(tx => {
    if (tx.type !== "transfer" && (tx.category || "").trim().toLowerCase() === fromLow) {
      tx.category = to;
      delete tx._demo;
      tx.updatedAt = now;
      changed++;
    }
  });
  (state.recurring || []).forEach(r => {
    if ((r.category || "").trim().toLowerCase() === fromLow) {
      r.category = to;
      delete r._demo;
      r.updatedAt = now;
      changed++;
    }
  });
  (state.quickExpenses || []).forEach(qe => {
    if ((qe.category || "").trim().toLowerCase() === fromLow) {
      qe.category = to;
      delete qe._demo;
      qe.updatedAt = now;
      changed++;
    }
  });

  if (Array.isArray(state.budgets)) {
    const bFrom = state.budgets.find(b => (b.category || "").trim().toLowerCase() === fromLow);
    const bTo = state.budgets.find(b => (b.category || "").trim().toLowerCase() === toLow);
    if (bFrom && bTo) {
      const addAmt = convertAmount(bFrom.limit, bFrom.currency || base, bTo.currency || base);
      bTo.limit = roundMoney(Number(bTo.limit || 0) + addAmt);
      delete bTo._demo;
      bTo.updatedAt = now;
      markDeleted(bFrom.id);
      state.budgets = state.budgets.filter(b => b.id !== bFrom.id);
      changed++;
    } else if (bFrom) {
      bFrom.category = to;
      delete bFrom._demo;
      bFrom.updatedAt = now;
      changed++;
    }
  }

  closeModal();
  saveState();
  showToast(`Категория «${from}» → «${to}» (обновлено: ${changed})`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap)
  });
}
