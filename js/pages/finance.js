// =========================================================================
// СТРАНИЦА: ФИНАНСЫ (ОБЗОР, ИСТОРИЯ, АНАЛИТИКА, ЦЕЛИ, РЕГУЛЯРНЫЕ, ДОЛГИ)
// =========================================================================
import { CURRENCIES, CAT_COLORS } from "../constants.js";
import { esc, todayISO, fmtCompactAxis, prevMonthISO } from "../utils.js";
import { store } from "../state.js";
import {
  convertAmount,
  fmtMoney,
  daysUntilDayOfMonth,
  isRecurringPaidThisMonth,
  getActiveAccounts,
  getTotalsInBase,
  getDefaultAccountId,
  getOrderedAccounts,
  getOrderedTransactions,
  getFreeMoneyStats,
  filterTransactionsList,
  getDepositMonthlyIncome,
  getGoalMonthlyNeed,
  getDebtPayoffEstimate
} from "../selectors.js";

export function renderTxItem(tx) {
  const acc = store.state.accounts.find(a => a.id === tx.accountId);
  const toAcc = tx.type === "transfer" && tx.toAccountId ? store.state.accounts.find(a => a.id === tx.toAccountId) : null;
  const sign = tx.type === "income" ? "+" : tx.type === "expense" ? "−" : "⇄";
  const cls = tx.type === "income" ? "text-green" : tx.type === "expense" ? "text-red" : "";
  const accLabel = acc ? esc(acc.name) + (acc.archived ? " (архив)" : "") : "Счёт удалён";
  const routeLabel = tx.type === "transfer"
    ? `${accLabel} → ${toAcc ? esc(toAcc.name) + (toAcc.archived ? " (архив)" : "") : "Счёт удалён"}`
    : accLabel;
  let convNote = "";
  if (tx.type === "transfer" && toAcc && tx.toAccountAmount > 0 && toAcc.currency !== tx.currency) {
    convNote = ` → ${fmtMoney(tx.toAccountAmount, toAcc.currency)}`;
  } else if (acc && tx.currency !== acc.currency) {
    convNote = ` → ${fmtMoney(tx.accountAmount, acc.currency)}`;
  }
  return `
    <div class="list-item">
      <div style="min-width:0;">
        <div style="font-weight:600;">${esc(tx.category || (tx.type === "transfer" ? "Перевод" : "Операция"))}</div>
        <div class="text-muted" style="font-size:12px;">${tx.date} • ${routeLabel}${tx.note ? ` • ${esc(tx.note)}` : ""}</div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
        <div style="text-align:right;">
          <div class="${cls} money-nowrap" style="font-weight:700;">${sign}${fmtMoney(tx.amount, tx.currency)}</div>
          ${convNote ? `<div class="text-muted money-nowrap" style="font-size:11px;">${convNote}</div>` : ""}
        </div>
        <button class="btn btn-xs" onclick="openTxModal('${tx.id}')" title="Редактировать" aria-label="Редактировать операцию">✎</button>
        <button class="btn btn-xs btn-danger" onclick="deleteTx('${tx.id}')" title="Удалить" aria-label="Удалить операцию">✕</button>
      </div>
    </div>
  `;
}

export function renderFinanceHistoryResults() {
  const base = store.state.settings.baseCurrency;
  const filtered = filterTransactionsList(getOrderedTransactions());
  const sumInc = filtered.filter(t => t.type === "income").reduce((s, t) => s + convertAmount(t.amount, t.currency, base), 0);
  const sumExp = filtered.filter(t => t.type === "expense").reduce((s, t) => s + convertAmount(t.amount, t.currency, base), 0);
  const limit = Math.max(10, Number(store.historyLimit) || 50);
  const visible = filtered.slice(0, limit);
  const remaining = filtered.length - visible.length;
  return {
    count: filtered.length,
    html: `
      <div style="display:flex;gap:14px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);margin-bottom:14px;font-size:13px;">
        <span>Найдено: <b>${filtered.length}</b></span>
        <span class="text-green">Доходы: <b>+${fmtMoney(sumInc, base)}</b></span>
        <span class="text-red">Расходы: <b>−${fmtMoney(sumExp, base)}</b></span>
        <span>Сальдо: <b>${fmtMoney(sumInc - sumExp, base)}</b></span>
      </div>

      ${visible.length ? visible.map(renderTxItem).join("") : `<div class="empty-state">По выбранным фильтрам операций нет</div>`}
      ${remaining > 0 ? `
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">
          <button type="button" class="btn btn-sm" onclick="showMoreHistory()">Показать ещё (+50)</button>
          <button type="button" class="btn btn-sm" onclick="showAllHistory()">Показать все (${filtered.length})</button>
        </div>
      ` : ""}
    `
  };
}

export function renderFinanceHistory() {
  const state = store.state;
  const hf = store.historyFilter;
  const monthsSet = [...new Set(state.transactions.map(t => t.date.slice(0, 7)))].sort().reverse();
  const categoriesSet = [...new Set(state.transactions.map(t => (t.category || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const res = renderFinanceHistoryResults();
  const hasActiveFilters = hf.month !== "all" || hf.type !== "all" || hf.category !== "all" || hf.accountId !== "all" || (hf.query || "").trim() !== "";

  return `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">📜 Полная история операций (<span id="history-count">${res.count}</span>)</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${hasActiveFilters ? `<button class="btn btn-sm" onclick="resetHistoryFilters()">✕ Сбросить</button>` : ""}
          <button class="btn btn-sm" onclick="openCategoryManagerModal()">🏷️ Категории</button>
          <button class="btn btn-sm" onclick="exportTransactionsCSV(true)">⬇️ Экспорт CSV</button>
          <button class="btn btn-sm btn-primary" onclick="openTxModal()">+ Операция</button>
        </div>
      </div>

      <div class="form-row-4" style="margin-bottom:10px;">
        <select onchange="setHistoryFilter('month', this.value)">
          <option value="all" ${hf.month === "all" ? "selected" : ""}>Все месяцы</option>
          <option value="custom" ${hf.month === "custom" ? "selected" : ""}>📅 Свой период...</option>
          ${monthsSet.map(m => `<option value="${m}" ${hf.month === m ? "selected" : ""}>${m}</option>`).join("")}
        </select>
        <select onchange="setHistoryFilter('type', this.value)">
          <option value="all" ${hf.type === "all" ? "selected" : ""}>Все типы</option>
          <option value="expense" ${hf.type === "expense" ? "selected" : ""}>Только расходы</option>
          <option value="income" ${hf.type === "income" ? "selected" : ""}>Только доходы</option>
          <option value="transfer" ${hf.type === "transfer" ? "selected" : ""}>Переводы</option>
        </select>
        <select onchange="setHistoryFilter('category', this.value)">
          <option value="all" ${hf.category === "all" ? "selected" : ""}>Все категории</option>
          ${categoriesSet.map(c => `<option value="${esc(c)}" ${hf.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
        </select>
        <select onchange="setHistoryFilter('accountId', this.value)">
          <option value="all" ${hf.accountId === "all" ? "selected" : ""}>Все счета</option>
          ${state.accounts.map(a => `<option value="${a.id}" ${hf.accountId === a.id ? "selected" : ""}>${esc(a.name)}${a.archived ? " (архив)" : ""}</option>`).join("")}
        </select>
      </div>

      ${hf.month === "custom" ? `
        <div class="form-row" style="margin-bottom:10px;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;">
          <div>
            <label>Период с</label>
            <input type="date" value="${hf.dateFrom}" onchange="setHistoryFilter('dateFrom', this.value)" />
          </div>
          <div>
            <label>Период по</label>
            <input type="date" value="${hf.dateTo}" onchange="setHistoryFilter('dateTo', this.value)" />
          </div>
        </div>
      ` : ""}

      <div style="margin-bottom:12px;">
        <input id="history-search-input" value="${esc(hf.query)}" placeholder="Поиск по заметке или категории..." oninput="setHistoryFilter('query', this.value)" />
      </div>

      <div id="history-results">${res.html}</div>
    </div>
  `;
}

export function renderFinanceAnalytics() {
  const state = store.state;
  const base = state.settings.baseCurrency;
  if (!/^\d{4}-\d{2}$/.test(store.analyticsMonth || "")) store.analyticsMonth = todayISO().slice(0, 7);
  const analyticsMonth = store.analyticsMonth;
  const curMonth = todayISO().slice(0, 7);
  const prevMonth = prevMonthISO(analyticsMonth);

  // 1. Структура расходов и доходов за выбранный и предыдущий месяц
  const catMap = {};
  let totalMonthExp = 0;
  let totalMonthInc = 0;
  let prevMonthExp = 0;
  let prevMonthInc = 0;
  state.transactions.forEach(tx => {
    const v = convertAmount(tx.amount, tx.currency, base);
    if (tx.date.startsWith(analyticsMonth)) {
      if (tx.type === "expense") {
        const cat = (tx.category || "Без категории").trim();
        catMap[cat] = (catMap[cat] || 0) + v;
        totalMonthExp += v;
      } else if (tx.type === "income") {
        totalMonthInc += v;
      }
    } else if (tx.date.startsWith(prevMonth)) {
      if (tx.type === "expense") prevMonthExp += v;
      else if (tx.type === "income") prevMonthInc += v;
    }
  });
  const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);

  const [aYr, aMo] = analyticsMonth.split("-").map(Number);
  const daysInSelMonth = new Date(aYr, aMo, 0).getDate();
  const isCurrentMonth = analyticsMonth === curMonth;
  const daysElapsed = isCurrentMonth ? Math.max(1, new Date().getDate()) : daysInSelMonth;
  const avgDailyExp = totalMonthExp / daysElapsed;
  const projExp = isCurrentMonth ? avgDailyExp * daysInSelMonth : totalMonthExp;

  const fmtMoMBadge = (cur, prev, invertGood = false) => {
    if (!(prev > 0)) return `<span class="text-muted" style="font-size:11.5px;">Нет данных за ${prevMonth}</span>`;
    const pct = Math.round(((cur - prev) / prev) * 100);
    const arrow = pct > 0 ? "↑" : pct < 0 ? "↓" : "→";
    const isGood = invertGood ? pct <= 0 : pct >= 0;
    const cls = pct === 0 ? "badge-accent" : isGood ? "badge-green" : "badge-red";
    return `<span class="badge ${cls}">${arrow} ${pct > 0 ? "+" : ""}${pct}% к ${prevMonth}</span>`;
  };

  // SVG Donut chart
  const R = 70, C = 2 * Math.PI * R;
  let offsetAcc = 0;
  const donutSegs = catEntries.map(([cat, val], i) => {
    const frac = totalMonthExp > 0 ? val / totalMonthExp : 0;
    const len = frac * C;
    const color = CAT_COLORS[i % CAT_COLORS.length];
    const seg = `<circle cx="95" cy="95" r="${R}" fill="none" stroke="${color}" stroke-width="24" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-offsetAcc}" transform="rotate(-90 95 95)"><title>${esc(cat)}: ${fmtMoney(val, base)} (${Math.round(frac * 100)}%)</title></circle>`;
    offsetAcc += len;
    return seg;
  }).join("");
  const totalDonutStr = fmtMoney(totalMonthExp, base);
  const donutFontSize = totalDonutStr.length > 13 ? "10" : totalDonutStr.length > 10 ? "11.5" : "13.5";

  // 2. 6-month bar chart
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("ru-RU", { month: "short", year: "2-digit" });
    let inc = 0, exp = 0;
    state.transactions.filter(tx => tx.date.startsWith(key)).forEach(tx => {
      const v = convertAmount(tx.amount, tx.currency, base);
      if (tx.type === "income") inc += v;
      else if (tx.type === "expense") exp += v;
    });
    months.push({ key, label, inc, exp, sav: Math.max(0, inc - exp) });
  }

  const maxVal = Math.max(100, ...months.flatMap(m => [m.inc, m.exp, m.sav]));
  const W = 720, H = 250, padL = 56, padR = 16, padT = 20, padB = 36;
  const chartW = W - padL - padR, chartH = H - padT - padB;
  const groupW = chartW / months.length;
  const barW = Math.min(22, groupW / 4.2);

  const bars = months.map((m, idx) => {
    const cx = padL + idx * groupW + groupW / 2;
    const hInc = (m.inc / maxVal) * chartH;
    const hExp = (m.exp / maxVal) * chartH;
    const hSav = (m.sav / maxVal) * chartH;
    return `
      <rect x="${cx - barW * 1.6}" y="${padT + chartH - hInc}" width="${barW}" height="${hInc}" rx="4" fill="var(--green)"><title>${m.label} Доходы: ${fmtMoney(m.inc, base)}</title></rect>
      <rect x="${cx - barW * 0.5}" y="${padT + chartH - hExp}" width="${barW}" height="${hExp}" rx="4" fill="var(--red)"><title>${m.label} Расходы: ${fmtMoney(m.exp, base)}</title></rect>
      <rect x="${cx + barW * 0.6}" y="${padT + chartH - hSav}" width="${barW}" height="${hSav}" rx="4" fill="var(--accent)"><title>${m.label} Накопления: ${fmtMoney(m.sav, base)}</title></rect>
      <text x="${cx}" y="${H - 12}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${m.label}</text>
    `;
  }).join("");

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(p => {
    const y = padT + chartH - p * chartH;
    const val = maxVal * p;
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">${fmtCompactAxis(val)}</text>
    `;
  }).join("");

  // 3. Месячные лимиты с расчётом профицита/дефицита
  const budgets = state.budgets || [];
  let totalBudgetLimit = 0, totalBudgetSpent = 0;
  const budgetRows = budgets.map(b => {
    const limitBase = convertAmount(b.limit, b.currency || base, base);
    const spentBase = Object.entries(catMap)
      .filter(([k]) => k.toLowerCase() === (b.category || "").trim().toLowerCase())
      .reduce((s, [_, v]) => s + v, 0);
    const diff = limitBase - spentBase;
    const pct = limitBase > 0 ? Math.round((spentBase / limitBase) * 100) : 0;
    totalBudgetLimit += limitBase;
    totalBudgetSpent += spentBase;
    return { ...b, limitBase, spentBase, diff, pct };
  });
  const totalBudgetDiff = totalBudgetLimit - totalBudgetSpent;

  return `
    <div class="stack">
      <div class="grid-3">
        <div class="card">
          <div class="kpi-label">Расходы за ${analyticsMonth}</div>
          <div class="kpi-value text-red money-nowrap">${fmtMoney(totalMonthExp, base)}</div>
          <div class="kpi-sub">${fmtMoMBadge(totalMonthExp, prevMonthExp, true)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Доходы за ${analyticsMonth}</div>
          <div class="kpi-value text-green money-nowrap">${fmtMoney(totalMonthInc, base)}</div>
          <div class="kpi-sub">${fmtMoMBadge(totalMonthInc, prevMonthInc, false)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Средний расход / день</div>
          <div class="kpi-value money-nowrap">${fmtMoney(avgDailyExp, base)}</div>
          <div class="kpi-sub">${isCurrentMonth ? `Прогноз до конца месяца: <b>${fmtMoney(projExp, base)}</b>` : `За ${daysInSelMonth} дн. месяца`}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🎯 Месячные лимиты по категориям (${analyticsMonth})</h2>
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="month" value="${analyticsMonth}" style="width:auto;" onchange="setAnalyticsMonth(this.value)" />
            <button class="btn btn-sm btn-primary" onclick="openBudgetModal()">+ Лимит</button>
          </div>
        </div>
        ${budgetRows.length ? `
          <div style="display:flex;gap:14px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);margin-bottom:14px;font-size:13px;">
            <span>Общий лимит: <b>${fmtMoney(totalBudgetLimit, base)}</b></span>
            <span>Потрачено: <b>${fmtMoney(totalBudgetSpent, base)}</b></span>
            <span>${totalBudgetDiff >= 0 ? "Профицит" : "Дефицит"}: <b class="${totalBudgetDiff >= 0 ? "text-green" : "text-red"}">${totalBudgetDiff >= 0 ? "+" : "−"}${fmtMoney(Math.abs(totalBudgetDiff), base)}</b></span>
          </div>
          <div class="stack" style="gap:12px;">
            ${budgetRows.map(b => {
              const barColor = b.pct > 100 ? "var(--red)" : b.pct >= 80 ? "var(--amber)" : "var(--green)";
              return `
                <div style="padding-bottom:10px;border-bottom:1px solid var(--border);">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <strong class="clickable-cat" data-cat="${esc(b.category)}" data-month="${analyticsMonth}" onclick="openHistoryForCategory(this.dataset.cat, this.dataset.month)" title="Показать операции этой категории">${esc(b.category)}</strong>
                      <span class="badge ${b.diff >= 0 ? "badge-green" : "badge-red"}">
                        ${b.diff >= 0 ? `Профицит +${fmtMoney(b.diff, base)}` : `Дефицит −${fmtMoney(Math.abs(b.diff), base)}`}
                      </span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;">
                      <span style="font-size:12.5px;"><b>${fmtMoney(b.spentBase, base)}</b> / ${fmtMoney(b.limitBase, base)} (${b.pct}%)</span>
                      <button class="btn btn-xs" onclick="openBudgetModal('${b.id}')" aria-label="Редактировать лимит">✎</button>
                      <button class="btn btn-xs btn-danger" onclick="deleteBudget('${b.id}')" aria-label="Удалить лимит">✕</button>
                    </div>
                  </div>
                  <div class="progress-bar">
                    <div class="progress-fill" style="width:${Math.min(100, b.pct)}%;background:${barColor};"></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        ` : `<div class="empty-state" style="padding:14px;">Лимиты не заданы. Нажми «+ Лимит», чтобы контролировать бюджет по категориям.</div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🍩 Структура расходов за месяц</h2>
          <input type="month" value="${analyticsMonth}" style="width:auto;" onchange="setAnalyticsMonth(this.value)" />
        </div>
        ${catEntries.length ? `
          <div class="donut-layout">
            <div style="display:flex;justify-content:center;">
              <svg width="190" height="190" viewBox="0 0 190 190">
                <circle cx="95" cy="95" r="${R}" fill="none" stroke="var(--bg-hover)" stroke-width="24" />
                ${donutSegs}
                <text x="95" y="90" text-anchor="middle" fill="var(--text-muted)" font-size="11">Расходы</text>
                <text x="95" y="109" text-anchor="middle" fill="var(--text)" font-size="${donutFontSize}" font-weight="700">${totalDonutStr}</text>
              </svg>
            </div>
            <div class="stack" style="gap:10px;">
              ${catEntries.map(([cat, val], i) => {
                const pct = totalMonthExp > 0 ? Math.round((val / totalMonthExp) * 100) : 0;
                const color = CAT_COLORS[i % CAT_COLORS.length];
                return `
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px;">
                      <span class="clickable-cat" data-cat="${esc(cat)}" data-month="${analyticsMonth}" onclick="openHistoryForCategory(this.dataset.cat, this.dataset.month)" title="Показать операции этой категории"><span style="color:${color};">●</span> <b>${esc(cat)}</b></span>
                      <span><b>${fmtMoney(val, base)}</b> <span class="text-muted">(${pct}%)</span></span>
                    </div>
                    <div class="progress-bar">
                      <div class="progress-fill" style="width:${pct}%;background:${color};"></div>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        ` : `<div class="empty-state">За ${analyticsMonth} расходов не записано</div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Доходы / Расходы / Накопления за 6 месяцев (${base})</h2>
          <div style="display:flex;gap:12px;font-size:12px;">
            <span style="color:var(--green);">■ Доходы</span>
            <span style="color:var(--red);">■ Расходы</span>
            <span style="color:var(--accent);">■ Накопления</span>
          </div>
        </div>
        <div class="chart-wrap chart-wrap-wide">
          <svg class="svg-chart" viewBox="0 0 ${W} ${H}">${yTicks}${bars}</svg>
        </div>
        <div style="margin-top:14px;overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="border-bottom:1px solid var(--border);color:var(--text-muted);text-align:left;">
                <th style="padding:8px 6px;">Месяц</th>
                <th style="padding:8px 6px;">Доходы</th>
                <th style="padding:8px 6px;">Расходы</th>
                <th style="padding:8px 6px;">Накопления</th>
              </tr>
            </thead>
            <tbody>
              ${months.map(m => `
                <tr style="border-bottom:1px solid var(--border);">
                  <td style="padding:8px 6px;font-weight:600;">${m.label}</td>
                  <td style="padding:8px 6px;" class="text-green">${fmtMoney(m.inc, base)}</td>
                  <td style="padding:8px 6px;" class="text-red">${fmtMoney(m.exp, base)}</td>
                  <td style="padding:8px 6px;color:var(--accent);font-weight:600;">${fmtMoney(m.sav, base)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

export function renderFinance() {
  const state = store.state;
  const financeTab = store.financeTab;
  const { base, assets, debts, netWorth } = getTotalsInBase();

  let tabBody = "";
  if (financeTab === "overview") {
    const fm = getFreeMoneyStats();
    const defAccId = getDefaultAccountId();
    tabBody = `
      <div class="grid-3" style="margin-bottom:16px;">
        <div class="card">
          <div class="kpi-label">💸 Свободно на день (авто)</div>
          <div class="kpi-value ${fm.freePerDay < 0 ? "text-red" : "text-green"}">${fmtMoney(fm.freePerDay, base)}</div>
          <div class="kpi-sub">До конца месяца: ${fm.daysLeft} дн.</div>
        </div>
        <div class="card">
          <div class="kpi-label">Свободные деньги (месяц)</div>
          <div class="kpi-value ${fm.freeTotal < 0 ? "text-red" : ""}">${fmtMoney(fm.freeTotal, base)}</div>
          <div class="kpi-sub">На картах и счетах (без вкладов): ${fmtMoney(fm.liquidAssets, base)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Обязательные платежи (остаток)</div>
          <div class="kpi-value">${fmtMoney(fm.remainingMandatory, base)}</div>
          <div class="kpi-sub">Регулярные + долги до конца месяца</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <div class="card-header" style="margin-bottom:8px;">
          <h2 class="card-title">⚡ Быстрые траты (в 1 клик с основного счёта)</h2>
          <button class="btn btn-xs btn-primary" onclick="openQuickExpenseModal()">+ Шаблон траты</button>
        </div>
        ${(state.quickExpenses || []).length ? `
          <div class="quick-exp-bar">
            ${state.quickExpenses.map(qe => {
              const boundAcc = qe.accountId ? state.accounts.find(a => a.id === qe.accountId) : null;
              const chipTitle = `Нажми, чтобы сразу списать ${fmtMoney(qe.amount, qe.currency)}${boundAcc ? ` со счёта «${boundAcc.name}»` : " с основного счёта"}`;
              return `
              <div class="quick-exp-chip" onclick="runQuickExpense('${qe.id}')" title="${esc(chipTitle)}">
                <span>${esc(qe.emoji || "⚡")} ${esc(qe.name)}</span>
                <b class="text-red">−${fmtMoney(qe.amount, qe.currency)}</b>
                <button type="button" class="quick-exp-edit" onclick="event.stopPropagation();openQuickExpenseModal('${qe.id}')" title="Редактировать шаблон" aria-label="Редактировать шаблон">✎</button>
                <button type="button" class="quick-exp-del" onclick="event.stopPropagation();deleteQuickExpense('${qe.id}')" title="Удалить шаблон" aria-label="Удалить шаблон">✕</button>
              </div>
            `;
            }).join("")}
          </div>
        ` : `<div class="text-muted" style="font-size:12.5px;">Добавь частые траты (например, Кофе 250 ₽, Проезд) — они будут списываться в один клик.</div>`}
      </div>

      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Счета и вклады</h2>
            <div style="display:flex;gap:6px;align-items:center;">
              ${state.accounts.some(a => a.archived) ? `<button class="btn btn-xs" onclick="toggleArchivedAccounts()">📦 Архив (${state.accounts.filter(a => a.archived).length})</button>` : ""}
              <button class="btn btn-sm btn-primary" onclick="openAccountModal()">+ Счёт / Вклад</button>
            </div>
          </div>
          ${getActiveAccounts().length ? getOrderedAccounts().map(a => {
            const isDep = a.type === "deposit";
            const isDef = a.id === defAccId;
            const monthlyInc = isDep ? getDepositMonthlyIncome(a) : 0;
            const depInfo = isDep
              ? `${a.endDate ? ` • до ${a.endDate}` : ""}${a.rate ? ` (${a.rate}%)` : ""}${monthlyInc > 0 ? ` • ≈ +${fmtMoney(monthlyInc, a.currency)}/мес` : ""}`
              : "";
            return `
              <div class="list-item account-row">
                <div class="account-row-info">
                  <div style="font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span>${isDep ? "🏦" : "💳"} ${esc(a.name)}</span>
                    ${isDef ? `<span class="badge badge-accent">Основной</span>` : ""}
                  </div>
                  <div class="text-muted" style="font-size:12px;">${isDep ? "Вклад" : "Счёт"}${depInfo}</div>
                </div>
                <div class="account-row-right">
                  <div>
                    <div class="account-balance money-nowrap" style="font-weight:700;">${fmtMoney(a.balance, a.currency)}</div>
                    ${a.currency !== base ? `<div class="text-muted money-nowrap" style="font-size:11.5px;">≈ ${fmtMoney(convertAmount(a.balance, a.currency, base), base)}</div>` : ""}
                  </div>
                  <div class="account-actions">
                    <button class="btn btn-xs" onclick="setDefaultAccount('${a.id}')" title="${isDef ? "Основной счёт" : "Сделать основным"}" aria-label="Сделать основным счётом" style="${isDef ? "color:var(--amber);border-color:var(--amber);" : ""}">${isDef ? "★" : "☆"}</button>
                    <button class="btn btn-xs" onclick="toggleArchiveAccount('${a.id}')" title="В архив (история сохранится)" aria-label="Архивировать счёт">📦</button>
                    <button class="btn btn-xs" onclick="openAccountModal('${a.id}')" aria-label="Редактировать счёт">✎</button>
                    <button class="btn btn-xs btn-danger" onclick="deleteAccount('${a.id}')" aria-label="Удалить счёт">✕</button>
                  </div>
                </div>
              </div>
            `;
          }).join("") : `<div class="empty-state">${state.accounts.length ? "Все счета в архиве — верните нужный из архива или создайте новый" : "Добавьте первый счёт или вклад"}</div>`}
          ${store.showArchivedAccounts && state.accounts.some(a => a.archived) ? `
            <div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--border);">
              <div class="kpi-label" style="margin-bottom:8px;">📦 Архивные счета и закрытые вклады (не участвуют в балансе)</div>
              ${state.accounts.filter(a => a.archived).map(a => `
                <div class="list-item" style="opacity:0.65;">
                  <div>
                    <div style="font-weight:600;">${a.type === "deposit" ? "🏦" : "💳"} ${esc(a.name)}</div>
                    <div class="text-muted" style="font-size:12px;">Архив • ${fmtMoney(a.balance, a.currency)}</div>
                  </div>
                  <div style="display:flex;gap:5px;">
                    <button class="btn btn-xs" onclick="toggleArchiveAccount('${a.id}')" title="Вернуть из архива">↩ Вернуть</button>
                    <button class="btn btn-xs btn-danger" onclick="deleteAccount('${a.id}')" title="Удалить навсегда" aria-label="Удалить счёт навсегда">✕</button>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : ""}
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Последние операции</h2>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-sm" onclick="setFinanceTab('history')">Вся история (${state.transactions.length})</button>
              <button class="btn btn-sm btn-primary" onclick="openTxModal()">+ Операция</button>
            </div>
          </div>
          ${state.transactions.length ? getOrderedTransactions().slice(0, 10).map(renderTxItem).join("") : `<div class="empty-state">Операций пока нет</div>`}
        </div>
      </div>
    `;
  } else if (financeTab === "history") {
    tabBody = renderFinanceHistory();
  } else if (financeTab === "analytics") {
    tabBody = renderFinanceAnalytics();
  } else if (financeTab === "goals") {
    tabBody = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🎯 Цели накопления</h2>
          <button class="btn btn-sm btn-primary" onclick="openGoalModal()">+ Цель</button>
        </div>
        ${state.goals.length ? state.goals.map(g => {
          const pct = Math.min(100, Math.round((g.saved / Math.max(1, g.target)) * 100));
          const need = getGoalMonthlyNeed(g);
          let hintCls = "";
          let hintText = "";
          if (need.status === "done") {
            hintCls = "done";
            hintText = "🎉 Цель достигнута!";
          } else if (need.status === "overdue") {
            hintCls = "overdue";
            hintText = `⚠️ Срок истёк (${Math.abs(need.daysLeft)} дн. назад) • осталось ${fmtMoney(need.remaining, g.currency)}`;
          } else if (need.status === "today") {
            hintCls = "today";
            hintText = `⏰ Срок сегодня • осталось ${fmtMoney(need.remaining, g.currency)}`;
          } else if (need.status === "days") {
            hintText = `Осталось ${need.daysLeft} дн. • нужно ≈ ${fmtMoney(need.perDay, g.currency)}/день`;
          } else if (need.status === "months") {
            hintText = `Осталось ~${need.monthsRounded} мес. • нужно ≈ ${fmtMoney(need.perMonth, g.currency)}/мес`;
          } else {
            hintText = `Осталось накопить: ${fmtMoney(need.remaining, g.currency)}`;
          }
          return `
            <div class="list-item" style="flex-direction:column;align-items:stretch;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <div>
                  <strong>${esc(g.name)}</strong>
                  ${g.deadline ? `<span class="text-muted" style="font-size:12px;"> • до ${g.deadline}</span>` : ""}
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  <span class="badge badge-accent">${pct}%</span>
                  <button class="btn btn-xs btn-green" onclick="openTopUpGoalModal('${g.id}')">+ Пополнить</button>
                  <button class="btn btn-xs" onclick="openGoalModal('${g.id}')" title="Редактировать" aria-label="Редактировать цель">✎</button>
                  <button class="btn btn-xs btn-danger" onclick="deleteGoal('${g.id}')" aria-label="Удалить цель">✕</button>
                </div>
              </div>
              <div class="progress-bar" style="margin:6px 0;">
                <div class="progress-fill" style="width:${pct}%;background:var(--green);"></div>
              </div>
              <div class="text-muted" style="font-size:12px;">Накоплено ${fmtMoney(g.saved, g.currency)} из ${fmtMoney(g.target, g.currency)}</div>
              <div class="goal-hint ${hintCls}">${hintText}</div>
            </div>
          `;
        }).join("") : `<div class="empty-state">Целей пока нет</div>`}
      </div>
    `;
  } else if (financeTab === "recurring") {
    const todayDay = new Date().getDate();
    const dueList = state.recurring.filter(r => !isRecurringPaidThisMonth(r) && Number(r.dayOfMonth) <= todayDay && state.accounts.some(a => a.id === r.accountId));
    const totalRecExp = state.recurring.filter(r => r.type !== "income").reduce((s, r) => s + convertAmount(r.amount, r.currency, base), 0);
    const totalRecInc = state.recurring.filter(r => r.type === "income").reduce((s, r) => s + convertAmount(r.amount, r.currency, base), 0);
    const unpaidCount = state.recurring.filter(r => !isRecurringPaidThisMonth(r)).length;
    tabBody = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🔁 Регулярные платежи</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${dueList.length > 0 ? `<button class="btn btn-sm btn-green" onclick="runDueRecurring()">⚡ Провести на сегодня (${dueList.length})</button>` : ""}
            <button class="btn btn-sm btn-primary" onclick="openRecurringModal()">+ Добавить</button>
          </div>
        </div>
        ${state.recurring.length ? `
          <div style="display:flex;gap:12px;flex-wrap:wrap;padding:9px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);margin-bottom:12px;font-size:12.5px;">
            <span>В месяц: <b class="text-red">−${fmtMoney(totalRecExp, base)}</b>${totalRecInc > 0 ? ` / <b class="text-green">+${fmtMoney(totalRecInc, base)}</b>` : ""}</span>
            <span>Осталось в этом мес.: <b>${unpaidCount}</b></span>
          </div>
        ` : ""}
        ${state.recurring.length ? state.recurring.map(r => {
          const acc = state.accounts.find(a => a.id === r.accountId);
          const daysLeft = daysUntilDayOfMonth(Number(r.dayOfMonth));
          const isPaid = isRecurringPaidThisMonth(r);
          const isOverdueThisMonth = !isPaid && Number(r.dayOfMonth) < todayDay;
          const dateMeta = isPaid
            ? `${r.dayOfMonth}-го числа`
            : isOverdueThisMonth
              ? `был ${r.dayOfMonth}-го числа`
              : `${r.dayOfMonth}-го числа (через ${daysLeft} дн.)`;
          return `
            <div class="list-item" style="${isPaid ? "background:var(--green-soft);margin:0 -10px;padding:11px 10px;border-radius:10px;border-bottom-color:transparent;" : ""}">
              <div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${esc(r.name)}</strong>
                  ${isPaid ? `<span class="badge badge-green">✓ Проведён в этом месяце</span>` : isOverdueThisMonth ? `<span class="badge badge-red">Просрочен в этом мес.</span>` : ""}
                </div>
                <div class="text-muted" style="font-size:12px;">${dateMeta} • ${esc(r.category)} • ${acc ? esc(acc.name) + (acc.archived ? " (архив)" : "") : "—"}</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
                <span class="${r.type === "income" ? "text-green" : "text-red"} money-nowrap" style="font-weight:700;">
                  ${r.type === "income" ? "+" : "−"}${fmtMoney(r.amount, r.currency)}
                </span>
                ${isPaid
                  ? `<button class="btn btn-xs btn-green" disabled style="opacity:1;cursor:default;">✓ Проведён</button>`
                  : `<button class="btn btn-xs btn-primary" onclick="runRecurring('${r.id}')">Провести</button>`}
                <button class="btn btn-xs" onclick="openRecurringModal('${r.id}')" title="Редактировать" aria-label="Редактировать платёж">✎</button>
                <button class="btn btn-xs btn-danger" onclick="deleteRecurring('${r.id}')" aria-label="Удалить платёж">✕</button>
              </div>
            </div>
          `;
        }).join("") : `<div class="empty-state">Регулярных платежей нет</div>`}
      </div>
    `;
  } else if (financeTab === "debts") {
    const debtList = state.debts || [];
    const totalRemBase = debtList.reduce((s, d) => s + convertAmount(Math.max(0, (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)), d.currency, base), 0);
    const totalMonthlyBase = debtList
      .filter(d => d.type === "installment" && ((Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)) > 0)
      .reduce((s, d) => s + convertAmount(Number(d.monthlyPayment) || 0, d.currency, base), 0);

    tabBody = `
      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <div class="kpi-label">Общий остаток долгов</div>
          <div class="kpi-value ${totalRemBase > 0 ? "text-red" : "text-green"}">${fmtMoney(totalRemBase, base)}</div>
          <div class="kpi-sub">Активных обязательств: ${debtList.filter(d => (Number(d.totalAmount) - Number(d.paidAmount || 0)) > 0).length}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Ежемесячная нагрузка</div>
          <div class="kpi-value">${fmtMoney(totalMonthlyBase, base)}</div>
          <div class="kpi-sub">Сумма всех ежемесячных платежей</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">🧾 Долги, кредиты и рассрочки</h2>
          <button class="btn btn-sm btn-primary" onclick="openDebtModal()">+ Добавить долг</button>
        </div>
        ${debtList.length ? debtList.map(d => {
          const totalAmt = Number(d.totalAmount) || 0;
          const paidAmt = Number(d.paidAmount) || 0;
          const remAmt = Math.max(0, totalAmt - paidAmt);
          const pct = totalAmt > 0 ? Math.min(100, Math.round((paidAmt / totalAmt) * 100)) : 0;
          const isClosed = remAmt <= 0;
          const isInst = d.type === "installment";
          const est = !isClosed && isInst ? getDebtPayoffEstimate(d) : null;
          return `
            <div class="list-item" style="flex-direction:column;align-items:stretch;${isClosed ? "opacity:0.6;" : ""}">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong>${esc(d.creditor)}</strong>
                    <span class="badge ${isClosed ? "badge-green" : isInst ? "badge-amber" : "badge-red"}">
                      ${isClosed ? "Погашен" : isInst ? `Ежемесячно: ${fmtMoney(d.monthlyPayment, d.currency)}` : "Разовая сумма"}
                    </span>
                  </div>
                  <div class="text-muted" style="font-size:12px;margin-top:3px;">
                    ${isInst && d.paymentDay ? `Платёж ${d.paymentDay}-го числа` : ""}${est ? ` • ~${est.paymentsLeft} плат. (до ${est.payoffMonth})` : ""}${d.dueDate ? `${(isInst && d.paymentDay) || est ? " • " : ""}Срок до ${d.dueDate}` : ""}${d.note ? ` • ${esc(d.note)}` : ""}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  ${!isClosed ? `<button class="btn btn-xs btn-green" onclick="openPayDebtModal('${d.id}')">Внести платёж</button>` : ""}
                  <button class="btn btn-xs" onclick="openDebtModal('${d.id}')" aria-label="Редактировать долг">✎</button>
                  <button class="btn btn-xs btn-danger" onclick="deleteDebt('${d.id}')" aria-label="Удалить долг">✕</button>
                </div>
              </div>
              <div class="progress-bar" style="margin:8px 0 5px;">
                <div class="progress-fill" style="width:${pct}%;background:${isClosed ? "var(--green)" : "var(--amber)"};"></div>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted);flex-wrap:wrap;gap:6px;">
                <span>Выплачено: <b>${fmtMoney(paidAmt, d.currency)}</b> из ${fmtMoney(totalAmt, d.currency)} (${pct}%)</span>
                <span>Осталось: <b class="${isClosed ? "text-green" : "text-red"}">${fmtMoney(remAmt, d.currency)}</b></span>
              </div>
            </div>
          `;
        }).join("") : `<div class="empty-state">Долгов нет — отличный результат!</div>`}
      </div>
    `;
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Финансы</h1>
        <div class="page-sub">
          Чистый капитал: <b class="${netWorth < 0 ? "text-red" : ""}">${fmtMoney(netWorth, base)}</b>
          <span class="text-muted"> (Активы: ${fmtMoney(assets, base)}${debts > 0 ? ` • Долги: −${fmtMoney(debts, base)}` : ""})</span>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <select style="width:auto;" onchange="changeBaseCurrency(this.value)">
          ${Object.keys(CURRENCIES).map(c => `<option value="${c}" ${c === base ? "selected" : ""}>База: ${c} (${CURRENCIES[c].symbol})</option>`).join("")}
        </select>
        <button class="btn" id="btn-live-rates" onclick="fetchLiveRates()" title="Обновить курсы из интернета">🔄 Обновить курсы</button>
        <button class="btn" onclick="openRatesModal()">💱 Курсы</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${financeTab === "overview" ? "active" : ""}" onclick="setFinanceTab('overview')">Счета и операции</button>
      <button class="tab-btn ${financeTab === "history" ? "active" : ""}" onclick="setFinanceTab('history')">Полная история (${state.transactions.length})</button>
      <button class="tab-btn ${financeTab === "analytics" ? "active" : ""}" onclick="setFinanceTab('analytics')">Аналитика</button>
      <button class="tab-btn ${financeTab === "goals" ? "active" : ""}" onclick="setFinanceTab('goals')">Цели (${state.goals.length})</button>
      <button class="tab-btn ${financeTab === "recurring" ? "active" : ""}" onclick="setFinanceTab('recurring')">Регулярные (${state.recurring.length})</button>
      <button class="tab-btn ${financeTab === "debts" ? "active" : ""}" onclick="setFinanceTab('debts')">Долги (${(state.debts || []).length})</button>
    </div>
    ${tabBody}
  `;
}
