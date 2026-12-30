// =========================================================================
// UI-ПОМОЩНИКИ: МОДАЛКИ, CONFIRM, TOAST+UNDO, ТЕМА, ПРИВАТНОСТЬ, FAB, ТУЛТИПЫ
// =========================================================================
import { THEME_KEY, PRIVACY_KEY, ACCENT_KEY, ACCENT_PRESETS } from "./constants.js";
import { esc } from "./utils.js";
import { store } from "./state.js";

let onCloseModalHook = () => {};
let onRenderUiHook = () => {};
let pendingConfirmFn = null;
let modalDirty = false;
let modalDirtyPromptVisible = false;

export function registerOnCloseModal(fn) {
  if (typeof fn === "function") onCloseModalHook = fn;
}

export function registerUiRender(fn) {
  if (typeof fn === "function") onRenderUiHook = fn;
}

export function openModal(html) {
  const content = document.getElementById("modal-content");
  const bd = document.getElementById("modal-backdrop");
  if (!content || !bd) return;
  modalDirty = false;
  modalDirtyPromptVisible = false;
  content.innerHTML = html;
  bd.classList.add("open");

  const form = content.querySelector("form");
  if (form) {
    const markDirty = (e) => {
      if (e.target && e.target.id === "global-search-input") return;
      modalDirty = true;
    };
    form.addEventListener("input", markDirty);
    form.addEventListener("change", markDirty);
  }

  if (!content.querySelector(".wheel-picker") && !content.querySelector("#global-search-input")) {
    requestAnimationFrame(() => {
      const firstInput = content.querySelector('input:not([type="hidden"]):not([type="date"]):not([type="checkbox"]):not([type="file"]):not([disabled])');
      if (firstInput && firstInput.offsetParent !== null) firstInput.focus();
    });
  }
}

export function dismissModalDirtyPrompt() {
  const bar = document.querySelector("#modal-content .modal-dirty-bar");
  if (bar) bar.remove();
  modalDirtyPromptVisible = false;
}

export function requestCloseModal(interactive = false) {
  if (!interactive || !modalDirty || modalDirtyPromptVisible) {
    closeModal();
    return;
  }
  const content = document.getElementById("modal-content");
  if (!content) {
    closeModal();
    return;
  }
  modalDirtyPromptVisible = true;
  const bar = document.createElement("div");
  bar.className = "modal-dirty-bar";
  bar.innerHTML = `
    <span>⚠️ Есть несохранённые изменения</span>
    <div style="display:flex;gap:6px;flex-shrink:0;">
      <button type="button" class="btn btn-xs" onclick="dismissModalDirtyPrompt()">Остаться</button>
      <button type="button" class="btn btn-xs btn-danger-solid" onclick="closeModal()">Закрыть</button>
    </div>
  `;
  content.insertBefore(bar, content.firstChild);
  content.scrollTop = 0;
}

export function closeModal() {
  pendingConfirmFn = null;
  modalDirty = false;
  modalDirtyPromptVisible = false;
  onCloseModalHook();
  const bd = document.getElementById("modal-backdrop");
  if (bd) bd.classList.remove("open");
}

export function openConfirmModal({
  title = "Подтверждение",
  message = "",
  confirmText = "Подтвердить",
  cancelText = "Отмена",
  danger = false,
  onConfirm = null
} = {}) {
  pendingConfirmFn = typeof onConfirm === "function" ? onConfirm : null;
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${esc(title)}</h3>
      <button class="modal-close" onclick="closeModal()" aria-label="Закрыть">×</button>
    </div>
    <p style="margin:0 0 18px;color:var(--text-muted);font-size:13.5px;line-height:1.5;">${esc(message)}</p>
    <div class="confirm-actions">
      <button type="button" class="btn" onclick="closeModal()">${esc(cancelText)}</button>
      <button type="button" class="btn ${danger ? "btn-danger-solid" : "btn-primary"}" onclick="executePendingConfirm()">${esc(confirmText)}</button>
    </div>
  `);
}

export function executePendingConfirm() {
  const fn = pendingConfirmFn;
  pendingConfirmFn = null;
  closeModal();
  if (typeof fn === "function") fn();
}

export function showToast(message, { type = "info", undo = null, duration = 5000 } = {}) {
  const stack = document.getElementById("toast-stack");
  if (!stack) return;

  // Keep at most 3 visible toasts
  while (stack.children.length >= 3) {
    stack.firstElementChild.remove();
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;

  const textSpan = document.createElement("span");
  textSpan.className = "toast-msg";
  textSpan.textContent = String(message ?? "");
  toast.appendChild(textSpan);

  let dismissed = false;
  let timerId = null;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    if (timerId) clearTimeout(timerId);
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 220);
  };

  const actions = document.createElement("div");
  actions.className = "toast-actions";

  if (typeof undo === "function") {
    let used = false;
    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.className = "btn btn-xs toast-undo-btn";
    undoBtn.textContent = "↩ Отменить";
    undoBtn.addEventListener("click", () => {
      if (used) return;
      used = true;
      dismiss();
      undo();
      showToast("↩ Действие отменено", { type: "info", duration: 2800 });
    });
    actions.appendChild(undoBtn);
  }

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close";
  closeBtn.setAttribute("aria-label", "Закрыть уведомление");
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", dismiss);
  actions.appendChild(closeBtn);

  toast.appendChild(actions);
  stack.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("show"));
  timerId = setTimeout(dismiss, duration);
}

export function toggleFab(force = null) {
  const menu = document.getElementById("fab-menu");
  const btn = document.getElementById("fab-main");
  const bd = document.getElementById("fab-backdrop");
  if (!menu || !btn || !bd) return;
  const next = force !== null ? force : !menu.classList.contains("open");
  menu.classList.toggle("open", next);
  btn.classList.toggle("open", next);
  bd.classList.toggle("open", next);
}

export function applyAccent(key) {
  const preset = ACCENT_PRESETS[key] || ACCENT_PRESETS.indigo;
  const isLight = document.documentElement.dataset.theme === "light";
  document.documentElement.style.setProperty("--accent", isLight ? preset.light : preset.dark);
  document.documentElement.style.setProperty("--accent-soft", isLight ? preset.softLight : preset.softDark);
}

export function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(THEME_KEY, next);
  const meta = document.getElementById("meta-theme-color");
  if (meta) meta.content = next === "dark" ? "#0f1117" : "#f3f5fa";
  applyAccent(localStorage.getItem(ACCENT_KEY) || "indigo");
}

export function updatePrivacyUI() {
  const icon = store.privacyMode ? "🙈" : "👁";
  const dBtn = document.getElementById("desktop-privacy-btn");
  const mBtn = document.getElementById("mobile-privacy-btn");
  if (dBtn) { dBtn.textContent = icon; dBtn.title = store.privacyMode ? "Показать суммы" : "Скрыть суммы"; }
  if (mBtn) { mBtn.textContent = icon; mBtn.title = store.privacyMode ? "Показать суммы" : "Скрыть суммы"; }
}

export function togglePrivacy() {
  store.privacyMode = !store.privacyMode;
  localStorage.setItem(PRIVACY_KEY, store.privacyMode ? "1" : "0");
  updatePrivacyUI();
  onRenderUiHook();
}

export function showSleepTip(ev, text) {
  const tip = document.getElementById("sleep-tooltip");
  if (!tip) return;
  tip.textContent = text;
  tip.style.display = "block";
  const tipW = tip.offsetWidth || 260;
  const left = Math.max(8, Math.min(window.innerWidth - tipW - 8, (ev.clientX || 0) + 12));
  const top = Math.max(8, (ev.clientY || 0) - 48);
  tip.style.left = left + "px";
  tip.style.top = top + "px";
}

export function hideSleepTip() {
  const tip = document.getElementById("sleep-tooltip");
  if (tip) tip.style.display = "none";
}
