import { esc, money, normQ, debounce } from "../util.js";
import { ic } from "../icons.js";
import { S, matches, lineOk, maxFor, cartQty } from "../store.js";
import { cardHtml, media, stockState, priceText } from "../ui/card.js";
import { go } from "../router.js";
import { setPendingQuery } from "./catalog.js";

// ---------------------------------------------------------------- избранное
export function favoritesView() {
  const ps = S.favorites.map((id) => S.catalog.byId.get(id)).filter(Boolean);
  return {
    html: `<div class="wrap"><h1 class="t">Избранное</h1>${ps.length
      ? `<div class="grid stagger" style="margin-top:20px">${ps.map(cardHtml).join("")}</div>`
      : `<div class="empty"><div class="ei">${ic("heart")}</div><b>В избранном пока ничего нет</b>Нажмите на сердечко у карточки, чтобы вернуться к ней позже.<p><a class="btn p" href="#/all">Перейти в каталог</a></p></div>`}</div>`,
  };
}

// ---------------------------------------------------------------- корзина (локальный визуальный компонент)
let confirmClear = false;
export const setConfirmClear = (v) => { confirmClear = v; };
export function cartView() {
  const lines = S.cart.map((i) => ({ i, v: S.catalog.bySku.get(i.sku) })).filter((x) => x.v);
  let total = 0, count = 0, priced = false;
  const rows = lines.map(({ i, v }) => {
    const ok = lineOk(v), p = v.p, sum = v.price !== null ? v.price * i.q : null;
    if (ok) { count += i.q; if (sum !== null) { total += sum; priced = true; } }
    return `<li class="line${ok ? "" : " bad"}"><div class="ph">${media(p)}</div><div class="lb"><div class="lt"><div><a class="ln" href="#/p/${esc(p.slug)}">${esc(p.name)}</a><div class="muted">${esc(v.name)} · Артикул ${esc(v.sku)}</div></div><button type="button" class="ib x" data-act="rm" data-id="${esc(v.sku)}" aria-label="Удалить из корзины: ${esc(p.name)}, ${esc(v.name)}">${ic("trash")}</button></div>
${ok ? `<div class="lq"><div class="qty" role="group" aria-label="Количество"><button type="button" data-act="qty" data-id="${esc(v.sku)}" data-d="-1" aria-label="Уменьшить количество">−</button><span>${i.q}</span><button type="button" data-act="qty" data-id="${esc(v.sku)}" data-d="1" aria-label="Увеличить количество" ${i.q >= maxFor(v) ? "disabled" : ""}>+</button></div>${sum !== null ? `<div class="ls"><div class="price">${money(sum, S.catalog.currency)}</div>${i.q > 1 ? `<small>${money(v.price, S.catalog.currency)} за шт.</small>` : ""}</div>` : ""}</div>${v.stock !== null && i.q >= v.stock ? '<p class="muted lm">Больше нет в наличии</p>' : ""}` : '<p class="warn">Нет в наличии. Удалите позицию из корзины.</p>'}</div></li>`;
  }).join("");
  const empty = `<div class="empty"><div class="ei">${ic("bag")}</div><b>Корзина пока пуста</b>Добавьте карточки из каталога.<p><a class="btn p" href="#/all">Перейти в каталог</a></p></div>`;
  const foot = `<div class="cfoot"><div class="sum"><span>Единиц: ${count}</span>${priced ? `<b class="price">${money(total, S.catalog.currency)}</b>` : ""}</div>
<p class="muted">Оформление заказов в приложении не предусмотрено: корзина помогает собрать список${priced ? " и посчитать сумму" : ""}.</p>
${confirmClear && lines.length ? '<p class="ask" role="alert">Убрать всё из корзины?</p><div class="cbt"><button type="button" class="btn" data-act="clearno">Отмена</button><button type="button" class="btn p" data-act="clearyes">Да, очистить</button></div>' : `<div class="cbt" style="grid-template-columns:1fr"><button type="button" class="btn" data-act="clear" ${lines.length ? "" : "disabled"}>Очистить корзину</button></div>`}</div>`;
  return { html: `<div class="wrap"><h1 class="t">Корзина${count ? ` · ${count}` : ""}</h1><div class="cartpg"><div id="cbody">${lines.length ? `<ul class="lines">${rows}</ul>` : empty}</div>${foot}</div></div>` };
}

// ---------------------------------------------------------------- поиск
let LASTQ = "";
export function searchView() {
  return {
    html: `<div class="wrap"><h1 class="t">Поиск</h1><form id="sform" class="sfield" role="search"><input class="f" id="sq" type="search" placeholder="Название, бренд или артикул" aria-label="Поиск по каталогу" autocomplete="off" enterkeyhint="search" maxlength="80" value="${esc(LASTQ)}"><button type="button" class="ib" data-act="sclear" id="sclr" aria-label="Очистить запрос" hidden>${ic("x")}</button></form><div id="sres" class="sres" aria-live="polite"></div></div>`,
    mount(root) {
      const input = root.querySelector("#sq"), box = root.querySelector("#sres"), clr = root.querySelector("#sclr");
      const run = () => {
        const q = normQ(input.value); LASTQ = input.value; clr.hidden = !input.value;
        if (q.length < 2) { box.innerHTML = '<p class="muted" style="padding:16px 0">Введите минимум два символа.</p>'; return; }
        const r = S.catalog.prods.filter((p) => matches(p, q)).slice(0, 8);
        box.innerHTML = r.length
          ? r.map((p) => { const st = (p.v.length ? stockState(p.v[0]) : { c: "", t: "" }); return `<a class="row sg" href="#/p/${esc(p.slug)}"><div class="ph sm">${media(p)}</div><span class="sgt"><b>${esc(p.name)}</b><small>${esc(p.brand)} · ${esc(S.catalog.catById.get(p.cat).name)}</small><span class="stk ${st.c}">${esc([st.t, priceText(p)].filter(Boolean).join(" · "))}</span></span></a>`; }).join("") + `<a class="row strong" href="#/all" data-q="${esc(q)}">Все результаты по запросу «${esc(q)}» ›</a>`
          : '<div class="empty" style="padding:28px 0"><b>Ничего не найдено</b>Попробуйте другое слово.</div>';
      };
      const d = debounce(run, 200);
      const onInput = () => d();
      const onSubmit = (e) => { if (e.key === "Enter") { e.preventDefault(); const q = normQ(input.value); if (q) { setPendingQuery(q); go("/all"); } } };
      const onClear = (e) => { if (e.target.closest("[data-act=sclear]")) { input.value = ""; run(); input.focus(); } };
      const form = root.querySelector("#sform"), noSubmit = (e) => e.preventDefault();
      form.addEventListener("submit", noSubmit);
      input.addEventListener("input", onInput); input.addEventListener("keydown", onSubmit); root.addEventListener("click", onClear);
      run(); input.focus({ preventScroll: true });
      return () => { d.cancel(); form.removeEventListener("submit", noSubmit); input.removeEventListener("input", onInput); input.removeEventListener("keydown", onSubmit); root.removeEventListener("click", onClear); };
    },
  };
}
export const getLastQ = () => LASTQ;
