// =========================================================================
// КОНСТАНТЫ ПРИЛОЖЕНИЯ
// =========================================================================
export const STORAGE_KEY = "lifeos_data_v1";
export const SYNC_CODE_KEY = "lifeos_sync_code";
export const AUTH_MODE_KEY = "lifeos_auth_enabled";
export const THEME_KEY = "lifeos_theme";
export const PRIVACY_KEY = "lifeos_privacy";
export const ALWAYS_PRIVACY_KEY = "lifeos_always_privacy";
export const ACCENT_KEY = "lifeos_accent";
export const LAST_BACKUP_KEY = "lifeos_last_backup_at";
export const LAST_SYNC_KEY = "lifeos_last_sync_at";
export const BACKUP_REMIND_SNOOZE_KEY = "lifeos_backup_snooze_until";

export const ACCENT_PRESETS = {
  indigo:  { name: "Индиго",     dark: "#6366f1", light: "#4f46e5", softDark: "rgba(99, 102, 241, 0.16)",  softLight: "rgba(79, 70, 229, 0.12)" },
  crimson: { name: "Бордовый",   dark: "#e11d48", light: "#be123c", softDark: "rgba(225, 29, 72, 0.16)",   softLight: "rgba(190, 18, 60, 0.12)" },
  emerald: { name: "Изумрудный", dark: "#059669", light: "#047857", softDark: "rgba(5, 150, 105, 0.16)",   softLight: "rgba(4, 120, 87, 0.12)" },
  cyan:    { name: "Циан",       dark: "#0891b2", light: "#0e7490", softDark: "rgba(8, 145, 178, 0.16)",   softLight: "rgba(14, 116, 144, 0.12)" },
  amber:   { name: "Янтарный",   dark: "#d97706", light: "#b45309", softDark: "rgba(217, 119, 6, 0.16)",   softLight: "rgba(180, 83, 9, 0.12)" },
  violet:  { name: "Фиолетовый", dark: "#8b5cf6", light: "#6d28d9", softDark: "rgba(139, 92, 246, 0.16)",  softLight: "rgba(109, 40, 217, 0.12)" }
};

export const DEFAULT_CATEGORIES = ["Продукты", "Транспорт", "Кафе", "Связь", "Здоровье", "Развлечения", "Дом", "Одежда"];
export const DEFAULT_INCOME_CATEGORIES = ["Зарплата", "Подработка", "Кэшбэк", "Возврат", "Проценты", "Подарок", "Дивиденды"];

export const CURRENCIES = {
  RUB: { symbol: "₽", name: "Российский рубль" },
  KZT: { symbol: "₸", name: "Казахстанский тенге" },
  USD: { symbol: "$", name: "Доллар США" },
  EUR: { symbol: "€", name: "Евро" }
};

export const SLEEP_TAGS = ["Смена", "Кофе", "Поздно лёг", "Стресс", "Тренировка", "Просыпался", "Отличный сон"];

export const DAY_RATINGS = [
  { v: 1, emoji: "😫", label: "1" },
  { v: 2, emoji: "😕", label: "2" },
  { v: 3, emoji: "😐", label: "3" },
  { v: 4, emoji: "🙂", label: "4" },
  { v: 5, emoji: "🔥", label: "5" }
];

export const CAT_COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#06b6d4", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316", "#64748b"];

export const DATA_COLLECTIONS = [
  "accounts", "transactions", "goals", "recurring", "debts", "budgets",
  "quickExpenses", "tasks", "habits", "workouts", "workoutTemplates",
  "bodyMetrics", "sleepLogs"
];

export const WEAK_SYNC_CODES = new Set([
  "lifeos-2026", "lifeos", "test", "test1234", "admin", "admin123",
  "12345678", "123456789", "password", "qwerty12", "qwerty123"
]);
