import { esc, money } from "../util.js";
import { ic, ART } from "../icons.js";
import { S, isFav, lineOk } from "../store.js";

export const imgSrc = (id) => `/api/img/${id}`;

export function stockState(v) {
  if (v.stock === null) return { c: "", t: "" };
  if (v.stock <= 0) return { c: "no", t: "Нет в наличии" };
  if (v.stock <= 3) return { c: "low", t: `Осталось мало · ${v.stock} шт.` };
  return { c: "ok", t: "В наличии" };
}
export function productStock(p) {
  const known = p.v.filter((v) => v.stock !== null);
  if (!known.length) return { c: "", t: "" };
  const total = known.reduce((s, v) => s + v.stock, 0);
  if (total <= 0 && known.length === p.v.length) return { c: "no", t: "Нет в наличии" };
  if (total <= 3 && known.length === p.v.length) return { c: "low", t: "Осталось мало" };
  return { c: "ok", t: "В наличии" };
}
export function priceRange(p) {
  const pr = p.v.map((v) => v.price).filter((x) => x !== null);
  return pr.length ? { lo: Math.min(...pr), hi: Math.max(...pr) } : null;
}
export const priceText = (p) => { const r = priceRange(p); return r ? (r.lo === r.hi ? money(r.lo, S.catalog.currency) : "от " + money(r.lo, S.catalog.currency)) : ""; };

const artKey = (p) => { const c = S.catalog.catById.get(p.cat); return c && c.slug === "liquids" ? "liq" : c && c.slug === "snus" ? "snus" : p.slug.includes("charger") || p.slug.includes("cable") ? "chg" : p.slug.includes("cartridge") ? "cart" : p.slug.includes("coil") ? "coil" : "cases"; };
export const artHtml = (key) => `<div class="art" role="img" aria-label="Фото пока не добавлено"><svg viewBox="0 0 120 130">${ART[key] || ART.cases}</svg></div>`;

export function media(p, { priority = false, img } = {}) {
  const im = img || p.imgs[0];
  if (!im) return artHtml(artKey(p));
  return `<img src="${imgSrc(im.id)}" alt="${esc(im.alt || p.name)}" width="${im.width}" height="${im.height}" ${priority ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" data-art="${artKey(p)}">`;
}

export const favBtn = (p, inline) => {
  const on = isFav(p.id);
  return `<button type="button" class="fav${on ? " on" : ""}${inline ? " inline" : ""}" data-act="fav" data-id="${p.id}" aria-pressed="${on}" aria-label="${on ? "Убрать из избранного" : "Добавить в избранное"}: ${esc(p.name)}">${ic("heart")}</button>`;
};

export function cardHtml(p, i) {
  const st = productStock(p), pr = priceRange(p), one = p.v.length === 1 ? p.v[0] : null;
  const out = st.c === "no";
  let act = "";
  if (pr) act = out ? '<button type="button" class="btn sm" disabled>Нет в наличии</button>' : one && lineOk(one) ? `<button type="button" class="btn sm" data-act="add" data-id="${esc(one.sku)}">${ic("bag")}В корзину</button>` : `<a class="btn sm" href="#/p/${esc(p.slug)}">Выбрать вариант</a>`;
  return `<article class="card" style="--i:${Math.min(i || 0, 9)}"><div class="ph${out ? " dim" : ""}">${media(p)}${out ? '<span class="tag">Нет в наличии</span>' : ""}${favBtn(p)}<button type="button" class="qvb" data-act="qv" data-id="${esc(p.slug)}" aria-label="Быстрый просмотр: ${esc(p.name)}">${ic("eye")}Просмотр</button></div>
<div class="cb"><div class="brand">${esc(p.brand)}</div><h3><a href="#/p/${esc(p.slug)}">${esc(p.name)}</a></h3><div class="meta">${pr ? `<div class="price">${priceText(p)}</div>` : ""}${st.t ? `<div class="stk ${st.c}">${esc(st.t)}</div>` : ""}</div></div>${act}</article>`;
}

// Если изображение не загрузилось — аккуратная заглушка вместо «битой» картинки
document.addEventListener("error", (e) => {
  const t = e.target;
  if (t && t.tagName === "IMG" && t.dataset && t.dataset.art) { const d = document.createElement("div"); d.innerHTML = artHtml(t.dataset.art); t.replaceWith(d.firstChild); }
}, true);
