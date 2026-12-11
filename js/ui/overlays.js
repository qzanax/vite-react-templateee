// Оверлеи: меню каталога, быстрый просмотр, возрастное окно, уведомления. Одновременно открыт один оверлей.
import { $, esc, money, reducedMotion } from "../util.js";
import { ic } from "../icons.js";
import { S, recordView } from "../store.js";
import { cur } from "../router.js";
import { media, favBtn, stockState, imgSrc } from "./card.js";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let ov = null; // { el, kind, prev, onClose }
let gateEl = null;

function lock() {
  const app = $("#app");
  if (app.style.overflowY !== "hidden") { const sw = app.offsetWidth - app.clientWidth; app.style.paddingRight = sw > 0 ? sw + "px" : ""; }
  app.style.overflowY = "hidden";
  app.inert = true; $("#bnav").inert = true;
}
function unlock() {
  const app = $("#app");
  app.style.overflowY = ""; app.style.paddingRight = "";
  app.inert = false; $("#bnav").inert = false;
}

export const isOverlayOpen = () => !!ov;
export function openOverlay(kind, html, { onClose } = {}) {
  closeOverlay(true);
  const el = document.createElement("div");
  el.className = "ov"; el.id = kind + "ov";
  el.innerHTML = html;
  $("#overlays").appendChild(el);
  ov = { el, kind, prev: document.activeElement, onClose };
  lock();
  const first = el.querySelector("[data-autofocus]") || el.querySelector(FOCUSABLE);
  if (first) first.focus({ preventScroll: true });
  return el;
}
export function closeOverlay(instant = false) {
  if (!ov) return;
  const o = ov; ov = null;
  if (instant || reducedMotion()) o.el.remove(); else { o.el.classList.add("out"); setTimeout(() => o.el.remove(), 170); }
  if (!gateEl) unlock();
  if (o.prev && o.prev.focus && document.contains(o.prev)) o.prev.focus({ preventScroll: true });
  if (o.onClose) o.onClose();
}
export const overlayRoot = () => (ov ? ov.el : null);

// Escape и «ловушка» фокуса для открытых оверлеев и возрастного окна (один обработчик на всё приложение)
document.addEventListener("keydown", (e) => {
  const scope = gateEl || (ov && ov.el);
  if (!scope) return;
  if (e.key === "Escape" && !gateEl) { e.preventDefault(); closeOverlay(); return; }
  if (e.key !== "Tab") return;
  const items = [...scope.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null);
  if (!items.length) { e.preventDefault(); return; }
  const a = document.activeElement, f = items[0], l = items[items.length - 1];
  if (e.shiftKey && (a === f || !scope.contains(a))) { e.preventDefault(); l.focus(); }
  else if (!e.shiftKey && (a === l || !scope.contains(a))) { e.preventDefault(); f.focus(); }
});

// ---------------------------------------------------------------- уведомления
let toastTimer = 0;
export function toast(text, { bad = false } = {}) {
  const box = $("#toast");
  box.innerHTML = `<div class="${bad ? "bad" : ""}">${esc(text)}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.innerHTML = ""; }, 3200);
}

// ---------------------------------------------------------------- меню каталога
let dstack = [];
const count = (catId) => S.catalog.prods.filter((p) => p.cat === catId).length;
function activeSlug() {
  const path = cur(), m = /^\/c\/([^/]+)/.exec(path), q = /^\/p\/([^/]+)/.exec(path);
  if (m) return decodeURIComponent(m[1]);
  const p = q && S.catalog.bySlug.get(decodeURIComponent(q[1]));
  return p ? S.catalog.catById.get(p.cat).slug : "";
}
function drawerInner() {
  const act = activeSlug(), cats = S.catalog.cats, total = S.catalog.prods.length;
  return `<div class="dh"><h2 id="dtitle">Каталог</h2><button type="button" class="ib" data-act="close" data-autofocus aria-label="Закрыть каталог">${ic("x")}</button></div>
<nav class="dl" aria-label="Категории"><a class="dall" href="#/all">Весь каталог · ${total}</a>
${cats.map((c) => `<a class="dr top${c.slug === act ? " on" : ""}" href="#/c/${esc(c.slug)}"><span class="t"><b>${esc(c.name)}</b></span><span class="n">${count(c.id)}</span></a>`).join("") || '<p class="muted" style="padding:16px 20px">Категории пока не добавлены.</p>'}</nav>
<div class="dfoot"><a class="btn" href="#/cart">${ic("bag")}Корзина</a></div>`;
}
export function openDrawer() {
  dstack = [];
  openOverlay("drawer", `<div class="pn" role="dialog" aria-modal="true" aria-label="Каталог">${drawerInner()}</div>`);
}

// ---------------------------------------------------------------- быстрый просмотр
let QV = { slug: "", sku: "" };
export const qvState = () => QV;
function qvInner() {
  const p = S.catalog.bySlug.get(QV.slug);
  if (!p) return "<p>Карточка недоступна</p>";
  const v = p.v.find((x) => x.sku === QV.sku) || p.v[0];
  const cat = S.catalog.catById.get(p.cat), lab = Object.fromEntries((cat.filterSchema || []).map((f) => [f.key, f.label]));
  const at = v ? Object.entries(v.a).filter(([k]) => lab[k]) : [];
  const st = v ? stockState(v) : { c: "", t: "" };
  return `<div class="qvg"><div class="ph">${media(p, { priority: true })}</div><div>
<div class="brand" style="margin:0">${esc(p.brand)}</div><h2 id="qvt" style="font-size:24px;padding-right:44px">${esc(p.name)}</h2>
${v && v.price !== null ? `<div class="price" style="font-size:26px;margin-top:10px">${money(v.price, S.catalog.currency)}</div>` : ""}
${st.t ? `<div class="stk ${st.c}" style="margin-top:6px">${esc(st.t)} · Артикул ${esc(v.sku)}</div>` : ""}
${p.v.length > 1 ? `<fieldset class="var" style="margin-top:14px"><legend style="font-size:14px;font-weight:600">Вариант</legend>${p.v.map((x) => `<label><input type="radio" name="qvv" data-act="qvvar" data-id="${esc(x.sku)}" ${x.sku === v.sku ? "checked" : ""}><span class="${x.stock === 0 ? "off" : ""}">${esc(x.name)}</span></label>`).join("")}</fieldset>` : ""}
${at.length ? `<dl class="sp" style="margin-top:14px">${at.map(([k, x]) => `<div><dt>${esc(lab[k])}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>` : ""}
${Object.keys(p.specs).length ? `<dl class="sp">${Object.entries(p.specs).map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>` : ""}
<div style="display:flex;gap:8px;margin-top:16px;align-items:center">${v && v.price !== null ? `<button type="button" class="btn p" style="flex:1" data-act="qvadd" ${v.stock === 0 ? "disabled" : ""}>${v.stock === 0 ? "Нет в наличии" : "В корзину"}</button>` : ""}${favBtn(p, true)}</div>
${v && v.stock === 0 ? '<p class="muted">Этот вариант сейчас недоступен — выберите другой.</p>' : ""}
<p style="margin:14px 0 0"><a class="lnk" href="#/p/${esc(p.slug)}">Подробнее о карточке ›</a></p></div></div>`;
}
export function openQuickView(slug) {
  const p = S.catalog.bySlug.get(slug);
  if (!p) return;
  QV = { slug, sku: (p.v.find((v) => v.stock !== 0) || p.v[0] || {}).sku || "" };
  recordView(p.id);
  openOverlay("qv", `<div class="qv" role="dialog" aria-modal="true" aria-labelledby="qvt"><button type="button" class="ib" data-act="close" aria-label="Закрыть быстрый просмотр" style="position:absolute;right:8px;top:8px;z-index:2">${ic("x")}</button><div id="qvbody">${qvInner()}</div></div>`);
}
export function setQvVariant(sku) {
  QV.sku = sku;
  const b = $("#qvbody");
  if (b) { b.innerHTML = qvInner(); const r = b.querySelector("input:checked"); if (r) r.focus(); }
}
export function refreshQv() { const b = $("#qvbody"); if (b) b.innerHTML = qvInner(); }

export function drawerNav() { const pn = $("#drawerov .pn"); if (pn) pn.innerHTML = drawerInner(); }

// ---------------------------------------------------------------- возрастное окно
export function showAgeGate({ denied = false } = {}) {
  hideAgeGate();
  gateEl = document.createElement("div");
  gateEl.className = "dlg";
  gateEl.innerHTML = denied
    ? '<div role="alertdialog" aria-modal="true" aria-labelledby="gt"><h2 id="gt">Доступ ограничен</h2><p>Этот раздел предназначен для совершеннолетних посетителей.</p></div>'
    : `<div role="dialog" aria-modal="true" aria-labelledby="gt" aria-describedby="gd"><h2 id="gt" style="font-size:24px">Вам уже исполнилось 18 лет?</h2>
<p id="gd">Это ваше собственное подтверждение, а не проверка документов. Приложение предназначено для совершеннолетних.</p>
<button type="button" class="btn p" data-autofocus data-act="age">Да, я подтверждаю</button><button type="button" class="btn" data-act="noage">Нет, мне меньше 18 лет</button><p id="gerr" class="err" role="alert" hidden></p></div>`;
  document.body.appendChild(gateEl);
  $("#app").inert = true; $("#bnav").inert = true;
  const f = gateEl.querySelector("[data-autofocus]"); if (f) f.focus({ preventScroll: true });
}
export function gateError(msg) { const e = gateEl && gateEl.querySelector("#gerr"); if (e) { e.textContent = msg; e.hidden = false; } }
export function hideAgeGate() {
  if (!gateEl) return;
  gateEl.remove(); gateEl = null;
  if (!ov) unlock();
}
export const gateOpen = () => !!gateEl;
