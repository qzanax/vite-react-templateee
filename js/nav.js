// Нижняя панель Liquid Glass: стеклянный индикатор («пузырь») над активной вкладкой, перетаскивание жестом, упругая фиксация.
import { $, $$, clamp } from "./util.js";
import { go, tabOf } from "./router.js";
import { haptic } from "./telegram.js";

const DEST = ["/", "/all", "/fav", "/cart"];

export function initNav() {
  const bar = $("#bnav"), bub = $("#bub"), btns = $$("#bitems [data-tab]");
  const mq = matchMedia("(prefers-reduced-motion: reduce)");
  const st = { act: 0, at: undefined, w: 0, bw: 0, left: 0, c: [], down: false, drag: false, sx: 0, pid: null, tx: 0, x: 0, raf: 0, lt: 0 };

  const geo = () => {
    if (getComputedStyle(bar).display === "none") return false;
    const br = bar.getBoundingClientRect();
    st.bw = br.width; st.left = br.left;
    st.c = btns.map((b) => { const r = b.getBoundingClientRect(); return r.left - br.left + r.width / 2; });
    st.w = btns[0].getBoundingClientRect().width - 6;
    bub.style.width = st.w + "px";
    return true;
  };
  // Положение и масштаб задаются отдельными свойствами translate/scale: движение и «нажатие» имеют свои кривые.
  const set = (x, sx, sy, s) => {
    const half = (st.w * s * sx) / 2 + 2;
    x = clamp(x, half, st.bw - half);
    st.x = x;
    bub.style.translate = (x - st.w / 2).toFixed(2) + "px 0";
    bub.style.scale = (s * sx).toFixed(4) + " " + (s * sy).toFixed(4);
  };
  const to = (i, spring) => {
    st.at = i;
    bub.style.transition = mq.matches ? "none" : spring
      ? "translate .5s cubic-bezier(.3,1.3,.45,1), scale .42s cubic-bezier(.3,1.5,.45,1), opacity .24s"
      : "translate .42s cubic-bezier(.34,1.16,.5,1), scale .2s cubic-bezier(.22,.8,.24,1), opacity .24s";
    set(st.c[i], 1, 1, st.down ? 1.16 : 1);
  };
  const appear = (i) => {
    bub.style.transition = "none"; set(st.c[i], 1, 1, 1); void bub.offsetWidth;
    bub.style.transition = mq.matches ? "none" : "opacity .24s";
    bar.classList.remove("off"); st.at = i;
  };
  const near = (x) => st.c.reduce((b, c, i) => (Math.abs(c - x) < Math.abs(st.c[b] - x) ? i : b), 0);
  const mark = () => btns.forEach((b, i) => { if (i === st.act) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });

  /** Синхронизация с маршрутом. Если активной вкладки нет (например, страница «Поиск»), пузырь плавно скрывается. */
  function sync(path) {
    st.act = tabOf(path);
    mark();
    if (!geo()) return;
    if (st.act < 0) { bar.classList.add("off"); st.at = -1; return; }
    if (st.down || st.at === st.act) { bar.classList.remove("off"); return; }
    if (st.at === -1 || st.at === undefined) appear(st.act); else to(st.act, false);
  }

  const loop = (t) => {
    if (!st.drag) { st.raf = 0; return; }
    const dt = Math.max(1, t - st.lt); st.lt = t;
    bub.style.transition = "none";
    const nx = st.x + (st.tx - st.x) * 0.32, v = ((nx - st.x) / dt) * 1000;
    const stretch = mq.matches ? 0 : Math.min(0.16, Math.abs(v) / 5000);
    set(nx, 1 + stretch, 1 - stretch * 0.7, 1.16);
    st.raf = requestAnimationFrame(loop);
  };
  const end = (e, cancel) => {
    if (e.pointerId !== st.pid) return;
    const idx = st.drag ? near(st.tx) : near(e.clientX - st.left);
    st.down = false; st.drag = false; cancelAnimationFrame(st.raf); st.raf = 0; bar.classList.remove("press"); st.pid = null;
    try { bar.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (cancel) { if (st.act < 0) { bar.classList.add("off"); st.at = -1; } else to(st.act, true); return; }
    to(idx, true); haptic("light"); go(DEST[idx]);
  };
  const onDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!geo()) return;
    st.down = true; st.drag = false; st.sx = e.clientX; st.pid = e.pointerId;
    try { bar.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    bar.classList.add("press");
    st.tx = e.clientX - st.left;
    const i = near(st.tx);
    if (st.at === -1 || st.at === undefined) appear(i);
    to(i, false);
  };
  const onMove = (e) => {
    if (!st.down || e.pointerId !== st.pid) return;
    const lx = e.clientX - st.left;
    if (!st.drag && Math.abs(e.clientX - st.sx) > 6) { st.drag = true; st.lt = performance.now(); if (!st.raf) st.raf = requestAnimationFrame(loop); }
    if (st.drag) {
      let px = clamp(lx, st.c[0], st.c[st.c.length - 1]);
      const k = near(px), d = Math.abs(px - st.c[k]), r = st.w * 0.5;
      if (d < r) px += (st.c[k] - px) * 0.35 * (1 - d / r); // мягкое притяжение к центру ближайшей вкладки
      st.tx = px;
    }
  };
  const onUp = (e) => end(e, false), onCancel = (e) => end(e, true);
  const onKey = (i) => (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(DEST[i]); } };
  const keyHandlers = btns.map((_, i) => onKey(i));
  const noMenu = (e) => e.preventDefault();

  bar.addEventListener("pointerdown", onDown); bar.addEventListener("pointermove", onMove);
  bar.addEventListener("pointerup", onUp); bar.addEventListener("pointercancel", onCancel); bar.addEventListener("contextmenu", noMenu);
  btns.forEach((b, i) => b.addEventListener("keydown", keyHandlers[i]));
  let rz = 0;
  const onResize = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (!geo() || st.act < 0) return; bub.style.transition = "none"; set(st.c[st.act], 1, 1, 1); }); };
  window.addEventListener("resize", onResize); window.addEventListener("orientationchange", onResize);
  let ro = null; if (window.ResizeObserver) { ro = new ResizeObserver(onResize); ro.observe(bar); }

  return { sync, destroy() {
    bar.removeEventListener("pointerdown", onDown); bar.removeEventListener("pointermove", onMove); bar.removeEventListener("pointerup", onUp); bar.removeEventListener("pointercancel", onCancel); bar.removeEventListener("contextmenu", noMenu);
    btns.forEach((b, i) => b.removeEventListener("keydown", keyHandlers[i]));
    window.removeEventListener("resize", onResize); window.removeEventListener("orientationchange", onResize); if (ro) ro.disconnect(); cancelAnimationFrame(st.raf); cancelAnimationFrame(rz);
  } };
}
