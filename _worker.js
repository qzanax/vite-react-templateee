// functions/_lib/http.js
var HttpError = class extends Error {
  constructor(status, code, message, errors) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
};
var DbError = class extends Error {
};
var BASE_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer"
};
var json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, ...headers } });
var errorResponse = (e) => json({ error: { code: e.code, message: e.message, ...e.errors ? { errors: e.errors } : {} } }, e.status);
async function readJson(request, maxBytes = 32768) {
  const ct = request.headers.get("content-type") || "";
  if (!/^application\/json\b/i.test(ct)) throw new HttpError(415, "unsupported_media_type", "\u041E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F application/json");
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new HttpError(413, "payload_too_large", "\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u043E\u043B\u044C\u0448\u043E\u0439 \u0437\u0430\u043F\u0440\u043E\u0441");
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBytes) throw new HttpError(413, "payload_too_large", "\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u043E\u043B\u044C\u0448\u043E\u0439 \u0437\u0430\u043F\u0440\u043E\u0441");
  try {
    const v = JSON.parse(new TextDecoder().decode(buf));
    if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Error("not object");
    return v;
  } catch {
    throw new HttpError(400, "bad_json", "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 JSON");
  }
}
var buckets = /* @__PURE__ */ new Map();
function rateLimit(key, limit, windowMs, now = Date.now()) {
  if (buckets.size > 5e3) {
    for (const [k, b2] of buckets) if (b2.reset <= now) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || b.reset <= now) {
    buckets.set(key, { n: 1, reset: now + windowMs });
    return;
  }
  b.n += 1;
  if (b.n > limit) throw new HttpError(429, "rate_limited", "\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u043D\u043E\u0433\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u043E\u0432. \u041F\u043E\u0434\u043E\u0436\u0434\u0438\u0442\u0435 \u043D\u0435\u043C\u043D\u043E\u0433\u043E.");
}

// functions/_lib/db.js
function wrap(fn) {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      const msg = String(e && e.message || e);
      if (/UNIQUE constraint failed/i.test(msg)) {
        const err = new DbError("unique");
        err.unique = true;
        throw err;
      }
      if (/FOREIGN KEY constraint failed/i.test(msg)) {
        const err = new DbError("fk");
        err.fk = true;
        throw err;
      }
      console.error("[db]", msg.slice(0, 300));
      throw new DbError("db_unavailable");
    }
  };
}
function makeDb(d1) {
  if (!d1) throw new DbError("db_unavailable");
  return {
    first: wrap((sql, ...b) => d1.prepare(sql).bind(...b).first()),
    all: wrap(async (sql, ...b) => (await d1.prepare(sql).bind(...b).all()).results || []),
    run: wrap((sql, ...b) => d1.prepare(sql).bind(...b).run()),
    batch: wrap((stmts) => d1.batch(stmts.map(([sql, ...b]) => d1.prepare(sql).bind(...b))))
  };
}

// functions/_lib/util.js
var enc = new TextEncoder();
var toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
function b64url(input) {
  const bytes = typeof input === "string" ? enc.encode(input) : new Uint8Array(input);
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(str) {
  const s = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - str.length % 4) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function hmacSha256(key, data) {
  const raw = typeof key === "string" ? enc.encode(key) : key;
  const k = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, typeof data === "string" ? enc.encode(data) : data);
}
async function sha256Hex(bytes) {
  return toHex(await crypto.subtle.digest("SHA-256", bytes));
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function randomId(bytes = 16) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}
function bytesToBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return btoa(s);
}
function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
var TRANSLIT = { \u0430: "a", \u0431: "b", \u0432: "v", \u0433: "g", \u0434: "d", \u0435: "e", \u0451: "e", \u0436: "zh", \u0437: "z", \u0438: "i", \u0439: "y", \u043A: "k", \u043B: "l", \u043C: "m", \u043D: "n", \u043E: "o", \u043F: "p", \u0440: "r", \u0441: "s", \u0442: "t", \u0443: "u", \u0444: "f", \u0445: "h", \u0446: "c", \u0447: "ch", \u0448: "sh", \u0449: "sch", \u044A: "", \u044B: "y", \u044C: "", \u044D: "e", \u044E: "yu", \u044F: "ya" };
function slugify(text) {
  const s = String(text).toLowerCase().split("").map((c) => c in TRANSLIT ? TRANSLIT[c] : c).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return s || "item";
}

// functions/_lib/auth.js
var SESSION_TTL_SEC = 12 * 3600;
function need(env, name) {
  const v = env && env[name];
  if (!v || typeof v !== "string") {
    console.error(`[config] \u043D\u0435 \u0437\u0430\u0434\u0430\u043D\u0430 \u043F\u0435\u0440\u0435\u043C\u0435\u043D\u043D\u0430\u044F ${name}`);
    throw new HttpError(500, "server_misconfigured", "\u0421\u0435\u0440\u0432\u0435\u0440 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D");
  }
  return v;
}
async function verifyInitData(initData, botToken, { maxAgeSec = 86400, now = Math.floor(Date.now() / 1e3) } = {}) {
  const bad = (code, msg) => new HttpError(401, code, msg);
  if (typeof initData !== "string" || initData.length < 20 || initData.length > 8192) throw bad("bad_init_data", "\u041D\u0435\u0442 \u0434\u0430\u043D\u043D\u044B\u0445 \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u0438 Telegram");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) throw bad("bad_init_data", "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u0430\u044F \u043F\u043E\u0434\u043F\u0438\u0441\u044C");
  const seen = /* @__PURE__ */ new Set();
  const pairs = [];
  for (const [k, v] of params.entries()) {
    if (k === "hash") continue;
    if (seen.has(k)) throw bad("bad_init_data", "\u041F\u043E\u0432\u0442\u043E\u0440\u044F\u044E\u0449\u0438\u0435\u0441\u044F \u043F\u043E\u043B\u044F");
    seen.add(k);
    pairs.push([k, v]);
  }
  pairs.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const dcs = pairs.map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = await hmacSha256("WebAppData", botToken);
  const calc = toHex(await hmacSha256(new Uint8Array(secret), dcs));
  if (!safeEqual(calc, hash)) throw bad("bad_signature", "\u041F\u043E\u0434\u043F\u0438\u0441\u044C Telegram \u043D\u0435 \u0441\u043E\u0432\u043F\u0430\u043B\u0430");
  const authDate = Number(params.get("auth_date"));
  if (!Number.isInteger(authDate) || authDate <= 0) throw bad("bad_init_data", "\u041D\u0435\u0442 \u0434\u0430\u0442\u044B \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u0438");
  if (now - authDate > maxAgeSec) throw bad("init_data_expired", "\u0414\u0430\u043D\u043D\u044B\u0435 \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u0438 \u0443\u0441\u0442\u0430\u0440\u0435\u043B\u0438. \u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0437\u0430\u043D\u043E\u0432\u043E \u0438\u0437 \u0431\u043E\u0442\u0430.");
  if (authDate - now > 120) throw bad("bad_init_data", "\u0414\u0430\u0442\u0430 \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u0438 \u0438\u0437 \u0431\u0443\u0434\u0443\u0449\u0435\u0433\u043E");
  let user;
  try {
    user = JSON.parse(params.get("user") || "");
  } catch {
    user = null;
  }
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) throw bad("bad_init_data", "\u041D\u0435\u0442 \u0434\u0430\u043D\u043D\u044B\u0445 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F");
  const cut = (s, n) => typeof s === "string" ? s.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, n) : "";
  return {
    authDate,
    user: {
      id: user.id,
      firstName: cut(user.first_name, 64),
      lastName: cut(user.last_name, 64) || null,
      username: cut(user.username, 64) || null,
      languageCode: cut(user.language_code, 12) || null
    }
  };
}
function adminIds(env) {
  return new Set(String(env && env.ADMIN_TELEGRAM_IDS || "").split(/[\s,;]+/).filter((x) => /^[1-9][0-9]{0,14}$/.test(x)).map(Number));
}
async function signSession(env, { uid, tid }, now = Math.floor(Date.now() / 1e3)) {
  const secret = need(env, "SESSION_SECRET");
  if (secret.length < 32) throw new HttpError(500, "server_misconfigured", "\u0421\u0435\u0440\u0432\u0435\u0440 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D");
  const body = b64url(JSON.stringify({ v: 1, uid, tid, iat: now, exp: now + SESSION_TTL_SEC }));
  const sig = b64url(await hmacSha256(secret, body));
  return { token: `${body}.${sig}`, expiresAt: (now + SESSION_TTL_SEC) * 1e3 };
}
async function readSession(env, token, now = Math.floor(Date.now() / 1e3)) {
  const secret = need(env, "SESSION_SECRET");
  const unauth = (code = "unauthorized") => new HttpError(401, code, "\u0422\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u044F");
  if (typeof token !== "string" || token.length > 1024) throw unauth();
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== void 0) throw unauth();
  const expected = b64url(await hmacSha256(secret, body));
  if (!safeEqual(expected, sig)) throw unauth();
  let p;
  try {
    p = JSON.parse(new TextDecoder().decode(unb64url(body)));
  } catch {
    throw unauth();
  }
  if (!p || p.v !== 1 || !Number.isSafeInteger(p.uid) || !Number.isSafeInteger(p.tid)) throw unauth();
  if (!Number.isSafeInteger(p.exp) || p.exp <= now) throw unauth("session_expired");
  return p;
}
async function requireSession(request, env, db) {
  const h = request.headers.get("authorization") || "";
  const m = /^Bearer ([A-Za-z0-9_\-.]+)$/.exec(h);
  if (!m) throw new HttpError(401, "unauthorized", "\u0422\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u044F");
  const p = await readSession(env, m[1]);
  const user = await db.first("SELECT id, tg_id, first_name, username FROM users WHERE id = ? AND tg_id = ?", p.uid, p.tid);
  if (!user) throw new HttpError(401, "unauthorized", "\u0422\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u044F");
  return { user, isAdmin: adminIds(env).has(user.tg_id) };
}

// functions/_lib/validate.js
var Validator = class {
  constructor(input) {
    this.input = input && typeof input === "object" ? input : {};
    this.out = {};
    this.errors = {};
  }
  has(k) {
    return Object.prototype.hasOwnProperty.call(this.input, k) && this.input[k] !== void 0;
  }
  fail(k, msg) {
    this.errors[k] = msg;
  }
  str(k, { min = 0, max = 200, required = true, pattern, msg } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, "\u041E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0435 \u043F\u043E\u043B\u0435");
      return this;
    }
    const v = this.input[k];
    if (typeof v !== "string") {
      this.fail(k, "\u0414\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0441\u0442\u0440\u043E\u043A\u0430");
      return this;
    }
    const t = v.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
    if (t.length < min) this.fail(k, min === 1 ? "\u041E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0435 \u043F\u043E\u043B\u0435" : `\u041C\u0438\u043D\u0438\u043C\u0443\u043C ${min} \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432`);
    else if (t.length > max) this.fail(k, `\u041D\u0435 \u0434\u043B\u0438\u043D\u043D\u0435\u0435 ${max} \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432`);
    else if (pattern && !pattern.test(t)) this.fail(k, msg || "\u041D\u0435\u0434\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u044B\u0439 \u0444\u043E\u0440\u043C\u0430\u0442");
    else this.out[k] = t;
    return this;
  }
  int(k, { min = 0, max = 1e9, required = true, nullable = false } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, "\u041E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0435 \u043F\u043E\u043B\u0435");
      return this;
    }
    const v = this.input[k];
    if (v === null) {
      if (nullable) this.out[k] = null;
      else this.fail(k, "\u041D\u0435 \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u043F\u0443\u0441\u0442\u044B\u043C");
      return this;
    }
    if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) this.fail(k, `\u0426\u0435\u043B\u043E\u0435 \u0447\u0438\u0441\u043B\u043E \u043E\u0442 ${min} \u0434\u043E ${max}`);
    else this.out[k] = v;
    return this;
  }
  bool(k, { required = false } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, "\u041E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0435 \u043F\u043E\u043B\u0435");
      return this;
    }
    if (typeof this.input[k] !== "boolean") this.fail(k, "\u0414\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C true/false");
    else this.out[k] = this.input[k];
    return this;
  }
  /** Словарь строка→строка (характеристики). */
  strMap(k, { maxEntries = 30, maxKey = 40, maxVal = 120, keyPattern, required = false } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, "\u041E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0435 \u043F\u043E\u043B\u0435");
      return this;
    }
    const v = this.input[k];
    if (!v || typeof v !== "object" || Array.isArray(v)) {
      this.fail(k, "\u0414\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u043E\u0431\u044A\u0435\u043A\u0442");
      return this;
    }
    const entries = Object.entries(v);
    if (entries.length > maxEntries) {
      this.fail(k, `\u041D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 ${maxEntries} \u0437\u0430\u043F\u0438\u0441\u0435\u0439`);
      return this;
    }
    const out = {};
    for (const [key, val] of entries) {
      const kk = String(key).trim();
      if (!kk || kk.length > maxKey || keyPattern && !keyPattern.test(kk)) {
        this.fail(k, `\u041D\u0435\u0434\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u043E\u0435 \u0438\u043C\u044F \xAB${String(key).slice(0, 20)}\xBB`);
        return this;
      }
      if (typeof val !== "string" || val.trim().length === 0 || val.length > maxVal) {
        this.fail(k, `\u0417\u043D\u0430\u0447\u0435\u043D\u0438\u0435 \xAB${kk}\xBB: 1\u2013${maxVal} \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432`);
        return this;
      }
      out[kk] = val.trim();
    }
    this.out[k] = out;
    return this;
  }
  oneOf(k, list, { required = true } = {}) {
    if (!this.has(k)) {
      if (required) this.fail(k, "\u041E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0435 \u043F\u043E\u043B\u0435");
      return this;
    }
    if (!list.includes(this.input[k])) this.fail(k, "\u041D\u0435\u0434\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435");
    else this.out[k] = this.input[k];
    return this;
  }
  done() {
    if (Object.keys(this.errors).length) throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", this.errors);
    return this.out;
  }
};
var parseId = (s) => {
  if (!/^[1-9][0-9]{0,12}$/.test(String(s))) throw new HttpError(400, "bad_id", "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440");
  return Number(s);
};

// functions/_lib/catalog.js
var parse = (s, fallback) => {
  try {
    const v = JSON.parse(s);
    return v ?? fallback;
  } catch {
    return fallback;
  }
};
async function getSettingsMap(db) {
  const rows = await db.all("SELECT key, value FROM app_settings");
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
async function buildCatalog(db, { admin: admin2 = false } = {}) {
  const settings = await getSettingsMap(db);
  const cats = await db.all(
    `SELECT id, slug, name, description, filter_schema, sort_order, is_published FROM categories ${admin2 ? "" : "WHERE is_published = 1"} ORDER BY sort_order, id`
  );
  const catIds = new Set(cats.map((c) => c.id));
  const cardRows = await db.all(
    `SELECT id, category_id, slug, title, brand, description, specs, sort_order, is_published, updated_at FROM cards ${admin2 ? "" : "WHERE is_published = 1"} ORDER BY sort_order, id`
  );
  const cards = cardRows.filter((c) => catIds.has(c.category_id));
  const cardIds = new Set(cards.map((c) => c.id));
  const variants = (await db.all("SELECT id, card_id, sku, name, price_minor, stock, attributes, sort_order FROM card_variants ORDER BY card_id, sort_order, id")).filter((v) => cardIds.has(v.card_id));
  const images = (await db.all("SELECT id, card_id, alt, width, height, sort_order FROM images WHERE kind = 'card' ORDER BY card_id, sort_order, created_at")).filter((i) => cardIds.has(i.card_id));
  const vBy = /* @__PURE__ */ new Map(), iBy = /* @__PURE__ */ new Map();
  for (const v of variants) (vBy.get(v.card_id) || vBy.set(v.card_id, []).get(v.card_id)).push({ id: v.id, sku: v.sku, name: v.name, priceMinor: v.price_minor, stock: v.stock, attributes: parse(v.attributes, {}) });
  for (const i of images) (iBy.get(i.card_id) || iBy.set(i.card_id, []).get(i.card_id)).push({ id: i.id, alt: i.alt, width: i.width, height: i.height });
  return {
    version: Number(settings.catalog_version || 1),
    storeName: settings.store_name || "Cloud Shop",
    currency: settings.currency || "BYN",
    banner: { imageId: settings.banner_image_id || null, alt: settings.banner_alt || "" },
    categories: cats.map((c) => ({ id: c.id, slug: c.slug, name: c.name, description: c.description, filterSchema: parse(c.filter_schema, []), sortOrder: c.sort_order, isPublished: !!c.is_published })),
    cards: cards.map((c) => ({ id: c.id, categoryId: c.category_id, slug: c.slug, title: c.title, brand: c.brand, description: c.description, specs: parse(c.specs, {}), sortOrder: c.sort_order, isPublished: !!c.is_published, variants: vBy.get(c.id) || [], images: iBy.get(c.id) || [] }))
  };
}

// functions/_lib/public.js
var DEFAULT_SETTINGS = { introSeen: false, ageConfirmedAt: null, lowEffects: "auto", recent: [], lastRoute: "/" };
var MAX_FAVORITES = 200;
async function loadSettings(db, userId) {
  const row = await db.first("SELECT data FROM user_settings WHERE user_id = ?", userId);
  let d = {};
  try {
    d = row ? JSON.parse(row.data) : {};
  } catch {
    d = {};
  }
  return { ...DEFAULT_SETTINGS, ...d };
}
async function saveSettings(db, userId, data) {
  await db.run(
    "INSERT INTO user_settings (user_id, data) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')",
    userId,
    JSON.stringify(data)
  );
}
var favIds = async (db, userId) => (await db.all(
  `SELECT f.card_id AS id FROM favorites f JOIN cards c ON c.id = f.card_id JOIN categories g ON g.id = c.category_id
     WHERE f.user_id = ? AND c.is_published = 1 AND g.is_published = 1 ORDER BY f.created_at DESC, f.card_id DESC`,
  userId
)).map((r) => r.id);
var publicUser = (u, isAdmin) => ({ id: u.id, tgId: u.tg_id, firstName: u.first_name, username: u.username, isAdmin });
async function authTelegram({ request, env, db }) {
  const ip = request.headers.get("cf-connecting-ip") || "local";
  rateLimit(`auth:${ip}`, 30, 6e4);
  const body = await readJson(request, 12e3);
  if (!env.BOT_TOKEN) {
    console.error("[config] \u043D\u0435 \u0437\u0430\u0434\u0430\u043D\u0430 \u043F\u0435\u0440\u0435\u043C\u0435\u043D\u043D\u0430\u044F BOT_TOKEN");
    throw new HttpError(500, "server_misconfigured", "\u0421\u0435\u0440\u0432\u0435\u0440 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D");
  }
  const maxAge = Number(env.AUTH_MAX_AGE_SECONDS) > 0 ? Number(env.AUTH_MAX_AGE_SECONDS) : 86400;
  const { user: tg, authDate } = await verifyInitData(body.initData, env.BOT_TOKEN, { maxAgeSec: maxAge });
  const isAdmin = adminIds(env).has(tg.id);
  await db.run(
    `INSERT INTO users (tg_id, first_name, last_name, username, language_code, role, last_auth_date) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tg_id) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, username = excluded.username,
       language_code = excluded.language_code, role = excluded.role, last_auth_date = MAX(COALESCE(users.last_auth_date, 0), excluded.last_auth_date),
       last_seen_at = datetime('now')`,
    tg.id,
    tg.firstName,
    tg.lastName,
    tg.username,
    tg.languageCode,
    isAdmin ? "admin" : "user",
    authDate
  );
  const user = await db.first("SELECT id, tg_id, first_name, username FROM users WHERE tg_id = ?", tg.id);
  const session = await signSession(env, { uid: user.id, tid: user.tg_id });
  return json({ ...session, user: publicUser(user, isAdmin), settings: await loadSettings(db, user.id), favorites: await favIds(db, user.id) });
}
async function me({ db, session }) {
  const { user, isAdmin } = session;
  return json({ user: publicUser(user, isAdmin), settings: await loadSettings(db, user.id), favorites: await favIds(db, user.id) });
}
async function catalog({ request, db }) {
  const version = await db.first("SELECT value FROM app_settings WHERE key = 'catalog_version'");
  const etag = `W/"cat-${version ? version.value : 0}"`;
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag, "cache-control": "private, no-cache" } });
  return json(await buildCatalog(db), 200, { etag, "cache-control": "private, no-cache" });
}
async function listFavorites({ db, session }) {
  return json({ favorites: await favIds(db, session.user.id) });
}
async function addFavorite({ db, session, idParam }) {
  const id = parseId(idParam);
  const uid = session.user.id;
  const card = await db.first("SELECT c.id FROM cards c JOIN categories g ON g.id = c.category_id WHERE c.id = ? AND c.is_published = 1 AND g.is_published = 1", id);
  if (!card) throw new HttpError(404, "not_found", "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
  const cnt = await db.first("SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?", uid);
  const already = await db.first("SELECT 1 AS x FROM favorites WHERE user_id = ? AND card_id = ?", uid, id);
  if (!already && cnt.n >= MAX_FAVORITES) throw new HttpError(409, "favorites_limit", `\u0412 \u0438\u0437\u0431\u0440\u0430\u043D\u043D\u043E\u043C \u043D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 ${MAX_FAVORITES} \u043A\u0430\u0440\u0442\u043E\u0447\u0435\u043A`);
  await db.run("INSERT OR IGNORE INTO favorites (user_id, card_id) VALUES (?, ?)", uid, id);
  return json({ favorites: await favIds(db, uid) });
}
async function removeFavorite({ db, session, idParam }) {
  const id = parseId(idParam);
  await db.run("DELETE FROM favorites WHERE user_id = ? AND card_id = ?", session.user.id, id);
  return json({ favorites: await favIds(db, session.user.id) });
}
async function putSettings({ request, db, session }) {
  const body = await readJson(request, 4e3);
  const v = new Validator(body);
  v.bool("introSeen").oneOf("lowEffects", ["auto", "on", "off"], { required: false }).str("lastRoute", { required: false, max: 80, pattern: /^\/[a-zA-Z0-9/_\-.]*$/, msg: "\u041D\u0435\u0434\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u044B\u0439 \u043C\u0430\u0440\u0448\u0440\u0443\u0442" });
  if (v.has("recent")) {
    const r = body.recent;
    if (!Array.isArray(r) || r.length > 10 || !r.every((x) => Number.isSafeInteger(x) && x > 0)) v.fail("recent", "\u0414\u043E 10 \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440\u043E\u0432");
    else v.out.recent = [...new Set(r)];
  }
  const patch = v.done();
  const cur = await loadSettings(db, session.user.id);
  const next = { ...cur, ...patch };
  await saveSettings(db, session.user.id, next);
  return json({ settings: next });
}
async function confirmAge({ request, db, session }) {
  const body = await readJson(request, 500);
  if (body.confirm !== true) throw new HttpError(422, "validation_failed", "\u041D\u0443\u0436\u043D\u043E \u044F\u0432\u043D\u043E\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435");
  const cur = await loadSettings(db, session.user.id);
  const next = { ...cur, ageConfirmedAt: (/* @__PURE__ */ new Date()).toISOString() };
  await saveSettings(db, session.user.id, next);
  return json({ settings: next });
}
async function serveImage({ request, db, ctx, idParam }) {
  if (!/^[0-9a-f]{32}$/.test(idParam)) throw new HttpError(404, "not_found", "\u041D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  const cache = globalThis.caches && globalThis.caches.default;
  if (cache) {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  const row = await db.first("SELECT mime, sha256, data_b64 FROM images WHERE id = ?", idParam);
  if (!row) throw new HttpError(404, "not_found", "\u041D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  const etag = `"${row.sha256}"`;
  const headers = {
    "content-type": row.mime,
    etag,
    "cache-control": "public, max-age=31536000, immutable",
    "content-security-policy": "default-src 'none'; sandbox",
    "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "same-origin"
  };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  const res = new Response(base64ToBytes(row.data_b64), { status: 200, headers });
  if (cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(request, res.clone()));
  return res;
}

// functions/_lib/images.js
function sniffImage(b) {
  if (!(b instanceof Uint8Array) || b.length < 24) return null;
  if (b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 && b[4] === 13 && b[5] === 10 && b[6] === 26 && b[7] === 10) {
    if (String.fromCharCode(b[12], b[13], b[14], b[15]) !== "IHDR") return null;
    const w = (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0;
    const h = (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0;
    return { mime: "image/png", width: w, height: h };
  }
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 255) {
        i++;
        continue;
      }
      const m = b[i + 1];
      if (m === 216 || m === 1 || m >= 208 && m <= 215) {
        i += 2;
        continue;
      }
      if (m === 255) {
        i++;
        continue;
      }
      const len = b[i + 2] << 8 | b[i + 3];
      if (m >= 192 && m <= 207 && m !== 196 && m !== 200 && m !== 204) {
        return { mime: "image/jpeg", height: b[i + 5] << 8 | b[i + 6], width: b[i + 7] << 8 | b[i + 8] };
      }
      if (len < 2) return null;
      i += 2 + len;
    }
    return null;
  }
  const tag = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (tag(0, 4) === "RIFF" && tag(8, 4) === "WEBP") {
    const t = tag(12, 4);
    if (t === "VP8 " && b.length >= 30) return { mime: "image/webp", width: (b[26] | b[27] << 8) & 16383, height: (b[28] | b[29] << 8) & 16383 };
    if (t === "VP8L" && b.length >= 25 && b[20] === 47) {
      return { mime: "image/webp", width: 1 + ((b[22] & 63) << 8 | b[21]), height: 1 + ((b[24] & 15) << 10 | b[23] << 2 | (b[22] & 192) >> 6) };
    }
    if (t === "VP8X" && b.length >= 30) return { mime: "image/webp", width: 1 + (b[24] | b[25] << 8 | b[26] << 16), height: 1 + (b[27] | b[28] << 8 | b[29] << 16) };
  }
  return null;
}
var IMAGE_LIMITS = { minSide: 16, maxSide: 4096 };

// functions/_lib/admin.js
var BUMP = ["UPDATE app_settings SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT), updated_at = datetime('now') WHERE key = 'catalog_version'"];
var trunc = (o) => {
  const s = JSON.stringify(o ?? {});
  return s.length > 1800 ? JSON.stringify({ truncated: s.slice(0, 1700) }) : s;
};
var auditStmt = (s, entity, idExpr, action, details) => [
  `INSERT INTO audit_log (actor_user_id, actor_tg_id, entity, entity_id, action, details) VALUES (?, ?, ?, ${idExpr.sql}, ?, ?)`,
  s.user.id,
  s.user.tg_id,
  entity,
  ...idExpr.args,
  action,
  trunc(details)
];
var idLit = (id) => ({ sql: "?", args: [String(id)] });
async function uniqueSlug(db, table, base) {
  const rows = await db.all(`SELECT slug FROM ${table} WHERE slug = ? OR slug LIKE ?`, base, `${base}-%`);
  const taken = new Set(rows.map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1e3; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${Date.now()}`;
}
var conflict = (msg) => new HttpError(409, "conflict", msg);
async function guard(fn, msg) {
  try {
    return await fn();
  } catch (e) {
    if (e && e.unique) throw conflict(msg || "\u0422\u0430\u043A\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435 \u0443\u0436\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442");
    if (e && e.fk) throw conflict("\u0421\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u043D\u0435 \u043F\u043E\u0437\u0432\u043E\u043B\u044F\u044E\u0442 \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u0442\u044C \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435");
    throw e;
  }
}
function readFilterSchema(v, input) {
  if (!v.has("filterSchema")) return;
  const a = input.filterSchema;
  if (!Array.isArray(a) || a.length > 10) return v.fail("filterSchema", "\u0414\u043E 10 \u0444\u0438\u043B\u044C\u0442\u0440\u043E\u0432");
  const keys = /* @__PURE__ */ new Set();
  const out = [];
  for (const it of a) {
    const key = it && typeof it.key === "string" ? it.key.trim() : "";
    const label = it && typeof it.label === "string" ? it.label.trim() : "";
    if (!/^[a-z0-9_]{1,30}$/.test(key) || label.length < 1 || label.length > 40 || keys.has(key)) return v.fail("filterSchema", "\u041A\u043B\u044E\u0447: a-z, 0-9, _ (\u0434\u043E 30), \u043F\u043E\u0434\u043F\u0438\u0441\u044C: 1\u201340 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432");
    keys.add(key);
    out.push({ key, label });
  }
  v.out.filterSchema = out;
}
function readVariants(v, input) {
  if (!v.has("variants")) {
    v.out.variants = [];
    return;
  }
  const a = input.variants;
  if (!Array.isArray(a) || a.length > 20) return v.fail("variants", "\u0414\u043E 20 \u0432\u0430\u0440\u0438\u0430\u043D\u0442\u043E\u0432");
  const skus = /* @__PURE__ */ new Set(), out = [];
  for (let i = 0; i < a.length; i++) {
    const vv = new Validator(a[i]);
    vv.str("sku", { min: 1, max: 40, pattern: /^[A-Za-z0-9._-]+$/, msg: "\u0422\u043E\u043B\u044C\u043A\u043E \u043B\u0430\u0442\u0438\u043D\u0438\u0446\u0430, \u0446\u0438\u0444\u0440\u044B, . _ -" }).str("name", { min: 1, max: 60 }).int("priceMinor", { max: 1e9, nullable: true, required: false }).int("stock", { max: 1e6, nullable: true, required: false }).strMap("attributes", { maxEntries: 10, maxKey: 30, keyPattern: /^[a-z0-9_]+$/ });
    if (vv.has("id")) vv.int("id", { min: 1, max: 1e12 });
    if (Object.keys(vv.errors).length) return v.fail("variants", `\u0412\u0430\u0440\u0438\u0430\u043D\u0442 ${i + 1}: ${Object.values(vv.errors)[0]}`);
    const o = vv.out;
    if (skus.has(o.sku)) return v.fail("variants", `\u0410\u0440\u0442\u0438\u043A\u0443\u043B ${o.sku} \u043F\u043E\u0432\u0442\u043E\u0440\u044F\u0435\u0442\u0441\u044F`);
    skus.add(o.sku);
    out.push({ id: o.id ?? null, sku: o.sku, name: o.name, priceMinor: o.priceMinor ?? null, stock: o.stock ?? null, attributes: o.attributes || {} });
  }
  v.out.variants = out;
}
async function readCard(request) {
  const input = await readJson(request, 4e4);
  const v = new Validator(input);
  v.int("categoryId", { min: 1, max: 1e12 }).str("title", { min: 1, max: 120 }).str("brand", { max: 60, required: false }).str("description", { max: 2e3, required: false }).strMap("specs", { maxEntries: 30, maxKey: 40, maxVal: 160 }).bool("isPublished");
  readVariants(v, input);
  return v.done();
}
async function ensureCategory(db, id) {
  const r = await db.first("SELECT id FROM categories WHERE id = ?", id);
  if (!r) throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", { categoryId: "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430" });
}
async function reorder({ request, db, session }, table) {
  const body = await readJson(request, 4e3);
  const ids = body.ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 300 || !ids.every((x) => Number.isSafeInteger(x) && x > 0) || new Set(ids).size !== ids.length)
    throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", { ids: "\u0421\u043F\u0438\u0441\u043E\u043A \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440\u043E\u0432" });
  await db.batch([
    ...ids.map((id, i) => [`UPDATE ${table} SET sort_order = ? WHERE id = ?`, (i + 1) * 10, id]),
    auditStmt(session, table === "cards" ? "card" : "category", { sql: "?", args: ["order"] }, "reorder", { ids }),
    BUMP
  ]);
  return json({ ok: true });
}
async function reorderImages({ request, db, session }, cardId) {
  const body = await readJson(request, 2e3);
  const ids = body.ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || !ids.every((x) => typeof x === "string" && /^[0-9a-f]{32}$/.test(x)))
    throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", { ids: "\u0421\u043F\u0438\u0441\u043E\u043A \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0439" });
  await db.batch([
    ...ids.map((id, i) => ["UPDATE images SET sort_order = ? WHERE id = ? AND card_id = ?", (i + 1) * 10, id, cardId]),
    auditStmt(session, "image", idLit(cardId), "reorder", { ids }),
    BUMP
  ]);
  return json({ ok: true });
}
async function uploadImage({ request, db, session, env }) {
  const max = Number(env.MAX_IMAGE_BYTES) > 0 ? Number(env.MAX_IMAGE_BYTES) : 358400;
  const kb = Math.round(max / 1024);
  const ct = request.headers.get("content-type") || "";
  if (!/^multipart\/form-data\b/i.test(ct)) throw new HttpError(415, "unsupported_media_type", "\u041E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F multipart/form-data");
  if (Number(request.headers.get("content-length") || 0) > max + 8192) throw new HttpError(413, "payload_too_large", `\u0424\u0430\u0439\u043B \u0431\u043E\u043B\u044C\u0448\u0435 ${kb} \u041A\u0411`);
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, "bad_form", "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u0430\u044F \u0444\u043E\u0440\u043C\u0430");
  }
  const file = form.get("file");
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", { file: "\u041D\u0443\u0436\u0435\u043D \u0444\u0430\u0439\u043B" });
  if (file.size > max) throw new HttpError(413, "payload_too_large", `\u0424\u0430\u0439\u043B \u0431\u043E\u043B\u044C\u0448\u0435 ${kb} \u041A\u0411. \u0421\u043E\u0436\u043C\u0438\u0442\u0435 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > max) throw new HttpError(413, "payload_too_large", `\u0424\u0430\u0439\u043B \u0431\u043E\u043B\u044C\u0448\u0435 ${kb} \u041A\u0411. \u0421\u043E\u0436\u043C\u0438\u0442\u0435 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435.`);
  const info = sniffImage(bytes);
  if (!info) throw new HttpError(415, "unsupported_image", "\u0414\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u044B \u0442\u043E\u043B\u044C\u043A\u043E JPEG, PNG \u0438 WebP");
  if (info.width < IMAGE_LIMITS.minSide || info.height < IMAGE_LIMITS.minSide || info.width > IMAGE_LIMITS.maxSide || info.height > IMAGE_LIMITS.maxSide)
    throw new HttpError(422, "bad_dimensions", `\u0420\u0430\u0437\u043C\u0435\u0440 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F: \u043E\u0442 ${IMAGE_LIMITS.minSide} \u0434\u043E ${IMAGE_LIMITS.maxSide} px \u043F\u043E \u0441\u0442\u043E\u0440\u043E\u043D\u0435`);
  const kind = String(form.get("kind") || "card");
  if (kind !== "card" && kind !== "banner") throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", { kind: "card \u0438\u043B\u0438 banner" });
  const alt = String(form.get("alt") || "").replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 200);
  let cardId = null;
  if (kind === "card") {
    cardId = parseId(form.get("cardId"));
    const card = await db.first("SELECT id FROM cards WHERE id = ?", cardId);
    if (!card) throw new HttpError(404, "not_found", "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
    const n = await db.first("SELECT COUNT(*) AS n FROM images WHERE card_id = ?", cardId);
    if (n.n >= 8) throw new HttpError(409, "images_limit", "\u0423 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u043D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 8 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0439");
  } else {
    const n = await db.first("SELECT COUNT(*) AS n FROM images WHERE kind = 'banner'");
    if (n.n >= 20) throw new HttpError(409, "images_limit", "\u0423\u0434\u0430\u043B\u0438\u0442\u0435 \u0441\u0442\u0430\u0440\u044B\u0435 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F \u0431\u0430\u043D\u043D\u0435\u0440\u0430 (\u043D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 20)");
  }
  const id = randomId(16);
  const sha = await sha256Hex(bytes);
  await db.batch([
    [
      "INSERT INTO images (id, card_id, kind, mime, width, height, bytes, sha256, alt, sort_order, data_b64, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM images WHERE card_id IS ?), ?, ?)",
      id,
      cardId,
      kind,
      info.mime,
      info.width,
      info.height,
      bytes.length,
      sha,
      alt,
      cardId,
      bytesToBase64(bytes),
      session.user.id
    ],
    auditStmt(session, "image", idLit(id), "upload", { kind, cardId, bytes: bytes.length, mime: info.mime }),
    BUMP
  ]);
  return json({ image: { id, kind, cardId, alt, width: info.width, height: info.height, bytes: bytes.length } }, 201);
}
async function admin(ctx) {
  const { request, db, session, segs, env } = ctx;
  const m = request.method;
  const [, a, b, c, d4] = segs;
  if (m !== "GET") rateLimit(`adm:${session.user.id}`, 90, 6e4);
  if (a === "overview" && m === "GET") {
    const cat = await buildCatalog(db, { admin: true });
    const banners = await db.all("SELECT id, alt, width, height, bytes, created_at FROM images WHERE kind = 'banner' ORDER BY created_at DESC LIMIT 20");
    return json({ ...cat, bannerImages: banners, maxImageBytes: Number(env.MAX_IMAGE_BYTES) || 358400 });
  }
  if (a === "audit" && m === "GET") {
    const url = new URL(request.url);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50));
    const before = Number(url.searchParams.get("before")) || 9e15;
    const rows = await db.all("SELECT id, actor_tg_id, entity, entity_id, action, details, created_at FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT ?", before, limit);
    return json({ items: rows.map((r) => ({ ...r, details: (() => {
      try {
        return JSON.parse(r.details);
      } catch {
        return {};
      }
    })() })) });
  }
  if (a === "categories") {
    if (m === "POST" && b === "reorder") return reorder(ctx, "categories");
    if (m === "POST" && !b) {
      const input = await readJson(request, 8e3);
      const v = new Validator(input);
      v.str("name", { min: 1, max: 60 }).str("description", { max: 400, required: false }).bool("isPublished");
      readFilterSchema(v, input);
      const d = v.done();
      const slug = await uniqueSlug(db, "categories", slugify(d.name));
      await guard(() => db.batch([
        ["INSERT INTO categories (slug, name, description, filter_schema, is_published, sort_order) VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM categories))", slug, d.name, d.description || "", JSON.stringify(d.filterSchema || []), d.isPublished === false ? 0 : 1],
        auditStmt(session, "category", { sql: "(SELECT CAST(id AS TEXT) FROM categories WHERE slug = ?)", args: [slug] }, "create", { name: d.name }),
        BUMP
      ]));
      const row = await db.first("SELECT id FROM categories WHERE slug = ?", slug);
      return json({ id: row.id, slug }, 201);
    }
    if (b && !c && (m === "PUT" || m === "DELETE")) {
      const id = parseId(b);
      const before = await db.first("SELECT id, name, description, is_published FROM categories WHERE id = ?", id);
      if (!before) throw new HttpError(404, "not_found", "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
      if (m === "DELETE") {
        const n = await db.first("SELECT COUNT(*) AS n FROM cards WHERE category_id = ?", id);
        if (n.n > 0) throw new HttpError(409, "category_not_empty", "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0438\u0442\u0435 \u0438\u043B\u0438 \u0443\u0434\u0430\u043B\u0438\u0442\u0435 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438");
        await guard(() => db.batch([["DELETE FROM categories WHERE id = ?", id], auditStmt(session, "category", idLit(id), "delete", { name: before.name }), BUMP]));
        return json({ ok: true });
      }
      const input = await readJson(request, 8e3);
      const v = new Validator(input);
      v.str("name", { min: 1, max: 60 }).str("description", { max: 400, required: false }).bool("isPublished");
      readFilterSchema(v, input);
      const d = v.done();
      await db.batch([
        [
          "UPDATE categories SET name = ?, description = ?, filter_schema = COALESCE(?, filter_schema), is_published = ?, updated_at = datetime('now') WHERE id = ?",
          d.name,
          d.description ?? before.description,
          d.filterSchema ? JSON.stringify(d.filterSchema) : null,
          d.isPublished === void 0 ? before.is_published : d.isPublished ? 1 : 0,
          id
        ],
        auditStmt(session, "category", idLit(id), "update", { before: { name: before.name, published: !!before.is_published }, after: { name: d.name, published: d.isPublished } }),
        BUMP
      ]);
      return json({ ok: true });
    }
  }
  if (a === "cards") {
    if (m === "POST" && b === "reorder") return reorder(ctx, "cards");
    if (m === "POST" && b && c === "images" && d4 === "reorder") return reorderImages(ctx, parseId(b));
    if (m === "POST" && !b) {
      const d = await readCard(request);
      await ensureCategory(db, d.categoryId);
      const slug = await uniqueSlug(db, "cards", slugify(d.title));
      await guard(() => db.batch([
        [
          "INSERT INTO cards (category_id, slug, title, brand, description, specs, is_published, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM cards WHERE category_id = ?))",
          d.categoryId,
          slug,
          d.title,
          d.brand || "",
          d.description || "",
          JSON.stringify(d.specs || {}),
          d.isPublished === false ? 0 : 1,
          d.categoryId
        ],
        ...d.variants.map((x, i) => ["INSERT INTO card_variants (card_id, sku, name, price_minor, stock, attributes, sort_order) VALUES ((SELECT id FROM cards WHERE slug = ?), ?, ?, ?, ?, ?, ?)", slug, x.sku, x.name, x.priceMinor, x.stock, JSON.stringify(x.attributes), (i + 1) * 10]),
        auditStmt(session, "card", { sql: "(SELECT CAST(id AS TEXT) FROM cards WHERE slug = ?)", args: [slug] }, "create", { title: d.title, variants: d.variants.length }),
        BUMP
      ]), "\u0410\u0440\u0442\u0438\u043A\u0443\u043B (SKU) \u0443\u0436\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u0434\u0440\u0443\u0433\u043E\u0439 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u043E\u0439");
      const row = await db.first("SELECT id FROM cards WHERE slug = ?", slug);
      return json({ id: row.id, slug }, 201);
    }
    if (b && !c && (m === "PUT" || m === "DELETE")) {
      const id = parseId(b);
      const before = await db.first("SELECT id, title, is_published, category_id FROM cards WHERE id = ?", id);
      if (!before) throw new HttpError(404, "not_found", "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
      if (m === "DELETE") {
        await db.batch([["DELETE FROM cards WHERE id = ?", id], auditStmt(session, "card", idLit(id), "delete", { title: before.title }), BUMP]);
        return json({ ok: true });
      }
      const d = await readCard(request);
      await ensureCategory(db, d.categoryId);
      const existing = await db.all("SELECT id FROM card_variants WHERE card_id = ?", id);
      const exIds = new Set(existing.map((r) => r.id));
      for (const x of d.variants) if (x.id !== null && !exIds.has(x.id)) throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", { variants: "\u0412\u0430\u0440\u0438\u0430\u043D\u0442 \u043D\u0435 \u043F\u0440\u0438\u043D\u0430\u0434\u043B\u0435\u0436\u0438\u0442 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0435" });
      const keep = new Set(d.variants.filter((x) => x.id !== null).map((x) => x.id));
      await guard(() => db.batch([
        [
          "UPDATE cards SET category_id = ?, title = ?, brand = ?, description = ?, specs = ?, is_published = ?, updated_at = datetime('now') WHERE id = ?",
          d.categoryId,
          d.title,
          d.brand || "",
          d.description || "",
          JSON.stringify(d.specs || {}),
          d.isPublished === false ? 0 : 1,
          id
        ],
        ...[...exIds].filter((x) => !keep.has(x)).map((x) => ["DELETE FROM card_variants WHERE id = ? AND card_id = ?", x, id]),
        ...d.variants.map((x, i) => x.id !== null ? ["UPDATE card_variants SET sku = ?, name = ?, price_minor = ?, stock = ?, attributes = ?, sort_order = ? WHERE id = ? AND card_id = ?", x.sku, x.name, x.priceMinor, x.stock, JSON.stringify(x.attributes), (i + 1) * 10, x.id, id] : ["INSERT INTO card_variants (card_id, sku, name, price_minor, stock, attributes, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)", id, x.sku, x.name, x.priceMinor, x.stock, JSON.stringify(x.attributes), (i + 1) * 10]),
        auditStmt(session, "card", idLit(id), "update", { before: { title: before.title, published: !!before.is_published }, after: { title: d.title, published: d.isPublished, variants: d.variants.length } }),
        BUMP
      ]), "\u0410\u0440\u0442\u0438\u043A\u0443\u043B (SKU) \u0443\u0436\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u0434\u0440\u0443\u0433\u043E\u0439 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u043E\u0439");
      return json({ ok: true });
    }
  }
  if (a === "images") {
    if (m === "POST" && !b) return uploadImage(ctx);
    if (b && (m === "PUT" || m === "DELETE")) {
      const id = String(b);
      if (!/^[0-9a-f]{32}$/.test(id)) throw new HttpError(400, "bad_id", "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440");
      if (m === "PUT") {
        const v = new Validator(await readJson(request, 1e3));
        v.str("alt", { max: 200, required: false });
        const d = v.done();
        const r = await db.run("UPDATE images SET alt = ? WHERE id = ?", d.alt ?? "", id);
        if (!r.meta || !r.meta.changes) throw new HttpError(404, "not_found", "\u0418\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
        await db.batch([auditStmt(session, "image", idLit(id), "update", { alt: d.alt }), BUMP]);
        return json({ ok: true });
      }
      const img = await db.first("SELECT id, kind, card_id FROM images WHERE id = ?", id);
      if (!img) throw new HttpError(404, "not_found", "\u0418\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
      await db.batch([
        ["UPDATE app_settings SET value = '', updated_at = datetime('now') WHERE key = 'banner_image_id' AND value = ?", id],
        ["DELETE FROM images WHERE id = ?", id],
        auditStmt(session, "image", idLit(id), "delete", { kind: img.kind, cardId: img.card_id }),
        BUMP
      ]);
      return json({ ok: true });
    }
  }
  if (a === "banner" && m === "PUT") {
    const input = await readJson(request, 1e3);
    const v = new Validator(input);
    v.str("alt", { max: 200, required: false });
    const d = v.done();
    let imageId = "";
    if (input.imageId !== null && input.imageId !== void 0 && input.imageId !== "") {
      if (typeof input.imageId !== "string" || !/^[0-9a-f]{32}$/.test(input.imageId)) throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", { imageId: "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440" });
      const ex = await db.first("SELECT id FROM images WHERE id = ? AND kind = 'banner'", input.imageId);
      if (!ex) throw new HttpError(422, "validation_failed", "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", { imageId: "\u0418\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E" });
      imageId = input.imageId;
    }
    await db.batch([
      ["UPDATE app_settings SET value = ?, updated_at = datetime('now') WHERE key = 'banner_image_id'", imageId],
      ...d.alt !== void 0 ? [["UPDATE app_settings SET value = ?, updated_at = datetime('now') WHERE key = 'banner_alt'", d.alt]] : [],
      auditStmt(session, "banner", { sql: "?", args: ["banner"] }, "update", { imageId, alt: d.alt }),
      BUMP
    ]);
    return json({ ok: true });
  }
  throw new HttpError(404, "not_found", "\u041D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
}

// functions/_lib/app.js
async function handle(request, env, ctx = {}) {
  try {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) throw new HttpError(404, "not_found", "\u041D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
    let segs;
    try {
      segs = url.pathname.slice(5).split("/").filter(Boolean).map(decodeURIComponent);
    } catch {
      throw new HttpError(400, "bad_path", "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 \u0430\u0434\u0440\u0435\u0441");
    }
    const m = request.method;
    if (m === "OPTIONS") return new Response(null, { status: 204 });
    const origin = request.headers.get("origin");
    if (origin && m !== "GET" && m !== "HEAD" && origin !== url.origin) throw new HttpError(403, "forbidden_origin", "\u0417\u0430\u043F\u0440\u043E\u0441 \u0441 \u0447\u0443\u0436\u043E\u0433\u043E \u0430\u0434\u0440\u0435\u0441\u0430 \u043E\u0442\u043A\u043B\u043E\u043D\u0451\u043D");
    const [a, b, c] = segs;
    if (a === "health" && m === "GET") {
      if (url.searchParams.get("deep") === "1") {
        await makeDb(env.DB).first("SELECT 1 AS ok");
      }
      return json({ ok: true });
    }
    const db = makeDb(env.DB);
    const base = { request, env, ctx, db, segs, url };
    if (a === "img" && b && !c && (m === "GET" || m === "HEAD")) return await serveImage({ ...base, idParam: b });
    if (a === "auth" && b === "telegram" && !c && m === "POST") return await authTelegram(base);
    const session = await requireSession(request, env, db);
    rateLimit(`u:${session.user.id}`, 240, 6e4);
    const s = { ...base, session };
    if (a === "me" && !b && m === "GET") return await me(s);
    if (a === "catalog" && !b && m === "GET") return await catalog(s);
    if (a === "favorites") {
      if (!b && m === "GET") return await listFavorites(s);
      if (b && !c && m === "PUT") return await addFavorite({ ...s, idParam: b });
      if (b && !c && m === "DELETE") return await removeFavorite({ ...s, idParam: b });
    }
    if (a === "settings" && !b && m === "PUT") return await putSettings(s);
    if (a === "age" && !b && m === "POST") return await confirmAge(s);
    if (a === "admin") {
      if (!session.isAdmin) throw new HttpError(403, "forbidden", "\u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u043F\u0440\u0430\u0432");
      return await admin(s);
    }
    throw new HttpError(404, "not_found", "\u041D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e);
    if (e instanceof DbError) {
      if (e.unique) return errorResponse(new HttpError(409, "conflict", "\u0422\u0430\u043A\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435 \u0443\u0436\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442"));
      return errorResponse(new HttpError(503, "db_unavailable", "\u0411\u0430\u0437\u0430 \u0434\u0430\u043D\u043D\u044B\u0445 \u0432\u0440\u0435\u043C\u0435\u043D\u043D\u043E \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u043F\u043E\u0437\u0436\u0435."));
    }
    console.error("[api] \u043D\u0435\u043E\u0431\u0440\u0430\u0431\u043E\u0442\u0430\u043D\u043D\u0430\u044F \u043E\u0448\u0438\u0431\u043A\u0430:", e && e.name, String(e && e.message || e).slice(0, 200));
    return errorResponse(new HttpError(500, "server_error", "\u0412\u043D\u0443\u0442\u0440\u0435\u043D\u043D\u044F\u044F \u043E\u0448\u0438\u0431\u043A\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0430"));
  }
}

// worker.js
var worker_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handle(request, env, ctx);
    return env.ASSETS.fetch(request);
  }
};
export {
  worker_default as default
};
