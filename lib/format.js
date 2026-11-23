/**
 * Formatting primitives shared by the popup and the dashboard.
 *
 * Everything here is pure: no DOM, no browser APIs. The built-in CodexBar web
 * dashboard is the reference for wording and rounding, so the two surfaces read
 * the same.
 */

export function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function dateValue(value) {
  const milliseconds = Date.parse(value || "");
  return Number.isFinite(milliseconds) ? milliseconds : null;
}

export function compactDuration(seconds) {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const minuteRemainder = minutes % 60;
  if (hours < 24) return minuteRemainder ? `${hours}h ${minuteRemainder}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const hourRemainder = hours % 24;
  return hourRemainder ? `${days}d ${hourRemainder}h` : `${days}d`;
}

export function relativeTime(value, now = Date.now()) {
  const time = dateValue(value);
  if (time === null) return "";
  const seconds = (time - now) / 1000;
  const duration = compactDuration(Math.abs(seconds));
  return seconds >= 0 ? `in ${duration}` : `${duration} ago`;
}

export function resetTime(value, now = Date.now()) {
  const relative = relativeTime(value, now);
  if (!relative) return "";
  return relative.startsWith("in ") ? `resets ${relative}` : `reset ${relative}`;
}

export function absoluteTime(value, locale) {
  const time = dateValue(value);
  if (time === null) return "";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(time));
}

export function percent(value) {
  const rounded = Math.round(finiteNumber(value) * 10) / 10;
  return `${rounded}%`;
}

export function amount(value, locale) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(finiteNumber(value));
}

export function dollars(value, locale) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(finiteNumber(value));
}

export function tokenCount(value, locale) {
  const number = finiteNumber(value);
  if (Math.abs(number) >= 1_000_000_000) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(number / 1_000_000_000)}B`;
  }
  if (Math.abs(number) >= 1_000_000) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(number / 1_000_000)}M`;
  }
  if (Math.abs(number) >= 1_000) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(number / 1_000)}K`;
  }
  return new Intl.NumberFormat(locale).format(number);
}

export function accentColor(value) {
  return /^#[0-9a-f]{6}$/i.test(value || "") ? value : "#49A3B0";
}

export function knownLevel(value) {
  return ["ok", "warning", "critical", "unknown"].includes(value) ? value : "unknown";
}

export function levelForUsed(used) {
  if (!Number.isFinite(used)) return null;
  if (used >= 95) return "critical";
  if (used >= 80) return "warning";
  return "ok";
}
