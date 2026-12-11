import { esc } from "../util.js";
import { S } from "../store.js";
import { presentationHtml, mountPresentation } from "../presentation.js";
import { cardHtml } from "../ui/card.js";

export function recentHtml(excludeId) {
  const ps = (S.settings.recent || []).map((id) => S.catalog.byId.get(id)).filter((p) => p && p.id !== excludeId);
  if (!ps.length) return "";
  return `<section aria-labelledby="rv" style="margin-top:36px"><h2 class="sec" id="rv" style="margin-bottom:14px">Недавно просмотренные</h2><div class="rail">${ps.map(cardHtml).join("")}</div></section>`;
}

export function homeView() {
  const c = S.catalog;
  const src = c.banner.imageId ? `/api/img/${esc(c.banner.imageId)}` : "/img/banner.jpg";
  const contact = ""; // контакты магазина можно добавить через настройки в будущем
  return {
    html: `<div class="wrap"><h1 class="sr">${esc(c.storeName)}</h1><div class="banner"><img src="${src}" alt="${esc(c.banner.alt || c.storeName)}" width="1280" height="714" fetchpriority="high" decoding="async"></div>${presentationHtml()}${recentHtml()}${contact}</div>`,
    mount(root) {
      const img = root.querySelector(".banner img");
      if (img) img.addEventListener("error", () => { if (img.src.indexOf("/img/banner.jpg") === -1) img.src = "/img/banner.jpg"; else img.remove(); }, { once: true });
      return mountPresentation(root);
    },
  };
}
