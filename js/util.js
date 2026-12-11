export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Экранирование любого текста, попадающего в HTML. Весь пользовательский/серверный текст проходит через esc(). */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

export function plural(n, f) {
  const a = Math.abs(n) % 100, l = a % 10;
  return a > 10 && a < 20 ? f[2] : l > 1 && l < 5 ? f[1] : l === 1 ? f[0] : f[2];
}

export function money(minor, cur = "BYN") {
  try { return new Intl.NumberFormat("ru-RU", { style: "currency", currency: cur }).format(minor / 100); }
  catch { return `${(minor / 100).toFixed(2)} ${cur}`; }
}

export const normQ = (q) => String(q || "").toLowerCase().replace(/\s+/g, " ").trim();

export function debounce(fn, ms) {
  let t = 0;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.cancel = () => clearTimeout(t);
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

/** Безопасная обёртка над localStorage (в WebView он может быть недоступен). Только для временного UI-состояния. */
export const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

export const reducedMotion = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
