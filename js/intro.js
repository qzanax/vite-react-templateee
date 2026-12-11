import { reducedMotion } from "./util.js";

/** Короткая фирменная заставка при первом открытии. Не блокирует приложение: пропускается нажатием и закрывается по таймеру. */
export function showIntro(onDone) {
  const el = document.createElement("div");
  el.className = "intro";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Cloud Shop");
  el.innerHTML = '<div><div class="intro-mark">Cloud Shop</div><div class="intro-sub">Каталог в Telegram</div><div class="intro-line"></div></div><button type="button" class="btn sm intro-skip">Пропустить</button>';
  document.body.appendChild(el);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(t1); clearTimeout(t2);
    el.classList.add("hide");
    setTimeout(() => el.remove(), 600);
    try { onDone && onDone(); } catch { /* заставка не должна ломать приложение */ }
  };
  el.addEventListener("click", finish, { once: true });
  const t1 = setTimeout(finish, reducedMotion() ? 700 : 1900);
  const t2 = setTimeout(() => { el.remove(); }, 5000); // аварийное закрытие
  return finish;
}
