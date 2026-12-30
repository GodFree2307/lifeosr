// =========================================================================
// ДЕЙСТВИЯ: ФИНАНСЫ — ОПЕРАЦИИ, ПЕРЕВОДЫ И ЭКСПОРТ CSV
// =========================================================================
import { CURRENCIES } from "../constants.js";
import { esc, todayISO, uid, roundMoney, escapeCsvCell } from "../utils.js";
import {
  decodeCsvBuffer,
  parseCsvRows,
  guessCsvColumnMapping,
  prepareCsvImportTransactions
} from "../csv.js";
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

// --- Stage 10: CSV Import Wizard (S2.7) ---
let csvState = null;

function buildCsvPrepared() {
  if (!csvState || !csvState.parsed) return null;
  const targetAccount = (store.state.accounts || []).find(a => a.id === csvState.accountId) || null;
  return prepareCsvImportTransactions({
    rows: csvState.parsed.rows,
    mapping: csvState.mapping,
    targetAccount,
    existingTxs: store.state.transactions || [],
    ratesToRUB: (store.state.settings && store.state.settings.ratesToRUB) || {},
    positiveIsExpense: csvState.positiveIsExpense,
    skipDuplicates: csvState.skipDuplicates
  });
}

function reparseCsvBuffer(resetMapping = false) {
  if (!csvState || !csvState.rawBuffer) return;
  const { text, detectedEncoding } = decodeCsvBuffer(csvState.rawBuffer, csvState.encoding);
  csvState.detectedEncoding = detectedEncoding;
  const delimArg = csvState.delimiter === "auto" ? null : csvState.delimiter;
  csvState.parsed = parseCsvRows(text, delimArg, csvState.hasHeader);
  if (resetMapping || !csvState.mapping) {
    csvState.mapping = guessCsvColumnMapping(csvState.parsed.headers);
    if (csvState.mapping.type < 0 && csvState.mapping.amount >= 0) {
      const sample = csvState.parsed.rows.slice(0, 10);
      const anyNeg = sample.some(r => String(r[csvState.mapping.amount] || "").includes("-") || String(r[csvState.mapping.amount] || "").includes("−"));
      csvState.positiveIsExpense = !anyNeg && sample.length > 0;
    } else {
      csvState.positiveIsExpense = false;
    }
  }
}

function renderCsvWizardBody() {
  const wrap = document.getElementById("csv-wizard-body");
  if (!wrap || !csvState) return;
  if (!csvState.parsed) {
    wrap.innerHTML = `<div class="text-muted" style="font-size:12.5px;padding:10px 0;">Выберите файл выписки (.csv или .txt) для предпросмотра и настройки колонок. Поддерживаются разделители <b>;</b> и <b>,</b>, кодировки <b>UTF-8</b> и <b>Windows-1251</b>.</div>`;
    return;
  }

  const headers = csvState.parsed.headers || [];
  const makeColOpts = (selIdx, required = false) => `
    ${required ? `<option value="-1" ${selIdx < 0 ? "selected" : ""}>— Выберите —</option>` : `<option value="-1" ${selIdx < 0 ? "selected" : ""}>— Нет —</option>`}
    ${headers.map((h, i) => `<option value="${i}" ${selIdx === i ? "selected" : ""}>${esc(h)}</option>`).join("")}
  `;
  const prep = buildCsvPrepared();
  const canImport = prep && csvState.mapping.date >= 0 && csvState.mapping.amount >= 0 && prep.toImport.length > 0;
  const previewRows = prep ? prep.allParsed.slice(0, 8) : [];
  const acc = (store.state.accounts || []).find(a => a.id === csvState.accountId);

  wrap.innerHTML = `
    <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">
      Файл: <b>${esc(csvState.fileName)}</b> • Кодировка: <b>${csvState.detectedEncoding.toUpperCase()}</b> • Разделитель: <b>«${csvState.parsed.delimiter}»</b> • Строк данных: <b>${csvState.parsed.rows.length}</b>
    </div>

    <div class="form-row-3" style="margin-bottom:10px;">
      <div class="field" style="margin-bottom:0;"><label>Дата *</label><select onchange="updateCsvColumnMap('date', this.value)">${makeColOpts(csvState.mapping.date, true)}</select></div>
      <div class="field" style="margin-bottom:0;"><label>Сумма *</label><select onchange="updateCsvColumnMap('amount', this.value)">${makeColOpts(csvState.mapping.amount, true)}</select></div>
      <div class="field" style="margin-bottom:0;"><label>Описание</label><select onchange="updateCsvColumnMap('note', this.value)">${makeColOpts(csvState.mapping.note)}</select></div>
    </div>
    <div class="form-row-3" style="margin-bottom:10px;">
      <div class="field" style="margin-bottom:0;"><label>Категория</label><select onchange="updateCsvColumnMap('category', this.value)">${makeColOpts(csvState.mapping.category)}</select></div>
      <div class="field" style="margin-bottom:0;"><label>Валюта</label><select onchange="updateCsvColumnMap('currency', this.value)">${makeColOpts(csvState.mapping.currency)}</select></div>
      <div class="field" style="margin-bottom:0;"><label>Тип (опц.)</label><select onchange="updateCsvColumnMap('type', this.value)">${makeColOpts(csvState.mapping.type)}</select></div>
    </div>

    <div class="stack" style="gap:6px;margin-bottom:10px;font-size:12.5px;">
      <label style="margin:0;display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
        <input type="checkbox" style="width:auto;" ${csvState.hasHeader ? "checked" : ""} onchange="updateCsvWizardOption('hasHeader', this.checked)" />
        <span>Первая строка — заголовки колонок</span>
      </label>
      <label style="margin:0;display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
        <input type="checkbox" style="width:auto;" ${csvState.skipDuplicates ? "checked" : ""} onchange="updateCsvWizardOption('skipDuplicates', this.checked)" />
        <span>Пропускать дубликаты (дата + сумма + описание)</span>
      </label>
      <label style="margin:0;display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
        <input type="checkbox" style="width:auto;" ${csvState.positiveIsExpense ? "checked" : ""} onchange="updateCsvWizardOption('positiveIsExpense', this.checked)" />
        <span>Считать положительные суммы расходом (если нет типа и знака «−»)</span>
      </label>
      <label style="margin:0;display:flex;align-items:center;gap:8px;color:var(--text);cursor:pointer;">
        <input type="checkbox" style="width:auto;" ${csvState.updateBalance ? "checked" : ""} onchange="updateCsvWizardOption('updateBalance', this.checked)" />
        <span>Обновить баланс счёта ${acc ? `«${esc(acc.name)}»` : ""} на сумму операций</span>
      </label>
    </div>

    ${prep ? `
      <div class="csv-summary-bar">
        <span>К импорту: <b class="text-green">${prep.toImport.length}</b></span>
        <span>Дубликатов: <b class="${prep.duplicatesCount ? "text-amber" : ""}">${prep.duplicatesCount}</b></span>
        ${prep.skippedInvalid ? `<span>Пропущено (ошибка): <b>${prep.skippedInvalid}</b></span>` : ""}
        ${prep.skippedTransfers ? `<span>Переводы: <b>${prep.skippedTransfers}</b></span>` : ""}
      </div>
    ` : ""}

    ${previewRows.length ? `
      <div class="csv-preview-wrap">
        <table class="csv-preview-table">
          <thead>
            <tr><th>Дата</th><th>Тип</th><th>Сумма</th><th>Категория</th><th>Описание</th><th>Статус</th></tr>
          </thead>
          <tbody>
            ${previewRows.map(r => `
              <tr class="${r.isDuplicate && csvState.skipDuplicates ? "csv-row-dup" : ""}">
                <td class="money-nowrap">${r.date}</td>
                <td>${r.type === "income" ? "Доход" : "Расход"}</td>
                <td class="money-nowrap ${r.type === "income" ? "text-green" : "text-red"}">${r.type === "income" ? "+" : "−"}${r.amount} ${r.currency}</td>
                <td>${esc(r.category)}</td>
                <td>${esc(r.note || "—")}</td>
                <td>${r.isDuplicate ? (csvState.skipDuplicates ? `<span class="badge badge-amber">Дубль</span>` : `<span class="badge badge-accent">Повтор</span>`) : `<span class="badge badge-green">Ок</span>`}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      ${prep.allParsed.length > previewRows.length ? `<div class="text-muted" style="font-size:11.5px;margin-top:4px;">Показаны первые ${previewRows.length} из ${prep.allParsed.length} распознанных строк.</div>` : ""}
    ` : `<div class="text-muted" style="font-size:12.5px;padding:8px 0;">Нет распознанных строк — проверьте маппинг колонок «Дата» и «Сумма».</div>`}

    <div style="display:flex;gap:8px;margin-top:14px;">
      <button type="button" class="btn btn-primary" style="flex:1;" ${canImport ? "" : "disabled"} onclick="confirmCsvImport()">📥 Импортировать (${prep ? prep.toImport.length : 0})</button>
      <button type="button" class="btn" onclick="closeModal()">Отмена</button>
    </div>
  `;
}

export function openCsvImportModal() {
  const activeAccs = getOrderedAccounts();
  if (!activeAccs.length) {
    showToast("Нет активных счетов. Сначала создайте счёт.", { type: "error" });
    return;
  }
  const defId = store.state.settings.defaultAccountId;
  const targetAcc = activeAccs.find(a => a.id === defId) || activeAccs[0];
  csvState = {
    rawBuffer: null,
    fileName: "",
    encoding: "auto",
    detectedEncoding: "utf-8",
    delimiter: "auto",
    hasHeader: true,
    accountId: targetAcc.id,
    skipDuplicates: true,
    positiveIsExpense: false,
    updateBalance: true,
    parsed: null,
    mapping: null
  };

  openModal(`
    <div id="csv-import-modal">
      <div class="modal-header">
        <h3 class="modal-title">📥 Импорт операций из CSV</h3>
        <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
      </div>
      <div class="field">
        <label>Файл CSV / выписка банка</label>
        <input id="csv-file-input" type="file" accept=".csv,.txt,text/csv" onchange="onCsvFileSelected(event)" />
      </div>
      <div class="form-row-3" style="margin-bottom:10px;">
        <div class="field" style="margin-bottom:0;">
          <label>Целевой счёт</label>
          <select id="csv-account-select" onchange="updateCsvWizardOption('accountId', this.value)">
            ${activeAccs.map(a => `<option value="${a.id}" ${a.id === targetAcc.id ? "selected" : ""}>${esc(a.name)} (${a.currency})</option>`).join("")}
          </select>
        </div>
        <div class="field" style="margin-bottom:0;">
          <label>Кодировка</label>
          <select id="csv-encoding-select" onchange="updateCsvWizardOption('encoding', this.value)">
            <option value="auto" selected>Авто (UTF-8 / 1251)</option>
            <option value="utf-8">UTF-8</option>
            <option value="windows-1251">Windows-1251</option>
          </select>
        </div>
        <div class="field" style="margin-bottom:0;">
          <label>Разделитель</label>
          <select id="csv-delimiter-select" onchange="updateCsvWizardOption('delimiter', this.value)">
            <option value="auto" selected>Авто (; / ,)</option>
            <option value=";">Точка с запятой (;)</option>
            <option value=",">Запятая (,)</option>
          </select>
        </div>
      </div>
      <div id="csv-wizard-body"></div>
    </div>
  `);
  renderCsvWizardBody();
}

export async function onCsvFileSelected(e) {
  const file = e?.target?.files?.[0];
  if (!file || !csvState) return;
  try {
    const buf = await file.arrayBuffer();
    csvState.rawBuffer = buf;
    csvState.fileName = file.name || "statement.csv";
    reparseCsvBuffer(true);
    renderCsvWizardBody();
  } catch (err) {
    showToast("Не удалось прочитать CSV: " + (err?.message || "ошибка"), { type: "error" });
  }
}

export function updateCsvWizardOption(key, val) {
  if (!csvState) return;
  csvState[key] = val;
  if (key === "encoding" || key === "delimiter" || key === "hasHeader") {
    reparseCsvBuffer(key === "delimiter" || key === "hasHeader");
  }
  renderCsvWizardBody();
}

export function updateCsvColumnMap(field, colIdx) {
  if (!csvState || !csvState.mapping) return;
  csvState.mapping[field] = Number(colIdx);
  renderCsvWizardBody();
}

export function confirmCsvImport() {
  if (!csvState || !csvState.parsed) return;
  const targetAccount = (store.state.accounts || []).find(a => a.id === csvState.accountId);
  if (!targetAccount) {
    showToast("Выберите целевой счёт.", { type: "error" });
    return;
  }
  const prep = buildCsvPrepared();
  if (!prep || !prep.toImport.length) {
    showToast("Нет операций для импорта.", { type: "warn" });
    return;
  }
  const snap = captureSnapshot();
  const now = Date.now();
  const createdIds = [];
  let balDelta = 0;

  prep.toImport.forEach((item, idx) => {
    const id = uid();
    createdIds.push(id);
    store.state.transactions.push({
      id,
      date: item.date,
      type: item.type,
      accountId: targetAccount.id,
      amount: item.amount,
      currency: item.currency,
      accountAmount: item.accountAmount,
      category: item.category,
      note: item.note,
      createdAt: now + idx,
      updatedAt: now
    });
    balDelta += item.type === "income" ? item.accountAmount : -item.accountAmount;
  });

  if (csvState.updateBalance && Math.abs(balDelta) > 1e-9) {
    targetAccount.balance = roundMoney((Number(targetAccount.balance) || 0) + balDelta);
    targetAccount.updatedAt = now;
  }

  const importedCount = prep.toImport.length;
  const skippedDup = csvState.skipDuplicates ? prep.duplicatesCount : 0;
  csvState = null;
  closeModal();
  saveState();
  showToast(
    `Импортировано операций: ${importedCount}${skippedDup ? ` (пропущено дублей: ${skippedDup})` : ""}`,
    { type: "success", duration: 6000, undo: () => restoreUndoSnapshot(snap, createdIds) }
  );
}
