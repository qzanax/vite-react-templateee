import { $, LS, esc } from "./util.js";
import { initTelegram, inTelegram, lowEndDevice } from "./telegram.js";
import { authenticate, ApiError } from "./api.js";
import { S, subscribe, applyBootstrap, refreshCatalog, loadCachedCatalog, patchSettings, flushSettings, cartQty } from "./store.js";
import { route, startRouter, render, onAfterRender, hashPath, go, cur } from "./router.js";
import { initNav } from "./nav.js";
import { initActions } from "./actions.js";
import { showIntro } from "./intro.js";
import { showAgeGate } from "./ui/overlays.js";
import { homeView } from "./views/home.js";
import { catalogView } from "./views/catalog.js";
import { productView } from "./views/product.js";
import { favoritesView, cartView, searchView } from "./views/lists.js";

let nav = null;

function outsideTelegram() {
  document.body.innerHTML = '<div class="screen"><div><h1>Cloud Shop</h1><p>Это приложение работает внутри Telegram. Откройте его через бота — кнопкой меню или ссылкой, которую вам прислал владелец магазина.</p></div></div>';
}

function applyFx() {
  const m = S.settings.lowEffects;
  document.documentElement.dataset.fx = m === "on" ? "low" : m === "off" ? "full" : lowEndDevice() ? "low" : "full";
  const sel = $("#fxsel");
  if (sel) sel.value = m;
}

function updateBadges() {
  const set = (id, n) => {
    const e = $(id); if (!e) return;
    const t = n > 99 ? "99+" : String(n);
    if (n && e.textContent !== t) { e.classList.remove("bump"); void e.offsetWidth; e.classList.add("bump"); }
    e.hidden = !n; e.textContent = t;
  };
  const f = S.favorites.length, c = cartQty();
  set("#fc", f); set("#bf", f); set("#bc", c);
  const lf = f ? `Избранное, карточек: ${f}` : "Избранное", lc = c ? `Корзина, единиц: ${c}` : "Корзина";
  const a = $("#bf"), b = $("#bc"), h = $("#fc");
  if (a) a.parentElement.setAttribute("aria-label", lf);
  if (b) b.parentElement.setAttribute("aria-label", lc);
  if (h) h.parentElement.setAttribute("aria-label", lf);
}

function setNetBar(show) {
  let bar = $("#netbar");
  if (show && !bar) { bar = document.createElement("div"); bar.id = "netbar"; bar.className = "netbar"; bar.setAttribute("role", "status"); bar.textContent = "Нет соединения с сервером: показаны сохранённые данные."; $("#app").prepend(bar); }
  else if (!show && bar) bar.remove();
}

function skeleton() {
  $("#main").innerHTML = '<div class="wrap" aria-busy="true" aria-label="Загрузка"><div class="skel" style="aspect-ratio:1280/714;border-radius:18px"></div><div class="skel" style="height:150px;margin-top:28px;border-radius:20px"></div></div>';
}

function errorScreen(e) {
  const expired = e instanceof ApiError && (e.code === "init_data_expired" || e.code === "bad_signature" || e.code === "bad_init_data");
  const msg = expired ? "Данные входа устарели. Закройте приложение и откройте его заново из бота."
    : e instanceof ApiError && e.status === 0 ? "Нет соединения с сервером. Проверьте интернет и попробуйте ещё раз."
    : e instanceof ApiError && e.status === 503 ? "Сервер временно недоступен. Попробуйте позже."
    : "Не удалось загрузить приложение. Попробуйте ещё раз.";
  $("#main").innerHTML = `<div class="screen"><div><h1>Не получилось</h1><p>${esc(msg)}</p>${expired ? "" : '<button type="button" class="btn p" data-act="retry">Повторить</button>'}</div></div>`;
}

function registerRoutes() {
  route("/", () => homeView());
  route("/all", (p, o) => catalogView(p, o));
  route("/c/:slug", (p, o) => catalogView(p, o));
  route("/p/:slug", (p, o) => productView(p, o));
  route("/fav", () => favoritesView());
  route("/cart", () => cartView());
  route("/search", () => searchView());
}

function startApp() {
  S.phase = "ready";
  applyFx(); updateBadges();
  const explicit = location.hash.replace(/^#/, "") ? hashPath() : null;
  startRouter(explicit || (S.settings.lastRoute && S.settings.lastRoute !== "/" ? S.settings.lastRoute : "/"));
}

async function boot() {
  const fast = LS.get("cs.age") === 1 && loadCachedCatalog(); // быстрый старт из сохранённого каталога (если возраст уже подтверждался)
  const denied = (() => { try { return sessionStorage.getItem("cs.denied") === "1"; } catch { return false; } })();
  if (denied) { showAgeGate({ denied: true }); return; }
  if (fast) startApp(); else skeleton();
  try {
    const auth = await authenticate();
    applyBootstrap(auth);
    setNetBar(false);
    const changed = await refreshCatalog();
    if (!fast) startApp(); else { applyFx(); updateBadges(); if (changed || true) render({ keep: true }); }
    const adminLink = $("#adminlink"); if (adminLink) adminLink.hidden = !(S.me && S.me.isAdmin);
    if (!S.settings.ageConfirmedAt) showAgeGate();
    if (!S.settings.introSeen) patchSettings({ introSeen: true });
  } catch (e) {
    console.error("[boot]", e && e.code, e && e.message);
    if (fast && e instanceof ApiError && (e.status === 0 || e.status >= 500)) { setNetBar(true); S.offline = true; }
    else errorScreen(e);
  }
}

function main() {
  initTelegram();
  if (!inTelegram()) { outsideTelegram(); return; }
  if (!LS.get("cs.intro")) showIntro(() => LS.set("cs.intro", 1));
  registerRoutes();
  nav = initNav();
  initActions();
  onAfterRender((path, keep) => {
    nav.sync(path);
    updateBadges();
    if (!keep && S.phase === "ready" && S.settings.lastRoute !== path) patchSettings({ lastRoute: path });
  });
  subscribe((t) => {
    updateBadges();
    if (t === "fav") {
      for (const b of document.querySelectorAll(".fav")) {
        const on = S.favorites.includes(Number(b.dataset.id));
        if (b.classList.contains("on") !== on) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.classList.add("pop"); setTimeout(() => b.classList.remove("pop"), 340); }
      }
      if (cur() === "/fav") render({ keep: true });
    }
    if (t === "cart" && cur() === "/cart") render({ keep: true });
  });
  document.addEventListener("change", (e) => { if (e.target && e.target.id === "fxsel") { patchSettings({ lowEffects: e.target.value }); applyFx(); } });
  document.addEventListener("cs:retry", () => { skeleton(); boot(); });
  window.addEventListener("online", () => { if (S.offline) { S.offline = false; boot(); } });
  boot();
}

main();
