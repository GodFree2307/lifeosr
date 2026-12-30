// =========================================================================
// ДЕЙСТВИЯ: ФИНАНСЫ — ОПЕРАЦИИ, ПЕРЕВОДЫ И ЭКСПОРТ CSV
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
  getDebtDirection,
  getRecurringFrequency,
  getRecurringPeriodKey,
  getOrderedAccounts,
  getOrderedTransactions,
  getFrequentCategories,
  filterTransactionsList
} from "../selectors.js";
import { openModal, closeModal, showToast } from "../ui.js";

function renderCategoryChipsHTML(txType) {
  return getFrequentCategories(txType)
    .map(c => `<button type="button" class="cat-chip" data-cat="${esc(c)}" onclick="document.getElementById('tx-cat').value=this.dataset.cat">${esc(c)}</button>`)
    .join("");
}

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
          <input id="tx-cat" value="${esc(isTransfer ? "" : (tx?.category || ""))}" placeholder="${selType === "income" ? "Зарплата, Кэшбэк, Возврат..." : "Продукты, Транспорт, Кафе..."}" />
          <div class="chip-row" id="tx-cat-chips">${renderCategoryChipsHTML(selType)}</div>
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
  const typeVal = document.getElementById("tx-type")?.value || "expense";
  const tr = typeVal === "transfer";
  const toWrap = document.getElementById("tx-to-wrap");
  const catWrap = document.getElementById("tx-cat-wrap");
  const catChips = document.getElementById("tx-cat-chips");
  const catInput = document.getElementById("tx-cat");
  if (toWrap) toWrap.style.display = tr ? "block" : "none";
  if (catWrap) catWrap.style.display = tr ? "none" : "block";
  if (!tr && catChips) catChips.innerHTML = renderCategoryChipsHTML(typeVal);
  if (!tr && catInput) {
    catInput.placeholder = typeVal === "income" ? "Зарплата, Кэшбэк, Возврат..." : "Продукты, Транспорт, Кафе...";
  }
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
  if (oldTx && oldTx.recurringId && oldTx.date !== obj.date) {
    const linkedRec = (state.recurring || []).find(r => r.id === oldTx.recurringId);
    if (linkedRec) {
      const oldPeriod = getRecurringPeriodKey(linkedRec, oldTx.date);
      const newPeriod = getRecurringPeriodKey(linkedRec, obj.date);
      if (oldPeriod !== newPeriod) {
        const hasOtherInOld = state.transactions.some(t => t.id !== oldTx.id && t.recurringId === linkedRec.id && getRecurringPeriodKey(linkedRec, t.date) === oldPeriod);
        if (linkedRec.lastPaidPeriod === oldPeriod && !hasOtherInOld) linkedRec.lastPaidPeriod = "";
        if (!linkedRec.lastPaidPeriod || newPeriod > linkedRec.lastPaidPeriod) linkedRec.lastPaidPeriod = newPeriod;
        if (getRecurringFrequency(linkedRec) === "monthly") {
          if (linkedRec.lastPaidMonth === oldPeriod && !hasOtherInOld) linkedRec.lastPaidMonth = "";
          if (!linkedRec.lastPaidMonth || newPeriod > linkedRec.lastPaidMonth) linkedRec.lastPaidMonth = newPeriod;
        }
        linkedRec.updatedAt = now;
      }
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

  // Rollback linked recurring payment status if no other tx remains in that period
  const txMonth = (tx.date || "").slice(0, 7);
  const linkedRec = (state.recurring || []).find(r =>
    r.id === tx.recurringId ||
    (!tx.recurringId && tx.type === r.type && (tx.note || "").toLowerCase() === (r.name || "").toLowerCase() &&
      (r.lastPaidPeriod === getRecurringPeriodKey(r, tx.date) || r.lastPaidMonth === txMonth))
  );
  if (linkedRec) {
    const periodKey = getRecurringPeriodKey(linkedRec, tx.date);
    const hasOther = state.transactions.some(other =>
      other.id !== tx.id &&
      other.date &&
      getRecurringPeriodKey(linkedRec, other.date) === periodKey &&
      (other.recurringId === linkedRec.id || (!other.recurringId && other.type === linkedRec.type && (other.note || "").toLowerCase() === (linkedRec.name || "").toLowerCase()))
    );
    if (!hasOther) {
      if (linkedRec.lastPaidPeriod === periodKey) linkedRec.lastPaidPeriod = "";
      if (getRecurringFrequency(linkedRec) === "monthly" && linkedRec.lastPaidMonth === txMonth) linkedRec.lastPaidMonth = "";
      linkedRec.updatedAt = now;
    }
  }

  // Rollback linked debt paidAmount (both owe and owed)
  const linkedDebt = (state.debts || []).find(d => {
    if (d.id === tx.debtId) return true;
    if (tx.debtId) return false;
    const expectedCat = getDebtDirection(d) === "owed" ? "Возврат долга" : "Погашение долга";
    return tx.category === expectedCat && (tx.note || "").toLowerCase() === (d.creditor || "").toLowerCase();
  });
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
