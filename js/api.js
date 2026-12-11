import { getInitData, inTelegram } from "./telegram.js";

export class ApiError extends Error {
  constructor(status, code, message, errors) { super(message); this.status = status; this.code = code; this.errors = errors; }
}

let token = null;
let authInflight = null;
let catalogCache = null; // { etag, data } — только в памяти

async function request(path, { method = "GET", body, form, signal, timeout = 12000, auth = true, headers = {}, keepalive = false } = {}) {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeout);
  const onAbort = () => ctl.abort();
  if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener("abort", onAbort, { once: true }); }
  try {
    const h = { ...headers };
    if (auth && token) h.authorization = `Bearer ${token}`;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { h["content-type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch(path, { method, headers: h, body: payload, signal: ctl.signal, keepalive, credentials: "same-origin" });
    if (res.status === 304) return { notModified: true, etag: res.headers.get("etag") };
    const isJson = (res.headers.get("content-type") || "").includes("json");
    const data = isJson ? await res.json().catch(() => null) : null;
    if (!res.ok) {
      const e = (data && data.error) || {};
      throw new ApiError(res.status, e.code || "http_error", e.message || `Ошибка ${res.status}`, e.errors);
    }
    return { data, etag: res.headers.get("etag") };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e && e.name === "AbortError") {
      if (timedOut) throw new ApiError(0, "timeout", "Сервер долго не отвечает. Проверьте соединение.");
      throw e; // отмена вызывающим кодом
    }
    throw new ApiError(0, "offline", "Нет соединения с сервером.");
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}

export async function authenticate() {
  if (authInflight) return authInflight;
  authInflight = (async () => {
    if (!inTelegram()) throw new ApiError(0, "not_in_telegram", "Откройте приложение через Telegram.");
    const r = await request("/api/auth/telegram", { method: "POST", body: { initData: getInitData() }, auth: false });
    token = r.data.token;
    return r.data;
  })();
  try { return await authInflight; } finally { authInflight = null; }
}

/** Запрос с автоматической повторной авторизацией (401) и одним повтором GET при сетевой ошибке. */
export async function api(path, opts = {}) {
  const run = async () => {
    try { return (await request(path, opts)).data; }
    catch (e) {
      if (e instanceof ApiError && e.status === 0 && e.code === "offline" && (opts.method || "GET") === "GET" && !opts._r) {
        await new Promise((r) => setTimeout(r, 500));
        opts = { ...opts, _r: 1 };
        return (await request(path, opts)).data;
      }
      throw e;
    }
  };
  try { return await run(); }
  catch (e) {
    if (e instanceof ApiError && e.status === 401 && opts.auth !== false && !opts._a && inTelegram()) {
      token = null;
      await authenticate();
      opts = { ...opts, _a: 1 };
      return await run();
    }
    throw e;
  }
}

export async function fetchCatalog({ signal } = {}) {
  const r = await (async () => {
    try { return await request("/api/catalog", { signal, headers: catalogCache ? { "if-none-match": catalogCache.etag } : {} }); }
    catch (e) {
      if (e instanceof ApiError && e.status === 401 && inTelegram()) { token = null; await authenticate(); return request("/api/catalog", { signal }); }
      throw e;
    }
  })();
  if (r.notModified && catalogCache) return catalogCache.data;
  catalogCache = { etag: r.etag, data: r.data };
  return r.data;
}

export const hasToken = () => !!token;
export const apiForm = (path, form, opts = {}) => api(path, { method: "POST", form, timeout: 30000, ...opts });
