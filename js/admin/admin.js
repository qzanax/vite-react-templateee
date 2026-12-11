// Панель администратора. Все права проверяет СЕРВЕР: если вы не администратор, API ответит 403, а экран покажет отказ.
import { $, esc, money } from "../util.js";
import { ic } from "../icons.js";
import { initTelegram, inTelegram } from "../telegram.js";
import { authenticate, api, apiForm, ApiError } from "../api.js";

const st = { tab: "cards", data: null, editCat: null, editCard: null, catFilter: 0, audit: [], auditEnd: false, err: {}, flash: null, busy: false, me: null };
const main = $("#main");
const slugOf = (id) => (st.data.categories.find((c) => c.id === id) || {}).name || "—";
const lines = (obj) => Object.entries(obj || {}).map(([k, v]) => `${k}: ${v}`).join("\n");
const parseLines = (t) => { const o = {}; for (const ln of String(t).split("\n")) { const s = ln.trim(); if (!s) continue; const i = s.indexOf(":"); if (i < 1) throw new Error(`Строка «${s.slice(0, 30)}» — нужен формат «Название: значение»`); o[s.slice(0, i).trim()] = s.slice(i + 1).trim(); } return o; };
const attrsText = (a) => Object.entries(a || {}).map(([k, v]) => `${k}=${v}`).join("; ");
const parseAttrs = (t) => { const o = {}; for (const part of String(t).split(";")) { const s = part.trim(); if (!s) continue; const i = s.indexOf("="); if (i < 1) throw new Error(`Характеристика «${s.slice(0, 30)}» — формат ключ=значение`); o[s.slice(0, i).trim()] = s.slice(i + 1).trim(); } return o; };
const flash = (msg, bad = false) => { st.flash = { msg, bad }; paint(); setTimeout(() => { if (st.flash && st.flash.msg === msg) { st.flash = null; paint(); } }, 4000); };
const errOf = (e) => (e instanceof ApiError ? (e.errors ? Object.values(e.errors).join("; ") || e.message : e.message) : e.message || "Ошибка");
const fe = (k) => (st.err[k] ? `<p class="err" role="alert">${esc(st.err[k])}</p>` : "");

async function load() { st.data = await api("/api/admin/overview"); }

// ------------------------------------------------------------------ категории
function catsHtml() {
  const cs = st.data.categories;
  const form = (c) => `<form class="panel" data-form="cat" data-id="${c ? c.id : ""}"><h2>${c ? "Редактирование категории" : "Новая категория"}</h2>
<label class="fld"><span>Название</span><input class="f" name="name" maxlength="60" required value="${esc(c ? c.name : "")}">${fe("name")}</label>
<label class="fld"><span>Описание</span><textarea class="f" name="description" rows="2" maxlength="400">${esc(c ? c.description : "")}</textarea>${fe("description")}</label>
<label class="fld"><span>Фильтры по характеристикам (по одному в строке: ключ|Подпись, например: color|Цвет)</span><textarea class="f" name="filterSchema" rows="3">${esc(c ? c.filterSchema.map((f) => `${f.key}|${f.label}`).join("\n") : "")}</textarea>${fe("filterSchema")}</label>
<label class="chk"><input type="checkbox" name="isPublished" ${!c || c.isPublished ? "checked" : ""}> Опубликована (видна покупателям)</label>
<div class="row2"><button class="btn p" type="submit">Сохранить</button>${c ? '<button type="button" class="btn" data-act="a-cancel">Отмена</button>' : ""}</div></form>`;
  return `${st.editCat === "new" ? form(null) : `<div class="row2"><button class="btn p" data-act="a-newcat">${ic("plus")}Добавить категорию</button></div>`}
<div class="panel"><h2>Категории (${cs.length})</h2><ul class="alist">${cs.map((c, i) => st.editCat === c.id ? `<li style="display:block">${form(c)}</li>` : `<li><div class="grow"><b>${esc(c.name)}</b><small>${esc(c.slug)} · карточек: ${st.data.cards.filter((x) => x.categoryId === c.id).length}</small></div><span class="pill ${c.isPublished ? "on" : "off"}">${c.isPublished ? "опубликована" : "скрыта"}</span>
<button class="ib" data-act="a-catup" data-id="${c.id}" aria-label="Выше" ${i === 0 ? "disabled" : ""}>${ic("up")}</button><button class="ib" data-act="a-catdown" data-id="${c.id}" aria-label="Ниже" ${i === cs.length - 1 ? "disabled" : ""}>${ic("down")}</button>
<button class="ib" data-act="a-editcat" data-id="${c.id}" aria-label="Изменить ${esc(c.name)}">${ic("edit")}</button><button class="ib" data-act="a-delcat" data-id="${c.id}" aria-label="Удалить ${esc(c.name)}">${ic("trash")}</button></li>`).join("")}</ul></div>`;
}

// ------------------------------------------------------------------ карточки
function varRow(v) {
  return `<div class="vrow" data-vid="${v && v.id ? v.id : ""}"><label class="fld"><span>Артикул (SKU)</span><input class="f" data-v="sku" maxlength="40" value="${esc(v ? v.sku : "")}"></label><label class="fld"><span>Название варианта</span><input class="f" data-v="name" maxlength="60" value="${esc(v ? v.name : "")}"></label>
<label class="fld"><span>Цена, ${esc(st.data.currency)} (пусто — не показывать)</span><input class="f" data-v="price" inputmode="decimal" value="${v && v.priceMinor !== null ? (v.priceMinor / 100).toFixed(2).replace(".", ",") : ""}"></label><label class="fld"><span>Остаток, шт. (пусто — неизвестно)</span><input class="f" data-v="stock" inputmode="numeric" value="${v && v.stock !== null ? v.stock : ""}"></label>
<label class="fld wide"><span>Характеристики варианта (ключ=значение; ключ=значение)</span><input class="f" data-v="attrs" value="${esc(attrsText(v && v.attributes))}"></label><div class="wide"><button type="button" class="btn sm" data-act="a-delvar">${ic("trash")}Убрать вариант</button></div></div>`;
}
function cardForm(c) {
  const cats = st.data.categories;
  const imgs = c ? c.images : [];
  return `<form class="panel" data-form="card" data-id="${c ? c.id : ""}"><h2>${c ? "Редактирование карточки" : "Новая карточка"}</h2>
<div class="two"><label class="fld"><span>Название</span><input class="f" name="title" maxlength="120" required value="${esc(c ? c.title : "")}">${fe("title")}</label><label class="fld"><span>Бренд</span><input class="f" name="brand" maxlength="60" value="${esc(c ? c.brand : "")}">${fe("brand")}</label></div>
<label class="fld"><span>Категория</span><select class="f" name="categoryId">${cats.map((x) => `<option value="${x.id}" ${c ? (x.id === c.categoryId ? "selected" : "") : (x.id === st.catFilter ? "selected" : "")}>${esc(x.name)}</option>`).join("")}</select>${fe("categoryId")}</label>
<label class="fld"><span>Описание</span><textarea class="f" name="description" rows="4" maxlength="2000">${esc(c ? c.description : "")}</textarea>${fe("description")}</label>
<label class="fld"><span>Характеристики (по одной в строке: «Название: значение»)</span><textarea class="f" name="specs" rows="3">${esc(c ? lines(c.specs) : "")}</textarea>${fe("specs")}</label>
<label class="chk"><input type="checkbox" name="isPublished" ${!c || c.isPublished ? "checked" : ""}> Опубликована (видна покупателям)</label>
<h2 style="margin-top:16px">Варианты</h2><div id="vars">${(c ? c.variants : []).map(varRow).join("")}</div>${fe("variants")}<button type="button" class="btn sm" data-act="a-addvar">${ic("plus")}Добавить вариант</button>
<div class="row2"><button class="btn p" type="submit">${c ? "Сохранить" : "Создать"}</button><button type="button" class="btn" data-act="a-cancel">${c ? "Закрыть" : "Отмена"}</button></div>
${c ? `<h2 style="margin-top:20px">Изображения (${imgs.length}/8)</h2><ul class="imgs">${imgs.map((im, i) => `<li><div class="ph"><img src="/api/img/${esc(im.id)}" alt="${esc(im.alt)}" loading="lazy"></div><div class="btns"><button type="button" class="ib" data-act="a-imgup" data-id="${esc(im.id)}" aria-label="Левее" ${i === 0 ? "disabled" : ""}>${ic("chevL")}</button><button type="button" class="ib" data-act="a-imgdown" data-id="${esc(im.id)}" aria-label="Правее" ${i === imgs.length - 1 ? "disabled" : ""}>${ic("chevR")}</button><button type="button" class="ib" data-act="a-imgdel" data-id="${esc(im.id)}" aria-label="Удалить изображение">${ic("trash")}</button></div><small>${esc(im.alt || "без подписи")} · ${im.width}×${im.height}</small></li>`).join("") || '<li style="width:auto" class="muted">Изображений пока нет — покупатели увидят заглушку.</li>'}</ul>
<label class="fld"><span>Подпись к новому изображению (необязательно)</span><input class="f" id="imgalt" maxlength="200"></label>
<label class="btn" style="cursor:pointer">${ic("plus")}Загрузить изображение<input type="file" id="imgfile" data-kind="card" accept="image/jpeg,image/png,image/webp" hidden></label><p class="muted">JPEG, PNG или WebP. Картинка автоматически уменьшается (до ~1000 px, не более ${Math.round(st.data.maxImageBytes / 1024)} КБ).</p>`
  : '<p class="muted">Изображения можно добавить после создания карточки.</p>'}</form>`;
}
function cardsHtml() {
  const cats = st.data.categories;
  if (st.editCard !== null) return cardForm(st.editCard === "new" ? null : st.data.cards.find((x) => x.id === st.editCard));
  const list = st.data.cards.filter((c) => !st.catFilter || c.categoryId === st.catFilter);
  return `<div class="row2" style="margin-top:0"><select class="f" id="catfilter" style="max-width:260px" aria-label="Категория"><option value="0">Все категории</option>${cats.map((c) => `<option value="${c.id}" ${c.id === st.catFilter ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select><button class="btn p" data-act="a-newcard">${ic("plus")}Добавить карточку</button></div>
<div class="panel"><h2>Карточки (${list.length})</h2><ul class="alist">${list.map((c, i) => `<li><div class="grow"><b>${esc(c.title)}</b><small>${esc(slugOf(c.categoryId))} · вариантов: ${c.variants.length} · фото: ${c.images.length}</small></div><span class="pill ${c.isPublished ? "on" : "off"}">${c.isPublished ? "опубликована" : "скрыта"}</span>
<button class="ib" data-act="a-cardup" data-id="${c.id}" aria-label="Выше" ${i === 0 ? "disabled" : ""}>${ic("up")}</button><button class="ib" data-act="a-carddown" data-id="${c.id}" aria-label="Ниже" ${i === list.length - 1 ? "disabled" : ""}>${ic("down")}</button><button class="ib" data-act="a-editcard" data-id="${c.id}" aria-label="Изменить ${esc(c.title)}">${ic("edit")}</button><button class="ib" data-act="a-togglecard" data-id="${c.id}" aria-label="${c.isPublished ? "Скрыть" : "Опубликовать"} ${esc(c.title)}">${ic("eye")}</button></li>`).join("") || '<li class="muted">Карточек нет.</li>'}</ul></div>`;
}

// ------------------------------------------------------------------ баннер и история
function bannerHtml() {
  const d = st.data, cur = d.banner.imageId;
  return `<div class="panel"><h2>Баннер главной страницы</h2><div class="banner" style="margin:0 0 12px"><img src="${cur ? "/api/img/" + esc(cur) : "/img/banner.jpg"}" alt="Текущий баннер"></div>
<p class="muted">${cur ? "Используется загруженный баннер." : "Используется стандартный баннер."} Рекомендуемые пропорции — 16:9 (как 1280×714).</p>
<label class="fld"><span>Описание баннера (для скринридеров)</span><input class="f" id="banalt" maxlength="200" value="${esc(d.banner.alt)}"></label>
<div class="row2"><label class="btn" style="cursor:pointer">${ic("plus")}Загрузить баннер<input type="file" id="imgfile" data-kind="banner" accept="image/jpeg,image/png,image/webp" hidden></label><button class="btn" data-act="a-bannerdef">Вернуть стандартный</button><button class="btn p" data-act="a-bansave">Сохранить описание</button></div>
${d.bannerImages.length ? `<h2 style="margin-top:20px">Загруженные баннеры</h2><ul class="imgs">${d.bannerImages.map((b) => `<li><div class="ph" style="aspect-ratio:16/9"><img src="/api/img/${esc(b.id)}" alt="" loading="lazy"></div><div class="btns"><button type="button" class="btn sm" data-act="a-bansel" data-id="${esc(b.id)}" ${b.id === cur ? "disabled" : ""}>${b.id === cur ? "Выбран" : "Выбрать"}</button><button type="button" class="ib" data-act="a-imgdel" data-id="${esc(b.id)}" aria-label="Удалить баннер">${ic("trash")}</button></div><small>${b.width}×${b.height}, ${Math.round(b.bytes / 1024)} КБ</small></li>`).join("")}</ul>` : ""}</div>`;
}
const ACT = { create: "создание", update: "изменение", delete: "удаление", reorder: "порядок", upload: "загрузка" }, ENT = { category: "Категория", card: "Карточка", image: "Изображение", banner: "Баннер" };
function auditHtml() {
  return `<div class="panel"><h2>История изменений</h2><ul class="alist audit">${st.audit.map((a) => `<li><div class="grow"><b>${ENT[a.entity] || esc(a.entity)} · ${ACT[a.action] || esc(a.action)} ${a.entity_id ? "#" + esc(a.entity_id) : ""}</b><small>${esc(a.created_at)} UTC · Telegram ID ${esc(a.actor_tg_id)}</small><br><code>${esc(JSON.stringify(a.details)).slice(0, 220)}</code></div></li>`).join("") || '<li class="muted">Записей пока нет.</li>'}</ul>${st.auditEnd ? "" : '<div class="row2"><button class="btn" data-act="a-more">Показать ещё</button></div>'}</div>`;
}

function paint() {
  if (!st.data && st.tab !== "denied") return;
  const tabs = [["cards", "Карточки"], ["cats", "Категории"], ["banner", "Баннер"], ["audit", "История"]];
  const body = st.tab === "cats" ? catsHtml() : st.tab === "banner" ? bannerHtml() : st.tab === "audit" ? auditHtml() : cardsHtml();
  const y = $("#app").scrollTop;
  main.innerHTML = `${st.flash ? `<div class="flash${st.flash.bad ? " bad" : ""}" role="alert">${esc(st.flash.msg)}</div>` : ""}<div class="atabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-act="a-tab" data-id="${k}" aria-selected="${st.tab === k}">${l}</button>`).join("")}</div>${body}`;
  $("#app").scrollTop = y;
}

// ------------------------------------------------------------------ загрузка изображений
async function prepareImage(file, maxBytes) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Допустимы только JPEG, PNG и WebP");
  const bmp = await createImageBitmap(file);
  let scale = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  for (let attempt = 0; attempt < 8; attempt++) {
    const w = Math.max(16, Math.round(bmp.width * scale)), h = Math.max(16, Math.round(bmp.height * scale));
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(bmp, 0, 0, w, h);
    for (const q of [0.86, 0.74, 0.62, 0.5]) {
      let b = await new Promise((r) => c.toBlob(r, "image/webp", q));
      if (!b || b.type !== "image/webp") b = await new Promise((r) => c.toBlob(r, "image/jpeg", q));
      if (b && b.size <= maxBytes) return b;
    }
    scale *= 0.8;
  }
  throw new Error(`Не удалось уменьшить изображение до ${Math.round(maxBytes / 1024)} КБ`);
}
async function uploadFile(input) {
  const file = input.files[0]; if (!file) return;
  st.busy = true;
  try {
    const blob = await prepareImage(file, st.data.maxImageBytes - 2048);
    const fd = new FormData();
    fd.set("file", blob, "image"); fd.set("kind", input.dataset.kind);
    if (input.dataset.kind === "card") { fd.set("cardId", String(st.editCard)); fd.set("alt", ($("#imgalt") || {}).value || ""); }
    await apiForm("/api/admin/images", fd);
    await load(); flash("Изображение загружено"); 
  } catch (e) { flash(errOf(e), true); } finally { st.busy = false; input.value = ""; paint(); }
}

// ------------------------------------------------------------------ сбор и сохранение форм
function collectCard(form) {
  const f = new FormData(form);
  const variants = [...form.querySelectorAll(".vrow")].map((r, i) => {
    const g = (k) => r.querySelector(`[data-v=${k}]`).value.trim();
    const price = g("price").replace(",", "."), stock = g("stock");
    if (price && !/^\d+(\.\d{1,2})?$/.test(price)) throw new Error(`Вариант ${i + 1}: цена — число, например 12,50`);
    if (stock && !/^\d+$/.test(stock)) throw new Error(`Вариант ${i + 1}: остаток — целое число`);
    return { ...(r.dataset.vid ? { id: Number(r.dataset.vid) } : {}), sku: g("sku"), name: g("name"), priceMinor: price ? Math.round(parseFloat(price) * 100) : null, stock: stock ? Number(stock) : null, attributes: parseAttrs(g("attrs")) };
  });
  return { categoryId: Number(f.get("categoryId")), title: String(f.get("title")).trim(), brand: String(f.get("brand")).trim(), description: String(f.get("description")).trim(), specs: parseLines(f.get("specs")), isPublished: form.querySelector("[name=isPublished]").checked, variants };
}
async function submit(form) {
  st.err = {};
  try {
    if (form.dataset.form === "cat") {
      const f = new FormData(form), id = form.dataset.id;
      const filterSchema = String(f.get("filterSchema")).split("\n").map((s) => s.trim()).filter(Boolean).map((s) => { const [key, ...rest] = s.split("|"); return { key: key.trim(), label: rest.join("|").trim() }; });
      const body = { name: String(f.get("name")).trim(), description: String(f.get("description")).trim(), isPublished: form.querySelector("[name=isPublished]").checked, filterSchema };
      await api(id ? `/api/admin/categories/${id}` : "/api/admin/categories", { method: id ? "PUT" : "POST", body });
      st.editCat = null; await load(); flash("Категория сохранена");
    } else {
      const body = collectCard(form), id = form.dataset.id;
      const r = await api(id ? `/api/admin/cards/${id}` : "/api/admin/cards", { method: id ? "PUT" : "POST", body });
      await load(); st.editCard = id ? Number(id) : r.id; flash(id ? "Карточка сохранена" : "Карточка создана — теперь можно добавить изображения");
    }
  } catch (e) {
    if (e instanceof ApiError && e.errors) { st.err = e.errors; flash("Проверьте поля формы", true); } else flash(errOf(e), true);
  }
  paint();
}

async function move(kind, id, dir) {
  const isCat = kind === "cat";
  let arr = isCat ? st.data.categories : st.data.cards.filter((c) => !st.catFilter || c.categoryId === st.catFilter);
  const ids = arr.map((x) => x.id), i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await api(isCat ? "/api/admin/categories/reorder" : "/api/admin/cards/reorder", { method: "POST", body: { ids } });
  await load();
}

async function onClick(e) {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled || st.busy) return;
  const act = el.dataset.act, id = el.dataset.id;
  try {
    if (act === "a-tab") { st.tab = id; st.editCat = st.editCard = null; st.err = {}; if (id === "audit" && !st.audit.length) await loadAudit(); }
    else if (act === "a-newcat") st.editCat = "new";
    else if (act === "a-editcat") st.editCat = Number(id);
    else if (act === "a-cancel") { st.editCat = null; st.editCard = null; st.err = {}; }
    else if (act === "a-delcat") { if (confirm("Удалить категорию? Это действие нельзя отменить.")) { await api(`/api/admin/categories/${id}`, { method: "DELETE" }); await load(); flash("Категория удалена"); } }
    else if (act === "a-catup" || act === "a-catdown") await move("cat", Number(id), act === "a-catup" ? -1 : 1);
    else if (act === "a-cardup" || act === "a-carddown") await move("card", Number(id), act === "a-cardup" ? -1 : 1);
    else if (act === "a-newcard") st.editCard = "new";
    else if (act === "a-editcard") st.editCard = Number(id);
    else if (act === "a-togglecard") { const c = st.data.cards.find((x) => x.id === Number(id)); await api(`/api/admin/cards/${id}`, { method: "PUT", body: { categoryId: c.categoryId, title: c.title, brand: c.brand, description: c.description, specs: c.specs, isPublished: !c.isPublished, variants: c.variants.map((v) => ({ id: v.id, sku: v.sku, name: v.name, priceMinor: v.priceMinor, stock: v.stock, attributes: v.attributes })) } }); await load(); flash(c.isPublished ? "Карточка скрыта" : "Карточка опубликована"); }
    else if (act === "a-addvar") { const box = $("#vars"); box.insertAdjacentHTML("beforeend", varRow(null)); box.lastElementChild.querySelector("input").focus(); return; }
    else if (act === "a-delvar") { el.closest(".vrow").remove(); return; }
    else if (act === "a-imgdel") { if (confirm("Удалить изображение?")) { await api(`/api/admin/images/${id}`, { method: "DELETE" }); await load(); flash("Изображение удалено"); } }
    else if (act === "a-imgup" || act === "a-imgdown") { const c = st.data.cards.find((x) => x.id === st.editCard), ids = c.images.map((x) => x.id), i = ids.indexOf(id), j = i + (act === "a-imgup" ? -1 : 1); [ids[i], ids[j]] = [ids[j], ids[i]]; await api(`/api/admin/cards/${c.id}/images/reorder`, { method: "POST", body: { ids } }); await load(); }
    else if (act === "a-bansel") { await api("/api/admin/banner", { method: "PUT", body: { imageId: id } }); await load(); flash("Баннер выбран"); }
    else if (act === "a-bannerdef") { await api("/api/admin/banner", { method: "PUT", body: { imageId: null } }); await load(); flash("Возвращён стандартный баннер"); }
    else if (act === "a-bansave") { await api("/api/admin/banner", { method: "PUT", body: { imageId: st.data.banner.imageId, alt: $("#banalt").value } }); await load(); flash("Описание сохранено"); }
    else if (act === "a-more") await loadAudit();
    else if (act === "a-reload") { location.reload(); return; }
    else return;
  } catch (err) { flash(errOf(err), true); }
  paint();
}

async function loadAudit() {
  const before = st.audit.length ? st.audit[st.audit.length - 1].id : "";
  const r = await api(`/api/admin/audit?limit=30${before ? "&before=" + before : ""}`);
  st.audit = st.audit.concat(r.items); st.auditEnd = r.items.length < 30;
}

async function start() {
  initTelegram();
  if (!inTelegram()) { main.innerHTML = '<div class="screen"><div><h1>Только в Telegram</h1><p>Панель администратора открывается внутри Telegram Mini App.</p></div></div>'; return; }
  try {
    const a = await authenticate(); st.me = a.user;
    if (!a.user.isAdmin) { main.innerHTML = '<div class="screen"><div><h1>Нет доступа</h1><p>Этот раздел доступен только администратору магазина.</p><a class="btn p" href="/">В магазин</a></div></div>'; return; }
    await load(); paint();
  } catch (e) {
    main.innerHTML = `<div class="screen"><div><h1>Не получилось</h1><p>${esc(errOf(e))}</p><button class="btn p" data-act="a-reload">Повторить</button></div></div>`;
  }
}
main.addEventListener("click", onClick);
main.addEventListener("submit", (e) => { e.preventDefault(); submit(e.target); });
main.addEventListener("change", (e) => {
  if (e.target.id === "catfilter") { st.catFilter = Number(e.target.value); paint(); }
  else if (e.target.id === "imgfile") uploadFile(e.target);
});
start();
