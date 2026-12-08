/** Business timezone — must match backend APP_TIMEZONE. */
export const APP_TIMEZONE = "Asia/Manila";

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const OFFSET_OR_Z_REGEX = /(Z|[+-]\d{2}:?\d{2})$/i;

export function parseBusinessDate(value) {
  if (value instanceof Date) return value;
  if (!value) return null;
  if (typeof value === "number") return new Date(value);
  if (typeof value !== "string") return new Date(value);

  const normalized = value.trim();
  if (!normalized) return null;

  if (DATE_ONLY_REGEX.test(normalized)) return normalized;

  if (!OFFSET_OR_Z_REGEX.test(normalized)) {
    const utcValue = normalized.includes("T")
      ? normalized
      : normalized.replace(" ", "T") + "Z";
    const parsed = new Date(utcValue);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatManila(value, locale = "en-PH", options = {}) {
  const parsed = parseBusinessDate(value);
  if (!parsed) return "";

  if (typeof parsed === "string") {
    const [year, month, day] = parsed.split("-").map(Number);
    const calendarDate = new Date(Date.UTC(year, month - 1, day, 12));
    return new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      ...options,
    }).format(calendarDate);
  }

  return new Intl.DateTimeFormat(locale, {
    timeZone: APP_TIMEZONE,
    ...options,
  }).format(parsed);
}

/** Format a Date or business timestamp string as YYYY-MM-DD in Asia/Manila. */
export function formatDateISO(date) {
  if (typeof date === "string" && DATE_ONLY_REGEX.test(date.trim())) return date.trim();
  const value = parseBusinessDate(date);
  if (!value) return "";
  if (typeof value === "string") return value;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

export function formatDateLocale(date, locale = "en-PH", options = {}) {
  return formatManila(date, locale, options);
}

export function formatDateTimeLocale(date, locale = "en-PH", options = {}) {
  if (typeof date === "string" && DATE_ONLY_REGEX.test(date.trim())) {
    return formatDateLocale(date, locale, options);
  }
  return formatManila(date, locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    ...options,
  });
}

/** Today's date as YYYY-MM-DD in Asia/Manila. */
export function todayInManila() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const todayISO = todayInManila;

export function manilaDaysAgo(dateValue, referenceValue = new Date()) {
  const dateISO = formatDateISO(dateValue);
  const referenceISO = formatDateISO(referenceValue);
  if (!dateISO || !referenceISO) return null;
  const [fromYear, fromMonth, fromDay] = dateISO.split("-").map(Number);
  const [toYear, toMonth, toDay] = referenceISO.split("-").map(Number);
  const fromOrdinal = Date.UTC(fromYear, fromMonth - 1, fromDay);
  const toOrdinal = Date.UTC(toYear, toMonth - 1, toDay);
  return Math.max(0, Math.floor((toOrdinal - fromOrdinal) / 86400000));
}

export function getManilaYear(now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
  }).format(now));
}

export function millisecondsUntilManilaMidnight(now = new Date()) {
  const today = todayInManila();
  const [year, month, day] = today.split("-").map(Number);
  const nextMidnightUtc = Date.UTC(year, month - 1, day + 1, -8);
  return nextMidnightUtc - now.getTime();
}
