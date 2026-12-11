// Одностраничная маршрутизация на hash + собственный стек (работает и когда history API ограничен в WebView).
import { setBack } from "./telegram.js";
import { $ } from "./util.js";

const routes = [];
let CUR = "/";
let cleanup = null;
let stack = [];
let prevTab = 0;
let after = null;
let current = null;
let lastPath = null;

export const cur = () => CUR;
export const onAfterRender = (fn) => { after = fn; };

export function route(pattern, factory) {
  const keys = [];
  const re = new RegExp("^" + pattern.replace(/:([a-z]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "/?$");
  routes.push({ re, keys, factory });
}

export function tabOf(path) {
  if (path === "/" || path === "") return 0;
  if (/^\/(all|c\/|p\/)/.test(path)) return 1;
  if (path === "/fav") return 2;
  if (path === "/cart") return 3;
  return -1; // например, «Поиск» — отдельный раздел, которого нет в нижней панели
}

function match(path) {
  for (const r of routes) {
    const m = r.re.exec(path);
    if (m) { const params = {}; r.keys.forEach((k, i) => { try { params[k] = decodeURIComponent(m[i + 1]); } catch { params[k] = m[i + 1]; } }); return { r, params }; }
  }
  return null;
}
export const isKnown = (p) => !!match(p);

export function hashPath() {
  try {
    const h = location.hash.replace(/^#/, "");
    const r = sessionStorage.getItem("cs.route");
    const p = r && sessionStorage.getItem("cs.hash") === location.hash ? r : (h || r || "/");
    return /^\/[a-zA-Z0-9/_\-.]*$/.test(p) && isKnown(p) ? p : "/";
  } catch { return "/"; }
}

function persist(path) {
  try { sessionStorage.setItem("cs.route", path); sessionStorage.setItem("cs.hash", location.hash); } catch { /* ignore */ }
}

/** Перерисовать текущую страницу. keep=true — без анимации появления и без прокрутки вверх (обновление данных). */
export function render({ keep = false } = {}) {
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const m = match(CUR);
  const path = CUR;
  const main = $("#main"), app = $("#app");
  const scroll = keep ? app.scrollTop : 0;
  let v;
  const prev = lastPath; lastPath = path;
  try { v = m ? m.r.factory(m.params, { prev, keep }) : { html: '<div class="wrap empty"><div class="ei"></div><b>Страница не найдена</b><p><a class="btn p" href="#/">На главную</a></p></div>' }; }
  catch (e) { console.error(e); v = { html: '<div class="wrap empty"><b>Не удалось показать страницу</b><p><a class="btn p" href="#/">На главную</a></p></div>' }; }
  current = v;
  main.innerHTML = v.html;
  if (!keep) {
    const nt = tabOf(path), dx = nt < 0 || prevTab < 0 || nt === prevTab ? 0 : nt > prevTab ? 16 : -16;
    main.style.setProperty("--dx", dx + "px");
    main.style.setProperty("--dy", dx ? "0px" : "10px");
    prevTab = nt;
    main.classList.remove("in"); void main.offsetWidth; main.classList.add("in");
  }
  app.scrollTo(0, scroll);
  if (v.mount) cleanup = v.mount(main) || null;
  setBack(path !== "/", back);
  if (after) after(path, keep);
}

export function go(path, { replace = false } = {}) {
  if (!/^\/[a-zA-Z0-9/_\-.%]*$/.test(path)) path = "/";
  if (path === CUR) { render(); return; }
  if (!replace) stack.push(CUR);
  CUR = path;
  try { history[replace ? "replaceState" : "pushState"](null, "", "#" + path); } catch { /* history может быть заблокирован */ }
  persist(path);
  render();
}

export function back() {
  const p = stack.pop() || "/";
  CUR = p;
  try { history.replaceState(null, "", "#" + p); } catch { /* ignore */ }
  persist(p);
  render();
}

export function startRouter(initial) {
  CUR = initial && isKnown(initial) ? initial : hashPath();
  try { history.replaceState(null, "", "#" + CUR); } catch { /* ignore */ }
  persist(CUR);
  const sync = () => { CUR = hashPath(); stack.pop(); render(); };
  window.addEventListener("popstate", sync);
  window.addEventListener("hashchange", sync);
  render();
}
