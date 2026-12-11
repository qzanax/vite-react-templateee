// Презентация магазина: единая модель времени. Состояние (какое предложение и сколько символов) вычисляется
// из момента старта, поэтому при уходе со страницы и возврате текст продолжается, а не начинается заново.
import { esc, reducedMotion } from "./util.js";

// Тексты опираются только на то, что реально есть в приложении.
export const SENTENCES = [
  "Добро пожаловать в [[Cloud Shop]].",
  "Здесь собраны [[под-системы]], [[жидкости]] и [[снюс]].",
  "Каталог разделён на категории, чтобы нужное находилось легче.",
  "[[Поиск]] ищет по названию, бренду, артикулу и характеристикам.",
  "[[Фильтры]] по цене, бренду и характеристикам помогают сузить выбор.",
  "У каждой карточки указаны [[характеристики]] и варианты.",
  "Быстрый просмотр показывает главное, не покидая каталог.",
  "Понравившееся сохраняется в [[избранное]] и ждёт вас при следующем открытии.",
  "Интерфейс подстраивается под ваш телефон и работает прямо в [[Telegram]].",
  "Сайт предназначен для посетителей [[старше 18 лет]].",
];

const T = { gap: 280, char: 30, punct: 120, hold: 2600, fade: 420 };
const parse = (s) => s.split(/(\[\[.*?\]\])/).filter(Boolean).map((x) => (x.startsWith("[[") ? { t: x.slice(2, -2), k: 1 } : { t: x, k: 0 }));

const timeline = (() => {
  let t = 0;
  return SENTENCES.map((s, i) => {
    const segs = parse(s), chars = segs.flatMap((g) => [...g.t].map((ch) => ({ ch, k: g.k })));
    const typeStart = t + T.gap;
    let c = typeStart;
    const times = chars.map((x) => { const at = c; c += /[,.;:—]/.test(x.ch) ? T.punct : T.char; return at; });
    const typeEnd = c, holdEnd = typeEnd + T.hold, end = holdEnd + T.fade;
    const o = { i, segs, chars, times, start: t, typeStart, typeEnd, holdEnd, end };
    t = end;
    return o;
  });
})();
export const CYCLE = timeline[timeline.length - 1].end;

const model = { t0: performance.now(), hiddenAt: 0 };
// Пока приложение скрыто (свёрнуто), время презентации замораживается.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) model.hiddenAt = performance.now();
  else if (model.hiddenAt) { model.t0 += performance.now() - model.hiddenAt; model.hiddenAt = 0; }
});

export function stateAt(now = performance.now()) {
  const t = (((now - model.t0) % CYCLE) + CYCLE) % CYCLE;
  const s = timeline.find((x) => t < x.end) || timeline[0];
  if (t < s.typeStart) return { i: s.i, phase: "gap", n: 0, next: s.typeStart - t };
  if (t < s.typeEnd) {
    let n = 0;
    while (n < s.times.length && s.times[n] <= t) n++;
    return { i: s.i, phase: "type", n, next: (n < s.times.length ? s.times[n] : s.typeEnd) - t };
  }
  if (t < s.holdEnd) return { i: s.i, phase: "hold", n: s.chars.length, next: s.holdEnd - t };
  return { i: s.i, phase: "fade", n: s.chars.length, next: s.end - t };
}

const wordHtml = (segs) => segs.map((g) => (g.k ? `<span class="k">${esc(g.t)}</span>` : esc(g.t))).join("");

export function presentationHtml() {
  if (reducedMotion()) {
    return `<section class="pres static" aria-label="О магазине"><ul>${timeline.map((s) => `<li>${wordHtml(s.segs)}</li>`).join("")}</ul></section>`;
  }
  return `<section class="pres" aria-label="О магазине"><ul class="sr">${SENTENCES.map((t) => `<li>${esc(t.replace(/\[\[|\]\]/g, ""))}</li>`).join("")}</ul>
<div class="pres-stack" aria-hidden="true">${timeline.map((s) => `<p class="pres-ghost">${wordHtml(s.segs)}</p>`).join("")}<p class="pres-live" id="pres-live"></p></div>
<div class="pres-dots" aria-hidden="true">${SENTENCES.map(() => "<i></i>").join("")}</div></section>`;
}

/** Подключает анимацию к уже вставленному в DOM блоку. Возвращает функцию очистки (таймеры, наблюдатель, обработчик). */
export function mountPresentation(root) {
  const live = root.querySelector("#pres-live");
  if (!live) return () => {};
  const dots = [...root.querySelectorAll(".pres-dots i")];
  let timer = 0, cur = -1, nodes = [], shown = 0, io = null, dead = false;

  const build = (i) => {
    const s = timeline[i];
    live.className = "pres-live";
    live.innerHTML = s.segs.map((g) => {
      const inner = [...g.t].map((ch) => `<span class="ch">${esc(ch)}</span>`).join("");
      return g.k ? `<span class="k">${inner}</span>` : inner;
    }).join("");
    nodes = [...live.querySelectorAll(".ch")];
    shown = 0; cur = i;
    dots.forEach((d, j) => d.classList.toggle("on", j === i));
  };
  const apply = (n) => { for (; shown < n; shown++) nodes[shown].classList.add("on"); };

  const tick = (first) => {
    timer = 0;
    if (dead) return;
    const st = stateAt();
    if (st.i !== cur) {
      build(st.i);
      if (first) { live.classList.add("instant"); }
    }
    if (st.phase === "fade") live.classList.add("out"); else live.classList.remove("out");
    apply(st.n);
    if (first) requestAnimationFrame(() => live.classList.remove("instant"));
    timer = setTimeout(tick, Math.max(16, st.next));
  };
  const stop = () => { if (timer) { clearTimeout(timer); timer = 0; } };
  const go = () => { if (!timer && !dead && !document.hidden) tick(cur === -1); };
  const onVis = () => { if (document.hidden) stop(); else go(); };
  document.addEventListener("visibilitychange", onVis);
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver((es) => { if (es[0].isIntersecting) go(); else stop(); });
    io.observe(root.querySelector(".pres"));
  } else go();
  return () => { dead = true; stop(); document.removeEventListener("visibilitychange", onVis); if (io) io.disconnect(); };
}
