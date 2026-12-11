import { esc, money, plural, normQ } from "../util.js";
import { ic } from "../icons.js";
import { S, matches } from "../store.js";
import { go, render } from "../router.js";
import { cardHtml, priceRange } from "../ui/card.js";

const newF = () => ({ q: "", sort: "d", stock: false, min: "", max: "", brand: [], attrs: {} });
let F = newF();
let pendingQ = "";
export const setPendingQuery = (q) => { pendingQ = q; };
const SORTS = [["d", "По умолчанию"], ["a", "Сначала дешевле"], ["z", "Сначала дороже"], ["t", "По названию"], ["s", "Сначала доступные"], ["n", "Сначала новые"]];
const fmt = (n) => (n / 100).toFixed(2).replace(".", ",");
const isCat = (p) => /^\/(all|c\/)/.test(p || "");
const toNum = (s) => parseFloat(String(s).replace(",", "."));

function stockTotal(p) { return p.v.some((v) => v.stock === null) ? Infinity : p.v.reduce((s, v) => s + v.stock, 0); }

function filtered(list) {
  const lo = toNum(F.min) * 100, hi = toNum(F.max) * 100;
  const r = list.filter((p) =>
    matches(p, F.q) && (!F.brand.length || F.brand.includes(p.brand)) &&
    p.v.some((v) => (!F.stock || v.stock === null || v.stock > 0) && (isNaN(lo) || (v.price !== null && v.price >= lo)) && (isNaN(hi) || (v.price !== null && v.price <= hi)) &&
      Object.entries(F.attrs).every(([k, a]) => !a.length || a.includes(v.a[k]))));
  const min = (p) => { const x = priceRange(p); return x ? x.lo : Infinity; }, max = (p) => { const x = priceRange(p); return x ? x.hi : -1; };
  if (F.sort === "a") r.sort((x, y) => min(x) - min(y));
  else if (F.sort === "z") r.sort((x, y) => max(y) - max(x));
  else if (F.sort === "t") r.sort((x, y) => x.name.localeCompare(y.name, "ru"));
  else if (F.sort === "s") r.sort((x, y) => (stockTotal(y) > 0) - (stockTotal(x) > 0));
  else if (F.sort === "n") r.sort((x, y) => y.id - x.id);
  return r;
}

export function catalogView(params, { prev, keep } = {}) {
  const c = S.catalog, cat = params.slug ? c.catBySlug.get(params.slug) : null;
  if (params.slug && !cat) return { html: '<div class="wrap empty"><div class="ei">' + ic("grid") + '</div><b>Категория не найдена</b><p><a class="btn p" href="#/all">Весь каталог</a></p></div>' };
  const path = cat ? "/c/" + cat.slug : "/all";
  // Поиск и сортировка сохраняются при переходах между категориями; фильтры категории сбрасываются.
  if (!isCat(prev)) F = newF(); else if (prev !== path && !keep) F = { ...newF(), q: F.q, sort: F.sort };
  if (pendingQ) { F.q = pendingQ; pendingQ = ""; }
  const fresh = prev !== path || !keep;
  const items = cat ? c.prods.filter((p) => p.cat === cat.id) : c.prods;
  const crumbs = [["#/all", "Каталог"], ...(cat ? [["#/c/" + cat.slug, cat.name]] : [])];
  const head = `<a class="home" href="#/">← На главную</a><nav class="crumbs" aria-label="Хлебные крошки"><ol>${crumbs.map((x, i) => `<li>${i < crumbs.length - 1 ? `<a href="${x[0]}">${esc(x[1])}</a>` : `<span aria-current="page">${esc(x[1])}</span>`}</li>`).join("")}</ol></nav><h1 class="t">${esc(cat ? cat.name : "Каталог")}</h1><p class="cdesc">${esc(cat ? cat.description : "Все карточки магазина.")}</p>`;
  if (!items.length) return { html: `<div class="wrap">${head}<div class="empty"><div class="ei">${ic("grid")}</div><b>В этой категории пока нет товаров</b>Загляните позже или откройте другой раздел.<p><a class="btn p" href="#/all">Весь каталог</a></p></div></div>` };

  const prs = items.flatMap((p) => p.v.map((v) => v.price).filter((x) => x !== null));
  const brands = [...new Set(items.map((p) => p.brand).filter(Boolean))].sort();
  const schema = cat ? cat.filterSchema : [];
  const attrs = schema.map((f) => [f.key, f.label, [...new Set(items.flatMap((p) => p.v.map((v) => v.a[f.key])).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }))]).filter((x) => x[2].length);
  const priceBlock = prs.length ? `<b>Цена, ${esc(c.currency)}</b><div class="pr"><input class="f" id="fmin" inputmode="decimal" placeholder="от ${fmt(Math.min(...prs))}" aria-label="Цена от" value="${esc(F.min)}"><input class="f" id="fmax" inputmode="decimal" placeholder="до ${fmt(Math.max(...prs))}" aria-label="Цена до" value="${esc(F.max)}"></div><span class="prh">Диапазон в категории: ${fmt(Math.min(...prs))} – ${fmt(Math.max(...prs))} ${esc(c.currency)}</span><p class="err" id="prerr" role="alert" hidden>Минимальная цена больше максимальной.</p>` : "";
  const html = `<div class="wrap">${head}
<div class="tb"><input class="f" id="fq" type="search" placeholder="Название, бренд или артикул" aria-label="Поиск в каталоге" value="${esc(F.q)}"><select class="f" id="fs" aria-label="Сортировка">${SORTS.map(([k, l]) => `<option value="${k}"${F.sort === k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
<details class="flt"><summary id="fsum">Фильтры</summary><div class="fgrp"><label><input type="checkbox" data-f="stock"${F.stock ? " checked" : ""}> Только в наличии</label>${priceBlock}
${brands.length > 1 ? `<b>Бренд</b>${brands.map((b) => `<label><input type="checkbox" data-f="brand" data-v="${esc(b)}"${F.brand.includes(b) ? " checked" : ""}> ${esc(b)}</label>`).join("")}` : ""}
${attrs.map(([k, l, vals]) => `<b>${esc(l)}</b>${vals.map((v) => `<label><input type="checkbox" data-f="attr" data-k="${esc(k)}" data-v="${esc(v)}"${(F.attrs[k] || []).includes(v) ? " checked" : ""}> ${esc(v)}</label>`).join("")}`).join("")}
<button type="button" class="btn" style="margin-top:12px" data-act="reset">Сбросить всё</button></div></details>
<p class="muted" id="cnt" aria-live="polite"></p><div id="list"></div></div>`;

  return {
    html,
    mount(root) {
      let first = fresh;
      const update = () => {
        const ps = filtered(items);
        const n = F.brand.length + Object.values(F.attrs).reduce((s, a) => s + a.length, 0) + (F.stock ? 1 : 0) + (F.min ? 1 : 0) + (F.max ? 1 : 0);
        const a = toNum(F.min), b = toNum(F.max), pe = root.querySelector("#prerr");
        if (pe) pe.hidden = !(a > b);
        root.querySelector("#cnt").textContent = `${ps.length} ${plural(ps.length, ["товар", "товара", "товаров"])}`;
        root.querySelector("#fsum").textContent = "Фильтры" + (n ? " · " + n : "");
        const list = root.querySelector("#list");
        list.classList.remove("swap"); void list.offsetWidth; list.classList.add("swap");
        list.innerHTML = ps.length ? `<div class="grid${first ? " stagger" : ""}">${ps.map(cardHtml).join("")}</div>` : `<div class="empty"><div class="ei">${ic("grid")}</div><b>Ничего не найдено</b>Попробуйте изменить запрос или сбросить фильтры.<p><button type="button" class="btn" data-act="reset">Сбросить всё</button></p></div>`;
        first = false;
      };
      const onInput = (e) => {
        const t = e.target;
        if (t.id === "fq") { F.q = normQ(t.value); debounced(); }
        else if (t.id === "fmin") { F.min = t.value; update(); }
        else if (t.id === "fmax") { F.max = t.value; update(); }
      };
      const onChange = (e) => {
        const t = e.target;
        if (t.id === "fs") { F.sort = t.value; update(); return; }
        const f = t.dataset && t.dataset.f;
        if (f === "stock") F.stock = t.checked;
        else if (f === "brand") F.brand = t.checked ? [...F.brand, t.dataset.v] : F.brand.filter((x) => x !== t.dataset.v);
        else if (f === "attr") { const k = t.dataset.k, cur = F.attrs[k] || []; F.attrs[k] = t.checked ? [...cur, t.dataset.v] : cur.filter((x) => x !== t.dataset.v); if (!F.attrs[k].length) delete F.attrs[k]; }
        else return;
        update();
      };
      const onClick = (e) => { if (e.target.closest("[data-act=reset]")) { F = newF(); render(); } };
      let tm = 0;
      const debounced = () => { clearTimeout(tm); tm = setTimeout(update, 200); };
      root.addEventListener("input", onInput); root.addEventListener("change", onChange); root.addEventListener("click", onClick);
      update();
      return () => { clearTimeout(tm); root.removeEventListener("input", onInput); root.removeEventListener("change", onChange); root.removeEventListener("click", onClick); };
    },
  };
}
export const catalogGo = (slug) => go(slug ? "/c/" + slug : "/all");
