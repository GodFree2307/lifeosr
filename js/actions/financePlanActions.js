// =========================================================================
// ДЕЙСТВИЯ: ФИНАНСЫ — ЛИМИТЫ, ЦЕЛИ, РЕГУЛЯРНЫЕ, ДОЛГИ И БЫСТРЫЕ ТРАТЫ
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
import {
  convertAmount,
  fmtMoney,
  getDebtDirection,
  getRecurringFrequency,
  getRecurringPeriodKey,
  isRecurringPaidInCurrentPeriod,
  isRecurringDueNow,
  getDefaultAccountId,
  getOrderedAccounts
} from "../selectors.js";
import { openModal, closeModal, openConfirmModal, showToast } from "../ui.js";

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

// --- Goals ---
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

// --- Flexible Recurring Payments (S2.5) ---
export function onRecurringFreqChange() {
  const freq = document.getElementById("r-freq")?.value || "monthly";
  const mWrap = document.getElementById("r-monthly-wrap");
  const wWrap = document.getElementById("r-weekly-wrap");
  const bWrap = document.getElementById("r-biweekly-wrap");
  const yWrap = document.getElementById("r-yearly-wrap");
  if (mWrap) mWrap.style.display = freq === "monthly" ? "block" : "none";
  if (wWrap) wWrap.style.display = freq === "weekly" ? "block" : "none";
  if (bWrap) bWrap.style.display = freq === "biweekly" ? "block" : "none";
  if (yWrap) yWrap.style.display = freq === "yearly" ? "block" : "none";
}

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
  const freq = getRecurringFrequency(r);
  const t = todayISO();
  const yearlyFull = `${t.slice(0, 4)}-${/^\d{2}-\d{2}$/.test(r?.yearlyDate || "") ? r.yearlyDate : t.slice(5)}`;
  const dow = r?.dayOfWeek !== undefined && r?.dayOfWeek !== null && r?.dayOfWeek !== "" ? Number(r.dayOfWeek) : 1;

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
        <div class="field">
          <label>Периодичность</label>
          <select id="r-freq" onchange="onRecurringFreqChange()">
            <option value="monthly" ${freq === "monthly" ? "selected" : ""}>Ежемесячно</option>
            <option value="weekly" ${freq === "weekly" ? "selected" : ""}>Еженедельно</option>
            <option value="biweekly" ${freq === "biweekly" ? "selected" : ""}>Раз в 2 недели</option>
            <option value="yearly" ${freq === "yearly" ? "selected" : ""}>Раз в год</option>
          </select>
        </div>
      </div>
      <div id="r-monthly-wrap" class="field" style="display:${freq === "monthly" ? "block" : "none"};">
        <label>День месяца (1–31)</label>
        <input id="r-day" type="number" min="1" max="31" value="${r?.dayOfMonth ?? 1}" />
      </div>
      <div id="r-weekly-wrap" class="field" style="display:${freq === "weekly" ? "block" : "none"};">
        <label>День недели</label>
        <select id="r-dow">
          <option value="1" ${dow === 1 ? "selected" : ""}>Понедельник</option>
          <option value="2" ${dow === 2 ? "selected" : ""}>Вторник</option>
          <option value="3" ${dow === 3 ? "selected" : ""}>Среда</option>
          <option value="4" ${dow === 4 ? "selected" : ""}>Четверг</option>
          <option value="5" ${dow === 5 ? "selected" : ""}>Пятница</option>
          <option value="6" ${dow === 6 ? "selected" : ""}>Суббота</option>
          <option value="0" ${dow === 0 ? "selected" : ""}>Воскресенье</option>
        </select>
      </div>
      <div id="r-biweekly-wrap" class="field" style="display:${freq === "biweekly" ? "block" : "none"};">
        <label>Дата старта (от неё каждые 14 дней)</label>
        <input id="r-start" type="date" value="${esc(r?.startDate || t)}" />
      </div>
      <div id="r-yearly-wrap" class="field" style="display:${freq === "yearly" ? "block" : "none"};">
        <label>Ежегодная дата (учитываются месяц и день)</label>
        <input id="r-yearly-date" type="date" value="${yearlyFull}" />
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
  const freq = document.getElementById("r-freq")?.value || "monthly";
  const yearlyRaw = document.getElementById("r-yearly-date")?.value || todayISO();
  const obj = {
    id: editId || uid(),
    name: document.getElementById("r-name").value.trim(),
    type: document.getElementById("r-type").value,
    frequency: freq,
    dayOfMonth: Math.max(1, Math.min(31, Number(document.getElementById("r-day")?.value) || 1)),
    dayOfWeek: Number(document.getElementById("r-dow")?.value ?? 1),
    startDate: document.getElementById("r-start")?.value || todayISO(),
    yearlyDate: yearlyRaw.length >= 10 ? yearlyRaw.slice(5, 10) : todayISO().slice(5, 10),
    amount: amt,
    currency: document.getElementById("r-cur").value,
    accountId: document.getElementById("r-acc").value,
    category: document.getElementById("r-cat").value.trim() || "Регулярный",
    lastPaidMonth: existing?.lastPaidMonth || "",
    lastPaidPeriod: existing?.lastPaidPeriod || "",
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
  const t = todayISO();
  if (!r || isRecurringPaidInCurrentPeriod(r, t)) return;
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
  const periodKey = getRecurringPeriodKey(r, t);
  r.lastPaidPeriod = periodKey;
  if (getRecurringFrequency(r) === "monthly") r.lastPaidMonth = t.slice(0, 7);
  delete r._demo;
  r.updatedAt = now;
  state.transactions.push({
    id: txId, date: t, type: r.type, accountId: acc.id,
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
  const t = todayISO();
  const due = (state.recurring || []).filter(r =>
    isRecurringDueNow(r, t) &&
    state.accounts.some(a => a.id === r.accountId)
  );
  if (!due.length) {
    showToast("Нет просроченных или сегодняшних платежей", { type: "info", duration: 2800 });
    return;
  }
  const snap = captureSnapshot();
  const createdIds = [];
  const now = Date.now();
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
    r.lastPaidPeriod = getRecurringPeriodKey(r, t);
    if (getRecurringFrequency(r) === "monthly") r.lastPaidMonth = t.slice(0, 7);
    delete r._demo;
    r.updatedAt = now + idx;
    state.transactions.push({
      id: txId, date: t, type: r.type, accountId: acc.id,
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

// --- Two-way Debts (S2.3) ---
export function onDebtDirectionChange() {
  const dir = document.getElementById("d-dir")?.value === "owed" ? "owed" : "owe";
  const lbl = document.getElementById("d-creditor-label");
  const paidLbl = document.getElementById("d-paid-label");
  if (lbl) lbl.textContent = dir === "owed" ? "Кто мне должен" : "Кому / куда должен";
  if (paidLbl) paidLbl.textContent = dir === "owed" ? "Уже вернули" : "Уже выплачено";
}

export function openDebtModal(editId = null) {
  const d = editId ? (store.state.debts || []).find(x => x.id === editId) : null;
  const isInst = d ? d.type === "installment" : false;
  const dir = getDebtDirection(d);
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${d ? "Редактировать долг" : "Новый долг / рассрочка"}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="saveDebt(event, '${editId || ""}')">
      <div class="field">
        <label>Направление</label>
        <select id="d-dir" onchange="onDebtDirectionChange()">
          <option value="owe" ${dir === "owe" ? "selected" : ""}>🧾 Я должен (обязательство)</option>
          <option value="owed" ${dir === "owed" ? "selected" : ""}>🤝 Мне должны (вернётся в активы)</option>
        </select>
      </div>
      <div class="field"><label id="d-creditor-label">${dir === "owed" ? "Кто мне должен" : "Кому / куда должен"}</label><input id="d-creditor" required value="${esc(d?.creditor || "")}" placeholder="${dir === "owed" ? "Друг, коллега, клиент..." : "Kaspi рассрочка, Друг, Кредит..."}" /></div>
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
        <div class="field"><label id="d-paid-label">${dir === "owed" ? "Уже вернули" : "Уже выплачено"}</label><input id="d-paid" type="number" step="0.01" min="0" value="${d?.paidAmount ?? 0}" /></div>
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
  const dir = document.getElementById("d-dir")?.value === "owed" ? "owed" : "owe";
  const obj = {
    id: editId || uid(),
    direction: dir,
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
  const isOwed = getDebtDirection(d) === "owed";
  const rem = Math.max(0, roundMoney((Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)));
  const defPay = d.type === "installment" && d.monthlyPayment > 0 ? Math.min(rem, d.monthlyPayment) : rem;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${isOwed ? `Возврат от: ${esc(d.creditor)}` : `Платёж по долгу: ${esc(d.creditor)}`}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <form onsubmit="confirmPayDebt(event, '${d.id}')">
      <div class="field">
        <label>${isOwed ? "Сумма возврата" : "Сумма платежа"} (${d.currency}) — осталось ${fmtMoney(rem, d.currency)}</label>
        <input id="dp-amt" type="number" step="0.01" min="0.01" required value="${defPay}" />
      </div>
      <div class="field">
        <label>${isOwed ? "Зачислить на счёт (необязательно)" : "Списать со счёта (необязательно)"}</label>
        <select id="dp-acc">
          <option value="">${isOwed ? "Не зачислять на счёт (только уменьшить долг)" : "Не списывать со счёта (только уменьшить долг)"}</option>
          ${getOrderedAccounts().map(a => `<option value="${a.id}">${esc(a.name)} (${fmtMoney(a.balance, a.currency)})</option>`).join("")}
        </select>
      </div>
      <button class="btn btn-primary" style="width:100%;">${isOwed ? "Засчитать возврат" : "Засчитать платёж"}</button>
    </form>
  `);
}

export function confirmPayDebt(e, id) {
  e.preventDefault();
  const state = store.state;
  const d = (state.debts || []).find(x => x.id === id);
  if (!d) return;
  const isOwed = getDebtDirection(d) === "owed";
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
      acc.balance = isOwed
        ? roundMoney(Number(acc.balance) + accAmt)
        : roundMoney(Number(acc.balance) - accAmt);
      delete acc._demo;
      acc.updatedAt = now;
      state.transactions.push({
        id: txId, date: todayISO(), type: isOwed ? "income" : "expense", accountId: acc.id,
        amount: payAmt, currency: d.currency, accountAmount: accAmt,
        category: isOwed ? "Возврат долга" : "Погашение долга", note: d.creditor, debtId: d.id,
        createdAt: now, updatedAt: now
      });
      createdIds.push(txId);
    }
  }
  closeModal();
  saveState();
  showToast(
    isOwed
      ? `Получен возврат долга от «${d.creditor}» (+${fmtMoney(payAmt, d.currency)})`
      : `Внесён платёж по долгу «${d.creditor}» (${fmtMoney(payAmt, d.currency)})`,
    {
      type: "success",
      undo: () => restoreUndoSnapshot(snap, createdIds)
    }
  );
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
