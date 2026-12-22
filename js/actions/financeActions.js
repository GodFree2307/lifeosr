// =========================================================================
// ДЕЙСТВИЯ: ФИНАНСЫ (СЧЕТА, ОПЕРАЦИИ, КУРСЫ, БЮДЖЕТЫ, ЦЕЛИ, РЕГУЛЯРНЫЕ, ДОЛГИ)
// =========================================================================
import { CURRENCIES } from "../constants.js";
import { esc, todayISO, uid, roundMoney, escapeCsvCell } from "../utils.js";
import {
  store,
  markDeleted,
  saveState,
  captureSnapshot,
  restoreUndoSnapshot
} from "../state.js";
import {
  convertAmount,
  fmtMoney,
  isRecurringPaidThisMonth,
  getActiveAccounts,
  getDefaultAccountId,
  getOrderedAccounts,
  getOrderedTransactions,
  getFrequentCategories,
  filterTransactionsList
} from "../selectors.js";
import {
  openModal,
  closeModal,
  openConfirmModal,
  showToast
} from "../ui.js";
import { renderFinanceHistoryResults } from "../pages/finance.js";

let renderFn = () => {};
export function registerFinanceRender(fn) {
  if (typeof fn === "function") renderFn = fn;
}

export function setFinanceTab(t) {
  store.financeTab = t;
  renderFn();
}

export function setAnalyticsMonth(m) {
  store.analyticsMonth = /^\d{4}-\d{2}$/.test(m || "") ? m : todayISO().slice(0, 7);
  renderFn();
}

export function setHistoryFilter(key, val) {
  store.historyFilter[key] = val;
  store.historyLimit = 50;
  if (key === "query") {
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
  store.historyFilter = { month: "all", type: "all", accountId: "all", category: "all", dateFrom: "", dateTo: "", query: "" };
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

// --- Accounts ---
export function toggleArchivedAccounts() {
  store.showArchivedAccounts = !store.showArchivedAccounts;
  renderFn();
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

// --- Transactions ---
export function openTxModal(editId = null, copyFromId = null) {
  const state = store.state;
  const editTx = editId ? state.transactions.find(t => t.id === editId) : null;
  const copyTx = !editTx && copyFromId ? state.transactions.find(t => t.id === copyFromId) : null;
  const tx = editTx || copyTx;
  const isEdit = Boolean(editTx);
  const activeAccs = getOrderedAccounts();
  if (!tx && !activeAccs.length) {
    showToast("Нет активных счетов. Создайте счёт или верните существующий из архива.", { type: "error" });
    return;
  }
  const accOptions = [...activeAccs];
  if (tx && tx.accountId && !accOptions.some(a => a.id === tx.accountId)) {
    const oldAcc = state.accounts.find(a => a.id === tx.accountId);
    if (oldAcc) accOptions.push(oldAcc);
  }
  const toAccOptions = [...activeAccs];
  if (tx && tx.toAccountId && !toAccOptions.some(a => a.id === tx.toAccountId)) {
    const oldToAcc = state.accounts.find(a => a.id === tx.toAccountId);
    if (oldToAcc) toAccOptions.push(oldToAcc);
  }
  if (!accOptions.length) {
    showToast("Нет доступных счетов для редактирования операции.", { type: "error" });
    return;
  }
  const defAcc = activeAccs[0] || accOptions[0];
  const selAccId = tx ? (accOptions.some(a => a.id === tx.accountId) ? tx.accountId : defAcc.id) : defAcc.id;
  const selToAccId = tx?.toAccountId || (toAccOptions.find(a => a.id !== selAccId)?.id || toAccOptions[0]?.id || "");
  const selCur = tx ? tx.currency : defAcc.currency;
  const selType = tx ? tx.type : "expense";
  const isTransfer = selType === "transfer";
  const dateVal = isEdit ? tx.date : todayISO();

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${isEdit ? "Редактировать операцию" : copyTx ? "Дублировать операцию" : "Новая операция"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveTx(event, '${isEdit ? editId : ""}')">
      <div class="form-row">
        <div class="field">
          <label>Тип</label>
          <select id="tx-type" onchange="onTxTypeChange()">
            <option value="expense" ${selType === "expense" ? "selected" : ""}>Расход</option>
            <option value="income" ${selType === "income" ? "selected" : ""}>Доход</option>
            <option value="transfer" ${isTransfer ? "selected" : ""}>Перевод между счетами</option>
          </select>
        </div>
        <div class="field"><label>Дата</label><input id="tx-date" type="date" value="${dateVal}" required /></div>
      </div>
      <div class="field">
        <label>Счёт</label>
        <select id="tx-acc" onchange="updateTxConversion()">
          ${accOptions.map(a => `<option value="${a.id}" ${a.id === selAccId ? "selected" : ""}>${esc(a.name)} (${a.currency})${a.archived ? " (архив)" : ""}${a.id === defAcc.id && !a.archived ? " ★" : ""}</option>`).join("")}
        </select>
      </div>
      <div class="field" id="tx-to-wrap" style="display:${isTransfer ? "block" : "none"};">
        <label>На счёт (для перевода)</label>
        <select id="tx-to-acc" onchange="updateTxConversion()">
          ${toAccOptions.map(a => `<option value="${a.id}" ${a.id === selToAccId ? "selected" : ""}>${esc(a.name)} (${a.currency})${a.archived ? " (архив)" : ""}</option>`).join("")}
        </select>
      </div>
      <div class="form-row">
        <div class="field"><label>Сумма</label><input id="tx-amt" type="number" step="0.01" min="0.01" required value="${tx?.amount ?? ""}" oninput="updateTxConversion()" placeholder="1000" /></div>
        <div class="field">
          <label>Валюта операции</label>
          <select id="tx-cur" onchange="updateTxConversion()">
            ${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${c === selCur ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}
          </select>
        </div>
      </div>
      <div id="tx-conv-box" style="display:none;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:11px;">
        <div style="font-size:12px;color:var(--accent);font-weight:600;margin-bottom:6px;">💱 Конвертация в валюту счёта</div>
        <div class="form-row">
          <div><label>Курс (1 ед. операции → счёт)</label><input id="tx-rate" type="number" step="0.0001" min="0.0001" oninput="updateTxConvFromRate()" /></div>
          <div><label>Итого по счёту</label><input id="tx-acc-amt" type="number" step="0.01" min="0.01" /></div>
        </div>
      </div>
      <div id="tx-to-conv-box" style="display:none;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:11px;">
        <div style="font-size:12px;color:var(--green);font-weight:600;margin-bottom:6px;" id="tx-to-conv-label">💱 Сумма зачисления на счёт получателя</div>
        <input id="tx-to-amt" type="number" step="0.01" min="0.01" />
      </div>
      <div class="form-row">
        <div class="field" id="tx-cat-wrap" style="display:${isTransfer ? "none" : "block"};">
          <label>Категория</label>
          <input id="tx-cat" value="${esc(isTransfer ? "" : (tx?.category || ""))}" placeholder="Продукты, Транспорт, Зарплата..." />
          <div class="chip-row">
            ${getFrequentCategories().map(c => `<button type="button" class="cat-chip" data-cat="${esc(c)}" onclick="document.getElementById('tx-cat').value=this.dataset.cat">${esc(c)}</button>`).join("")}
          </div>
        </div>
        <div class="field"><label>Комментарий</label><input id="tx-note" value="${esc(tx?.note || "")}" placeholder="Необязательно" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">${isEdit ? "Сохранить изменения" : "Добавить операцию"}</button>
      ${isEdit ? `<button type="button" class="btn" style="width:100%;margin-top:8px;" onclick="duplicateTx('${editId}')">📋 Дублировать на сегодня</button>` : ""}
    </form>
  `);
  updateTxConversion(tx);
}

export function duplicateTx(id) {
  openTxModal(null, id);
}

export function onTxTypeChange() {
  const tr = document.getElementById("tx-type")?.value === "transfer";
  const toWrap = document.getElementById("tx-to-wrap");
  const catWrap = document.getElementById("tx-cat-wrap");
  if (toWrap) toWrap.style.display = tr ? "block" : "none";
  if (catWrap) catWrap.style.display = tr ? "none" : "block";
  updateTxConversion();
}

export function updateTxConversion(initialTx = null) {
  const state = store.state;
  const type = document.getElementById("tx-type")?.value;
  const accId = document.getElementById("tx-acc")?.value;
  const acc = state.accounts.find(a => a.id === accId);
  const txCur = document.getElementById("tx-cur")?.value;
  const amt = Number(document.getElementById("tx-amt")?.value) || 0;
  const box = document.getElementById("tx-conv-box");
  if (!acc || !box) return;
  if (acc.currency !== txCur) {
    box.style.display = "block";
    if (initialTx && initialTx.accountId === accId && initialTx.currency === txCur && initialTx.accountAmount > 0) {
      const savedAccAmt = roundMoney(initialTx.accountAmount);
      const savedRate = initialTx.amount > 0 ? Number((initialTx.accountAmount / initialTx.amount).toFixed(4)) : Number(convertAmount(1, txCur, acc.currency).toFixed(4));
      document.getElementById("tx-rate").value = savedRate;
      document.getElementById("tx-acc-amt").value = savedAccAmt;
    } else {
      const rate = convertAmount(1, txCur, acc.currency);
      document.getElementById("tx-rate").value = Number(rate.toFixed(4));
      document.getElementById("tx-acc-amt").value = roundMoney(amt * rate);
    }
  } else {
    box.style.display = "none";
  }

  const toBox = document.getElementById("tx-to-conv-box");
  const toLabel = document.getElementById("tx-to-conv-label");
  const toAmtEl = document.getElementById("tx-to-amt");
  if (toBox && toAmtEl) {
    const toAccId = document.getElementById("tx-to-acc")?.value;
    const toAcc = state.accounts.find(a => a.id === toAccId);
    if (type === "transfer" && toAcc && toAcc.currency !== txCur) {
      toBox.style.display = "block";
      if (toLabel) toLabel.textContent = `💱 Сумма зачисления на «${toAcc.name}» (${toAcc.currency})`;
      if (initialTx && initialTx.toAccountId === toAcc.id && initialTx.currency === txCur && initialTx.toAccountAmount > 0) {
        toAmtEl.value = roundMoney(initialTx.toAccountAmount);
      } else {
        toAmtEl.value = roundMoney(convertAmount(amt, txCur, toAcc.currency));
      }
    } else {
      toBox.style.display = "none";
    }
  }
}

export function updateTxConvFromRate() {
  const amt = Number(document.getElementById("tx-amt")?.value) || 0;
  const rate = Number(document.getElementById("tx-rate")?.value) || 0;
  document.getElementById("tx-acc-amt").value = roundMoney(amt * rate);
}

export function reverseTxBalance(tx) {
  const state = store.state;
  const acc = state.accounts.find(a => a.id === tx.accountId);
  if (acc) {
    if (tx.type === "income") acc.balance = roundMoney(Number(acc.balance) - Number(tx.accountAmount || 0));
    else if (tx.type === "expense" || tx.type === "transfer") acc.balance = roundMoney(Number(acc.balance) + Number(tx.accountAmount || 0));
    acc.updatedAt = Date.now();
  }
  if (tx.type === "transfer" && tx.toAccountId) {
    const toAcc = state.accounts.find(a => a.id === tx.toAccountId);
    if (toAcc && toAcc.id !== tx.accountId) {
      const credit = (tx.toAccountAmount !== undefined && tx.toAccountAmount !== null && tx.toAccountAmount !== 0)
        ? Number(tx.toAccountAmount)
        : convertAmount(tx.amount, tx.currency, toAcc.currency);
      toAcc.balance = roundMoney(Number(toAcc.balance) - credit);
      toAcc.updatedAt = Date.now();
    }
  }
}

export function saveTx(e, editId = "") {
  e.preventDefault();
  const state = store.state;
  const type = document.getElementById("tx-type").value;
  const accId = document.getElementById("tx-acc").value;
  const acc = state.accounts.find(a => a.id === accId);
  const amount = roundMoney(document.getElementById("tx-amt").value);
  const currency = document.getElementById("tx-cur").value;
  const date = document.getElementById("tx-date").value;
  let toAccountId = null, toAccountAmount = 0, toAcc = null;

  if (!acc) return showToast("Счёт не найден.", { type: "error" });
  if (!(amount > 0)) return showToast("Введите сумму больше 0.", { type: "error" });
  if (type === "transfer") {
    toAccountId = document.getElementById("tx-to-acc").value;
    if (!toAccountId || toAccountId === accId) {
      return showToast("Для перевода выберите два разных счёта.", { type: "error" });
    }
    toAcc = state.accounts.find(a => a.id === toAccountId);
    if (!toAcc) return showToast("Счёт получателя не найден.", { type: "error" });
  }

  let oldTx = null;
  let existingCreatedAt = null;
  if (editId) {
    oldTx = state.transactions.find(t => t.id === editId) || null;
    if (oldTx) {
      existingCreatedAt = oldTx.createdAt || oldTx.updatedAt || null;
      reverseTxBalance(oldTx);
    }
  }

  const now = Date.now();
  const customAccAmt = acc.currency !== currency ? roundMoney(document.getElementById("tx-acc-amt").value) : amount;
  const accountAmount = acc.currency !== currency
    ? (customAccAmt > 0 ? customAccAmt : roundMoney(convertAmount(amount, currency, acc.currency)))
    : amount;

  if (type === "income") acc.balance = roundMoney(Number(acc.balance) + accountAmount);
  else if (type === "expense") acc.balance = roundMoney(Number(acc.balance) - accountAmount);
  else if (type === "transfer" && toAcc) {
    acc.balance = roundMoney(Number(acc.balance) - accountAmount);
    const customToAmt = toAcc.currency !== currency ? roundMoney(document.getElementById("tx-to-amt")?.value) : amount;
    toAccountAmount = toAcc.currency !== currency
      ? (customToAmt > 0 ? customToAmt : roundMoney(convertAmount(amount, currency, toAcc.currency)))
      : amount;
    toAcc.balance = roundMoney(Number(toAcc.balance) + toAccountAmount);
    delete toAcc._demo;
    toAcc.updatedAt = now;
  }
  delete acc._demo;
  acc.updatedAt = now;

  const obj = {
    id: editId || uid(),
    date,
    type, accountId: accId, toAccountId, amount, currency, accountAmount, toAccountAmount,
    category: type === "transfer" ? "Перевод" : (document.getElementById("tx-cat").value.trim() || (type === "income" ? "Доход" : "Расход")),
    note: document.getElementById("tx-note").value.trim(),
    recurringId: oldTx?.recurringId || null,
    debtId: oldTx?.debtId || null,
    goalId: oldTx?.goalId || null,
    createdAt: existingCreatedAt || now,
    updatedAt: now
  };

  if (oldTx && oldTx.debtId) {
    const linkedDebt = (state.debts || []).find(d => d.id === oldTx.debtId);
    if (linkedDebt) {
      const oldInDebt = oldTx.currency === linkedDebt.currency ? Number(oldTx.amount) : convertAmount(oldTx.amount, oldTx.currency, linkedDebt.currency);
      const newInDebt = obj.currency === linkedDebt.currency ? Number(obj.amount) : convertAmount(obj.amount, obj.currency, linkedDebt.currency);
      if (Math.abs(newInDebt - oldInDebt) > 1e-9) {
        linkedDebt.paidAmount = Math.max(0, roundMoney((Number(linkedDebt.paidAmount) || 0) + (newInDebt - oldInDebt)));
        linkedDebt.updatedAt = now;
      }
    }
  }
  if (oldTx && oldTx.goalId) {
    const linkedGoal = (state.goals || []).find(g => g.id === oldTx.goalId);
    if (linkedGoal) {
      const oldInGoal = oldTx.currency === linkedGoal.currency ? Number(oldTx.amount) : convertAmount(oldTx.amount, oldTx.currency, linkedGoal.currency);
      const newInGoal = obj.currency === linkedGoal.currency ? Number(obj.amount) : convertAmount(obj.amount, obj.currency, linkedGoal.currency);
      if (Math.abs(newInGoal - oldInGoal) > 1e-9) {
        linkedGoal.saved = Math.max(0, roundMoney((Number(linkedGoal.saved) || 0) + (newInGoal - oldInGoal)));
        linkedGoal.updatedAt = now;
      }
    }
  }
  if (oldTx && oldTx.recurringId && oldTx.date.slice(0, 7) !== obj.date.slice(0, 7)) {
    const linkedRec = (state.recurring || []).find(r => r.id === oldTx.recurringId);
    if (linkedRec) {
      const oldMonth = oldTx.date.slice(0, 7);
      const newMonth = obj.date.slice(0, 7);
      const hasOtherInOld = state.transactions.some(t => t.id !== oldTx.id && t.date.startsWith(oldMonth) && t.recurringId === linkedRec.id);
      if (linkedRec.lastPaidMonth === oldMonth && !hasOtherInOld) {
        linkedRec.lastPaidMonth = "";
      }
      if (!linkedRec.lastPaidMonth || newMonth > linkedRec.lastPaidMonth) {
        linkedRec.lastPaidMonth = newMonth;
      }
      linkedRec.updatedAt = now;
    }
  }

  if (editId) state.transactions = state.transactions.map(t => t.id === editId ? obj : t);
  else state.transactions.push(obj);
  closeModal();
  saveState();
}

export function deleteTx(id) {
  const state = store.state;
  const tx = state.transactions.find(t => t.id === id);
  if (!tx) return;
  const snap = captureSnapshot();
  const now = Date.now();
  reverseTxBalance(tx);

  // Rollback linked recurring payment status if no other tx for it remains in that month
  const txMonth = (tx.date || "").slice(0, 7);
  const linkedRec = (state.recurring || []).find(r =>
    r.id === tx.recurringId ||
    (!tx.recurringId && r.lastPaidMonth === txMonth && tx.type === r.type && (tx.note || "").toLowerCase() === (r.name || "").toLowerCase())
  );
  if (linkedRec && linkedRec.lastPaidMonth === txMonth) {
    const hasOther = state.transactions.some(other =>
      other.id !== tx.id &&
      (other.date || "").startsWith(txMonth) &&
      (other.recurringId === linkedRec.id || (!other.recurringId && other.type === linkedRec.type && (other.note || "").toLowerCase() === (linkedRec.name || "").toLowerCase()))
    );
    if (!hasOther) {
      linkedRec.lastPaidMonth = "";
      linkedRec.updatedAt = now;
    }
  }

  // Rollback linked debt paidAmount
  const linkedDebt = (state.debts || []).find(d =>
    d.id === tx.debtId ||
    (!tx.debtId && tx.category === "Погашение долга" && (tx.note || "").toLowerCase() === (d.creditor || "").toLowerCase())
  );
  if (linkedDebt) {
    const delta = tx.currency === linkedDebt.currency
      ? Number(tx.amount || 0)
      : convertAmount(tx.amount, tx.currency, linkedDebt.currency);
    linkedDebt.paidAmount = Math.max(0, roundMoney((Number(linkedDebt.paidAmount) || 0) - delta));
    linkedDebt.updatedAt = now;
  }

  // Rollback linked goal saved amount
  if (tx.goalId) {
    const linkedGoal = (state.goals || []).find(g => g.id === tx.goalId);
    if (linkedGoal) {
      const delta = tx.currency === linkedGoal.currency
        ? Number(tx.amount || 0)
        : convertAmount(tx.amount, tx.currency, linkedGoal.currency);
      linkedGoal.saved = Math.max(0, roundMoney((Number(linkedGoal.saved) || 0) - delta));
      linkedGoal.updatedAt = now;
    }
  }

  markDeleted(id);
  state.transactions = state.transactions.filter(t => t.id !== id);
  saveState();
  showToast(`Операция «${tx.category || "Операция"}» удалена`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

// --- Rates ---
export async function fetchLiveRates() {
  const btn = document.getElementById("btn-live-rates");
  const modalBtn = document.getElementById("btn-modal-live-rates");
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Обновление..."; }
  if (modalBtn) { modalBtn.disabled = true; modalBtn.textContent = "⏳ Загрузка..."; }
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
    if (modalBtn) { modalBtn.disabled = false; modalBtn.textContent = "✅ Обновлено!"; }
    showToast(`Курсы обновлены: USD ${usd}, EUR ${eur}, KZT ${kzt}`, { type: "success" });
  } catch (err) {
    showToast("Не удалось обновить курсы: " + err.message, { type: "error" });
    if (btn) { btn.disabled = false; btn.textContent = "🔄 Обновить курсы"; }
    if (modalBtn) { modalBtn.disabled = false; modalBtn.textContent = "🔄 Обновить автоматически"; }
  }
}

export function openRatesModal() {
  const r = store.state.settings.ratesToRUB;
  const updStr = store.state.settings.ratesUpdatedAt
    ? `Обновлено: ${new Date(store.state.settings.ratesUpdatedAt).toLocaleString("ru-RU")}` : "Заданы вручную";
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
  store.state.settingsUpdatedAt = Date.now();
  closeModal();
  saveState();
  showToast("Курсы валют сохранены", { type: "success", duration: 2800 });
}

// --- Monthly Budgets ---
export function openBudgetModal(editId = null) {
  const b = editId ? (store.state.budgets || []).find(x => x.id === editId) : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${b ? "Редактировать лимит" : "Новый месячный лимит"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveBudget(event, '${editId || ""}')">
      <div class="field"><label>Категория расходов</label><input id="b-cat" required value="${esc(b?.category || "")}" placeholder="Например: Продукты, Транспорт, Кафе..." /></div>
      <div class="form-row">
        <div class="field"><label>Месячный лимит</label><input id="b-limit" type="number" step="0.01" min="0.01" required value="${b?.limit ?? ""}" placeholder="15000" /></div>
        <div class="field">
          <label>Валюта</label>
          <select id="b-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(b?.currency || store.state.settings.baseCurrency) === c ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}</select>
        </div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить лимит</button>
    </form>
  `);
}

export function saveBudget(e, editId = "") {
  e.preventDefault();
  if (!Array.isArray(store.state.budgets)) store.state.budgets = [];
  const limit = roundMoney(document.getElementById("b-limit").value);
  if (!(limit > 0)) return showToast("Введите лимит больше 0.", { type: "error" });
  const obj = {
    id: editId || uid(),
    category: document.getElementById("b-cat").value.trim(),
    limit,
    currency: document.getElementById("b-cur").value,
    updatedAt: Date.now()
  };
  if (editId) store.state.budgets = store.state.budgets.map(x => x.id === editId ? obj : x);
  else store.state.budgets.push(obj);
  closeModal();
  saveState();
}

export function deleteBudget(id) {
  const b = (store.state.budgets || []).find(x => x.id === id);
  if (!b) return;
  const snap = captureSnapshot();
  markDeleted(id);
  store.state.budgets = (store.state.budgets || []).filter(x => x.id !== id);
  saveState();
  showToast(`Лимит «${b.category}» удалён`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

// --- Goals (create, edit, custom top-up modal, delete + undo) ---
export function openGoalModal(editId = null) {
  const g = editId ? store.state.goals.find(x => x.id === editId) : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${g ? "Редактировать цель" : "Новая цель накопления"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveGoal(event, '${editId || ""}')">
      <div class="field"><label>Название цели</label><input id="g-name" required value="${esc(g?.name || "")}" placeholder="Подушка безопасности, ПК..." /></div>
      <div class="form-row">
        <div class="field"><label>Целевая сумма</label><input id="g-target" type="number" step="0.01" min="0.01" required value="${g?.target ?? ""}" /></div>
        <div class="field"><label>Уже накоплено</label><input id="g-saved" type="number" step="0.01" min="0" value="${g?.saved ?? 0}" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Валюта</label><select id="g-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(g?.currency || store.state.settings.baseCurrency) === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
        <div class="field"><label>Срок (необязательно)</label><input id="g-dead" type="date" value="${g?.deadline || ""}" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">${g ? "Сохранить изменения" : "Создать цель"}</button>
    </form>
  `);
}

export function saveGoal(e, editId = "") {
  e.preventDefault();
  const target = roundMoney(document.getElementById("g-target").value);
  if (!(target > 0)) return showToast("Введите целевую сумму больше 0.", { type: "error" });
  const obj = {
    id: editId || uid(),
    name: document.getElementById("g-name").value.trim(),
    target,
    saved: Math.max(0, roundMoney(document.getElementById("g-saved").value)),
    currency: document.getElementById("g-cur").value,
    deadline: document.getElementById("g-dead").value,
    updatedAt: Date.now()
  };
  if (editId) store.state.goals = store.state.goals.map(g => g.id === editId ? obj : g);
  else store.state.goals.push(obj);
  closeModal();
  saveState();
}

export function openTopUpGoalModal(id) {
  const g = store.state.goals.find(x => x.id === id);
  if (!g) return;
  const rem = Math.max(0, roundMoney((Number(g.target) || 0) - (Number(g.saved) || 0)));
  const defAmt = rem > 0 ? Math.min(rem, 5000) : 5000;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Пополнить цель: ${esc(g.name)}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="confirmTopUpGoal(event, '${g.id}')">
      <div class="field">
        <label>Сумма пополнения (${g.currency}) — накоплено ${fmtMoney(g.saved, g.currency)} из ${fmtMoney(g.target, g.currency)}</label>
        <input id="gt-amt" type="number" step="0.01" min="0.01" required value="${defAmt}" />
      </div>
      <div class="field">
        <label>Списать со счёта (необязательно)</label>
        <select id="gt-acc">
          <option value="">Не списывать со счёта (только увеличить цель)</option>
          ${getOrderedAccounts().map(a => `<option value="${a.id}">${esc(a.name)} (${fmtMoney(a.balance, a.currency)})</option>`).join("")}
        </select>
      </div>
      <button class="btn btn-primary" style="width:100%;">Пополнить цель</button>
    </form>
  `);
}

export function confirmTopUpGoal(e, id) {
  e.preventDefault();
  const state = store.state;
  const g = state.goals.find(x => x.id === id);
  if (!g) return;
  const num = roundMoney(document.getElementById("gt-amt").value);
  if (!(num > 0)) return showToast("Введите сумму больше 0.", { type: "error" });

  const snap = captureSnapshot();
  const createdIds = [];
  const now = Date.now();
  g.saved = roundMoney(Number(g.saved || 0) + num);
  delete g._demo;
  g.updatedAt = now;

  const accId = document.getElementById("gt-acc")?.value || "";
  if (accId) {
    const acc = state.accounts.find(a => a.id === accId);
    if (acc) {
      const txId = uid();
      const accAmt = roundMoney(convertAmount(num, g.currency, acc.currency));
      acc.balance = roundMoney(Number(acc.balance) - accAmt);
      delete acc._demo;
      acc.updatedAt = now;
      state.transactions.push({
        id: txId,
        date: todayISO(),
        type: "expense",
        accountId: acc.id,
        amount: num,
        currency: g.currency,
        accountAmount: accAmt,
        category: "Накопления",
        note: g.name,
        goalId: g.id,
        createdAt: now,
        updatedAt: now
      });
      createdIds.push(txId);
    }
  }
  closeModal();
  saveState();
  showToast(`Цель «${g.name}» пополнена на ${fmtMoney(num, g.currency)}`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap, createdIds)
  });
}

export function deleteGoal(id) {
  const g = store.state.goals.find(x => x.id === id);
  if (!g) return;
  const snap = captureSnapshot();
  markDeleted(id);
  store.state.goals = store.state.goals.filter(x => x.id !== id);
  saveState();
  showToast(`Цель «${g.name}» удалена`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

// --- Recurring (create, edit, run, delete + undo) ---
export function openRecurringModal(editId = null) {
  const r = editId ? store.state.recurring.find(x => x.id === editId) : null;
  const activeAccs = getOrderedAccounts();
  if (!r && !activeAccs.length) {
    showToast("Нет активных счетов. Создайте счёт или верните существующий из архива.", { type: "error" });
    return;
  }
  const accOptions = [...activeAccs];
  if (r && r.accountId && !accOptions.some(a => a.id === r.accountId)) {
    const oldAcc = store.state.accounts.find(a => a.id === r.accountId);
    if (oldAcc) accOptions.push(oldAcc);
  }
  const selAccId = r?.accountId || accOptions[0]?.id || "";
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${r ? "Редактировать регулярный платёж" : "Регулярный платёж"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveRecurring(event, '${editId || ""}')">
      <div class="field"><label>Название</label><input id="r-name" required value="${esc(r?.name || "")}" placeholder="Аренда, подписка, зарплата..." /></div>
      <div class="form-row">
        <div class="field">
          <label>Тип</label>
          <select id="r-type">
            <option value="expense" ${r?.type !== "income" ? "selected" : ""}>Расход</option>
            <option value="income" ${r?.type === "income" ? "selected" : ""}>Доход</option>
          </select>
        </div>
        <div class="field"><label>День месяца (1–31)</label><input id="r-day" type="number" min="1" max="31" value="${r?.dayOfMonth ?? 1}" required /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Сумма</label><input id="r-amt" type="number" step="0.01" min="0.01" required value="${r?.amount ?? ""}" /></div>
        <div class="field"><label>Валюта</label><select id="r-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(r?.currency || store.state.settings.baseCurrency) === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
      </div>
      <div class="form-row">
        <div class="field">
          <label>Счёт</label>
          <select id="r-acc">${accOptions.map(a => `<option value="${a.id}" ${a.id === selAccId ? "selected" : ""}>${esc(a.name)} (${a.currency})${a.archived ? " (архив)" : ""}</option>`).join("")}</select>
        </div>
        <div class="field"><label>Категория</label><input id="r-cat" value="${esc(r?.category || "Регулярный")}" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">${r ? "Сохранить изменения" : "Сохранить"}</button>
    </form>
  `);
}

export function saveRecurring(e, editId = "") {
  e.preventDefault();
  const amt = roundMoney(document.getElementById("r-amt").value);
  if (!(amt > 0)) return showToast("Введите сумму больше 0.", { type: "error" });
  const existing = editId ? store.state.recurring.find(x => x.id === editId) : null;
  const obj = {
    id: editId || uid(),
    name: document.getElementById("r-name").value.trim(),
    type: document.getElementById("r-type").value,
    dayOfMonth: Number(document.getElementById("r-day").value) || 1,
    amount: amt,
    currency: document.getElementById("r-cur").value,
    accountId: document.getElementById("r-acc").value,
    category: document.getElementById("r-cat").value.trim() || "Регулярный",
    lastPaidMonth: existing?.lastPaidMonth || "",
    updatedAt: Date.now()
  };
  if (editId) store.state.recurring = store.state.recurring.map(x => x.id === editId ? obj : x);
  else store.state.recurring.push(obj);
  closeModal();
  saveState();
}

export function runRecurring(id) {
  const state = store.state;
  const r = state.recurring.find(x => x.id === id);
  if (!r || isRecurringPaidThisMonth(r)) return;
  const acc = state.accounts.find(a => a.id === r.accountId);
  if (!acc) return showToast("Счёт не найден", { type: "error" });
  const snap = captureSnapshot();
  const txId = uid();
  const now = Date.now();
  const amt = roundMoney(r.amount);
  const accAmt = roundMoney(convertAmount(amt, r.currency, acc.currency));
  if (r.type === "income") acc.balance = roundMoney(Number(acc.balance) + accAmt);
  else acc.balance = roundMoney(Number(acc.balance) - accAmt);
  delete acc._demo;
  acc.updatedAt = now;
  r.lastPaidMonth = todayISO().slice(0, 7);
  delete r._demo;
  r.updatedAt = now;
  state.transactions.push({
    id: txId, date: todayISO(), type: r.type, accountId: acc.id,
    amount: amt, currency: r.currency, accountAmount: accAmt,
    category: r.category, note: r.name, recurringId: r.id,
    createdAt: now, updatedAt: now
  });
  saveState();
  showToast(`Проведён платёж «${r.name}» (${fmtMoney(amt, r.currency)})`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap, [txId])
  });
}

export function deleteRecurring(id) {
  const r = store.state.recurring.find(x => x.id === id);
  if (!r) return;
  const snap = captureSnapshot();
  markDeleted(id);
  store.state.recurring = store.state.recurring.filter(x => x.id !== id);
  saveState();
  showToast(`Регулярный платёж «${r.name}» удалён`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

export function runDueRecurring() {
  const state = store.state;
  const todayDay = new Date().getDate();
  const due = (state.recurring || []).filter(r =>
    !isRecurringPaidThisMonth(r) &&
    Number(r.dayOfMonth) <= todayDay &&
    state.accounts.some(a => a.id === r.accountId)
  );
  if (!due.length) {
    showToast("Нет просроченных или сегодняшних платежей", { type: "info", duration: 2800 });
    return;
  }
  const snap = captureSnapshot();
  const createdIds = [];
  const now = Date.now();
  const curMonth = todayISO().slice(0, 7);
  due.forEach((r, idx) => {
    const acc = state.accounts.find(a => a.id === r.accountId);
    if (!acc) return;
    const txId = uid();
    const amt = roundMoney(r.amount);
    const accAmt = roundMoney(convertAmount(amt, r.currency, acc.currency));
    if (r.type === "income") acc.balance = roundMoney(Number(acc.balance) + accAmt);
    else acc.balance = roundMoney(Number(acc.balance) - accAmt);
    delete acc._demo;
    acc.updatedAt = now + idx;
    r.lastPaidMonth = curMonth;
    delete r._demo;
    r.updatedAt = now + idx;
    state.transactions.push({
      id: txId, date: todayISO(), type: r.type, accountId: acc.id,
      amount: amt, currency: r.currency, accountAmount: accAmt,
      category: r.category, note: r.name, recurringId: r.id,
      createdAt: now + idx, updatedAt: now + idx
    });
    createdIds.push(txId);
  });
  saveState();
  showToast(`Проведено платежей: ${createdIds.length}`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap, createdIds)
  });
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

// --- Debts ---
export function openDebtModal(editId = null) {
  const d = editId ? (store.state.debts || []).find(x => x.id === editId) : null;
  const isInst = d ? d.type === "installment" : false;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${d ? "Редактировать долг" : "Новый долг / рассрочка"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveDebt(event, '${editId || ""}')">
      <div class="field"><label>Кому / куда должен</label><input id="d-creditor" required value="${esc(d?.creditor || "")}" placeholder="Например: Kaspi рассрочка, Друг, Кредит..." /></div>
      <div class="form-row">
        <div class="field">
          <label>Формат долга</label>
          <select id="d-type" onchange="document.getElementById('d-inst-fields').style.display=this.value==='installment'?'grid':'none'">
            <option value="lump" ${!isInst ? "selected" : ""}>Разовая сумма</option>
            <option value="installment" ${isInst ? "selected" : ""}>Ежемесячный платёж</option>
          </select>
        </div>
        <div class="field">
          <label>Валюта</label>
          <select id="d-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(d?.currency || store.state.settings.baseCurrency) === c ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}</select>
        </div>
      </div>
      <div class="form-row">
        <div class="field"><label>Общая сумма долга</label><input id="d-total" type="number" step="0.01" min="0.01" required value="${d?.totalAmount ?? ""}" placeholder="50000" /></div>
        <div class="field"><label>Уже выплачено</label><input id="d-paid" type="number" step="0.01" min="0" value="${d?.paidAmount ?? 0}" /></div>
      </div>
      <div id="d-inst-fields" class="form-row" style="display:${isInst ? "grid" : "none"};">
        <div class="field"><label>Ежемесячный платёж</label><input id="d-monthly" type="number" step="0.01" min="0" value="${d?.monthlyPayment ?? ""}" placeholder="5000" /></div>
        <div class="field"><label>День платежа (1–31)</label><input id="d-day" type="number" min="1" max="31" value="${d?.paymentDay ?? ""}" placeholder="15" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Срок погашения (необяз.)</label><input id="d-due" type="date" value="${d?.dueDate || ""}" /></div>
        <div class="field"><label>Комментарий</label><input id="d-note" value="${esc(d?.note || "")}" placeholder="Необязательно" /></div>
      </div>
      <button class="btn btn-primary" style="width:100%;">Сохранить</button>
    </form>
  `);
}

export function saveDebt(e, editId = "") {
  e.preventDefault();
  if (!Array.isArray(store.state.debts)) store.state.debts = [];
  const totalAmount = roundMoney(document.getElementById("d-total").value);
  if (!(totalAmount > 0)) return showToast("Введите сумму долга больше 0.", { type: "error" });
  const paidAmount = Math.max(0, roundMoney(document.getElementById("d-paid").value));
  const obj = {
    id: editId || uid(),
    creditor: document.getElementById("d-creditor").value.trim(),
    type: document.getElementById("d-type").value,
    currency: document.getElementById("d-cur").value,
    totalAmount,
    paidAmount,
    monthlyPayment: Math.max(0, roundMoney(document.getElementById("d-monthly").value)),
    paymentDay: Number(document.getElementById("d-day").value) || null,
    dueDate: document.getElementById("d-due").value || "",
    note: document.getElementById("d-note").value.trim(),
    updatedAt: Date.now()
  };
  if (editId) store.state.debts = store.state.debts.map(x => x.id === editId ? obj : x);
  else store.state.debts.push(obj);
  closeModal();
  saveState();
}

export function openPayDebtModal(id) {
  const d = (store.state.debts || []).find(x => x.id === id);
  if (!d) return;
  const rem = Math.max(0, roundMoney((Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)));
  const defPay = d.type === "installment" && d.monthlyPayment > 0 ? Math.min(rem, d.monthlyPayment) : rem;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Платёж по долгу: ${esc(d.creditor)}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="confirmPayDebt(event, '${d.id}')">
      <div class="field">
        <label>Сумма платежа (${d.currency}) — осталось ${fmtMoney(rem, d.currency)}</label>
        <input id="dp-amt" type="number" step="0.01" min="0.01" required value="${defPay}" />
      </div>
      <div class="field">
        <label>Списать со счёта (необязательно)</label>
        <select id="dp-acc">
          <option value="">Не списывать со счёта (только уменьшить долг)</option>
          ${getOrderedAccounts().map(a => `<option value="${a.id}">${esc(a.name)} (${fmtMoney(a.balance, a.currency)})</option>`).join("")}
        </select>
      </div>
      <button class="btn btn-primary" style="width:100%;">Засчитать платёж</button>
    </form>
  `);
}

export function confirmPayDebt(e, id) {
  e.preventDefault();
  const state = store.state;
  const d = (state.debts || []).find(x => x.id === id);
  if (!d) return;
  const payAmt = roundMoney(document.getElementById("dp-amt").value);
  if (!(payAmt > 0)) return showToast("Введите сумму больше 0.", { type: "error" });
  const snap = captureSnapshot();
  const createdIds = [];
  const now = Date.now();
  d.paidAmount = roundMoney((Number(d.paidAmount) || 0) + payAmt);
  delete d._demo;
  d.updatedAt = now;

  const accId = document.getElementById("dp-acc").value;
  if (accId) {
    const acc = state.accounts.find(a => a.id === accId);
    if (acc) {
      const txId = uid();
      const accAmt = roundMoney(convertAmount(payAmt, d.currency, acc.currency));
      acc.balance = roundMoney(Number(acc.balance) - accAmt);
      delete acc._demo;
      acc.updatedAt = now;
      state.transactions.push({
        id: txId, date: todayISO(), type: "expense", accountId: acc.id,
        amount: payAmt, currency: d.currency, accountAmount: accAmt,
        category: "Погашение долга", note: d.creditor, debtId: d.id,
        createdAt: now, updatedAt: now
      });
      createdIds.push(txId);
    }
  }
  closeModal();
  saveState();
  showToast(`Внесён платёж по долгу «${d.creditor}» (${fmtMoney(payAmt, d.currency)})`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap, createdIds)
  });
}

export function deleteDebt(id) {
  const d = (store.state.debts || []).find(x => x.id === id);
  if (!d) return;
  openConfirmModal({
    title: "Удалить запись о долге?",
    message: `Запись «${d.creditor}» будет удалена. Вы сможете отменить удаление в течение нескольких секунд.`,
    confirmText: "Удалить",
    danger: true,
    onConfirm: () => {
      const snap = captureSnapshot();
      markDeleted(id);
      store.state.debts = (store.state.debts || []).filter(x => x.id !== id);
      saveState();
      showToast(`Долг «${d.creditor}» удалён`, {
        type: "info",
        undo: () => restoreUndoSnapshot(snap)
      });
    }
  });
}

// --- Quick Expenses ---
export function openQuickExpenseModal(editId = null) {
  const qe = editId ? (store.state.quickExpenses || []).find(x => x.id === editId) : null;
  const activeAccs = getOrderedAccounts();
  const accOptions = [...activeAccs];
  if (qe && qe.accountId && !accOptions.some(a => a.id === qe.accountId)) {
    const oldAcc = store.state.accounts.find(a => a.id === qe.accountId);
    if (oldAcc) accOptions.push(oldAcc);
  }
  const selAccId = qe?.accountId || "";

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${qe ? "Редактировать быструю трату" : "⚡ Новый шаблон быстрой траты"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveQuickExpense(event, '${editId || ""}')">
      <div class="form-row">
        <div class="field"><label>Название</label><input id="qe-name" required value="${esc(qe?.name || "")}" placeholder="Кофе, Проезд, Обед..." /></div>
        <div class="field"><label>Эмодзи</label><input id="qe-emoji" value="${esc(qe?.emoji || "☕")}" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Сумма</label><input id="qe-amt" type="number" step="0.01" min="0.01" required value="${qe?.amount ?? ""}" placeholder="250" /></div>
        <div class="field">
          <label>Валюта</label>
          <select id="qe-cur">${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${(qe?.currency || store.state.settings.baseCurrency) === c ? "selected" : ""}>${c} (${CURRENCIES[c].symbol})</option>`).join("")}</select>
        </div>
      </div>
      <div class="form-row">
        <div class="field"><label>Категория</label><input id="qe-cat" value="${esc(qe?.category || "Кафе")}" placeholder="Кафе, Транспорт..." /></div>
        <div class="field">
          <label>Счёт списания</label>
          <select id="qe-acc">
            <option value="" ${!selAccId ? "selected" : ""}>Основной счёт (авто)</option>
            ${accOptions.map(a => `<option value="${a.id}" ${a.id === selAccId ? "selected" : ""}>${esc(a.name)} (${a.currency})${a.archived ? " (архив)" : ""}</option>`).join("")}
          </select>
        </div>
      </div>
      <button class="btn btn-primary" style="width:100%;">${qe ? "Сохранить изменения" : "Сохранить шаблон"}</button>
    </form>
  `);
}

export function saveQuickExpense(e, editId = "") {
  e.preventDefault();
  if (!Array.isArray(store.state.quickExpenses)) store.state.quickExpenses = [];
  const amt = roundMoney(document.getElementById("qe-amt").value);
  if (!(amt > 0)) return showToast("Введите сумму больше 0.", { type: "error" });
  const obj = {
    id: editId || uid(),
    name: document.getElementById("qe-name").value.trim(),
    emoji: document.getElementById("qe-emoji").value.trim() || "⚡",
    amount: amt,
    currency: document.getElementById("qe-cur").value,
    category: document.getElementById("qe-cat").value.trim() || "Расход",
    accountId: document.getElementById("qe-acc")?.value || "",
    updatedAt: Date.now()
  };
  if (editId) store.state.quickExpenses = store.state.quickExpenses.map(x => x.id === editId ? obj : x);
  else store.state.quickExpenses.push(obj);
  closeModal();
  saveState();
}

export function runQuickExpense(id) {
  const state = store.state;
  const qe = (state.quickExpenses || []).find(x => x.id === id);
  if (!qe) return;
  const boundAcc = qe.accountId ? state.accounts.find(a => a.id === qe.accountId) : null;
  const defAccId = getDefaultAccountId();
  const acc = boundAcc || state.accounts.find(a => a.id === defAccId);
  if (!acc) return showToast("Сначала создайте активный счёт.", { type: "error" });
  const snap = captureSnapshot();
  const txId = uid();
  const now = Date.now();
  const accAmt = roundMoney(convertAmount(qe.amount, qe.currency, acc.currency));
  acc.balance = roundMoney(Number(acc.balance) - accAmt);
  delete acc._demo;
  acc.updatedAt = now;
  state.transactions.push({
    id: txId,
    date: todayISO(),
    type: "expense",
    accountId: acc.id,
    amount: roundMoney(qe.amount),
    currency: qe.currency,
    accountAmount: accAmt,
    category: qe.category || "Расход",
    note: qe.name,
    createdAt: now,
    updatedAt: now
  });
  saveState();
  showToast(`Списано: ${qe.name} (−${fmtMoney(qe.amount, qe.currency)})`, {
    type: "success",
    undo: () => restoreUndoSnapshot(snap, [txId])
  });
}

export function deleteQuickExpense(id) {
  const qe = (store.state.quickExpenses || []).find(x => x.id === id);
  if (!qe) return;
  const snap = captureSnapshot();
  markDeleted(id);
  store.state.quickExpenses = (store.state.quickExpenses || []).filter(x => x.id !== id);
  saveState();
  showToast(`Шаблон «${qe.name}» удалён`, {
    type: "info",
    undo: () => restoreUndoSnapshot(snap)
  });
}

// --- Export CSV ---
export function exportTransactionsCSV(useFilters = false) {
  const state = store.state;
  const baseList = getOrderedTransactions();
  const list = useFilters ? filterTransactionsList(baseList) : baseList;

  const typeMap = { expense: "Расход", income: "Доход", transfer: "Перевод" };
  const rows = [
    ["Дата", "Тип", "Счёт", "Счёт получателя", "Категория", "Сумма", "Валюта", "Сумма по счёту", "Комментарий"].join(";")
  ];
  list.forEach(tx => {
    const acc = state.accounts.find(a => a.id === tx.accountId);
    const toAcc = tx.type === "transfer" && tx.toAccountId ? state.accounts.find(a => a.id === tx.toAccountId) : null;
    rows.push([
      escapeCsvCell(tx.date),
      escapeCsvCell(typeMap[tx.type] || tx.type),
      escapeCsvCell(acc ? acc.name + (acc.archived ? " (архив)" : "") : "Удалён"),
      escapeCsvCell(tx.type === "transfer" ? (toAcc ? toAcc.name + (toAcc.archived ? " (архив)" : "") : "Удалён") : ""),
      escapeCsvCell(tx.category || ""),
      String(tx.amount).replace(".", ","),
      escapeCsvCell(tx.currency),
      String(tx.accountAmount).replace(".", ","),
      escapeCsvCell(tx.note || "")
    ].join(";"));
  });

  const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `lifeos-operations-${todayISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Экспортировано операций: ${list.length}`, { type: "success", duration: 2800 });
}
