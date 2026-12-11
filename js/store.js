// Единое состояние приложения. Источник правды для избранного/настроек/каталога — сервер; корзина — локальный визуальный компонент.
import { api, fetchCatalog } from "./api.js";
import { LS, debounce, normQ } from "./util.js";

export const DEFAULT_SETTINGS = { introSeen: false, ageConfirmedAt: null, lowEffects: "auto", recent: [], lastRoute: "/" };
export const S = {
  phase: "boot", // boot | ready | error
  error: null,
  me: null,
  settings: { ...DEFAULT_SETTINGS },
  favorites: [],
  catalog: null,
  cart: [], // [{sku, q}] — только в браузере, оформления заказа нет
  offline: false,
  ageDenied: false,
};

const subs = new Set();
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
export const emit = (topic) => { for (const f of [...subs]) { try { f(topic); } catch (e) { console.error(e); } } };

// ---------------------------------------------------------------- каталог
export function indexCatalog(raw) {
  const cats = raw.categories.map((c) => ({ ...c }));
  const catById = new Map(cats.map((c) => [c.id, c]));
  const prods = raw.cards.filter((c) => catById.has(c.categoryId)).map((c) => ({
    id: c.id, slug: c.slug, name: c.title, brand: c.brand || "", desc: c.description || "", specs: c.specs || {}, cat: c.categoryId,
    v: c.variants.map((v) => ({ id: v.id, sku: v.sku, name: v.name, price: v.priceMinor, stock: v.stock, a: v.attributes || {} })),
    imgs: c.images || [],
  }));
  const bySku = new Map();
  for (const p of prods) for (const v of p.v) { v.p = p; bySku.set(v.sku, v); }
  return {
    raw, version: raw.version, storeName: raw.storeName, currency: raw.currency || "BYN", banner: raw.banner || { imageId: null, alt: "" },
    cats, catById, catBySlug: new Map(cats.map((c) => [c.slug, c])),
    prods, byId: new Map(prods.map((p) => [p.id, p])), bySlug: new Map(prods.map((p) => [p.slug, p])), bySku,
  };
}

const CACHE_KEY = "cs.catalog.v1";
export function loadCachedCatalog() {
  const raw = LS.get(CACHE_KEY);
  if (!raw || !Array.isArray(raw.categories) || !Array.isArray(raw.cards)) return false;
  try { S.catalog = indexCatalog(raw); loadCart(); return true; } catch { return false; }
}

export async function refreshCatalog({ signal } = {}) {
  const raw = await fetchCatalog({ signal });
  const changed = !S.catalog || S.catalog.version !== raw.version || S.catalog.raw !== raw;
  if (changed) { S.catalog = indexCatalog(raw); LS.set(CACHE_KEY, raw); reconcileCart(); }
  return changed;
}

// ---------------------------------------------------------------- профиль, настройки
export function applyBootstrap(d) {
  S.me = d.user;
  S.settings = { ...DEFAULT_SETTINGS, ...d.settings };
  S.favorites = d.favorites || [];
  if (S.settings.ageConfirmedAt) LS.set("cs.age", 1);
}

let pending = {};
const flushNow = async () => {
  const body = pending; pending = {};
  if (!Object.keys(body).length) return;
  try { await api("/api/settings", { method: "PUT", body, keepalive: true }); }
  catch (e) { pending = { ...body, ...pending }; throw e; }
};
const flushLater = debounce(() => { flushNow().catch(() => {}); }, 900);
export const flushSettings = () => { flushLater.cancel(); return flushNow().catch(() => {}); };
export function patchSettings(patch) {
  S.settings = { ...S.settings, ...patch };
  pending = { ...pending, ...patch };
  flushLater();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) flushSettings(); });
window.addEventListener("pagehide", () => { flushSettings(); });

export async function confirmAge() {
  const r = await api("/api/age", { method: "POST", body: { confirm: true } });
  S.settings = { ...S.settings, ...r.settings };
  LS.set("cs.age", 1);
  emit("age");
}

export function recordView(id) {
  const r = [id, ...(S.settings.recent || []).filter((x) => x !== id)].slice(0, 10);
  if (r.join() !== (S.settings.recent || []).join()) patchSettings({ recent: r });
}

// ---------------------------------------------------------------- избранное
const favBusy = new Set();
export const isFav = (id) => S.favorites.includes(id);
export async function toggleFav(id) {
  if (favBusy.has(id)) return;
  favBusy.add(id);
  const had = isFav(id);
  S.favorites = had ? S.favorites.filter((x) => x !== id) : [id, ...S.favorites];
  emit("fav");
  try {
    const r = await api(`/api/favorites/${id}`, { method: had ? "DELETE" : "PUT" });
    S.favorites = r.favorites;
  } catch (e) {
    S.favorites = had ? [id, ...S.favorites.filter((x) => x !== id)] : S.favorites.filter((x) => x !== id);
    throw e;
  } finally { favBusy.delete(id); emit("fav"); }
}

// ---------------------------------------------------------------- корзина (локально, визуальный компонент)
const CART_KEY = "cs.cart.v1", MAX_Q = 99, MAX_LINES = 50;
function loadCart() {
  const raw = LS.get(CART_KEY, []);
  S.cart = (Array.isArray(raw) ? raw : []).filter((i) => i && typeof i.sku === "string" && Number.isInteger(i.q) && i.q >= 1 && i.q <= MAX_Q).slice(0, MAX_LINES).map((i) => ({ sku: i.sku, q: i.q }));
  reconcileCart();
}
function reconcileCart() {
  if (!S.catalog) return;
  S.cart = S.cart.filter((i) => S.catalog.bySku.has(i.sku)).map((i) => {
    const v = S.catalog.bySku.get(i.sku);
    return v.stock !== null && v.stock > 0 && i.q > v.stock ? { sku: i.sku, q: v.stock } : i;
  });
  saveCart();
}
const saveCart = () => LS.set(CART_KEY, S.cart);
export const maxFor = (v) => (v.stock === null ? MAX_Q : Math.min(MAX_Q, v.stock));
export const lineOk = (v) => v && (v.stock === null || v.stock > 0);
export const cartQty = () => S.cart.reduce((n, i) => n + (lineOk(S.catalog && S.catalog.bySku.get(i.sku)) ? i.q : 0), 0);
export function cartAdd(sku) {
  const v = S.catalog && S.catalog.bySku.get(sku);
  if (!v || !lineOk(v)) return { ok: false, msg: "Этого варианта сейчас нет в наличии." };
  const it = S.cart.find((i) => i.sku === sku);
  if ((it ? it.q : 0) + 1 > maxFor(v)) return { ok: false, msg: `В наличии только ${v.stock} шт. — столько уже в корзине.` };
  if (it) it.q += 1; else { if (S.cart.length >= MAX_LINES) return { ok: false, msg: "В корзине слишком много позиций." }; S.cart.push({ sku, q: 1 }); }
  saveCart(); emit("cart");
  return { ok: true };
}
export function cartSet(sku, q) {
  const v = S.catalog && S.catalog.bySku.get(sku);
  const it = S.cart.find((i) => i.sku === sku);
  if (!it || !v) return { ok: false };
  if (q < 1) { S.cart = S.cart.filter((i) => i !== it); saveCart(); emit("cart"); return { ok: true }; }
  if (q > maxFor(v)) return { ok: false, msg: `В наличии только ${v.stock} шт.` };
  it.q = q; saveCart(); emit("cart");
  return { ok: true };
}
export const cartClear = () => { S.cart = []; saveCart(); emit("cart"); };

// ---------------------------------------------------------------- поиск
export const hay = (p) => [p.name, p.brand, S.catalog.catById.get(p.cat)?.name || "", ...p.v.flatMap((v) => [v.sku, v.name, ...Object.values(v.a)]), ...Object.values(p.specs)].join(" ").toLowerCase();
export const matches = (p, q) => { const n = normQ(q); if (!n) return true; const h = hay(p); return n.split(" ").every((w) => h.includes(w)); };
