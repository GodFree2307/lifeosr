// =========================================================================
// ГЛОБАЛЬНЫЙ ПОИСК (CTRL+K / 🔍) И БЫСТРЫЕ ДЕЙСТВИЯ
// =========================================================================
import { esc } from "../utils.js";
import { store } from "../state.js";
import { fmtMoney } from "../selectors.js";
import { openModal, closeModal } from "../ui.js";

let navHooks = {
  goPage: () => {},
  setFinanceTab: () => {},
  setHabitDate: () => {}
};

export function registerSearchNav(hooks = {}) {
  navHooks = { ...navHooks, ...hooks };
}

function renderQuickActionsHtml() {
  const actions = [
    { icon: "💳", label: "Новая операция", sub: "Расход, доход или перевод", kind: "action", id: "tx" },
    { icon: "🌙", label: "Записать сон", sub: "Время отбоя, подъёма и качество", kind: "action", id: "sleep" },
    { icon: "🏋️", label: "Новая тренировка", sub: "Записать или начать по шаблону", kind: "action", id: "workout" },
    { icon: "⚡", label: "Новая привычка", sub: "Галочка, счётчик или цикл", kind: "action", id: "habit" },
    { icon: "🌓", label: "Сменить тему", sub: "Тёмная / светлая", kind: "action", id: "theme" },
    { icon: "👁", label: "Режим приватности", sub: store.privacyMode ? "Показать суммы" : "Скрыть суммы", kind: "action", id: "privacy" }
  ];
  return `
    <div class="search-group-title">Быстрые действия</div>
    ${actions.map(a => `
      <button type="button" class="search-result-item" data-kind="${a.kind}" data-id="${a.id}" onclick="searchJump(this.dataset.kind, this.dataset.id)">
        <span class="search-result-icon">${a.icon}</span>
        <span class="search-result-body">
          <span class="search-result-title">${esc(a.label)}</span>
          <span class="search-result-sub">${esc(a.sub)}</span>
        </span>
      </button>
    `).join("")}
  `;
}

function buildSearchResultsHtml(rawQuery) {
  const q = (rawQuery || "").trim().toLowerCase();
  if (!q) return renderQuickActionsHtml();

  const state = store.state;
  const groups = [];
  let totalShown = 0;
  const MAX_TOTAL = 26;
  const MAX_PER_GROUP = 6;

  const pushGroup = (title, items) => {
    if (!items.length || totalShown >= MAX_TOTAL) return;
    const slice = items.slice(0, Math.min(MAX_PER_GROUP, MAX_TOTAL - totalShown));
    totalShown += slice.length;
    groups.push({ title, items: slice });
  };

  // 1. Transactions
  pushGroup("Операции", (state.transactions || [])
    .filter(tx => {
      const hay = `${tx.category || ""} ${tx.note || ""} ${tx.date || ""} ${tx.amount ?? ""}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .map(tx => ({
      icon: tx.type === "income" ? "➕" : tx.type === "transfer" ? "⇄" : "➖",
      title: tx.category || (tx.type === "transfer" ? "Перевод" : "Операция"),
      sub: `${tx.date} • ${fmtMoney(tx.amount, tx.currency)}${tx.note ? ` • ${tx.note}` : ""}`,
      kind: "tx",
      id: tx.id
    })));

  // 2. Accounts
  pushGroup("Счета и вклады", (state.accounts || [])
    .filter(a => `${a.name || ""} ${a.currency || ""}`.toLowerCase().includes(q))
    .map(a => ({
      icon: a.type === "deposit" ? "🏦" : "💳",
      title: a.name + (a.archived ? " (архив)" : ""),
      sub: fmtMoney(a.balance, a.currency),
      kind: "account",
      id: a.id
    })));

  // 3. Goals
  pushGroup("Цели накопления", (state.goals || [])
    .filter(g => (g.name || "").toLowerCase().includes(q))
    .map(g => ({
      icon: "🎯",
      title: g.name,
      sub: `${fmtMoney(g.saved, g.currency)} из ${fmtMoney(g.target, g.currency)}`,
      kind: "goal",
      id: g.id
    })));

  // 4. Recurring
  pushGroup("Регулярные платежи", (state.recurring || [])
    .filter(r => `${r.name || ""} ${r.category || ""}`.toLowerCase().includes(q))
    .map(r => ({
      icon: "🔁",
      title: r.name,
      sub: `${r.dayOfMonth}-го числа • ${fmtMoney(r.amount, r.currency)} • ${r.category || ""}`,
      kind: "recurring",
      id: r.id
    })));

  // 5. Debts
  pushGroup("Долги и рассрочки", (state.debts || [])
    .filter(d => `${d.creditor || ""} ${d.note || ""}`.toLowerCase().includes(q))
    .map(d => ({
      icon: "🧾",
      title: d.creditor,
      sub: `Выплачено ${fmtMoney(d.paidAmount || 0, d.currency)} из ${fmtMoney(d.totalAmount || 0, d.currency)}${d.note ? ` • ${d.note}` : ""}`,
      kind: "debt",
      id: d.id
    })));

  // 6. Habits
  pushGroup("Привычки", (state.habits || [])
    .filter(h => (h.name || "").toLowerCase().includes(q))
    .map(h => ({
      icon: h.emoji || "⚡",
      title: h.name,
      sub: h.type === "counter" ? `Цель: ${h.target} ${h.unit || ""}` : "Галочка",
      kind: "habit",
      id: h.id
    })));

  // 7. Daily check-ins
  pushGroup("Заметки дня", Object.entries(state.dailyCheckins || {})
    .filter(([date, c]) => c && (date.toLowerCase().includes(q) || (c.note || "").toLowerCase().includes(q)))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, c]) => ({
      icon: "📝",
      title: date + (c.rating ? ` • ⭐ ${c.rating}/5` : ""),
      sub: c.note || "Оценка дня",
      kind: "checkin",
      id: date
    })));

  // 8. Workouts
  pushGroup("Тренировки", (state.workouts || [])
    .filter(w => {
      const exText = (w.exercises || []).map(e => `${e.name || ""} ${e.load || ""}`).join(" ");
      return `${w.title || ""} ${w.note || ""} ${w.date || ""} ${exText}`.toLowerCase().includes(q);
    })
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .map(w => ({
      icon: "🏋️",
      title: w.title,
      sub: `${w.date} • ${(w.exercises || []).map(e => e.name).slice(0, 3).join(", ")}${w.note ? ` • ${w.note}` : ""}`,
      kind: "workout",
      id: w.id
    })));

  // 9. Sleep logs
  pushGroup("Записи сна", (state.sleepLogs || [])
    .filter(s => `${s.date || ""} ${(s.tags || []).join(" ")} ${s.note || ""}`.toLowerCase().includes(q))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .map(s => ({
      icon: "🌙",
      title: `${s.date} • ${s.bedtime} → ${s.waketime}`,
      sub: `${s.quality ? `⭐ ${s.quality}/5` : "Без оценки"}${(s.tags || []).length ? ` • ${s.tags.join(", ")}` : ""}${s.note ? ` • ${s.note}` : ""}`,
      kind: "sleep",
      id: s.id
    })));

  // 10. Tasks
  pushGroup("Задачи", (state.tasks || [])
    .filter(tk => (tk.text || "").toLowerCase().includes(q))
    .map(tk => ({
      icon: tk.done ? "✅" : tk.priority ? "⭐" : "☑️",
      title: tk.text,
      sub: tk.done ? "Выполнена" : tk.priority ? "Приоритетная задача" : "Активная задача",
      kind: "task",
      id: tk.id
    })));

  if (!groups.length) {
    return `<div class="empty-state" style="padding:20px 10px;">По запросу «${esc(rawQuery.trim())}» ничего не найдено</div>`;
  }

  return groups.map(g => `
    <div class="search-group-title">${esc(g.title)}</div>
    ${g.items.map(it => `
      <button type="button" class="search-result-item" data-kind="${esc(it.kind)}" data-id="${esc(it.id)}" onclick="searchJump(this.dataset.kind, this.dataset.id)">
        <span class="search-result-icon">${esc(it.icon)}</span>
        <span class="search-result-body">
          <span class="search-result-title">${esc(it.title)}</span>
          <span class="search-result-sub">${esc(it.sub)}</span>
        </span>
      </button>
    `).join("")}
  `).join("");
}

let activeSearchIdx = 0;

function syncActiveSearchItem() {
  const items = [...document.querySelectorAll("#search-results .search-result-item")];
  if (!items.length) {
    activeSearchIdx = 0;
    return;
  }
  activeSearchIdx = ((activeSearchIdx % items.length) + items.length) % items.length;
  items.forEach((el, i) => el.classList.toggle("active", i === activeSearchIdx));
  items[activeSearchIdx]?.scrollIntoView?.({ block: "nearest" });
}

export function onSearchKeyDown(e) {
  const items = [...document.querySelectorAll("#search-results .search-result-item")];
  if (!items.length) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    activeSearchIdx = (activeSearchIdx + 1) % items.length;
    syncActiveSearchItem();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    activeSearchIdx = (activeSearchIdx - 1 + items.length) % items.length;
    syncActiveSearchItem();
  } else if (e.key === "Enter") {
    const active = items[activeSearchIdx] || items[0];
    if (active) {
      e.preventDefault();
      searchJump(active.dataset.kind, active.dataset.id);
    }
  }
}

export function openSearchModal() {
  activeSearchIdx = 0;
  openModal(`
    <div class="modal-header" style="margin-bottom:10px;">
      <h3 class="modal-title">🔍 Глобальный поиск</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <div class="field" style="margin-bottom:10px;">
      <input id="global-search-input" type="search" placeholder="Поиск операций, привычек, тренировок, сна, задач..." oninput="onSearchInput(this.value)" onkeydown="onSearchKeyDown(event)" autocomplete="off" />
      <div class="text-muted" style="font-size:11px;margin-top:4px;">↑↓ выбор • Enter переход • Esc закрыть</div>
    </div>
    <div id="search-results" class="search-results">${renderQuickActionsHtml()}</div>
  `);
  requestAnimationFrame(() => {
    syncActiveSearchItem();
    const inp = document.getElementById("global-search-input");
    if (inp) inp.focus();
  });
}

export function onSearchInput(val) {
  const wrap = document.getElementById("search-results");
  if (!wrap) return;
  wrap.innerHTML = buildSearchResultsHtml(val);
  activeSearchIdx = 0;
  syncActiveSearchItem();
}

export function searchJump(kind, id) {
  closeModal();
  if (kind === "action") {
    if (id === "tx") window.openTxModal?.();
    else if (id === "sleep") window.openSleepModal?.();
    else if (id === "workout") window.openWorkoutModal?.();
    else if (id === "habit") window.openHabitModal?.();
    else if (id === "theme") window.toggleTheme?.();
    else if (id === "privacy") window.togglePrivacy?.();
    return;
  }
  if (kind === "tx") {
    window.openTxModal?.(id);
  } else if (kind === "account") {
    window.openAccountModal?.(id);
  } else if (kind === "goal") {
    navHooks.goPage("finance");
    navHooks.setFinanceTab("goals");
    window.openGoalModal?.(id);
  } else if (kind === "recurring") {
    navHooks.goPage("finance");
    navHooks.setFinanceTab("recurring");
    window.openRecurringModal?.(id);
  } else if (kind === "debt") {
    navHooks.goPage("finance");
    navHooks.setFinanceTab("debts");
    window.openDebtModal?.(id);
  } else if (kind === "habit") {
    window.openHabitModal?.(id);
  } else if (kind === "checkin") {
    navHooks.goPage("habits");
    navHooks.setHabitDate(id);
  } else if (kind === "workout") {
    window.openWorkoutModal?.(null, null, id);
  } else if (kind === "sleep") {
    window.openSleepModal?.(id);
  } else if (kind === "task") {
    navHooks.goPage("dashboard");
    window.openTaskEditModal?.(id);
  }
}
