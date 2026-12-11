// Единый обработчик нажатий для всего приложения (делегирование): ни один экран не навешивает собственные обработчики на каждую кнопку.
import { $ } from "./util.js";
import { S, cartAdd, cartSet, cartClear, toggleFav, confirmAge } from "./store.js";
import { go, render, back } from "./router.js";
import { haptic } from "./telegram.js";
import { closeOverlay, openDrawer, openQuickView, openOverlay, setQvVariant, qvState, refreshQv, toast, showAgeGate, hideAgeGate, gateError } from "./ui/overlays.js";
import { selectImage } from "./views/product.js";
import { setConfirmClear } from "./views/lists.js";
import { setPendingQuery } from "./views/catalog.js";

const onCart = () => render({ keep: true });

function addSku(sku) {
  const r = cartAdd(sku), v = S.catalog.bySku.get(sku);
  if (!r.ok) { toast(r.msg, { bad: true }); return false; }
  haptic("light");
  toast(`Добавлено в корзину: ${v.p.name}${v.p.v.length > 1 ? " · " + v.name : ""}`);
  return true;
}

const handlers = {
  odrawer: () => openDrawer(),
  close: () => closeOverlay(),
  qv: (el) => openQuickView(el.dataset.id),
  qvvar: (el) => setQvVariant(el.dataset.id),
  qvadd: () => { if (addSku(qvState().sku)) closeOverlay(); },
  fav: (el) => {
    haptic("light");
    toggleFav(Number(el.dataset.id)).catch((e) => toast(e.code === "offline" || e.code === "timeout" ? "Нет соединения — изменение не сохранено." : (e.message || "Не удалось сохранить"), { bad: true }));
  },
  add: (el) => { addSku(el.dataset.id); },
  qty: (el) => {
    const sku = el.dataset.id, d = Number(el.dataset.d), it = S.cart.find((i) => i.sku === sku);
    if (!it) return;
    const r = cartSet(sku, it.q + d);
    if (r.msg) toast(r.msg, { bad: true }); else if (it.q + d < 1) toast("Позиция удалена");
  },
  rm: (el) => { cartSet(el.dataset.id, 0); toast("Позиция удалена"); },
  clear: () => { setConfirmClear(true); onCart(); },
  clearno: () => { setConfirmClear(false); onCart(); },
  clearyes: () => { setConfirmClear(false); cartClear(); toast("Корзина очищена"); },
  img: (el) => selectImage(Number(el.dataset.i)),
  age: async (el) => {
    el.disabled = true;
    try { await confirmAge(); hideAgeGate(); render({ keep: true }); }
    catch (e) { el.disabled = false; gateError(e.code === "offline" ? "Нет соединения. Попробуйте ещё раз." : (e.message || "Не удалось сохранить подтверждение")); }
  },
  noage: () => { try { sessionStorage.setItem("cs.denied", "1"); } catch { /* ignore */ } S.ageDenied = true; showAgeGate({ denied: true }); },
  retry: () => document.dispatchEvent(new CustomEvent("cs:retry")),
  back: () => back(),
};

export function initActions() {
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.classList && t.classList.contains("ov")) { closeOverlay(); return; }
    const a = t.closest && t.closest('a[href^="#/"]');
    if (a && !(e.metaKey || e.ctrlKey || e.shiftKey || e.button)) {
      e.preventDefault();
      if (a.dataset.q) setPendingQuery(a.dataset.q);
      closeOverlay(true);
      go(a.getAttribute("href").slice(1));
      return;
    }
    const el = t.closest && t.closest("[data-act]");
    if (!el || el.disabled) return;
    const h = handlers[el.dataset.act];
    if (h) h(el);
  });
  document.addEventListener("cs:cart", onCart);
}
