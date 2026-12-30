// =========================================================================
// ДЕЙСТВИЯ: ФИНАНСЫ — СЧЕТА, АРХИВ, СВЕРКА БАЛАНСА И КУРСЫ ВАЛЮТ
// =========================================================================
import { CURRENCIES } from "../constants.js";
import { esc, todayISO, uid, roundMoney } from "../utils.js";
import {
  store,
  markDeleted,
  saveState,
  captureSnapshot,
  restoreUndoSnapshot
} from "../state.js";
import { fmtMoney, getActiveAccounts } from "../selectors.js";
import { openModal, closeModal, openConfirmModal, showToast } from "../ui.js";
import { triggerFinanceRender } from "./financeMetaActions.js";

let autoRefreshTried = false;

// --- Accounts ---
export function toggleArchivedAccounts() {
  store.showArchivedAccounts = !store.showArchivedAccounts;
  triggerFinanceRender();
}

export function toggleArchiveAccount(id) {
  const acc = store.state.accounts.find(a => a.id === id);
  if (!acc) return;
  acc.archived = !acc.archived;
  delete acc._demo;
  acc.updatedAt = Date.now();
  if (acc.archived && store.state.settings.defaultAccountId === id) {
    const nextActive = getActiveAccounts()[0];
    store.state.settings.defaultAccountId = nextActive ? nextActive.id : "";
    store.state.settingsUpdatedAt = Date.now();
  }
  saveState();
  showToast(acc.archived ? `Счёт «${acc.name}» перемещён в архив` : `Счёт «${acc.name}» возвращён из архива`, { type: "info", duration: 3000 });
}

export function setDefaultAccount(id) {
  store.state.settings.defaultAccountId = id;
  store.state.settingsUpdatedAt = Date.now();
  saveState();
}

export function openAccountModal(editId = null) {
  const acc = editId ? store.state.accounts.find(a => a.id === editId) : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${acc ? "Редактировать счёт" : "Новый счёт / вклад"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveAccount(event, '${editId || ""}')">
      <div class="field"><label>Название</label><input id="acc-name" required value="${esc(acc?.name || "")}" placeholder="Например: Карта, Вклад 18%" /></div>
      <div class="form-row">
        <div class="field">
          <label>Тип</label>
          <select id="acc-type" onchange="document.getElementById('dep-fields').style.display=this.value==='deposit'?'grid':'none'">
            <option value="account" ${acc?.type !== "deposit" ? "selected" : ""}>Счёт / Карта</option>
            <option value="deposit" ${acc?.type === "deposit" ? "selected" : ""}>Вклад</option>
          </select>
        </div>
        <div class="field">
          <label>Валюта</label>
          <select id="acc-cur">
            ${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(acc?.currency || store.state.settings.baseCurrency) === c ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="field"><label>Текущий баланс</label><input id="acc-bal" type="number" step="0.01" required value="${acc?.balance ?? 0}" /></div>
      <div id="dep-fields" class="form-row" style="display:${acc?.type === "deposit" ? "grid" : "none"};">
        <div class="field"><label>Дата окончания вклада</label><input id="acc-end" type="date" value="${acc?.endDate || ""}" /></div>
        <div class="field"><label>Ставка (% годовых)</label><input id="acc-rate" type="number" step="0.1" value="${acc?.rate || ""}" placeholder="18" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить</button>
    </form>
  `);
}

export function saveAccount(e, editId = "") {
  e.preventDefault();
  const state = store.state;
  const existing = editId ? state.accounts.find(a => a.id === editId) : null;
  const now = Date.now();
  const newBalance = roundMoney(document.getElementById("acc-bal").value);
  const obj = {
    id: editId || uid(),
    name: document.getElementById("acc-name").value.trim(),
    type: document.getElementById("acc-type").value,
    currency: document.getElementById("acc-cur").value,
    balance: newBalance,
    archived: existing ? Boolean(existing.archived) : false,
    balanceEditedAt: (!existing || roundMoney(existing.balance) !== newBalance) ? now : (existing.balanceEditedAt || 0),
    endDate: document.getElementById("acc-end").value || "",
    rate: Number(document.getElementById("acc-rate").value) || 0,
    updatedAt: now
  };
  if (editId) state.accounts = state.accounts.map(a => a.id === editId ? obj : a);
  else state.accounts.push(obj);
  closeModal();
  saveState();
}

export function deleteAccount(id) {
  const acc = store.state.accounts.find(a => a.id === id);
  if (!acc) return;
  openConfirmModal({
    title: "Удалить счёт?",
    message: `Счёт «${acc.name}» будет удалён. История операций останется, но потеряет привязку к этому счёту. Вы сможете отменить удаление в течение нескольких секунд.`,
    confirmText: "Удалить",
    danger: true,
    onConfirm: () => {
      const snap = captureSnapshot();
      markDeleted(id);
      store.state.accounts = store.state.accounts.filter(a => a.id !== id);
      if (store.state.settings.defaultAccountId === id) {
        const nextActive = getActiveAccounts()[0];
        store.state.settings.defaultAccountId = nextActive ? nextActive.id : "";
        store.state.settingsUpdatedAt = Date.now();
      }
      saveState();
      showToast(`Счёт «${acc.name}» удалён`, {
        type: "info",
        undo: () => restoreUndoSnapshot(snap)
      });
    }
  });
}

// --- Balance Reconciliation (S2.2) ---
export function openReconcileModal(id) {
  const acc = store.state.accounts.find(a => a.id === id);
  if (!acc) return;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">⚖️ Сверка баланса: ${esc(acc.name)}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <p style="margin-top:0;color:var(--text-muted);font-size:13px;">
      Текущий баланс в LifeOS: <b class="money-nowrap">${fmtMoney(acc.balance, acc.currency)}</b>. Введите фактический остаток из банковского приложения.
    </p>
    <form onsubmit="confirmReconcileAccount(event, '${acc.id}')">
      <div class="field">
        <label>Фактический остаток (${acc.currency})</label>
        <input id="rec-actual" type="number" step="0.01" required value="${roundMoney(acc.balance)}" oninput="onReconcileInput('${acc.id}')" />
      </div>
      <div id="rec-diff-box" class="reconcile-diff-box">Разница: <b>0 ${CURRENCIES[acc.currency]?.symbol || acc.currency}</b></div>
      <div class="field" style="margin-top:10px;">
        <label style="display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
          <input id="rec-create-tx" type="checkbox" style="width:auto;" checked />
          <span>Создать корректирующую операцию («Корректировка баланса»)</span>
        </label>
      </div>
      <div class="field">
        <label>Комментарий (необязательно)</label>
        <input id="rec-note" value="" placeholder="Сверка остатка" />
      </div>
      <button class="btn btn-primary" style="width:100%;">Применить сверку</button>
    </form>
  `);
  onReconcileInput(id);
}

export function onReconcileInput(id) {
  const acc = store.state.accounts.find(a => a.id === id);
  const box = document.getElementById("rec-diff-box");
  const inp = document.getElementById("rec-actual");
  if (!acc || !box || !inp) return;
  const actual = roundMoney(inp.value);
  if (isNaN(actual)) {
    box.innerHTML = `<span class="text-muted">Введите корректную сумму</span>`;
    return;
  }
  const diff = roundMoney(actual - Number(acc.balance || 0));
  if (Math.abs(diff) < 0.01) {
    box.className = "reconcile-diff-box";
    box.innerHTML = `Разница: <b>0</b> (баланс совпадает)`;
  } else if (diff > 0) {
    box.className = "reconcile-diff-box diff-pos";
    box.innerHTML = `Разница: <b class="text-green">+${fmtMoney(diff, acc.currency)}</b> (будет добавлен доход)`;
  } else {
    box.className = "reconcile-diff-box diff-neg";
    box.innerHTML = `Разница: <b class="text-red">−${fmtMoney(Math.abs(diff), acc.currency)}</b> (будет добавлен расход)`;
  }
}

export function confirmReconcileAccount(e, id) {
  e.preventDefault();
  const state = store.state;
  const acc = state.accounts.find(a => a.id === id);
  if (!acc) return;
  const actual = roundMoney(document.getElementById("rec-actual")?.value);
  if (isNaN(actual)) {
    showToast("Введите корректный остаток.", { type: "error" });
    return;
  }
  const diff = roundMoney(actual - Number(acc.balance || 0));
  if (Math.abs(diff) < 0.01) {
    closeModal();
    showToast("Баланс уже совпадает — изменений не требуется", { type: "info", duration: 2500 });
    return;
  }
  const createTx = Boolean(document.getElementById("rec-create-tx")?.checked);
  const note = (document.getElementById("rec-note")?.value || "").trim() || "Сверка остатка";
  const snap = captureSnapshot();
  const createdIds = [];
  const now = Date.now();
  acc.balance = actual;
  acc.balanceEditedAt = now;
  delete acc._demo;
  acc.updatedAt = now;

  if (createTx) {
    const txId = uid();
    state.transactions.push({
      id: txId,
      date: todayISO(),
      type: diff > 0 ? "income" : "expense",
      accountId: acc.id,
      toAccountId: null,
      amount: Math.abs(diff),
      currency: acc.currency,
      accountAmount: Math.abs(diff),
      toAccountAmount: 0,
      category: "Корректировка баланса",
      note,
      createdAt: now,
      updatedAt: now
    });
    createdIds.push(txId);
  }
  closeModal();
  saveState();
  showToast(`Счёт «${acc.name}» сверен (${diff > 0 ? "+" : "−"}${fmtMoney(Math.abs(diff), acc.currency)})`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap, createdIds)
  });
}

// --- Rates & 24h Auto-Refresh (S2.8) ---
export async function fetchLiveRates({ silent = false } = {}) {
  const btn = document.getElementById("btn-live-rates");
  const modalBtn = document.getElementById("btn-modal-live-rates");
  if (!silent && btn) { btn.disabled = true; btn.textContent = "⏳ Обновление..."; }
  if (!silent && modalBtn) { modalBtn.disabled = true; modalBtn.textContent = "⏳ Загрузка..."; }
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/RUB");
    if (!res.ok) throw new Error("Сервер курсов недоступен");
    const data = await res.json();
    if (!data || !data.rates || !data.rates.USD) throw new Error("Некорректный ответ API");
    const usd = Number((1 / data.rates.USD).toFixed(2));
    const eur = Number((1 / data.rates.EUR).toFixed(2));
    const kzt = Number((1 / data.rates.KZT).toFixed(4));
    store.state.settings.ratesToRUB = { RUB: 1, USD: usd, EUR: eur, KZT: kzt };
    store.state.settings.ratesUpdatedAt = Date.now();
    store.state.settingsUpdatedAt = Date.now();
    if (document.getElementById("rate-usd")) document.getElementById("rate-usd").value = usd;
    if (document.getElementById("rate-eur")) document.getElementById("rate-eur").value = eur;
    if (document.getElementById("rate-kzt")) document.getElementById("rate-kzt").value = kzt;
    saveState();
    if (!silent) {
      if (modalBtn) { modalBtn.disabled = false; modalBtn.textContent = "✅ Обновлено!"; }
      showToast(`Курсы обновлены: USD ${usd}, EUR ${eur}, KZT ${kzt}`, { type: "success" });
    }
  } catch (err) {
    if (!silent) {
      showToast("Не удалось обновить курсы: " + err.message, { type: "error" });
      if (btn) { btn.disabled = false; btn.textContent = "🔄 Обновить курсы"; }
      if (modalBtn) { modalBtn.disabled = false; modalBtn.textContent = "🔄 Обновить автоматически"; }
    }
  }
}

export function maybeAutoRefreshRates() {
  if (autoRefreshTried) return;
  autoRefreshTried = true;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  const s = store.state.settings || {};
  if (s.autoRefreshRates === false) return;
  const lastUpd = Number(s.ratesUpdatedAt || 0);
  if (lastUpd > 0 && Date.now() - lastUpd < 86400000) return;
  fetchLiveRates({ silent: true });
}

export function openRatesModal() {
  const s = store.state.settings || {};
  const r = s.ratesToRUB;
  const updStr = s.ratesUpdatedAt
    ? `Обновлено: ${new Date(s.ratesUpdatedAt).toLocaleString("ru-RU")}` : "Заданы вручную";
  const autoOn = s.autoRefreshRates !== false;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Курсы валют (₽ за 1 единицу)</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
      <span class="text-muted" style="font-size:12px;">${updStr}</span>
      <button type="button" class="btn btn-sm" id="btn-modal-live-rates" onclick="fetchLiveRates()">🔄 Обновить автоматически</button>
    </div>
    <form onsubmit="saveRates(event)">
      <div class="field"><label>1 USD в RUB (₽)</label><input id="rate-usd" type="number" step="0.01" value="${r.USD}" required /></div>
      <div class="field"><label>1 EUR в RUB (₽)</label><input id="rate-eur" type="number" step="0.01" value="${r.EUR}" required /></div>
      <div class="field"><label>1 KZT в RUB (₽)</label><input id="rate-kzt" type="number" step="0.0001" value="${r.KZT}" required /></div>
      <div class="field">
        <label style="display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
          <input id="rate-auto-refresh" type="checkbox" style="width:auto;" ${autoOn ? "checked" : ""} />
          <span>Тихо обновлять курсы раз в 24 часа при открытии</span>
        </label>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить курсы</button>
    </form>
  `);
}

export function saveRates(e) {
  e.preventDefault();
  store.state.settings.ratesToRUB = {
    RUB: 1,
    USD: Number(document.getElementById("rate-usd").value) || 92,
    EUR: Number(document.getElementById("rate-eur").value) || 100,
    KZT: Number(document.getElementById("rate-kzt").value) || 0.19
  };
  store.state.settings.autoRefreshRates = Boolean(document.getElementById("rate-auto-refresh")?.checked);
  store.state.settingsUpdatedAt = Date.now();
  closeModal();
  saveState();
  showToast("Курсы валют сохранены", { type: "success", duration: 2800 });
}
