import { esc, money } from "../util.js";
import { ic } from "../icons.js";
import { S, recordView, lineOk } from "../store.js";
import { render } from "../router.js";
import { media, favBtn, stockState, imgSrc } from "../ui/card.js";
import { recentHtml } from "./home.js";

let sel = { slug: "", sku: "", img: 0 };
export function selectVariant(sku) { sel.sku = sku; render({ keep: true }); }
export function selectImage(i) { sel.img = i; render({ keep: true }); }

export function productView({ slug }, { prev } = {}) {
  const c = S.catalog, p = c.bySlug.get(slug);
  if (!p) return { html: '<div class="wrap empty"><div class="ei">' + ic("grid") + '</div><b>Карточка не найдена</b><p><a class="btn p" href="#/all">В каталог</a></p></div>' };
  if (sel.slug !== slug) sel = { slug, sku: (p.v.find((v) => v.stock !== 0) || p.v[0] || {}).sku || "", img: 0 };
  recordView(p.id);
  const cat = c.catById.get(p.cat), v = p.v.find((x) => x.sku === sel.sku) || p.v[0];
  const lab = Object.fromEntries((cat.filterSchema || []).map((f) => [f.key, f.label]));
  const st = v ? stockState(v) : { c: "", t: "" };
  const images = p.imgs;
  const cur = images[Math.min(sel.img, Math.max(0, images.length - 1))];
  const gallery = `<div class="ph">${media(p, { priority: true, img: cur })}</div>${images.length > 1 ? `<ul class="thumbs" aria-label="Изображения">${images.map((im, i) => `<li><button type="button" data-act="img" data-i="${i}" aria-label="Изображение ${i + 1} из ${images.length}" aria-current="${i === sel.img}"><img src="${imgSrc(im.id)}" alt="" loading="lazy" decoding="async"></button></li>`).join("")}</ul>` : ""}`;
  const attrs = v ? Object.entries(v.a).filter(([k]) => lab[k]) : [];
  const html = `<div class="wrap"><nav class="crumbs" aria-label="Хлебные крошки"><ol><li><a href="#/all">Каталог</a></li><li><a href="#/c/${esc(cat.slug)}">${esc(cat.name)}</a></li><li><span aria-current="page">${esc(p.name)}</span></li></ol></nav>
<div class="pg"><div>${gallery}</div><div>
<div class="brand" style="margin:0">${esc(p.brand)}</div>
<div style="display:flex;justify-content:space-between;gap:12px"><h1 class="t" style="font-size:32px">${esc(p.name)}</h1>${favBtn(p, true)}</div>
<div style="margin-top:14px">${v && v.price !== null ? `<div class="price" style="font-size:30px">${money(v.price, c.currency)}</div>` : ""}${st.t ? `<div class="stk ${st.c}" style="margin-top:4px">${esc(st.t)}<span style="color:var(--mu)"> · Артикул: ${esc(v.sku)}</span></div>` : ""}</div>
${p.v.length > 1 ? `<fieldset class="var" style="margin-top:20px"><legend style="font-size:14px;font-weight:600">Вариант</legend>${p.v.map((x) => `<label><input type="radio" name="var" data-sku="${esc(x.sku)}"${x.sku === v.sku ? " checked" : ""}><span class="${x.stock === 0 ? "off" : ""}">${esc(x.name)}</span></label>`).join("")}</fieldset>` : ""}
${v && v.price !== null ? `<div style="margin-top:20px"><button type="button" class="btn p" style="min-width:240px" data-act="add" data-id="${esc(v.sku)}" ${lineOk(v) ? "" : "disabled"}>${lineOk(v) ? "В корзину" : "Нет в наличии"}</button>${lineOk(v) ? "" : '<p class="muted">Этот вариант сейчас недоступен — выберите другой или загляните позже.</p>'}</div>` : ""}
${attrs.length ? `<dl class="sp" style="margin-top:24px">${attrs.map(([k, x]) => `<div><dt>${esc(lab[k])}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>` : ""}
${p.desc ? `<div style="margin-top:24px;max-width:60ch">${p.desc.split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join("")}</div>` : ""}
${Object.keys(p.specs).length ? `<h2 style="font-size:18px;margin-top:24px">Характеристики</h2><dl class="sp">${Object.entries(p.specs).map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>` : ""}
</div></div>${recentHtml(p.id)}</div>`;
  return {
    html,
    mount(root) {
      const on = (e) => { const t = e.target; if (t.name === "var" && t.dataset.sku) selectVariant(t.dataset.sku); };
      root.addEventListener("change", on);
      return () => root.removeEventListener("change", on);
    },
  };
}
