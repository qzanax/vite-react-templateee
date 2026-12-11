// Интеграция с Telegram Mini Apps (https://core.telegram.org/bots/webapps).
const tg = window.Telegram && window.Telegram.WebApp;

/** Приложение открыто внутри Telegram и получило подписанные данные. Это НЕ доказательство личности: проверка выполняется на сервере. */
export const inTelegram = () => !!(tg && typeof tg.initData === "string" && tg.initData.length > 0);
export const getInitData = () => (tg && tg.initData) || "";
export const platform = () => (tg && tg.platform) || "unknown";
export const tgVersionAtLeast = (v) => { try { return !!(tg && tg.isVersionAtLeast && tg.isVersionAtLeast(v)); } catch { return false; } };

const root = document.documentElement;
const px = (n) => `${Math.max(0, Number(n) || 0)}px`;

function applyViewport() {
  const h = (tg && (tg.viewportStableHeight || tg.viewportHeight)) || window.innerHeight;
  root.style.setProperty("--app-h", `${Math.round(h)}px`);
  const sa = (tg && tg.safeAreaInset) || {}, ca = (tg && tg.contentSafeAreaInset) || {};
  root.style.setProperty("--tg-sa-t", px((sa.top || 0) + (ca.top || 0)));
  root.style.setProperty("--tg-sa-b", px(sa.bottom || 0));
}

let backHandler = null;
const onBack = () => { if (backHandler) backHandler(); };

export function initTelegram() {
  root.dataset.tg = tg ? "1" : "0";
  applyViewport();
  if (!tg) { window.addEventListener("resize", applyViewport, { passive: true }); return; }
  try { tg.ready(); } catch { /* ignore */ }
  try { tg.expand(); } catch { /* ignore */ }
  // Запрещаем «закрытие свайпом вниз», чтобы прокрутка списка не сворачивала приложение (Bot API 7.7+)
  try { if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); } catch { /* ignore */ }
  // Фирменная тёмная тема остаётся при любой теме Telegram; Telegram получает наши цвета панелей.
  for (const [fn, color] of [["setHeaderColor", "#08090d"], ["setBackgroundColor", "#08090d"], ["setBottomBarColor", "#08090d"]]) {
    try { if (tg[fn]) tg[fn](color); } catch { /* ignore */ }
  }
  root.dataset.tgScheme = tg.colorScheme || "dark";
  const ev = (name, fn) => { try { tg.onEvent(name, fn); } catch { /* ignore */ } };
  ev("viewportChanged", applyViewport);
  ev("safeAreaChanged", applyViewport);
  ev("contentSafeAreaChanged", applyViewport);
  ev("themeChanged", () => { root.dataset.tgScheme = tg.colorScheme || "dark"; });
  window.addEventListener("resize", applyViewport, { passive: true });
}

/** Системная кнопка «Назад»: один обработчик, показывается на внутренних страницах. */
export function setBack(visible, handler) {
  backHandler = handler || backHandler;
  if (!tg || !tg.BackButton) return;
  try {
    tg.BackButton.offClick(onBack);
    if (visible) { tg.BackButton.onClick(onBack); tg.BackButton.show(); } else tg.BackButton.hide();
  } catch { /* ignore */ }
}

export function haptic(kind = "light") {
  try { if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred(kind); } catch { /* ignore */ }
}

export function lowEndDevice() {
  const mem = navigator.deviceMemory, cores = navigator.hardwareConcurrency || 8;
  return !!((mem && mem <= 2) || (cores <= 4 && /Android/i.test(navigator.userAgent)));
}
