import {
  STRIPE_SECRET_KEY as STRIPE_SECRET_KEY_FALLBACK,
  CLICKSEND_USERNAME as CLICKSEND_USERNAME_FALLBACK,
  CLICKSEND_API_KEY as CLICKSEND_API_KEY_FALLBACK,
  CLICKSEND_FROM as CLICKSEND_FROM_FALLBACK,
  RESEND_API_KEY as RESEND_API_KEY_FALLBACK,
  RESEND_FROM_EMAIL as RESEND_FROM_EMAIL_FALLBACK,
  ADMIN_KEY as ADMIN_KEY_FALLBACK,
  ADMIN_NOTIFY_EMAIL as ADMIN_NOTIFY_EMAIL_FALLBACK,
  ADMIN_NOTIFY_PHONE as ADMIN_NOTIFY_PHONE_FALLBACK
} from './stripe_key.js';

const LIVE_STRIPE_PUBLISHABLE_FALLBACK = 'pk_live_51UWZM9CnfRX8GWxTLl2q82GIPAA8i09K7tukxcaqXnOcgORh5tJwM1ErXtqt1PJxPnn8fTKBQjcBfhyrhdrhPamv00pB6gDmKP';

function isValidStripeSecretKey(val) {
  const s = String(val || '').trim();
  return s.startsWith('sk_') || s.startsWith('rk_');
}

function getConfig(env, overrides = {}) {
  const overrideStripe = isValidStripeSecretKey(overrides.stripeSecretKey) ? String(overrides.stripeSecretKey).trim() : '';
  const resolvedSecret = overrideStripe || env.STRIPE_SECRET_KEY || STRIPE_SECRET_KEY_FALLBACK || '';
  const overridePub = String(overrides.stripePublishableKey || '').trim();
  return {
    stripeSecretKey: resolvedSecret,
    stripePublishableKey: (overridePub && overridePub.startsWith('pk_') ? overridePub : '') || env.STRIPE_PUBLISHABLE_KEY || LIVE_STRIPE_PUBLISHABLE_FALLBACK,
    clicksendUsername: overrides.clicksendUsername || env.CLICKSEND_USERNAME || CLICKSEND_USERNAME_FALLBACK || '',
    clicksendApiKey: overrides.clicksendApiKey || env.CLICKSEND_API_KEY || CLICKSEND_API_KEY_FALLBACK || '',
    clicksendFrom: overrides.clicksendFrom || env.CLICKSEND_FROM || CLICKSEND_FROM_FALLBACK || 'WynnPages',
    clicksendOutboundFrom: overrides.clicksendOutboundFrom || env.CLICKSEND_OUTBOUND_FROM || '',
    resendApiKey: overrides.resendApiKey || env.RESEND_API_KEY || RESEND_API_KEY_FALLBACK || '',
    resendFromEmail: overrides.resendFromEmail || env.RESEND_FROM_EMAIL || RESEND_FROM_EMAIL_FALLBACK || 'WynnPages Atelier <hello@wynnpages.com.au>',
    adminKey: env.ADMIN_KEY || ADMIN_KEY_FALLBACK || 'wynn2026',
    adminNotifyEmail: overrides.adminNotifyEmail || env.ADMIN_NOTIFY_EMAIL || ADMIN_NOTIFY_EMAIL_FALLBACK || '',
    adminNotifyPhone: overrides.adminNotifyPhone || env.ADMIN_NOTIFY_PHONE || ADMIN_NOTIFY_PHONE_FALLBACK || '',
    googleDriveWebhookUrl: overrides.googleDriveWebhookUrl || env.GOOGLE_DRIVE_WEBHOOK_URL || '',
    cfApiToken: overrides.cfApiToken || overrides.cfToken || env.CLOUDFLARE_API_TOKEN || '',
    googlePlacesApiKey: overrides.googlePlacesApiKey || overrides.googlePlacesKey || env.GOOGLE_PLACES_API_KEY || '',
    geminiApiKey: overrides.geminiApiKey || overrides.geminiKey || env.GEMINI_API_KEY || overrides.googlePlacesApiKey || overrides.googlePlacesKey || env.GOOGLE_PLACES_API_KEY || '',
    abn: overrides.abn || env.WYNNPAGES_ABN || ''
  };
}

function verifyAdminAuth(request, env, cfg, body = null) {
  // 1. Check Cloudflare Zero Trust (Access) Identity
  const accessJwt = request.headers.get('cf-access-jwt-assertion') || request.headers.get('cf-access-token');
  const accessEmail = (request.headers.get('cf-access-authenticated-user-email') || '').trim().toLowerCase();

  if (accessJwt || accessEmail) {
    const ownerEmail = (env.ADMIN_NOTIFY_EMAIL || 'dotranquangphuc@gmail.com').trim().toLowerCase();
    if (accessEmail && accessEmail !== ownerEmail && accessEmail !== 'dotranquangphuc@gmail.com') {
      return { ok: false, status: 403, error: 'Forbidden: Unauthorized Zero Trust Identity' };
    }
    return { ok: true, via: 'zero_trust', email: accessEmail || ownerEmail };
  }

  // 2. Fallback to Admin Key Passcode
  try {
    const url = new URL(request.url);
    const providedKey = (body && body.adminKey) || request.headers.get('x-admin-key') || url.searchParams.get('key') || '';
    if (providedKey && cfg && cfg.adminKey && providedKey === cfg.adminKey) {
      return { ok: true, via: 'admin_key' };
    }
  } catch (_) {
    const fallbackKey = (body && body.adminKey) || request.headers.get('x-admin-key') || '';
    if (fallbackKey && cfg && cfg.adminKey && fallbackKey === cfg.adminKey) {
      return { ok: true, via: 'admin_key' };
    }
  }

  return { ok: false, status: 401, error: 'Unauthorized: Missing valid Zero Trust Identity or Admin Passcode' };
}

function isValidAuMobile(rawPhone) {
  const norm = normalizeAuPhone(rawPhone);
  return /^\+614\d{8}$/.test(norm);
}

function normalizeAuPhone(rawPhone) {
  if (!rawPhone) return '';
  let cleaned = String(rawPhone).replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('04') && cleaned.length === 10) {
    return '+61' + cleaned.slice(1);
  }
  if (cleaned.startsWith('614') && cleaned.length === 11) {
    return '+' + cleaned;
  }
  if (cleaned.startsWith('4') && cleaned.length === 9) {
    return '+61' + cleaned;
  }
  return cleaned;
}

function toGsmSafeAscii(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

function sanitizeSmsUrlsForClickSend(str) {
  if (!str) return '';
  let out = String(str);
  // 1. Clean query parameters on any wynnpages.com.au URL so client domains/emails never leak in URL params
  out = out.replace(/https?:\/\/(?:[a-z0-9-]+\.)*wynnpages\.com\.au(?:\/[^\s)]*)?/gi, (fullUrl) => {
    try {
      const u = new URL(fullUrl);
      for (const k of ['domain', 'email', 'ns', 'name']) {
        u.searchParams.delete(k);
      }
      return u.toString();
    } catch (_) {
      return fullUrl;
    }
  });
  // 2. Temporarily tokenize legitimate wynnpages.com.au URLs and bare domains so they are untouched
  const safeTokens = [];
  out = out.replace(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*wynnpages\.com\.au(?:\/[^\s)]*)?/gi, (match) => {
    const idx = safeTokens.length;
    safeTokens.push(match);
    return `__WYNN_SAFE_URL_${idx}__`;
  });
  // 2b. Replace standalone TLD mentions (e.g. ".com.au domain" or ".com.au") before domain stripping
  out = out.replace(/(?<![a-z0-9-])\.(?:com\.au|net\.au|org\.au|id\.au|au|com|net|org)\s+domain\b/gi, 'custom domain');
  out = out.replace(/(?<![a-z0-9-])\.(?:com\.au|net\.au|org\.au|id\.au|au)\b/gi, 'custom domain');
  // 3. Remove any email addresses
  out = out.replace(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, 'our studio email');
  // 4. Remove any non-wynnpages URLs (http:// or https://...)
  out = out.replace(/https?:\/\/[^\s)]+/gi, 'your custom domain');
  // 5. Remove any bare client/third-party domain names (e.g. cafe.com.au, salon.com) without leaving stray leading dots or duplicate "domain"
  out = out.replace(/(?<![a-z0-9.-])\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:com\.au|net\.au|org\.au|id\.au|asn\.au|edu\.au|gov\.au|au|com|net|org|co|io|biz|info|me|site|online|store|shop|beauty|salon|studio|melbourne|sydney)\b/gi, 'your domain');
  out = out.replace(/\.(your (?:custom )?domain)\b/gi, '$1');
  out = out.replace(/\byour domain(?:\s+domain)+\b/gi, 'custom domain');
  // 6. Restore legitimate wynnpages.com.au URLs
  out = out.replace(/__WYNN_SAFE_URL_(\d+)__/g, (_, idx) => safeTokens[Number(idx)] || '');
  return out;
}

function normalizeClickSendSender(rawFrom) {
  const s = String(rawFrom || '').trim();
  if (!s) return '';
  if (/^[+\d\s().-]+$/.test(s)) {
    const digits = s.replace(/\D/g, '');
    if (digits.startsWith('04') && digits.length === 10) return `+61${digits.slice(1)}`;
    if (digits.startsWith('614') && digits.length === 11) return `+${digits}`;
    if (digits.startsWith('4') && digits.length === 9) return `+61${digits}`;
    return `+${digits}`;
  }
  return s;
}

async function sendClickSendSms(toPhone, bodyText, cfg, extraOpts = {}) {
  let senderMode = extraOpts.senderMode || '';
  let fromOverride = extraOpts.fromOverride || '';
  if (typeof toPhone === 'object' && toPhone !== null) {
    cfg = toPhone.cfg || cfg;
    bodyText = toPhone.message || toPhone.body || bodyText;
    senderMode = toPhone.senderMode || senderMode;
    fromOverride = toPhone.fromOverride || fromOverride;
    toPhone = toPhone.to || toPhone.phone;
  }
  const formattedTo = normalizeAuPhone(toPhone);
  const safeBody = toGsmSafeAscii(sanitizeSmsUrlsForClickSend(bodyText));
  if (!formattedTo) {
    return { sent: false, reason: 'Missing recipient phone number' };
  }
  if (!cfg.clicksendUsername || !cfg.clicksendApiKey) {
    return { sent: false, reason: 'Chưa có ClickSend Username / API Key (Hãy bấm nút Cấu hình ClickSend trên /admin hoặc thêm vào Cloudflare)' };
  }

  // Dual-Sender Routing:
  // - 'outbound': Dedicated 2-Way AU Mobile (+614xx...) so tradies see a local mobile number & can reply Y/N
  // - 'brand' (default for paid/post-payment/launch): Brand Name ('WynnPages') for official studio credibility
  const outboundNum = normalizeClickSendSender(cfg.clicksendOutboundFrom || '');
  const brandSender = normalizeClickSendSender(cfg.clicksendFrom || 'WynnPages');
  const resolvedFrom = fromOverride
    ? normalizeClickSendSender(fromOverride)
    : (senderMode === 'outbound' ? (outboundNum || brandSender) : brandSender);

  async function attemptSend(fromValue) {
    const auth = btoa(`${cfg.clicksendUsername}:${cfg.clicksendApiKey}`);
    const msgObj = {
      source: 'wynnpages-atelier',
      body: safeBody,
      to: formattedTo
    };
    if (fromValue) {
      msgObj.from = fromValue;
    }

    const res = await fetch('https://rest.clicksend.com/v3/sms/send', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ messages: [msgObj] })
    });

    const data = await res.json().catch(() => ({}));
    const firstMsg = data && data.data && Array.isArray(data.data.messages) ? data.data.messages[0] : null;
    const msgStatus = firstMsg ? firstMsg.status : null;
    return { res, data, firstMsg, msgStatus };
  }

  try {
    let usedFrom = resolvedFrom;
    let { res, data, firstMsg, msgStatus } = await attemptSend(resolvedFrom);

    if (resolvedFrom && msgStatus && msgStatus !== 'SUCCESS') {
      usedFrom = '';
      const retry = await attemptSend('');
      res = retry.res;
      data = retry.data;
      firstMsg = retry.firstMsg;
      msgStatus = retry.msgStatus;
    }

    if (!res.ok || data.response_code !== 'SUCCESS') {
      return { sent: false, reason: data.response_msg || `ClickSend HTTP ${res.status}`, raw: data, fromUsed: usedFrom };
    }

    if (msgStatus && msgStatus !== 'SUCCESS') {
      return {
        sent: false,
        reason: `ClickSend từ chối gửi: ${msgStatus} (${firstMsg.error_text || 'Kiểm tra số dư hoặc Sender ID trên ClickSend'})`,
        raw: firstMsg,
        fromUsed: usedFrom
      };
    }

    return {
      sent: true,
      to: formattedTo,
      fromUsed: usedFrom || (firstMsg && firstMsg.from) || '',
      senderMode: senderMode || 'brand',
      messageId: firstMsg ? firstMsg.message_id : null,
      status: msgStatus || 'SUCCESS',
      price: firstMsg ? firstMsg.message_price : null
    };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}

const WYNN_SYNCED_SETTING_KEYS = [
  'stripeSecretKey',
  'stripePublishableKey',
  'stripeWebhookSecret',
  'clicksendUsername',
  'clicksendApiKey',
  'clicksendFrom',
  'clicksendOutboundFrom',
  'resendApiKey',
  'resendFromEmail',
  'googleDriveWebhookUrl',
  'cfApiToken',
  'googlePlacesApiKey',
  'geminiApiKey',
  'telegramBotToken',
  'telegramChatId',
  'adminIp',
  'adminIpList',
  'abn'
];

function isBotUserAgent(ua = '') {
  return /bot|crawler|spider|facebookexternalhit|Facebot|WhatsApp|TelegramBot|Slackbot|Discordbot|LinkedInBot|Twitterbot|Googlebot|bingbot|Applebot|curl|python|headless|Bytespider|GPTBot|PetalBot|HeadlessChrome|PhantomJS|Playwright|Puppeteer/i.test(String(ua || ''));
}

function isCloudScannerRequest(request, uaRaw = '') {
  const uaStr = String(uaRaw || '');
  if (!uaStr.trim() || isBotUserAgent(uaStr)) return true;
  const uaLow = uaStr.toLowerCase();
  if (/x11;\s*linux\s*x86_64/i.test(uaLow) && !/android/i.test(uaLow)) {
    return true;
  }
  const cf = (request && request.cf) || {};
  const cfCountry = String(cf.country || '').toUpperCase();
  if (cfCountry && cfCountry !== 'AU' && cfCountry !== 'VN') {
    return true;
  }
  const asOrg = String(cf.asOrganization || '');
  if (/(?:amazon|aws|google\s*llc|google cloud|microsoft|azure|digitalocean|hetzner|ovh|linode|akamai|choopa|vultr|datacamp|m247|contabo|censys|shodan|zscaler|proofpoint|mimecast|palo alto|barracuda|cloudflare|fastly|oracle cloud|alibaba)/i.test(asOrg)) {
    return true;
  }
  const bm = cf.botManagement || {};
  if (bm.verifiedBot) return true;
  if (typeof bm.score === 'number' && bm.score > 0 && bm.score < 30) return true;
  return false;
}

function getRequestClientIp(request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    (request.headers.get('x-forwarded-for') || '').split(',')[0] ||
    ''
  ).trim();
}

function requestHasAdminCookie(request) {
  const cookieHeader = request.headers.get('cookie') || '';
  return /(?:^|;\s*)wynn_admin=1(?:;|$)/.test(cookieHeader);
}

function parseAdminIpList(rawIp = '', rawList = '') {
  const set = new Set();
  for (const src of [rawIp, rawList]) {
    String(src || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean).forEach(ip => set.add(ip));
  }
  return Array.from(set);
}

function buildAdminHeaders(baseHeaders = {}) {
  return {
    ...baseHeaders,
    'Set-Cookie': 'wynn_admin=1; Domain=.wynnpages.com.au; Path=/; Max-Age=31536000; SameSite=Lax; Secure'
  };
}

async function captureAdminIp(request, env) {
  const ip = getRequestClientIp(request);
  if (!ip) return '';
  try {
    const { settings } = await loadSyncedRuntime(env);
    const list = parseAdminIpList(settings.adminIp, settings.adminIpList);
    if (list.includes(ip) && settings.adminIp) return ip;
    const merged = [ip, ...list.filter(x => x !== ip)].slice(0, 8);
    const db = getD1(env);
    if (db) {
      // Persist admin IP solely to D1 during GET/read requests — zero KV writes!
      await ensureD1Schema(env);
      const nowIso = new Date().toISOString();
      await db.batch([
        db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
          .bind('adminIp', ip, nowIso),
        db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
          .bind('adminIpList', merged.join(','), nowIso)
      ]).catch(() => {});
    }
  } catch (_) {}
  return ip;
}

function getD1(env) {
  return (env && (env.DB || env.wynnpages_db)) || null;
}

let _d1SchemaPromise = null;
async function ensureD1Schema(env) {
  const db = getD1(env);
  if (!db) return false;
  if (!_d1SchemaPromise) {
    _d1SchemaPromise = (async () => {
      const statements = [
        `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, email TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', business_name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', demo_slug TEXT NOT NULL DEFAULT '', demo_url TEXT NOT NULL DEFAULT '', live_url TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT '', payment_status TEXT NOT NULL DEFAULT 'unpaid', flow_type TEXT NOT NULL DEFAULT 'inbound', view_count INTEGER NOT NULL DEFAULT 0, claim_click_count INTEGER NOT NULL DEFAULT 0, last_viewed_at TEXT NOT NULL DEFAULT '', last_clicked_at TEXT NOT NULL DEFAULT '', last_viewer_device TEXT NOT NULL DEFAULT '', metadata_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS idx_clients_slug ON clients(demo_slug)`,
        `CREATE INDEX IF NOT EXISTS idx_clients_live_url ON clients(live_url)`,
        `CREATE TABLE IF NOT EXISTS activity_events (id TEXT PRIMARY KEY, type TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '🔔', title TEXT NOT NULL, message TEXT NOT NULL, client_name TEXT NOT NULL DEFAULT '', slug TEXT NOT NULL DEFAULT '', timestamp TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS idx_activity_timestamp ON activity_events(timestamp DESC)`,
        `CREATE TABLE IF NOT EXISTS tracking_events (id TEXT PRIMARY KEY, slug TEXT NOT NULL DEFAULT '', client_id TEXT NOT NULL DEFAULT '', event_type TEXT NOT NULL, device TEXT NOT NULL DEFAULT 'Desktop', user_agent TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS idx_tracking_slug_created ON tracking_events(slug, created_at DESC)`,
        `CREATE TABLE IF NOT EXISTS scheduled_sms (id TEXT PRIMARY KEY, client_id TEXT NOT NULL DEFAULT '', client_name TEXT NOT NULL DEFAULT '', to_phone TEXT NOT NULL, body_text TEXT NOT NULL, scheduled_for_utc TEXT NOT NULL, scheduled_for_au TEXT NOT NULL, au_timezone TEXT NOT NULL DEFAULT 'Australia/Sydney', status TEXT NOT NULL DEFAULT 'pending', error_reason TEXT NOT NULL DEFAULT '', sent_at TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS idx_scheduled_sms_due ON scheduled_sms(status, scheduled_for_utc)`,
        `CREATE TABLE IF NOT EXISTS lead_hunter_leads (id TEXT PRIMARY KEY, place_id TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', industry TEXT NOT NULL DEFAULT 'other', lead_type TEXT NOT NULL DEFAULT '', imported INTEGER NOT NULL DEFAULT 0, data_json TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS rate_locks (lock_key TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS sms_history (id TEXT PRIMARY KEY, client_id TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT 'sms', to_phone TEXT NOT NULL DEFAULT '', body_text TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'OK', reason TEXT NOT NULL DEFAULT '', timestamp TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS idx_sms_history_client ON sms_history(client_id, timestamp DESC)`
      ];
      await db.batch(statements.map((sql) => db.prepare(sql)));
      return true;
    })().catch((err) => {
      _d1SchemaPromise = null;
      console.error('[D1 schema]', err);
      return false;
    });
  }
  return _d1SchemaPromise;
}

async function hasD1RateLock(env, lockKey) {
  if (!lockKey) return false;
  const db = getD1(env);
  if (db) {
    await ensureD1Schema(env);
    const row = await db.prepare('SELECT expires_at FROM rate_locks WHERE lock_key = ?').bind(lockKey).first().catch(() => null);
    return Boolean(row && Number(row.expires_at) > Date.now());
  }
  if (env && env.WYNN_KV) {
    return Boolean(await env.WYNN_KV.get(lockKey).catch(() => null));
  }
  return false;
}

async function acquireD1RateLock(env, lockKey, ttlSeconds = 21600) {
  if (!lockKey) return true;
  const db = getD1(env);
  const now = Date.now();
  const expiresAt = now + Math.max(10, Number(ttlSeconds) || 21600) * 1000;
  if (db) {
    await ensureD1Schema(env);
    const res = await db.prepare(
      `INSERT INTO rate_locks (lock_key, expires_at) VALUES (?, ?)
       ON CONFLICT(lock_key) DO UPDATE SET expires_at = excluded.expires_at
       WHERE rate_locks.expires_at <= ?`
    ).bind(lockKey, expiresAt, now).run().catch(() => null);
    if (res && res.meta) {
      return Number(res.meta.changes || 0) > 0;
    }
    return false;
  }
  if (env && env.WYNN_KV) {
    const existing = await env.WYNN_KV.get(lockKey).catch(() => null);
    if (existing) return false;
    await env.WYNN_KV.put(lockKey, new Date(now).toISOString(), { expirationTtl: ttlSeconds }).catch(() => {});
    return true;
  }
  return true;
}

async function syncClientsKvSnapshot(env) {
  if (!env || !env.WYNN_KV) return;
  const db = getD1(env);
  if (!db) return;
  try {
    await ensureD1Schema(env);
    const res = await db.prepare(
      'SELECT id, email, name, business_name, phone, demo_slug, demo_url, live_url, stage, payment_status, flow_type, view_count, claim_click_count, updated_at FROM clients ORDER BY updated_at DESC LIMIT 250'
    ).all().catch(() => null);
    const rows = (res && Array.isArray(res.results)) ? res.results : [];
    const payload = JSON.stringify(rows);
    const prevRow = await db.prepare('SELECT value FROM settings WHERE key = ?').bind('clients_data_hash').first().catch(() => null);
    if (prevRow && prevRow.value === payload) return; // Unchanged — skip KV write
    await env.WYNN_KV.put('CLIENTS_DATA', payload).catch(() => {});
    await db.prepare(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    ).bind('clients_data_hash', payload, new Date().toISOString()).run().catch(() => {});
  } catch (_) {}
}

function runInBg(ctx, promise) {
  if (!promise) return;
  const wrapped = Promise.resolve(promise).catch((err) => {
    console.error('[bg-task error]', err && err.message ? err.message : err);
  });
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(wrapped);
    return null;
  }
  return wrapped;
}

async function loadSyncedRuntime(env, overrides = {}) {
  const db = getD1(env);
  const d1Settings = {};
  let d1Count = 0;
  if (db) {
    await ensureD1Schema(env);
    const rowsRes = await db.prepare('SELECT key, value FROM settings').all().catch(() => null);
    if (rowsRes && Array.isArray(rowsRes.results)) {
      d1Count = rowsRes.results.length;
      for (const r of rowsRes.results) {
        if (r && r.key) d1Settings[r.key] = String(r.value || '');
      }
    }
  }

  // Only fall back to single-key APP_SETTINGS (or legacy KV keys) when D1 settings table has no keys yet
  let kvCreds = {};
  let kvTg = {};
  if ((!db || d1Count === 0) && env && env.WYNN_KV) {
    const appSettings = await env.WYNN_KV.get('APP_SETTINGS', 'json').catch(() => null);
    if (appSettings && typeof appSettings === 'object') {
      kvCreds = appSettings;
    } else {
      const [legacyCreds, legacyTg] = await Promise.all([
        env.WYNN_KV.get('studio_runtime_creds', 'json').catch(() => null),
        env.WYNN_KV.get('telegram_config', 'json').catch(() => null)
      ]);
      kvCreds = legacyCreds || {};
      kvTg = legacyTg || {};
    }
  }

  const synced = {};
  for (const key of WYNN_SYNCED_SETTING_KEYS) {
    let val = '';
    if (Object.prototype.hasOwnProperty.call(d1Settings, key) && d1Settings[key]) {
      val = d1Settings[key];
    } else if (key === 'telegramBotToken') {
      val = (kvTg && kvTg.botToken) || kvCreds.telegramBotToken || (env && env.TELEGRAM_BOT_TOKEN) || '';
    } else if (key === 'telegramChatId') {
      val = (kvTg && kvTg.chatId) || kvCreds.telegramChatId || (env && env.TELEGRAM_CHAT_ID) || '';
    } else if (kvCreds && kvCreds[key]) {
      val = String(kvCreds[key]);
    }
    synced[key] = val;
  }

  // One-time backfill into D1 when D1 settings table is empty
  if (db && d1Count === 0) {
    const backfillNow = new Date().toISOString();
    const stmts = [];
    for (const key of WYNN_SYNCED_SETTING_KEYS) {
      if (synced[key]) {
        stmts.push(
          db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING')
            .bind(key, synced[key], backfillNow)
        );
      }
    }
    if (stmts.length) {
      await db.batch(stmts).catch(() => {});
    }
  }

  const mergedOverrides = {};
  for (const key of WYNN_SYNCED_SETTING_KEYS) {
    if (synced[key]) mergedOverrides[key] = synced[key];
  }
  if (overrides && typeof overrides === 'object') {
    for (const [k, v] of Object.entries(overrides)) {
      if (v) mergedOverrides[k] = v;
    }
  }

  const baseCfg = getConfig(env, mergedOverrides);
  const validOverrideStripe = isValidStripeSecretKey(mergedOverrides.stripeSecretKey) ? String(mergedOverrides.stripeSecretKey).trim() : '';
  const cfg = {
    ...baseCfg,
    stripeSecretKey: (validOverrideStripe || baseCfg.stripeSecretKey || '').trim(),
    stripeWebhookSecret: (mergedOverrides.stripeWebhookSecret || (env && env.STRIPE_WEBHOOK_SECRET) || '').trim(),
    clicksendFrom: (mergedOverrides.clicksendFrom || baseCfg.clicksendFrom || '').trim(),
    clicksendOutboundFrom: (mergedOverrides.clicksendOutboundFrom || baseCfg.clicksendOutboundFrom || '').trim(),
    telegramBotToken: (mergedOverrides.telegramBotToken || (env && env.TELEGRAM_BOT_TOKEN) || '').trim(),
    telegramChatId: (mergedOverrides.telegramChatId || (env && env.TELEGRAM_CHAT_ID) || '').trim(),
    geminiApiKey: (mergedOverrides.geminiApiKey || mergedOverrides.googlePlacesApiKey || baseCfg.geminiApiKey || (env && env.GEMINI_API_KEY) || '').trim(),
    abn: String(mergedOverrides.abn || baseCfg.abn || '').trim(),
    adminIp: String(synced.adminIp || '').trim(),
    adminIpList: parseAdminIpList(synced.adminIp, synced.adminIpList)
  };

  return {
    settings: synced,
    cfg,
    stripeEnvConfigured: Boolean(env && env.STRIPE_SECRET_KEY)
  };
}

async function saveSyncedSettings(env, incoming = {}, opts = {}) {
  const db = getD1(env);
  const nowIso = new Date().toISOString();
  const current = await loadSyncedRuntime(env);
  const next = { ...current.settings };

  let hasChanges = false;
  for (const key of WYNN_SYNCED_SETTING_KEYS) {
    if (Object.prototype.hasOwnProperty.call(incoming, key)) {
      const val = String(incoming[key] || '').trim();
      if ((val || opts.clearEmpty) && next[key] !== val) {
        next[key] = val;
        hasChanges = true;
      }
    }
  }

  const stripeKeyChanged = Boolean(
    Object.prototype.hasOwnProperty.call(incoming, 'stripeSecretKey') &&
    String(incoming.stripeSecretKey || '').trim() &&
    String(incoming.stripeSecretKey || '').trim() !== String(current.settings.stripeSecretKey || '').trim()
  );
  if (stripeKeyChanged && !incoming.stripeWebhookSecret && current.settings.stripeWebhookSecret) {
    next.stripeWebhookSecret = '';
    incoming.stripeWebhookSecret = '';
    hasChanges = true;
  }

  // Skip all D1 and KV writes when nothing actually changed
  if (!hasChanges) {
    return current.settings;
  }

  if (db) {
    await ensureD1Schema(env);
    const stmts = [];
    for (const key of WYNN_SYNCED_SETTING_KEYS) {
      if (Object.prototype.hasOwnProperty.call(incoming, key) && next[key] !== current.settings[key]) {
        stmts.push(
          db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
            .bind(key, String(next[key] || ''), nowIso)
        );
      }
    }
    if (stmts.length) {
      await db.batch(stmts);
    }
  }

  // Persist the entire settings object under ONE single KV key: APP_SETTINGS
  if (env && env.WYNN_KV && opts.skipKv !== true) {
    const kvSettings = {};
    for (const key of WYNN_SYNCED_SETTING_KEYS) {
      if (next[key]) kvSettings[key] = next[key];
    }
    kvSettings.updatedAt = nowIso;
    await env.WYNN_KV.put('APP_SETTINGS', JSON.stringify(kvSettings)).catch(() => {});
  }

  if (stripeKeyChanged && next.stripeSecretKey) {
    await migrateD1ClientsToCurrentStripe(env, next.stripeSecretKey).catch(() => {});
  }

  return next;
}

async function ensureStripeCustomerMigrated(env, idOrSlug, stripeSecretKey) {
  if (!idOrSlug || !stripeSecretKey) return null;
  const raw = String(idOrSlug).trim();
  if (raw.startsWith('cus_')) {
    const checkRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(raw)}`, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
    }).catch(() => null);
    if (checkRes && checkRes.ok) {
      const custObj = await checkRes.json().catch(() => null);
      if (custObj && !custObj.deleted) return custObj;
    }
  }

  const db = getD1(env);
  if (!db) return null;
  await ensureD1Schema(env);
  const cleanSlug = slugifyName(raw.replace(/^cus_[A-Za-z0-9]+$/i, '') || raw);
  let d1Row = await db.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(raw).first().catch(() => null);
  if (!d1Row && cleanSlug) {
    d1Row = await db.prepare('SELECT * FROM clients WHERE LOWER(demo_slug) = LOWER(?) LIMIT 1').bind(cleanSlug).first().catch(() => null);
  }
  if (!d1Row) return null;

  let metaObj = {};
  try { metaObj = JSON.parse(d1Row.metadata_json || '{}'); } catch (_) {}
  const rawMeta = (metaObj && metaObj.metadata && typeof metaObj.metadata === 'object') ? metaObj.metadata : {};
  const slugVal = slugifyName(d1Row.demo_slug || metaObj.demoSlug || d1Row.business_name || d1Row.name || '');

  const existingBySlug = slugVal ? await findCustomerBySlugOrId(slugVal, stripeSecretKey).catch(() => null) : null;
  if (existingBySlug && existingBySlug.id && existingBySlug.id.startsWith('cus_')) {
    if (d1Row.id !== existingBySlug.id) {
      await db.prepare('DELETE FROM clients WHERE id = ?').bind(d1Row.id).run().catch(() => {});
      await upsertD1Client(env, { ...metaObj, ...existingBySlug, id: existingBySlug.id });
    }
    const gRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(existingBySlug.id)}`, {
      headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
    }).catch(() => null);
    if (gRes && gRes.ok) return await gRes.json().catch(() => existingBySlug);
  }

  const cParams = new URLSearchParams();
  const bizName = d1Row.business_name || metaObj.businessName || d1Row.name || metaObj.name || slugVal || 'Boutique';
  const emailVal = d1Row.email || metaObj.email || '';
  const phoneVal = d1Row.phone || metaObj.phone || metaObj.displayPhone || '';
  cParams.append('name', bizName);
  if (emailVal) cParams.append('email', emailVal);
  if (phoneVal) cParams.append('phone', phoneVal);

  const preservedMeta = {
    ...rawMeta,
    business_name: bizName,
    customer_name: d1Row.name || metaObj.name || bizName,
    customer_email: emailVal,
    customer_phone: phoneVal,
    display_phone: metaObj.displayPhone || phoneVal,
    demo_slug: slugVal,
    demo_url: d1Row.demo_url || metaObj.demoUrl || (slugVal ? `https://${slugVal}.wynnpages.com.au` : ''),
    live_url: d1Row.live_url || metaObj.liveUrl || '',
    flow_type: d1Row.flow_type || metaObj.flowType || 'outbound',
    stage: d1Row.stage || metaObj.stage || 'outbound_pitched',
    deal_status: metaObj.dealStatus || rawMeta.deal_status || 'standard',
    deal_expires_at: metaObj.dealExpiresAt || rawMeta.deal_expires_at || '',
    channel_mode: metaObj.channelMode || rawMeta.channel_mode || 'sms',
    demo_view_count: String(Math.max(Number(d1Row.view_count || 0), Number(metaObj.demoViewCount || 0))),
    claim_click_count: String(Math.max(Number(d1Row.claim_click_count || 0), Number(metaObj.claimClickCount || 0)))
  };
  for (const [mk, mv] of Object.entries(preservedMeta)) {
    if (mv !== undefined && mv !== null && String(mv) !== '') {
      cParams.append(`metadata[${mk}]`, String(mv).slice(0, 490));
    }
  }

  const createRes = await fetch('https://api.stripe.com/v1/customers', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${stripeSecretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: cParams.toString()
  }).catch(() => null);
  if (!createRes || !createRes.ok) return null;

  const newCust = await createRes.json().catch(() => null);
  if (!newCust || !newCust.id) return null;

  const formattedNew = formatCustomerRecord(newCust);
  if (d1Row.id !== newCust.id) {
    await db.prepare('DELETE FROM clients WHERE id = ?').bind(d1Row.id).run().catch(() => {});
  }
  await upsertD1Client(env, {
    ...metaObj,
    ...formattedNew,
    id: newCust.id,
    demoViewCount: Math.max(Number(d1Row.view_count || 0), Number(formattedNew.demoViewCount || 0)),
    claimClickCount: Math.max(Number(d1Row.claim_click_count || 0), Number(formattedNew.claimClickCount || 0))
  });
  return newCust;
}

async function migrateD1ClientsToCurrentStripe(env, stripeSecretKey) {
  const db = getD1(env);
  if (!db || !stripeSecretKey) return;
  await ensureD1Schema(env);
  const res = await db.prepare('SELECT id, demo_slug FROM clients LIMIT 100').all().catch(() => null);
  const rows = (res && Array.isArray(res.results)) ? res.results : [];
  for (const r of rows) {
    if (r && r.id) {
      await ensureStripeCustomerMigrated(env, r.id, stripeSecretKey).catch(() => null);
    }
  }
}

async function upsertD1Client(env, clientObj) {
  const db = getD1(env);
  if (!db || !clientObj) return null;
  await ensureD1Schema(env);

  const cleanSlug = slugifyName(clientObj.demoSlug || clientObj.businessName || clientObj.name || '');
  const id = String(clientObj.id || (cleanSlug ? `local_${cleanSlug}` : '')).trim();
  if (!id) return null;

  const nowIso = new Date().toISOString();
  const viewCount = Number(clientObj.demoViewCount || clientObj.viewCount || 0);
  const clickCount = Number(clientObj.claimClickCount || 0);
  const createdMs = Number(clientObj.created || Date.now());
  const metaJson = JSON.stringify(clientObj).slice(0, 65000);

  await db.prepare(`
    INSERT INTO clients (
      id, email, name, business_name, phone, demo_slug, demo_url, live_url,
      stage, payment_status, flow_type, view_count, claim_click_count,
      last_viewed_at, last_clicked_at, last_viewer_device, metadata_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      email = CASE WHEN excluded.email != '' THEN excluded.email ELSE clients.email END,
      name = CASE WHEN excluded.name != '' THEN excluded.name ELSE clients.name END,
      business_name = CASE WHEN excluded.business_name != '' THEN excluded.business_name ELSE clients.business_name END,
      phone = CASE WHEN excluded.phone != '' THEN excluded.phone ELSE clients.phone END,
      demo_slug = CASE WHEN excluded.demo_slug != '' THEN excluded.demo_slug ELSE clients.demo_slug END,
      demo_url = CASE WHEN excluded.demo_url != '' THEN excluded.demo_url ELSE clients.demo_url END,
      live_url = excluded.live_url,
      stage = CASE WHEN excluded.stage != '' THEN excluded.stage ELSE clients.stage END,
      payment_status = CASE WHEN excluded.payment_status != '' THEN excluded.payment_status ELSE clients.payment_status END,
      flow_type = CASE WHEN excluded.flow_type != '' THEN excluded.flow_type ELSE clients.flow_type END,
      view_count = MAX(clients.view_count, excluded.view_count),
      claim_click_count = MAX(clients.claim_click_count, excluded.claim_click_count),
      last_viewed_at = CASE WHEN excluded.last_viewed_at != '' THEN excluded.last_viewed_at ELSE clients.last_viewed_at END,
      last_clicked_at = CASE WHEN excluded.last_clicked_at != '' THEN excluded.last_clicked_at ELSE clients.last_clicked_at END,
      last_viewer_device = CASE WHEN excluded.last_viewer_device != '' THEN excluded.last_viewer_device ELSE clients.last_viewer_device END,
      metadata_json = excluded.metadata_json,
      updated_at = excluded.updated_at
  `).bind(
    id,
    String(clientObj.email || ''),
    String(clientObj.name || ''),
    String(clientObj.businessName || ''),
    String(clientObj.phone || ''),
    cleanSlug,
    String(clientObj.demoUrl || ''),
    String(clientObj.liveUrl || ''),
    String(clientObj.stage || ''),
    String(clientObj.paymentStatus || 'unpaid'),
    String(clientObj.flowType || 'inbound'),
    viewCount,
    clickCount,
    String(clientObj.demoLastViewedAt || ''),
    String(clientObj.demoLastClickedAt || ''),
    String(clientObj.demoViewerDevice || ''),
    metaJson,
    createdMs,
    nowIso
  ).run().catch((err) => {
    console.error('[D1 upsert client]', err);
  });

  return id;
}

async function deleteD1Client(env, clientId, cleanSlug = '') {
  const db = getD1(env);
  if (!db || (!clientId && !cleanSlug)) return;
  await ensureD1Schema(env);
  const stmts = [];
  if (clientId) {
    const cid = String(clientId);
    stmts.push(
      db.prepare('DELETE FROM clients WHERE id = ?').bind(cid),
      db.prepare('DELETE FROM tracking_events WHERE client_id = ?').bind(cid),
      db.prepare('DELETE FROM sms_history WHERE client_id = ?').bind(cid),
      db.prepare('DELETE FROM scheduled_sms WHERE client_id = ?').bind(cid)
    );
  }
  if (cleanSlug) {
    const s = slugifyName(cleanSlug);
    if (s) {
      stmts.push(
        db.prepare('DELETE FROM clients WHERE LOWER(demo_slug) = LOWER(?)').bind(s),
        db.prepare('DELETE FROM tracking_events WHERE LOWER(slug) = LOWER(?)').bind(s),
        db.prepare('DELETE FROM activity_events WHERE LOWER(slug) = LOWER(?)').bind(s),
        db.prepare('DELETE FROM rate_locks WHERE lock_key LIKE ?').bind(`%:${s}%`)
      );
    }
  }
  if (stmts.length) {
    await db.batch(stmts).catch(() => {});
  }
}

async function purgeDemoSiteAssetsFromKv(env, rawSlug, customerId = '') {
  if (!env || !env.WYNN_KV) return 0;
  let deletedCount = 0;
  const cleanSlug = slugifyName(String(rawSlug || '').replace(/\.wynnpages\.com\.au$/i, ''));
  const tasks = [];

  if (cleanSlug) {
    const metaKey = `site_meta:${cleanSlug}`;
    const prevMeta = await env.WYNN_KV.get(metaKey, 'json').catch(() => null);
    const assetKeys = new Set();
    if (prevMeta && Array.isArray(prevMeta.filesList)) {
      for (const p of prevMeta.filesList) {
        assetKeys.add(`site_asset:${cleanSlug}:${p}`);
      }
    }
    try {
      const listed = await env.WYNN_KV.list({ prefix: `site_asset:${cleanSlug}:` });
      if (listed && Array.isArray(listed.keys)) {
        for (const k of listed.keys) {
          if (k && k.name) assetKeys.add(k.name);
        }
      }
    } catch (_) {}

    for (const k of assetKeys) {
      tasks.push(env.WYNN_KV.delete(k).catch(() => {}));
      deletedCount++;
    }
    for (const keyName of [
      `sub_${cleanSlug}`,
      `demo_code:${cleanSlug}`,
      `code_${cleanSlug}`,
      `demo_zip:${cleanSlug}`,
      `demo_views:${cleanSlug}`,
      `demo_notify_lock:${cleanSlug}`,
      metaKey
    ]) {
      tasks.push(env.WYNN_KV.delete(keyName).catch(() => {}));
      deletedCount++;
    }
  }

  if (customerId) {
    const cid = String(customerId).trim();
    tasks.push(
      env.WYNN_KV.delete(`revision_data:${cid}`).catch(() => {}),
      env.WYNN_KV.delete(`sms_history:${cid}`).catch(() => {}),
      env.WYNN_KV.delete(`revision_file:${cid}:menu`).catch(() => {}),
      env.WYNN_KV.delete(`revision_file:${cid}:photos`).catch(() => {})
    );
    try {
      const revFiles = await env.WYNN_KV.list({ prefix: `revision_file:${cid}:` });
      if (revFiles && Array.isArray(revFiles.keys)) {
        for (const k of revFiles.keys) {
          if (k && k.name) tasks.push(env.WYNN_KV.delete(k.name).catch(() => {}));
        }
      }
    } catch (_) {}
  }

  await Promise.all(tasks);
  return deletedCount;
}

async function getD1ClientsIndex(env) {
  const db = getD1(env);
  const byId = new Map();
  const bySlug = new Map();
  if (!db) return { byId, bySlug, rows: [] };
  await ensureD1Schema(env);
  const res = await db.prepare('SELECT * FROM clients ORDER BY updated_at DESC').all().catch(() => null);
  const rows = (res && Array.isArray(res.results)) ? res.results : [];
  for (const row of rows) {
    if (row.id) byId.set(row.id, row);
    if (row.demo_slug) bySlug.set(row.demo_slug.toLowerCase(), row);
  }
  return { byId, bySlug, rows };
}

async function recordD1TrackingEvent(env, { slug = '', clientId = '', eventType = 'demo_view', device = 'Desktop', userAgent = '', businessName = '', knownClient = null }) {
  const db = getD1(env);
  const nowIso = new Date().toISOString();
  const cleanSlug = slugifyName(slug);
  if (!db) {
    return { viewCount: null, claimClickCount: null, lastViewedAt: nowIso, lastClickedAt: nowIso, clientId, slug: cleanSlug };
  }
  await ensureD1Schema(env);

  let targetRow = null;
  if (clientId) {
    targetRow = await db.prepare('SELECT id, demo_slug, view_count, claim_click_count, business_name, name, stage, metadata_json FROM clients WHERE id = ?').bind(String(clientId)).first().catch(() => null);
  }
  if (!targetRow && cleanSlug) {
    targetRow = await db.prepare('SELECT id, demo_slug, view_count, claim_click_count, business_name, name, stage, metadata_json FROM clients WHERE LOWER(demo_slug) = LOWER(?) LIMIT 1').bind(cleanSlug).first().catch(() => null);
  }

  // Never materialize synthetic/ghost rows for deleted or non-existent clients
  if (!targetRow && knownClient && knownClient.id) {
    await upsertD1Client(env, knownClient);
    targetRow = await db.prepare('SELECT id, demo_slug, view_count, claim_click_count, business_name, name, stage, metadata_json FROM clients WHERE id = ?').bind(String(knownClient.id)).first().catch(() => null);
  }
  if (!targetRow) {
    return { notFound: true, clientId: '', slug: cleanSlug, viewCount: 0, claimClickCount: 0 };
  }

  const effectiveId = targetRow.id;
  const resolvedSlug = targetRow.demo_slug || cleanSlug;
  const resolvedBiz = targetRow.business_name || targetRow.name || businessName || resolvedSlug || 'Boutique';

  if (eventType === 'claim_click') {
    await db.prepare(`
      UPDATE clients SET
        claim_click_count = claim_click_count + 1,
        last_clicked_at = ?,
        last_viewer_device = ?,
        updated_at = ?
      WHERE id = ?
    `).bind(nowIso, device, nowIso, effectiveId).run();
  } else {
    await db.prepare(`
      UPDATE clients SET
        view_count = view_count + 1,
        last_viewed_at = ?,
        last_viewer_device = ?,
        updated_at = ?
      WHERE id = ?
    `).bind(nowIso, device, nowIso, effectiveId).run();
  }

  await db.prepare(`
    INSERT INTO tracking_events (id, slug, client_id, event_type, device, user_agent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    `trk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    resolvedSlug,
    effectiveId,
    eventType,
    device,
    String(userAgent || '').slice(0, 240),
    nowIso
  ).run().catch(() => {});

  const updated = await db.prepare('SELECT id, view_count, claim_click_count, last_viewed_at, last_clicked_at FROM clients WHERE id = ?').bind(effectiveId).first().catch(() => null);
  return {
    clientId: effectiveId,
    slug: resolvedSlug,
    businessName: resolvedBiz,
    viewCount: Number((updated && updated.view_count) || 1),
    claimClickCount: Number((updated && updated.claim_click_count) || (eventType === 'claim_click' ? 1 : 0)),
    lastViewedAt: (updated && updated.last_viewed_at) || nowIso,
    lastClickedAt: (updated && updated.last_clicked_at) || nowIso,
    device
  };
}

async function verifyStripeWebhookSig(rawBody, sigHeader, secret) {
  if (!secret) return true;
  if (!sigHeader || typeof sigHeader !== 'string') return false;
  const parts = {};
  for (const item of sigHeader.split(',')) {
    const [k, v] = item.split('=');
    if (k && v) parts[k.trim()] = v.trim();
  }
  const ts = Number(parts.t || 0);
  const v1 = parts.v1 || '';
  if (!ts || !v1 || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
    return false;
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ts}.${rawBody}`));
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hex.length !== v1.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) {
    diff |= hex.charCodeAt(i) ^ v1.charCodeAt(i);
  }
  return diff === 0;
}

const AU_TIMEZONE = 'Australia/Sydney';

function formatAuDateTime(dateInput = new Date(), timeZone = AU_TIMEZONE) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  if (typeof Temporal !== 'undefined' && Temporal.Instant) {
    try {
      const zdt = Temporal.Instant.from(d.toISOString()).toZonedDateTimeISO(timeZone);
      return `${zdt.toPlainDateTime().toString().slice(0, 19).replace('T', ' ')} (${zdt.offset})`;
    } catch (_) {}
  }
  return new Intl.DateTimeFormat('en-AU', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZoneName: 'short'
  }).format(d);
}

function auWallTimeToUtcIso(wallInput, timeZone = AU_TIMEZONE) {
  const raw = String(wallInput || '').trim();
  if (!raw) return '';
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }
  const norm = raw.replace(' ', 'T');
  const m = norm.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4] || 9);
  const minute = Number(m[5] || 0);
  const second = Number(m[6] || 0);

  if (typeof Temporal !== 'undefined' && Temporal.ZonedDateTime) {
    try {
      const zdt = Temporal.ZonedDateTime.from({
        timeZone,
        year,
        month,
        day,
        hour,
        minute,
        second
      });
      return new Date(Number(zdt.epochMilliseconds)).toISOString();
    } catch (_) {}
  }

  // Deterministic iterative offset solver using Intl for AEST (+10) / AEDT (+11)
  const targetUtcAsWall = Date.UTC(year, month - 1, day, hour, minute, second);
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
  let guess = targetUtcAsWall - 10 * 3600 * 1000;
  for (let i = 0; i < 3; i++) {
    const parts = {};
    for (const p of dtf.formatToParts(new Date(guess))) {
      if (p.type !== 'literal') parts[p.type] = Number(p.value);
    }
    const wallAtGuess = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const diff = targetUtcAsWall - wallAtGuess;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}

async function cancelPendingScheduledSmsForCustomer(env, customerId, phone = '') {
  if (!env || (!customerId && !phone)) return 0;
  let cancelledCount = 0;
  const db = getD1(env);
  if (db) {
    await ensureD1Schema(env);
    if (customerId) {
      const r1 = await db.prepare(
        `DELETE FROM scheduled_sms WHERE client_id = ? AND status = 'pending'`
      ).bind(String(customerId)).run().catch(() => null);
      if (r1 && r1.meta && r1.meta.changes) cancelledCount += r1.meta.changes;
    }
    if (phone) {
      const cleanPh = normalizeAuPhone(phone) || String(phone).trim();
      if (cleanPh) {
        const r2 = await db.prepare(
          `DELETE FROM scheduled_sms WHERE to_phone = ? AND status = 'pending'`
        ).bind(cleanPh).run().catch(() => null);
        if (r2 && r2.meta && r2.meta.changes) cancelledCount += r2.meta.changes;
      }
    }
  }
  return cancelledCount;
}

async function processDueScheduledSms(env, ctx) {
  const db = getD1(env);
  const nowUtcIso = new Date().toISOString();
  const currentAuTime = formatAuDateTime(new Date(), AU_TIMEZONE);
  if (!db) {
    return { ok: false, error: 'D1 database binding missing', currentAuTime, nowUtcIso, processed: 0, sentCount: 0, failedCount: 0, items: [] };
  }
  await ensureD1Schema(env);
  const { cfg } = await loadSyncedRuntime(env);

  const dueRes = await db.prepare(
    `SELECT * FROM scheduled_sms WHERE status = 'pending' AND scheduled_for_utc <= ? ORDER BY scheduled_for_utc ASC LIMIT 25`
  ).bind(nowUtcIso).all().catch(() => null);
  const dueRows = (dueRes && Array.isArray(dueRes.results)) ? dueRes.results : [];

  let sentCount = 0;
  let failedCount = 0;
  const items = [];

  for (const row of dueRows) {
    // Atomic claim prevents duplicate sends across concurrent invocations
    const claim = await db.prepare(
      `UPDATE scheduled_sms SET status = 'sending' WHERE id = ? AND status = 'pending'`
    ).bind(row.id).run().catch(() => null);
    if (!claim || !claim.meta || claim.meta.changes !== 1) {
      continue;
    }

    // AUTO-STOP SAFETY: Never send scheduled follow-up/expiry SMS if client has already paid!
    if (row.client_id) {
      let alreadyPaid = false;
      const d1Client = await db.prepare(
        `SELECT payment_status, stage FROM clients WHERE id = ?`
      ).bind(String(row.client_id)).first().catch(() => null);
      if (d1Client && (d1Client.payment_status === 'paid' || d1Client.stage === 'outbound_paid' || d1Client.stage === 'launched')) {
        alreadyPaid = true;
      } else if (cfg.stripeSecretKey && String(row.client_id).startsWith('cus_')) {
        const sRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(row.client_id)}`, {
          headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
        }).catch(() => null);
        if (sRes && sRes.ok) {
          const sCust = formatCustomerRecord(await sRes.json());
          if (sCust && (sCust.paymentStatus === 'paid' || sCust.stage === 'outbound_paid' || sCust.stage === 'launched')) {
            alreadyPaid = true;
          }
        }
      }
      if (alreadyPaid) {
        await db.prepare(`DELETE FROM scheduled_sms WHERE id = ?`).bind(row.id).run().catch(() => {});
        items.push({ id: row.id, status: 'cancelled_paid', to: row.to_phone, reason: 'Auto-stopped: Client already paid' });
        continue;
      }
    }

    const smsRes = await sendClickSendSms({
      to: row.to_phone,
      message: row.body_text,
      cfg
    });
    const sentAtIso = new Date().toISOString();
    let schedClient = { businessName: row.client_name || 'Khách hàng', phone: row.to_phone, id: row.client_id || '' };
    if (row.client_id) {
      const cRow = await db.prepare('SELECT business_name, demo_slug, demo_url, email, view_count FROM clients WHERE id = ?').bind(row.client_id).first().catch(() => null);
      if (cRow) {
        schedClient = {
          id: row.client_id,
          businessName: cRow.business_name || schedClient.businessName,
          demoSlug: cRow.demo_slug || '',
          demoUrl: cRow.demo_url || '',
          email: cRow.email || '',
          phone: row.to_phone
        };
        schedClient._views = Number(cRow.view_count || 0);
      }
    }
    if (smsRes && smsRes.sent) {
      sentCount++;
      await db.prepare(
        `UPDATE scheduled_sms SET status = 'sent', sent_at = ?, error_reason = '' WHERE id = ?`
      ).bind(sentAtIso, row.id).run().catch(() => {});
      if (row.client_id) {
        const histPromise = recordSmsHistory({
          customerId: row.client_id,
          env,
          stripeSecretKey: cfg.stripeSecretKey,
          type: 'scheduled_sms',
          to: row.to_phone,
          text: row.body_text,
          status: true,
          reason: ''
        });
        runInBg(ctx, histPromise);
      }
      await notifyTelegramAutomatedComms({
        env,
        ctx,
        client: schedClient,
        triggerType: 'scheduled_sms_sent',
        icon: '⏰',
        title: `⏰ [Tin nhắn hẹn giờ] Đã tự động gửi SMS tới ${schedClient.businessName}`,
        messageTypeLabel: 'Tin nhắn hẹn giờ tự động theo lịch Úc',
        views: schedClient._views ?? null,
        smsSent: true,
        smsTo: smsRes.to || row.to_phone,
        smsText: row.body_text,
        extraNote: row.scheduled_for_au ? `Giờ gửi tại Úc: ${row.scheduled_for_au}` : ''
      });
      items.push({ id: row.id, status: 'sent', to: smsRes.to || row.to_phone, scheduledForAu: row.scheduled_for_au, sentAt: sentAtIso });
    } else {
      failedCount++;
      const reason = (smsRes && smsRes.reason) || 'Gửi tin nhắn thất bại';
      await db.prepare(
        `UPDATE scheduled_sms SET status = 'failed', error_reason = ? WHERE id = ?`
      ).bind(String(reason).slice(0, 480), row.id).run().catch(() => {});
      await notifyTelegramAutomatedComms({
        env,
        ctx,
        client: schedClient,
        triggerType: 'scheduled_sms_failed',
        icon: '⚠️',
        title: `⚠️ [Tin nhắn hẹn giờ bị lỗi] Không gửi được SMS tới ${schedClient.businessName}`,
        messageTypeLabel: 'Tin nhắn hẹn giờ tự động theo lịch Úc (Gửi lỗi)',
        views: schedClient._views ?? null,
        smsSent: false,
        smsSkippedReason: reason,
        smsTo: row.to_phone,
        smsText: row.body_text,
        extraNote: row.scheduled_for_au ? `Giờ dự kiến tại Úc: ${row.scheduled_for_au}` : ''
      });
      items.push({ id: row.id, status: 'failed', to: row.to_phone, reason });
    }
  }

  return {
    ok: true,
    timezone: AU_TIMEZONE,
    currentAuTime,
    nowUtcIso,
    processed: items.length,
    sentCount,
    failedCount,
    items
  };
}

async function mirrorLeadHunterToD1(env, leads = []) {
  const db = getD1(env);
  if (!db || !Array.isArray(leads)) return;
  await ensureD1Schema(env);
  const nowIso = new Date().toISOString();
  await db.prepare('DELETE FROM lead_hunter_leads').run().catch(() => {});
  const chunkSize = 40;
  for (let i = 0; i < leads.length; i += chunkSize) {
    const chunk = leads.slice(i, i + chunkSize);
    const stmts = chunk.map((l, idx) => {
      const id = String(l.placeId || l.id || `lead_${i + idx}_${slugifyName(l.name || 'shop')}`);
      return db.prepare(`
        INSERT INTO lead_hunter_leads (id, place_id, name, industry, lead_type, imported, data_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          imported = excluded.imported,
          data_json = excluded.data_json,
          updated_at = excluded.updated_at
      `).bind(
        id,
        String(l.placeId || ''),
        String(l.name || ''),
        String(l.industry || 'other'),
        String(l.leadType || ''),
        l.imported ? 1 : 0,
        JSON.stringify(l).slice(0, 32000),
        nowIso
      );
    });
    if (stmts.length) await db.batch(stmts).catch(() => {});
  }
}

// Persist full SMS message history in D1/KV + sync latest status with Stripe metadata
async function recordSmsHistory({ customerId, env, stripeSecretKey, type, to, text, status, reason, smsResult }) {
  if (!customerId) return null;
  const nowIso = new Date().toISOString();
  const effectiveStatus = status !== undefined ? status : (smsResult && smsResult.sent);
  const effectiveReason = reason !== undefined ? reason : ((smsResult && smsResult.reason) || '');
  const entry = {
    id: 'sms_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
    timestamp: nowIso,
    type: type || 'sms',
    to: to || '',
    text: text || '',
    status: effectiveStatus === true || effectiveStatus === 'OK' || effectiveStatus === 'sent' ? 'OK' : 'ERR',
    reason: effectiveReason || ''
  };

  let totalCount = 1;
  const db = getD1(env);
  if (db) {
    await ensureD1Schema(env);
    await db.prepare(
      `INSERT INTO sms_history (id, client_id, type, to_phone, body_text, status, reason, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      entry.id,
      String(customerId),
      entry.type,
      entry.to,
      entry.text,
      entry.status,
      entry.reason,
      entry.timestamp
    ).run().catch(() => {});
    const cntRow = await db.prepare(
      `SELECT COUNT(*) AS cnt FROM sms_history WHERE client_id = ?`
    ).bind(String(customerId)).first().catch(() => null);
    if (cntRow && cntRow.cnt) totalCount = Number(cntRow.cnt);
  } else if (env && env.WYNN_KV) {
    const kvKey = `sms_history:${customerId}`;
    const raw = await env.WYNN_KV.get(kvKey, 'json').catch(() => null);
    let list = Array.isArray(raw) ? raw : [];
    list.push(entry);
    if (list.length > 50) list = list.slice(-50);
    totalCount = list.length;
    await env.WYNN_KV.put(kvKey, JSON.stringify(list)).catch(() => {});
  }

  // Update Stripe metadata last_sms_log (capped at 480 chars for Stripe 500-char limit)
  if (stripeSecretKey) {
    const summary = entry.status === 'OK'
      ? `OK (${entry.to || ''}) [${entry.type}] @ ${nowIso}`
      : `ERR: ${entry.reason || 'Failed'} [${entry.type}] @ ${nowIso}`;
    const uP = new URLSearchParams();
    uP.append('metadata[last_sms_log]', summary.slice(0, 480));
    await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${stripeSecretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: uP.toString()
    }).catch(() => {});
  }

  return { entry, totalCount };
}

function formatCleanBusinessDisplayName(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'your business';
  if (trimmed === trimmed.toLowerCase()) {
    return trimmed.replace(/\b([a-z])/g, (_, ch) => ch.toUpperCase());
  }
  return trimmed;
}

function resolveClientDisplayNames(client) {
  const bizRaw = (client && (client.businessName || client.name)) || '';
  const biz = formatCleanBusinessDisplayName(bizRaw);
  const rawName = String((client && client.name) || '').trim();
  const firstWord = rawName ? rawName.split(/\s+/)[0] : '';
  const isSuspiciousName = !firstWord || firstWord.toLowerCase() === biz.toLowerCase() || /^cus_/i.test(firstWord);
  const firstName = isSuspiciousName ? biz : formatCleanBusinessDisplayName(firstWord);
  return { biz, firstName, greetingName: biz };
}

function buildAtelierEmailHtml({ preheader, badge, heading, bodyHtml, primaryCta, secondaryCta }) {
  const primaryBtn = primaryCta
    ? `<div style="margin-top:22px;margin-bottom:8px;">
         <a href="${primaryCta.url}" style="display:inline-block;background-color:#96432b;color:#ffffff;font-weight:700;font-size:14.5px;text-decoration:none;padding:14px 28px;border-radius:999px;">
           ${primaryCta.label} &rarr;
         </a>
       </div>`
    : '';

  const secondaryBtn = secondaryCta
    ? `<div style="margin-top:10px;">
         <a href="${secondaryCta.url}" style="display:inline-block;background-color:#f6f1e8;color:#231f1a;border:1px solid #d8ccb8;font-weight:600;font-size:13px;text-decoration:none;padding:11px 22px;border-radius:999px;">
           ${secondaryCta.label}
         </a>
       </div>`
    : '';

  const pillBadgeHtml = badge
    ? `<div style="display:inline-block;background-color:#f9efe4;border:1px solid #e7d6be;color:#96432b;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;padding:5px 12px;border-radius:999px;margin-bottom:14px;white-space:nowrap;">${badge}</div>`
    : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${heading}</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f1e8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#231f1a;">
  ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;">${preheader}&nbsp;&zwnj;&nbsp;&zwnj;</div>` : ''}
  <div style="max-width:580px;margin:0 auto;padding:32px 16px;">
    <div style="text-align:center;margin-bottom:22px;">
      <span style="display:inline-block;width:30px;height:30px;border-radius:9px;background-color:#96432b;border:1px solid #d49b28;padding:4px;vertical-align:middle;margin-right:8px;">
        <img src="https://wynnpages.com.au/assets/favicon-light.png" alt="W" width="20" height="20" style="display:block;width:20px;height:20px;object-fit:contain;">
      </span>
      <span style="font-family:Georgia,serif;font-size:24px;font-weight:bold;color:#231f1a;letter-spacing:-0.02em;vertical-align:middle;">WynnPages</span>
      <span style="display:inline-block;margin-left:8px;background-color:#fbdeb9;color:#96432b;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;padding:3px 9px;border-radius:999px;vertical-align:middle;">Atelier Studio</span>
    </div>
    <div style="background-color:#ffffff;border:1px solid #e5dec9;border-radius:24px;padding:32px 28px;box-shadow:0 8px 24px rgba(35,31,26,0.05);">
      ${pillBadgeHtml}
      <h1 style="font-family:Georgia,serif;font-size:27px;line-height:1.22;color:#231f1a;margin:0 0 14px 0;">${heading}</h1>
      <div style="font-size:14.5px;line-height:1.65;color:#4a433b;">
        ${bodyHtml}
      </div>
      ${primaryBtn}
      ${secondaryBtn}
    </div>
    <div style="text-align:center;margin-top:22px;font-size:12px;color:#8c8275;">
      WynnPages Digital Atelier &bull; Handcrafted in Australia &bull; <a href="https://wynnpages.com.au" style="color:#96432b;text-decoration:none;">wynnpages.com.au</a>
    </div>
  </div>
</body>
</html>`;
}

async function sendResendEmail({ to, subject, html, cfg }) {
  if (!to || !to.includes('@')) {
    return { sent: false, reason: 'Missing valid recipient email' };
  }
  if (!cfg.resendApiKey) {
    return { sent: false, reason: 'Resend API Key (RESEND_API_KEY) not configured' };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${cfg.resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: cfg.resendFromEmail,
        to: [to],
        subject,
        html
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { sent: false, reason: data.message || `Resend HTTP ${res.status}`, raw: data };
    }
    return { sent: true, id: data.id, to };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}

function escapeEmailHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPrintableTaxInvoicePageHtml({
  businessName = 'Lux Nails Bar',
  customerName = '',
  customerEmail = 'owner@salon.com.au',
  customerPhone = '0478 679 679',
  businessAddress = 'South Brisbane QLD 4101, Australia',
  amountAud = '$599.00 AUD',
  invoiceNumber = 'WP-20260001',
  paidAtAu = '',
  abn = '',
  portalUrl = 'https://wynnpages.com.au/revision',
  isFlashDeal = false
}) {
  const displayBiz = businessName || customerName || 'Valued Client';
  const issuedStr = paidAtAu || formatAuDateTime(new Date(), AU_TIMEZONE);
  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="format-detection" content="telephone=no">
  <meta name="robots" content="noindex, nofollow">
  <title>Tax Invoice #${escapeEmailHtml(invoiceNumber)} &bull; WynnPages Studio</title>
  <link rel="icon" type="image/png" href="/assets/favicon.png">
  <link href="/assets/fonts.css" rel="stylesheet">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 16px 48px;
      background: #f6f1e8;
      color: #231f1a;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .toolbar {
      max-width: 780px;
      margin: 0 auto 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 11px 20px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid #dfd5c1;
      background: #ffffff;
      color: #231f1a;
    }
    .btn-primary {
      background: linear-gradient(135deg, #a64a2e 0%, #83361f 100%);
      color: #ffffff;
      border-color: transparent;
      box-shadow: 0 10px 24px -8px rgba(150, 67, 43, 0.42);
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      background: #fffefb;
      border: 1px solid #e5dec9;
      border-radius: 24px;
      padding: 40px 44px;
      box-shadow: 0 24px 60px -24px rgba(35, 31, 26, 0.14);
    }
    .serif { font-family: 'Cormorant Garamond', Georgia, serif; }
    .header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      padding-bottom: 24px;
      border-bottom: 1.5px solid #ede4d3;
    }
    .brand-row { display: flex; align-items: center; gap: 14px; }
    .seal {
      width: 44px;
      height: 44px;
      border-radius: 13px;
      background: linear-gradient(135deg, #96432b, #7d3520);
      padding: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid rgba(232, 185, 72, 0.55);
      overflow: hidden;
      flex-shrink: 0;
    }
    .paid-pill {
      display: inline-block;
      padding: 5px 14px;
      border-radius: 999px;
      background: #e5f1e2;
      border: 1px solid #bcd6b5;
      color: #244820;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
      padding: 24px 0;
      border-bottom: 1px solid #ede4d3;
    }
    .meta-label {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #8c8273;
      margin-bottom: 6px;
    }
    table.items {
      width: 100%;
      border-collapse: collapse;
      margin-top: 22px;
    }
    table.items th {
      text-align: left;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #8c8273;
      padding: 0 0 12px;
      border-bottom: 1px solid #ede4d3;
    }
    table.items td {
      padding: 15px 0;
      border-bottom: 1px solid #f2ece0;
      vertical-align: top;
      font-size: 13.5px;
      line-height: 1.55;
    }
    .totals {
      margin-top: 22px;
      margin-left: auto;
      max-width: 310px;
      background: #fcf9f3;
      border: 1px solid #e5dec9;
      border-radius: 16px;
      padding: 16px 20px;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      padding: 4px 0;
      color: #5c5349;
    }
    .totals-row.grand {
      margin-top: 8px;
      padding-top: 10px;
      border-top: 1px solid #e5dec9;
      font-size: 16px;
      font-weight: 800;
      color: #231f1a;
    }
    .footer-note {
      margin-top: 30px;
      padding-top: 18px;
      border-top: 1px dashed #e2d9c8;
      font-size: 12px;
      color: #6f665c;
      line-height: 1.65;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
    }
    @media screen and (max-width: 600px) {
      .sheet { padding: 24px 20px; border-radius: 18px; }
      .meta-grid { grid-template-columns: 1fr; gap: 14px; }
    }
    @page {
      size: A4 portrait;
      margin: 10mm 14mm;
    }
    @media print {
      html, body {
        background: #ffffff !important;
        padding: 0 !important;
        margin: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .toolbar { display: none !important; }
      .sheet {
        box-shadow: none !important;
        border: 1px solid #e5dec9 !important;
        border-radius: 16px !important;
        padding: 22px 26px !important;
        max-width: 100% !important;
        margin: 0 !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
      .header { padding-bottom: 14px !important; }
      .meta-grid {
        grid-template-columns: 1.2fr 1fr !important;
        gap: 16px !important;
        padding: 14px 0 !important;
      }
      table.items { margin-top: 12px !important; }
      table.items th { padding-bottom: 8px !important; }
      table.items td { padding: 10px 0 !important; font-size: 12.5px !important; }
      .totals { margin-top: 14px !important; padding: 12px 16px !important; }
      .footer-note { margin-top: 16px !important; padding-top: 12px !important; font-size: 11px !important; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <a href="${escapeEmailHtml(portalUrl)}" class="btn">&larr; Open Customisation Portal</a>
    <button type="button" onclick="window.print()" class="btn btn-primary">&#128424; Print / Save Official PDF Tax Invoice</button>
  </div>

  <article class="sheet">
    <div class="header">
      <div class="brand-row">
        <div class="seal"><img src="https://wynnpages.com.au/assets/favicon-light.png" alt="WynnPages" style="width:100%;height:100%;object-fit:contain;display:block;"></div>
        <div>
          <div class="serif" style="font-size:24px;font-weight:700;line-height:1.05;">WynnPages Digital Atelier</div>
          <div style="font-size:12px;color:#6f665c;margin-top:3px;">hello@wynnpages.com.au &bull; wynnpages.com.au</div>
          ${abn ? `<div style="font-size:11.5px;color:#786f64;margin-top:2px;">ABN: ${escapeEmailHtml(abn)}</div>` : ''}
        </div>
      </div>
      <div style="text-align:right;">
        <div class="serif" style="font-size:28px;font-weight:700;color:#96432b;line-height:1;">TAX INVOICE</div>
        <div style="font-family:monospace;font-size:13px;color:#574f46;margin:6px 0 8px;">#${escapeEmailHtml(invoiceNumber)}</div>
        <span class="paid-pill">Paid in Full</span>
      </div>
    </div>

    <div class="meta-grid">
      <div>
        <div class="meta-label">Billed To</div>
        <div style="font-size:15px;font-weight:700;color:#231f1a;">${escapeEmailHtml(displayBiz)}</div>
        ${customerEmail ? `<div style="font-size:13px;color:#574f46;margin-top:3px;">${escapeEmailHtml(customerEmail)}</div>` : ''}
        ${customerPhone ? `<div style="font-size:13px;color:#574f46;margin-top:2px;">${escapeEmailHtml(customerPhone)}</div>` : ''}
        ${businessAddress ? `<div style="font-size:12.5px;color:#6f665c;margin-top:2px;">${escapeEmailHtml(businessAddress)}</div>` : ''}
      </div>
      <div style="text-align:right;">
        <div class="meta-label">Invoice Details</div>
        <div style="font-size:13px;color:#3d3730;"><strong>Date Issued:</strong> ${escapeEmailHtml(issuedStr)}</div>
        <div style="font-size:13px;color:#3d3730;margin-top:3px;"><strong>Currency:</strong> Australian Dollars (AUD)</div>
        <div style="font-size:13px;color:#3d3730;margin-top:3px;"><strong>Plan Type:</strong> One-Off Ownership ($0/month)</div>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th>Description of Service</th>
          <th style="text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <strong style="color:#231f1a;">Bespoke Website Design &amp; Custom Build Package</strong><br>
            <span style="font-size:12px;color:#6f665c;">Hand-crafted mobile-first layout, oil-painting &amp; 24k gold-leaf visual styling, interactive menu &amp; local SEO schema.</span>
          </td>
          <td style="text-align:right;font-weight:700;white-space:nowrap;">${isFlashDeal ? '$299.00 AUD' : escapeEmailHtml(amountAud)}</td>
        </tr>
        <tr>
          <td>
            <strong style="color:#231f1a;">Private Customisation Portal &amp; Personal Tailoring</strong><br>
            <span style="font-size:12px;color:#6f665c;">Replacement of all sample photos, logo, brand colours &amp; exact bespoke offerings by WynnPages Studio.</span>
          </td>
          <td style="text-align:right;font-weight:600;color:#2f5d2a;white-space:nowrap;">Included</td>
        </tr>
        <tr>
          <td>
            <strong style="color:#231f1a;">Custom <code>.com.au</code> Domain Setup &amp; High-Speed Hosting</strong><br>
            <span style="font-size:12px;color:#6f665c;">Connected on the WynnPages Studio Australian High-Speed Network with free SSL &amp; $0 ongoing retainers forever.</span>
          </td>
          <td style="text-align:right;font-weight:600;color:#2f5d2a;white-space:nowrap;">Included</td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row"><span>Total Amount Paid</span><strong>${escapeEmailHtml(amountAud)}</strong></div>
      <div class="totals-row"><span>Monthly Retainer</span><span>$0.00 / month</span></div>
      <div class="totals-row grand"><span>Balance Due</span><span style="color:#2f5d2a;">$0.00 AUD</span></div>
    </div>

    <div class="footer-note">
      <div><strong>100% Client Ownership Guarantee:</strong> Your website, branding, and custom domain remain yours permanently without subscription lock-in.</div>
      <div>Issued by WynnPages Studio Australia</div>
    </div>
  </article>
</body>
</html>`;
}

function buildTaxInvoiceEmailHtml({
  businessName = '',
  customerName = '',
  customerEmail = '',
  customerPhone = '',
  amountAud = '$599.00 AUD',
  invoiceNumber = '',
  paidAtAu = '',
  invoiceUrl = '',
  portalUrl = '',
  portalLabel = '',
  abn = '',
  isOutbound = false
}) {
  const displayBiz = formatCleanBusinessDisplayName(businessName || customerName || 'Valued Client');
  const greetingName = isOutbound ? displayBiz : (formatCleanBusinessDisplayName(customerName || displayBiz));
  const stepTitle = isOutbound ? 'Personalise Your Website in 2 Minutes' : 'Complete Your Onboarding Brief';
  const introCopy = isOutbound
    ? `Thank you so much for choosing <strong>WynnPages Studio</strong>! Your payment of <strong>${escapeEmailHtml(amountAud)}</strong> is confirmed, and your bespoke website for <strong>${escapeEmailHtml(displayBiz)}</strong> is officially yours.`
    : `Welcome to <strong>WynnPages Studio</strong>! Your payment of <strong>${escapeEmailHtml(amountAud)}</strong> is confirmed, and your dedicated bespoke build slot for <strong>${escapeEmailHtml(displayBiz)}</strong> is officially locked in.`;
  const nextStepCopy = isOutbound
    ? `Your private <strong>Customisation Portal</strong> is now unlocked. Upload your real salon photos, logo, opening hours, and exact service pricing menu whenever you're ready &mdash; I'll personally swap everything in and connect your <code>.com.au</code> domain within <strong>24&ndash;48 hours</strong>.`
    : `Please share your logo, photos, services, and domain preferences in your 2-minute <strong>Onboarding Brief</strong> below so our design team can begin building right away.`;

  const bodyHtml = `
    <p>G'day ${escapeEmailHtml(greetingName)},</p>
    <p>${introCopy}</p>
    <div style="background-color:#fdf8f3;border:2px solid #96432b;border-radius:16px;padding:20px 22px;margin:20px 0;">
      <div style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#96432b;margin-bottom:6px;">Unlocked &bull; Next Step</div>
      <div style="font-size:16px;font-weight:700;color:#231f1a;margin-bottom:8px;">${escapeEmailHtml(stepTitle)}</div>
      <div style="font-size:13.5px;line-height:1.65;color:#4a433b;margin-bottom:16px;">${nextStepCopy}</div>
      <a href="${escapeEmailHtml(portalUrl)}" style="display:inline-block;background-color:#96432b;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;padding:13px 24px;border-radius:999px;">
        ${escapeEmailHtml(portalLabel || 'Open Private Customisation Portal')} &rarr;
      </a>
    </div>
    <div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:18px;padding:20px 22px;margin:20px 0;font-size:13px;line-height:1.65;color:#3d3730;">
      <table role="presentation" style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="vertical-align:top;padding-bottom:14px;border-bottom:1px solid #e5dec9;">
            <div style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#786f64;">Official Australian Tax Invoice</div>
            <div style="font-size:17px;font-weight:700;color:#231f1a;margin-top:3px;">WynnPages Digital Atelier</div>
            <div style="font-size:11.5px;color:#6f665c;">hello@wynnpages.com.au &bull; Australia</div>
            ${abn ? `<div style="font-size:11.5px;color:#6f665c;">ABN: ${escapeEmailHtml(abn)}</div>` : ''}
          </td>
          <td style="vertical-align:top;text-align:right;padding-bottom:14px;border-bottom:1px solid #e5dec9;">
            <span style="display:inline-block;background-color:#e5f1e2;border:1px solid #bcd6b5;color:#244820;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.1em;padding:4px 12px;border-radius:99px;">Paid in Full</span>
            ${invoiceNumber ? `<div style="font-family:monospace;font-size:12px;color:#574f46;margin-top:7px;">Invoice #${escapeEmailHtml(invoiceNumber)}</div>` : ''}
          </td>
        </tr>
        <tr>
          <td style="padding-top:14px;vertical-align:top;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#8c8275;margin-bottom:3px;">Billed To</div>
            <div style="font-weight:700;color:#231f1a;font-size:14px;">${escapeEmailHtml(displayBiz)}</div>
            ${customerEmail ? `<div style="color:#574f46;">${escapeEmailHtml(customerEmail)}</div>` : ''}
            ${customerPhone ? `<div style="color:#574f46;">${escapeEmailHtml(customerPhone)}</div>` : ''}
          </td>
          <td style="padding-top:14px;vertical-align:top;text-align:right;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#8c8275;margin-bottom:3px;">Date Issued (AU)</div>
            <div style="font-weight:600;color:#231f1a;">${escapeEmailHtml(paidAtAu)}</div>
            <div style="font-size:11.5px;color:#6f665c;margin-top:2px;">Currency: AUD</div>
          </td>
        </tr>
      </table>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:16px;border-top:1px solid #e5dec9;">
        <tr>
          <td style="padding:12px 0 6px 0;color:#231f1a;">
            <strong>Bespoke Website Design &amp; Build Package</strong><br>
            <span style="font-size:12px;color:#6f665c;">100% Ownership &bull; Real Photos &amp; Menu Tailoring Included</span>
          </td>
          <td style="padding:12px 0 6px 0;text-align:right;font-weight:700;color:#231f1a;vertical-align:top;">${escapeEmailHtml(amountAud)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#231f1a;">
            <strong>.com.au Domain Connection &amp; High-Speed Hosting</strong><br>
            <span style="font-size:12px;color:#6f665c;">WynnPages Studio Australian High-Speed Network &bull; $0/mth forever</span>
          </td>
          <td style="padding:6px 0;text-align:right;color:#2f5d2a;font-size:12.5px;font-weight:700;vertical-align:top;">Included</td>
        </tr>
        <tr style="border-top:1px solid #e5dec9;">
          <td style="padding:10px 0 2px 0;font-weight:800;color:#231f1a;font-size:14px;">Total Paid (Balance Due: $0.00 AUD)</td>
          <td style="padding:10px 0 2px 0;text-align:right;font-weight:800;color:#96432b;font-size:15px;">${escapeEmailHtml(amountAud)}</td>
        </tr>
      </table>
      ${invoiceUrl ? `
        <div style="margin-top:16px;padding-top:14px;border-top:1px dashed #d8ccb8;">
          <a href="${escapeEmailHtml(invoiceUrl)}" style="display:inline-block;background-color:#ffffff;color:#231f1a;border:1px solid #d8ccb8;font-weight:700;font-size:12.5px;text-decoration:none;padding:10px 18px;border-radius:999px;">
            &#128196; View &amp; Print Official PDF Tax Invoice &rarr;
          </a>
        </div>
      ` : ''}
    </div>
    <p style="font-size:13px;color:#6f665c;">Need a hand at any stage? Simply reply directly to this email or write to <a href="mailto:hello@wynnpages.com.au" style="color:#96432b;font-weight:bold;">hello@wynnpages.com.au</a>.</p>
  `;

  return buildAtelierEmailHtml({
    preheader: `Official Tax Invoice #${invoiceNumber || 'WP'} & Private Customisation Portal Inside`,
    badge: 'OFFICIAL TAX INVOICE',
    heading: `Payment Confirmed for ${escapeEmailHtml(displayBiz)}.`,
    bodyHtml,
    secondaryCta: {
      label: 'Open WynnPages Studio',
      url: 'https://wynnpages.com.au'
    }
  });
}

async function fetchExpandedCheckoutSession(sessionId, stripeSecretKey) {
  if (!sessionId || !stripeSecretKey) return null;
  try {
    const res = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=invoice&expand[]=payment_intent`,
      {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
      }
    );
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch (_) {
    return null;
  }
}

async function retrieveStripeInvoiceUrls(sessionData, stripeSecretKey) {
  let invoiceUrl = '';
  let invoicePdf = '';
  let invoiceNumber = '';
  if (!sessionData) return { invoiceUrl, invoicePdf, invoiceNumber };

  const invObj = (sessionData.invoice && typeof sessionData.invoice === 'object') ? sessionData.invoice : null;
  if (invObj) {
    invoiceUrl = invObj.hosted_invoice_url || '';
    invoicePdf = invObj.invoice_pdf || '';
    invoiceNumber = invObj.number || '';
  } else if (typeof sessionData.invoice === 'string' && sessionData.invoice && stripeSecretKey) {
    try {
      const iRes = await fetch(`https://api.stripe.com/v1/invoices/${encodeURIComponent(sessionData.invoice)}`, {
        headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
      });
      if (iRes.ok) {
        const fetchedInv = await iRes.json().catch(() => null);
        if (fetchedInv) {
          invoiceUrl = fetchedInv.hosted_invoice_url || '';
          invoicePdf = fetchedInv.invoice_pdf || '';
          invoiceNumber = fetchedInv.number || '';
        }
      }
    } catch (_) {}
  }

  // Fallback to Stripe Charge receipt_url if invoice object was not generated
  if (!invoiceUrl && sessionData.payment_intent && typeof sessionData.payment_intent === 'object' && sessionData.payment_intent.latest_charge) {
    const chgId = typeof sessionData.payment_intent.latest_charge === 'string'
      ? sessionData.payment_intent.latest_charge
      : (sessionData.payment_intent.latest_charge.id || '');
    if (typeof sessionData.payment_intent.latest_charge === 'object' && sessionData.payment_intent.latest_charge.receipt_url) {
      invoiceUrl = sessionData.payment_intent.latest_charge.receipt_url;
    } else if (chgId && stripeSecretKey) {
      try {
        const chRes = await fetch(`https://api.stripe.com/v1/charges/${encodeURIComponent(chgId)}`, {
          headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
        });
        if (chRes.ok) {
          const chData = await chRes.json().catch(() => null);
          if (chData && chData.receipt_url) invoiceUrl = chData.receipt_url;
        }
      } catch (_) {}
    }
  }

  if (!invoiceNumber && sessionData.id) {
    invoiceNumber = 'WP-' + String(sessionData.id).slice(-8).toUpperCase();
  }
  return { invoiceUrl, invoicePdf, invoiceNumber };
}

async function fetchExpandedPaymentIntent(piId, stripeSecretKey) {
  if (!piId || !stripeSecretKey) return null;
  try {
    const res = await fetch(
      `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(piId)}?expand[]=latest_charge`,
      {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
      }
    );
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch (_) {
    return null;
  }
}

function parseAuShippingFromAddress(rawAddress = '', recipientName = '') {
  const clean = String(rawAddress || '').replace(/\s+/g, ' ').trim();
  const mStatePost = clean.match(/\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s*(\d{4})\b/i);
  const state = mStatePost ? mStatePost[1].toUpperCase() : 'QLD';
  const postalCode = mStatePost ? mStatePost[2] : '4000';
  let city = 'Brisbane';
  let line1 = clean || '100 Studio Lane';
  if (clean.includes(',')) {
    const parts = clean.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts[0]) line1 = parts[0];
    if (parts[1]) {
      const sub = parts[1].replace(/\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s*\d{4}\b/gi, '').trim();
      if (sub) city = sub;
    }
  }
  return {
    name: recipientName || 'Studio Owner',
    address: {
      line1: line1.slice(0, 180),
      city: city.slice(0, 80),
      state,
      postal_code: postalCode,
      country: 'AU'
    }
  };
}

async function finalizeStripePaymentAndNotify({
  sessionId = '',
  paymentIntentId = '',
  sessionObj = null,
  paymentIntentObj = null,
  overrideEmail = '',
  overrideBusinessName = '',
  overridePhone = '',
  overrideCustomerId = '',
  origin = 'https://wynnpages.com.au',
  env,
  ctx,
  cfg
}) {
  const sid = String(sessionId || (sessionObj && sessionObj.id) || '').trim();
  let piId = String(paymentIntentId || (paymentIntentObj && paymentIntentObj.id) || '').trim();
  if ((!sid || !sid.startsWith('cs_')) && (!piId || !piId.startsWith('pi_'))) {
    return { ok: false, paid: false, reason: 'Invalid session or payment intent ID' };
  }

  let sessionData = null;
  let piData = null;
  if (sid && sid.startsWith('cs_')) {
    sessionData = await fetchExpandedCheckoutSession(sid, cfg.stripeSecretKey);
    if (!sessionData) sessionData = sessionObj;
    if (sessionData && !piId) {
      piId = typeof sessionData.payment_intent === 'string'
        ? sessionData.payment_intent
        : ((sessionData.payment_intent && sessionData.payment_intent.id) || '');
    }
  }
  if (!sessionData && piId && piId.startsWith('pi_')) {
    piData = await fetchExpandedPaymentIntent(piId, cfg.stripeSecretKey);
    if (!piData) piData = paymentIntentObj;
  }

  const sourceObj = sessionData || piData;
  if (!sourceObj) {
    return { ok: false, paid: false, reason: 'Payment record not found' };
  }

  const isPaid = sessionData
    ? (sessionData.payment_status === 'paid' || sessionData.status === 'complete')
    : (piData && piData.status === 'succeeded');
  const meta = sourceObj.metadata || {};
  const cd = (sessionData && sessionData.customer_details) || {};
  const chgBilling = (piData && piData.latest_charge && typeof piData.latest_charge === 'object' && piData.latest_charge.billing_details) || {};
  const email = (cd.email || (sessionData && sessionData.customer_email) || (piData && piData.receipt_email) || meta.customer_email || overrideEmail || chgBilling.email || '').trim();
  const name = (overrideBusinessName || meta.business_name || meta.customer_name || cd.name || chgBilling.name || (piData && piData.shipping && piData.shipping.name) || '').trim();
  const phone = (cd.phone || meta.customer_phone || overridePhone || chgBilling.phone || '').trim();

  if (!isPaid) {
    return { ok: true, paid: false, sessionId: sid || piId, paymentIntentId: piId, email, name, phone };
  }

  const txId = piId || sid;
  const flowTypeRaw = meta.flow_type || (meta.flow === 'outbound_demo' ? 'outbound' : 'inbound');
  const customerIdHint = (typeof sourceObj.customer === 'string' && sourceObj.customer)
    || (sessionData && sessionData.client_reference_id)
    || meta.customer_id
    || overrideCustomerId
    || '';

  let cust = null;
  if (customerIdHint && cfg.stripeSecretKey) {
    const cRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerIdHint)}`, {
      headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
    }).catch(() => null);
    if (cRes && cRes.ok) cust = await cRes.json().catch(() => null);
  }
  if (!cust && email && cfg.stripeSecretKey) {
    cust = await findStripeCustomerByEmail(email, cfg.stripeSecretKey);
  }

  const isOutboundHint = flowTypeRaw === 'outbound' || Boolean(cust && cust.metadata && cust.metadata.flow_type === 'outbound');

  // Create Stripe customer record if Checkout used customer_email without an existing customer
  if (!cust && cfg.stripeSecretKey && (email || name || phone)) {
    const createP = new URLSearchParams();
    if (email) {
      createP.append('email', email);
      createP.append('metadata[customer_email]', email);
    }
    if (name) {
      createP.append('name', name);
      createP.append('metadata[business_name]', name);
      createP.append('metadata[customer_name]', name);
    }
    if (phone) {
      createP.append('phone', phone);
      createP.append('metadata[customer_phone]', phone);
      createP.append('metadata[display_phone]', phone);
    }
    if (isOutboundHint && meta.demo_slug) createP.append('metadata[demo_slug]', meta.demo_slug);
    if (isOutboundHint && meta.demo_url) createP.append('metadata[demo_url]', meta.demo_url);
    createP.append('metadata[studio]', 'WynnPages Australia');
    createP.append('metadata[flow_type]', flowTypeRaw);
    const createdRes = await fetch('https://api.stripe.com/v1/customers', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${cfg.stripeSecretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: createP.toString()
    }).catch(() => null);
    if (createdRes && createdRes.ok) {
      cust = await createdRes.json().catch(() => null);
    }
  }

  const isOutbound = flowTypeRaw === 'outbound' || Boolean(cust && cust.metadata && cust.metadata.flow_type === 'outbound');
  const resolvedFlow = isOutbound ? 'outbound' : 'inbound';
  const resolvedPhone = phone || (cust && cust.phone) || (cust && cust.metadata && cust.metadata.customer_phone) || '';
  const resolvedEmail = email || (cust && cust.email) || (cust && cust.metadata && cust.metadata.customer_email) || '';
  const resolvedName = name || (cust && cust.name) || '';
  const resolvedBiz = (overrideBusinessName || (cust && cust.metadata && cust.metadata.business_name) || meta.business_name || resolvedName || resolvedEmail || 'New Client').trim();
  const resolvedSlug = (cust && cust.metadata && cust.metadata.demo_slug) || meta.demo_slug || (isOutbound ? slugifyName(resolvedBiz) : '');
  const resolvedDemoUrl = isOutbound
    ? ((cust && cust.metadata && cust.metadata.demo_url) || meta.demo_url || (resolvedSlug ? `https://${resolvedSlug}.wynnpages.com.au` : ''))
    : '';
  const resolvedCid = (cust && cust.id) || customerIdHint || txId;

  const { invoiceUrl: stripeInvUrl, invoicePdf, invoiceNumber: rawInvNo } = sessionData
    ? await retrieveStripeInvoiceUrls(sessionData, cfg.stripeSecretKey)
    : {
        invoiceUrl: (piData && piData.latest_charge && typeof piData.latest_charge === 'object' ? (piData.latest_charge.receipt_url || '') : ''),
        invoicePdf: '',
        invoiceNumber: 'WP-' + String(txId).slice(-8).toUpperCase()
      };
  const invoiceNumber = rawInvNo || ('WP-' + String(txId).slice(-8).toUpperCase());
  const amountTotal = Number((sessionData ? sessionData.amount_total : (piData && (piData.amount_received || piData.amount))) || 59900);
  const amountAudShort = `$${Math.round(amountTotal / 100)} AUD`;
  const amountAudExact = `$${(amountTotal / 100).toFixed(2)} AUD`;
  const paidAtIso = (cust && cust.metadata && cust.metadata.paid_at_iso) || new Date().toISOString();
  const paidAtAu = (cust && cust.metadata && cust.metadata.paid_at_au) || formatAuDateTime(paidAtIso, AU_TIMEZONE);

  const portalUrl = isOutbound
    ? `${origin}/revision?client_id=${encodeURIComponent(resolvedCid)}${resolvedEmail ? `&email=${encodeURIComponent(resolvedEmail)}` : ''}`
    : `${origin}/onboarding?client_id=${encodeURIComponent(resolvedCid)}&type=organic&payment_intent=${encodeURIComponent(txId)}${resolvedEmail ? `&email=${encodeURIComponent(resolvedEmail)}` : ''}`;
  const brandedInvoiceUrl = `${origin}/invoice?cid=${encodeURIComponent(resolvedCid)}&inv=${encodeURIComponent(invoiceNumber)}&amt=${encodeURIComponent(String(Math.round(amountTotal / 100)))}${piId ? `&pi=${encodeURIComponent(piId)}` : ''}${sid ? `&sid=${encodeURIComponent(sid)}` : ''}&flow=${encodeURIComponent(resolvedFlow)}`;
  const effectiveInvoiceUrl = brandedInvoiceUrl || stripeInvUrl || invoicePdf || '';

  // Check unified idempotency flag so post-payment alerts/email/SMS never fire twice
  const db = getD1(env);
  let d1Notified = false;
  if (db) {
    await ensureD1Schema(env);
    const existingRow = await db.prepare('SELECT metadata_json FROM clients WHERE id = ?').bind(resolvedCid).first().catch(() => null);
    if (existingRow && existingRow.metadata_json) {
      try {
        const parsedMeta = JSON.parse(existingRow.metadata_json);
        if (parsedMeta && parsedMeta.paymentNotified === true) d1Notified = true;
      } catch (_) {}
    }
  }
  const custAlreadyNotified = Boolean(cust && cust.metadata && (cust.metadata.payment_notified === 'true' || cust.metadata.welcome_sent === 'true'));
  let shouldNotify = !custAlreadyNotified && !d1Notified;
  if (shouldNotify) {
    shouldNotify = await acquireD1RateLock(env, `payment_notified:${txId}`, 31536000);
  }

  // Persist paid status, email, business name, phone, and invoice metadata to Stripe Customer
  if (cust && cust.id && cfg.stripeSecretKey) {
    const uParams = new URLSearchParams();
    if (resolvedEmail) {
      if (!cust.email) uParams.append('email', resolvedEmail);
      uParams.append('metadata[customer_email]', resolvedEmail);
    }
    if (resolvedName) {
      if (!cust.name) uParams.append('name', resolvedName);
      uParams.append('metadata[customer_name]', resolvedName);
    }
    if (resolvedBiz) uParams.append('metadata[business_name]', resolvedBiz.slice(0, 490));
    if (resolvedPhone) {
      uParams.append('phone', resolvedPhone);
      uParams.append('metadata[customer_phone]', resolvedPhone);
      if (!cust.metadata || !cust.metadata.display_phone) uParams.append('metadata[display_phone]', resolvedPhone);
    }
    uParams.append('metadata[studio]', 'WynnPages Australia');
    uParams.append('metadata[payment_status]', 'paid');
    uParams.append('metadata[deal_status]', 'claimed');
    uParams.append('metadata[deal_expires_at]', '');
    uParams.append('metadata[nurture_auto_enabled]', 'false');
    uParams.append('metadata[turbo_test_mode]', 'false');
    uParams.append('metadata[fb_due_step]', '');
    uParams.append('metadata[flow_type]', resolvedFlow);
    uParams.append('metadata[checkout_session_id]', txId);
    uParams.append('metadata[paid_at_iso]', paidAtIso);
    uParams.append('metadata[paid_at_au]', paidAtAu);
    if (resolvedSlug) uParams.append('metadata[demo_slug]', resolvedSlug);
    if (resolvedDemoUrl) uParams.append('metadata[demo_url]', resolvedDemoUrl);
    if (effectiveInvoiceUrl) uParams.append('metadata[invoice_url]', effectiveInvoiceUrl.slice(0, 490));
    if (invoiceNumber) uParams.append('metadata[invoice_number]', invoiceNumber.slice(0, 120));
    if (isOutbound) {
      uParams.append('metadata[stage]', 'outbound_paid');
    } else if (!cust.metadata || !cust.metadata.brief_status || cust.metadata.stage === 'checkout_started' || !cust.metadata.stage) {
      uParams.append('metadata[stage]', 'paid');
    }
    if (shouldNotify || !custAlreadyNotified) {
      uParams.append('metadata[payment_notified]', 'true');
      uParams.append('metadata[welcome_sent]', 'true');
    }
    await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(cust.id)}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${cfg.stripeSecretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: uParams.toString()
    }).catch(() => {});

    if (!cust.metadata) cust.metadata = {};
    if (resolvedEmail) {
      if (!cust.email) cust.email = resolvedEmail;
      cust.metadata.customer_email = resolvedEmail;
    }
    if (resolvedName) {
      if (!cust.name) cust.name = resolvedName;
      cust.metadata.customer_name = resolvedName;
    }
    if (resolvedBiz) cust.metadata.business_name = resolvedBiz;
    cust.metadata.payment_status = 'paid';
    cust.metadata.deal_status = 'claimed';
    cust.metadata.deal_expires_at = '';
    cust.metadata.nurture_auto_enabled = 'false';
    cust.metadata.turbo_test_mode = 'false';
    cust.metadata.fb_due_step = '';
    cust.metadata.flow_type = resolvedFlow;
    cust.metadata.checkout_session_id = txId;
    cust.metadata.paid_at_iso = paidAtIso;
    cust.metadata.paid_at_au = paidAtAu;
    cust.metadata.demo_slug = resolvedSlug;
    cust.metadata.demo_url = resolvedDemoUrl;
    cust.metadata.invoice_url = effectiveInvoiceUrl;
    cust.metadata.invoice_number = invoiceNumber;
    cust.metadata.payment_notified = 'true';
    cust.metadata.welcome_sent = 'true';
    if (isOutbound) cust.metadata.stage = 'outbound_paid';
    else if (!cust.metadata.stage || cust.metadata.stage === 'checkout_started') cust.metadata.stage = 'paid';
    if (resolvedPhone) {
      cust.phone = resolvedPhone;
      cust.metadata.customer_phone = resolvedPhone;
      if (!cust.metadata.display_phone) cust.metadata.display_phone = resolvedPhone;
    }
  }

  // AUTO-STOP SAFETY: Immediately cancel any pending scheduled follow-up/expiry SMS for this paying client
  await cancelPendingScheduledSmsForCustomer(env, resolvedCid, resolvedPhone);

  const baseRecord = cust ? formatCustomerRecord(cust) : {
    id: resolvedCid,
    name: resolvedName,
    businessName: resolvedBiz,
    email: resolvedEmail,
    phone: resolvedPhone,
    displayPhone: resolvedPhone,
    demoSlug: resolvedSlug,
    demoUrl: resolvedDemoUrl,
    flowType: resolvedFlow,
    stage: isOutbound ? 'outbound_paid' : 'paid',
    paymentStatus: 'paid',
    dealStatus: 'claimed',
    checkoutSessionId: txId
  };
  await upsertD1Client(env, {
    ...baseRecord,
    email: resolvedEmail || baseRecord.email || '',
    phone: resolvedPhone || baseRecord.phone || '',
    businessName: resolvedBiz || baseRecord.businessName || '',
    paymentStatus: 'paid',
    dealStatus: 'claimed',
    paymentNotified: true,
    invoiceUrl: effectiveInvoiceUrl,
    invoiceNumber,
    paidAtIso,
    paidAtAu,
    checkoutSessionId: txId
  });
  await syncClientsKvSnapshot(env);

  if (shouldNotify) {
    const portalLabel = isOutbound ? 'Open Your Private Customisation Portal' : 'Complete Your 2-Min Business Details';
    const emailSubject = isOutbound
      ? `Tax Invoice #${invoiceNumber} & Your Private Customisation Portal — ${resolvedBiz}`
      : `Tax Invoice #${invoiceNumber} & Welcome to WynnPages Studio — ${resolvedBiz}`;
    const emailHtml = buildTaxInvoiceEmailHtml({
      businessName: resolvedBiz,
      customerName: resolvedName,
      customerEmail: resolvedEmail,
      customerPhone: resolvedPhone,
      amountAud: amountAudExact,
      invoiceNumber,
      paidAtAu,
      invoiceUrl: effectiveInvoiceUrl,
      portalUrl,
      portalLabel,
      abn: cfg.abn || '',
      isOutbound
    });

    const smsPortalUrl = isOutbound
      ? `${origin}/revision?client_id=${encodeURIComponent(resolvedCid)}`
      : `${origin}/onboarding?client_id=${encodeURIComponent(resolvedCid)}&type=organic&payment_intent=${encodeURIComponent(txId)}`;

    const smsText = isOutbound
      ? `Hi ${resolvedBiz}, it's Wynn here! Thank you so much for claiming your website (${amountAudShort}) — I'm thrilled to get this live for you. Whenever you're ready, pop in your domain name and any little tweaks you'd like me to make right here: ${smsPortalUrl} — I'll take care of the rest! Warmly, Wynn`
      : `Hi ${resolvedBiz}, it's Wynn here from WynnPages! Thank you so much for your order (${amountAudShort}) — I'm really excited to start crafting your website. Whenever you have 2 minutes, pop in your business details here so I can get started: ${smsPortalUrl} Warmly, Wynn`;

    const tgLines = [
      `🏢 Khách hàng: ${resolvedBiz}`,
      `💳 Số tiền: ${amountAudExact} (Luồng: ${isOutbound ? 'Mẫu có sẵn' : 'Đặt thiết kế mới'})`,
      `🧾 Mã hóa đơn: #${invoiceNumber}`,
      `📧 Email: ${resolvedEmail || 'Chưa có'}`,
      `📱 Số điện thoại: ${resolvedPhone || 'Chưa có'}`,
      resolvedDemoUrl ? `🌐 Trang mẫu Web: ${resolvedDemoUrl}` : '',
      `📄 Xem / In Tax Invoice: ${effectiveInvoiceUrl}`,
      `🔗 Cổng gửi thông tin: ${portalUrl}`
    ].filter(Boolean);
    const tgMessage = tgLines.join('\n');

    const notifyPipeline = Promise.all([
      // 1. Instant iPhone Telegram + Activity Feed notification
      recordActivityAndNotify({
        type: 'payment_received',
        title: `💰 ĐƠN HÀNG MỚI VỪA THANH TOÁN ${amountAudShort}!`,
        message: tgMessage,
        clientName: resolvedBiz,
        slug: resolvedSlug,
        dedupeKey: `paid_notified:${txId}`,
        waitForTelegram: true,
        env,
        ctx
      }).catch((err) => {
        console.error('[post-payment telegram]', err && err.message ? err.message : err);
      }),

      // 2. Official Tax Invoice + Portal Link Email via Resend
      (async () => {
        let payEmailRes = { sent: false, reason: 'Chưa có Email' };
        try {
          if (resolvedEmail) {
            payEmailRes = await sendResendEmail({ to: resolvedEmail, subject: emailSubject, html: emailHtml, cfg });
            if (cust && cust.id && cfg.stripeSecretKey) {
              const logP = new URLSearchParams();
              logP.append(
                'metadata[last_email_log]',
                (payEmailRes.sent ? `OK (${resolvedEmail}) [tax_invoice] @ ${new Date().toISOString()}` : `ERR: ${payEmailRes.reason || 'Failed'} [tax_invoice]`).slice(0, 480)
              );
              await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(cust.id)}`, {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${cfg.stripeSecretKey}`,
                  'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: logP.toString()
              }).catch(() => {});
            }
          }
        } catch (err) {
          payEmailRes = { sent: false, reason: (err && err.message) || 'Email error' };
          console.error('[post-payment email]', payEmailRes.reason);
        }
        return payEmailRes;
      })(),

      // 3. Direct Portal Magic Link SMS via ClickSend (AU mobile 04/+614 only)
      (async () => {
        let paySmsRes = { sent: false, reason: 'Không có SĐT di động Úc' };
        try {
          if (resolvedPhone && isValidAuMobile(resolvedPhone)) {
            paySmsRes = await sendClickSendSms(resolvedPhone, smsText, cfg);
            await recordSmsHistory({
              customerId: resolvedCid,
              type: isOutbound ? 'outbound_paid_confirmed' : 'payment_confirmed',
              to: paySmsRes.to || normalizeAuPhone(resolvedPhone),
              text: smsText,
              status: paySmsRes && paySmsRes.sent,
              reason: paySmsRes && paySmsRes.reason,
              env,
              stripeSecretKey: cfg.stripeSecretKey
            }).catch(() => {});
          }
        } catch (err) {
          paySmsRes = { sent: false, reason: (err && err.message) || 'SMS error' };
          console.error('[post-payment sms]', paySmsRes.reason);
        }
        return paySmsRes;
      })()
    ]).then(async ([, payEmailRes, paySmsRes]) => {
      await notifyTelegramAutomatedComms({
        env,
        ctx,
        client: { id: resolvedCid, businessName: resolvedBiz, demoSlug: resolvedSlug, demoUrl: resolvedDemoUrl, email: resolvedEmail, phone: resolvedPhone },
        triggerType: 'post_payment_comms',
        icon: '🧾',
        title: `🧾 [Sau thanh toán ${amountAudShort}] Đã gửi hóa đơn & cổng thiết kế cho ${resolvedBiz}`,
        messageTypeLabel: 'Tin xác nhận thanh toán, hóa đơn điện tử & cổng gửi thông tin',
        smsSent: Boolean(paySmsRes && paySmsRes.sent),
        smsSkippedReason: paySmsRes && paySmsRes.reason,
        smsTo: (paySmsRes && paySmsRes.to) || resolvedPhone,
        smsText,
        emailSent: Boolean(payEmailRes && payEmailRes.sent),
        emailSkippedReason: payEmailRes && payEmailRes.reason,
        emailTo: resolvedEmail,
        emailSubject,
        waitForTelegram: true
      });
    });

    runInBg(ctx, notifyPipeline);
  }

  return {
    ok: true,
    paid: true,
    sessionId: sid,
    paymentIntentId: piId,
    cid: resolvedCid,
    email: resolvedEmail,
    name: resolvedName,
    businessName: resolvedBiz,
    phone: resolvedPhone,
    flowType: resolvedFlow,
    portalUrl,
    invoiceUrl: effectiveInvoiceUrl,
    invoiceNumber,
    paymentNotified: shouldNotify
  };
}

function buildDomainGuideUrl({ origin, client = {}, tab = '', ns = '' }) {
  const rawDom = String(client.liveUrl || client.existingDomain || client.desiredDomains || '').trim();
  const cleanDom = (rawDom && rawDom.toUpperCase() !== 'TBD') ? rawDom : '';
  const resolvedTab = tab || ((client.existingDomain || client.liveUrl) ? 'existing' : 'new');
  const params = new URLSearchParams();
  if (cleanDom) params.set('domain', cleanDom);
  const displayName = String(client.businessName || client.name || '').trim();
  if (displayName) params.set('name', displayName);
  if (client.email) params.set('email', String(client.email).trim());
  if (client.id) params.set('cid', String(client.id).trim());
  params.set('tab', resolvedTab);
  if (ns) params.set('ns', ns);
  return `${origin}/domain-guide?${params.toString()}`;
}

async function triggerLifecycleNotification({ stage, client, origin, cfg, env = null, ctx = null, suppressTelegram = false, waitForTelegram = false }) {
  const { biz: cleanBizLabel, firstName: cleanFirstName } = resolveClientDisplayNames(client);
  const firstName = cleanFirstName || cleanBizLabel || 'there';
  const email = client.email || '';
  const phone = client.phone || '';
  const demoUrl = client.demoUrl || (client.demoSlug ? `https://${client.demoSlug}.wynnpages.com.au` : `${origin}`);
  const onboardingBriefUrl = `${origin}/onboarding?client_id=${encodeURIComponent(client.id || '')}&type=organic&email=${encodeURIComponent(email)}`;
  const demoBriefUrl = `${origin}/onboarding?client_id=${encodeURIComponent(client.id || '')}&type=demo&email=${encodeURIComponent(email)}`;

  let smsText = '';
  let emailSubject = '';
  let emailHtml = '';

  const shortDemoUrl = client.demoSlug ? `https://${client.demoSlug}.wynnpages.com.au` : demoUrl;

  if (stage === 'payment_confirmed') {
    const bizLabel = client.businessName || client.name || 'your business';
    const paidLabel = client.dealStatus === 'flash_deal' || client.dealType === 'flash_deal_50' ? '$299 AUD' : '$599 AUD';
    const smsOnboardingUrl = `${origin}/onboarding?client_id=${encodeURIComponent(client.id || '')}&type=organic`;
    smsText = `Hi ${bizLabel}, it's Wynn here from WynnPages! Thank you so much for your order (${paidLabel}) — I'm really excited to start crafting your website. Whenever you have a spare 2 minutes, pop in your business details here so I can get started: ${smsOnboardingUrl} Warmly, Wynn`;
    emailSubject = `Thank you & Tax Invoice: Let's start crafting your ${bizLabel} website`;
    emailHtml = buildTaxInvoiceEmailHtml({
      businessName: bizLabel,
      customerName: client.name || '',
      customerEmail: email,
      customerPhone: phone,
      amountAud: paidLabel === '$299 AUD' ? '$299.00 AUD' : '$599.00 AUD',
      invoiceNumber: client.invoiceNumber || '',
      paidAtAu: formatAuDateTime(new Date(), AU_TIMEZONE),
      invoiceUrl: client.invoiceUrl || '',
      portalUrl: onboardingBriefUrl,
      portalLabel: 'Share Your Business Details With Wynn',
      abn: cfg.abn || '',
      isOutbound: false
    });
  } else if (stage === 'brief_completed') {
    const domainInfo = client.existingDomain || client.desiredDomains || 'your domain';
    const hasExisting = Boolean(client.existingDomain);
    const isSelfNs = hasExisting && client.dnsMode === 'self_ns' && Boolean(client.cfNameservers);
    const isAlreadyDelegated = Boolean(client.domainDelegated);
    const domainGuideUrl = buildDomainGuideUrl({
      origin,
      client,
      tab: hasExisting ? 'existing' : 'new',
      ns: isSelfNs ? (client.cfNameservers || '') : ''
    });
    const smsDomainGuideUrl = `${origin}/domain-guide?cid=${encodeURIComponent(client.id || '')}&tab=${hasExisting ? 'existing' : 'new'}`;

    if (isAlreadyDelegated) {
      smsText = `Hi ${firstName}, Wynn here! I've got all your domain details now and I'm setting everything up for your launch. Sit tight and relax — I'll text you the moment your website is officially live! Warmly, Wynn`;
      emailSubject = `All received, ${firstName}! I'm connecting ${domainInfo} for you now`;
      emailHtml = buildAtelierEmailHtml({
        preheader: 'Personal Note from Wynn • Hands-Free Domain Setup Underway',
        badge: 'DOMAIN SETUP',
        heading: `Thank you, ${cleanBizLabel} — I'm preparing your launch!`,
        bodyHtml: `
          <p>Hi ${firstName},</p>
          <p>Just letting you know I've received all your final details for <strong>${domainInfo}</strong>.</p>
          <div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:14px;padding:16px;margin:18px 0;font-size:13px;">
            <div><strong>Launch Domain:</strong> ${domainInfo}</div>
            <div style="margin-top:6px;"><strong>Domain Setup:</strong> Handled personally by Wynn (Received ✓)</div>
            ${client.industry ? `<div style="margin-top:6px;"><strong>Industry:</strong> ${client.industry}</div>` : ''}
          </div>
          <p><strong>You don't need to lift a finger from here.</strong> I'm personally configuring your website on our Australian high-speed network while keeping 100% of your legal ownership and existing emails intact.</p>
          <p>I'll send you a text and email the moment <strong>${domainInfo}</strong> is live!</p>
          <p style="margin-top:16px;">Warm regards,<br><strong>Wynn</strong><br>WynnPages Studio</p>
        `,
        primaryCta: {
          label: 'Visit WynnPages Studio',
          url: origin
        }
      });
    } else if (isSelfNs) {
      const nsParts = String(client.cfNameservers || '').split(',').map((s) => s.trim()).filter(Boolean);
      smsText = `Hi ${firstName}, Wynn here! Thanks for sending your domain details through. I've just emailed you the nameservers, or you can view the simple setup guide here: ${smsDomainGuideUrl} — Let me know if you'd like me to help with it! Warmly, Wynn`;
      emailSubject = `Your domain nameservers for ${domainInfo} (from Wynn)`;
      emailHtml = buildAtelierEmailHtml({
        preheader: `Nameservers Ready for ${domainInfo}`,
        badge: 'NAMESERVERS READY',
        heading: `Your domain nameservers are ready, ${cleanBizLabel}.`,
        bodyHtml: `
          <p>Hi ${firstName},</p>
          <p>Thank you for sending your details through! I've set up <strong>${domainInfo}</strong> on our Australian high-speed network.</p>
          <p>Whenever you or your IT person are ready, simply replace the current <strong>Nameservers</strong> for <strong>${domainInfo}</strong> with these two:</p>
          <div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:14px;padding:16px 18px;margin:18px 0;font-family:monospace;font-size:13px;line-height:1.8;">
            <div><strong>Nameserver 1:</strong> <span style="color:#96432b;font-weight:bold;">${nsParts[0] || ''}</span></div>
            ${nsParts[1] ? `<div><strong>Nameserver 2:</strong> <span style="color:#96432b;font-weight:bold;">${nsParts[1]}</span></div>` : ''}
          </div>
          <p>If that looks a bit technical, don't stress at all — just click the button below and I'll happily connect it for you for free.</p>
          <p style="margin-top:16px;">Warm regards,<br><strong>Wynn</strong><br>WynnPages Studio</p>
        `,
        primaryCta: {
          label: 'Open Easy Domain Guide',
          url: domainGuideUrl
        },
        secondaryCta: {
          label: 'Visit WynnPages Studio',
          url: origin
        }
      });
    } else if (hasExisting) {
      smsText = `Hi ${firstName}, Wynn here! I've received your website notes and domain details. Whenever you have 2 minutes, here's the simple step-by-step guide so we can connect your domain: ${smsDomainGuideUrl} — Shout out if you need a hand!`;
      emailSubject = `Got your details, ${firstName}! Next step: connecting ${domainInfo}`;
      emailHtml = buildAtelierEmailHtml({
        preheader: 'Personal Note from Wynn • Free Domain Connection Help',
        badge: 'DOMAIN CONNECTION',
        heading: `I'm putting the finishing touches on your website, ${cleanBizLabel}.`,
        bodyHtml: `
          <p>Hi ${firstName},</p>
          <p>Thank you so much for sending your details through! I've got everything logged and I'm preparing your website for launch.</p>
          <div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:14px;padding:16px;margin:18px 0;font-size:13px;">
            <div><strong>Your Domain:</strong> ${domainInfo}</div>
            ${client.industry ? `<div style="margin-top:6px;"><strong>Industry:</strong> ${client.industry}</div>` : ''}
            ${client.brandColors ? `<div style="margin-top:6px;"><strong>Brand Palette:</strong> ${client.brandColors}</div>` : ''}
          </div>
          <p><strong>How we can connect ${domainInfo} without any technical headache:</strong></p>
          <ul>
            <li><strong>Option 1 (Easiest):</strong> Invite <a href="mailto:hello@wynnpages.com.au" style="color:#96432b;font-weight:bold;">hello@wynnpages.com.au</a> as a delegated user inside your VentraIP or GoDaddy account, OR</li>
            <li><strong>Option 2 (60-Second Concierge):</strong> Share temporary domain access via the secure guide below and I'll jump in and connect it for you personally.</li>
          </ul>
          <p style="margin-top:16px;">Warm regards,<br><strong>Wynn</strong><br>WynnPages Studio</p>
        `,
        primaryCta: {
          label: 'Open Your Domain Guide',
          url: domainGuideUrl
        },
        secondaryCta: {
          label: 'Visit WynnPages Studio',
          url: origin
        }
      });
    } else {
      smsText = `Hi ${firstName}, Wynn here! I've got all your website details. The last little step is registering your domain name under your own name — I made a super simple 2-minute guide for you here: ${smsDomainGuideUrl} Warmly, Wynn`;
      emailSubject = `Got your details, ${firstName}! Here is your easy 2-minute domain guide`;
      emailHtml = buildAtelierEmailHtml({
        preheader: 'Personal Note from Wynn • 2-Minute Domain Guide Inside',
        badge: 'DOMAIN GUIDE',
        heading: `Getting ready for your launch, ${cleanBizLabel}.`,
        bodyHtml: `
          <p>Hi ${firstName},</p>
          <p>Thank you for sending your details through! Your website is ready to be connected to <strong>${domainInfo}</strong>.</p>
          <div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:14px;padding:16px;margin:18px 0;font-size:13px;">
            <div><strong>Chosen Domain:</strong> ${domainInfo}</div>
            ${client.industry ? `<div style="margin-top:6px;"><strong>Industry:</strong> ${client.industry}</div>` : ''}
            ${client.brandColors ? `<div style="margin-top:6px;"><strong>Brand Palette:</strong> ${client.brandColors}</div>` : ''}
          </div>
          <p>Because I want you to own <strong>${domainInfo}</strong> 100% under your own name and ABN (so no agency ever holds your domain hostage), here is all you need to do:</p>
          <ol>
            <li>Register <strong>${domainInfo}</strong> directly on <strong>VentraIP Australia</strong> in your own name with <strong>Auto-Renew ON</strong>.</li>
            <li>Under <em>Profile Settings &rarr; Additional Users</em>, invite <a href="mailto:hello@wynnpages.com.au" style="color:#96432b;font-weight:bold;">hello@wynnpages.com.au</a> and click confirm inside the guide below — I'll handle all the technical DNS setup for you from there!</li>
          </ol>
          <p style="margin-top:16px;">Warm regards,<br><strong>Wynn</strong><br>WynnPages Studio</p>
        `,
        primaryCta: {
          label: 'Open Step-by-Step Domain Guide',
          url: domainGuideUrl
        },
        secondaryCta: {
          label: 'Visit WynnPages Studio',
          url: origin
        }
      });
    }
  } else if (stage === 'demo_ready') {
    smsText = `Hi ${firstName}! It's Wynn here from WynnPages. I've just finished putting together the first live preview of your website: ${shortDemoUrl} — Have a browse whenever you're free and let me know how it feels!`;
    emailSubject = `Your custom website preview is ready to explore, ${firstName}!`;
    emailHtml = buildAtelierEmailHtml({
      preheader: 'Personal Note from Wynn • Live Website Preview Inside',
      badge: 'PREVIEW READY',
      heading: `I've finished crafting your website preview, ${cleanBizLabel}!`,
      bodyHtml: `
        <p>Hi ${firstName},</p>
        <p>I've just finished hand-crafting the initial version of your website, and I'd love for you to take it for a spin on your phone or laptop:</p>
        <p style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:12px;padding:12px 16px;font-family:monospace;font-size:13px;">
          <a href="${demoUrl}" style="color:#96432b;font-weight:bold;">${demoUrl}</a>
        </p>
        <p>Have a play around with it whenever you get a quiet moment. Once you're happy with the direction, you can upload your logo, real project photos, services &amp; domain details using the second button below, or simply reply to this email with any tweaks you'd like me to make.</p>
        <p style="margin-top:16px;">Warm regards,<br><strong>Wynn</strong><br>WynnPages Studio</p>
      `,
      primaryCta: {
        label: 'Explore Your Website Preview',
        url: demoUrl
      },
      secondaryCta: {
        label: 'Upload Logo, Projects & Domain Details',
        url: demoBriefUrl
      }
    });
  } else if (stage === 'demo_reminder') {
    smsText = `Hi ${firstName}, hope your week is going well! It's Wynn here from WynnPages. Just checking in to see if you had a chance to look over your website preview: ${shortDemoUrl} — Always happy to tweak any colours, photos, or prices for you!`;
    emailSubject = `Friendly check-in on your website preview, ${firstName}`;
    emailHtml = buildAtelierEmailHtml({
      preheader: 'Quick check-in from Wynn',
      badge: 'FRIENDLY CHECK-IN',
      heading: `How are you feeling about your website preview, ${cleanBizLabel}?`,
      bodyHtml: `
        <p>Hi ${firstName},</p>
        <p>Hope you're having a great week! I just wanted to check in and see what you thought of your live website preview:</p>
        <p style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:12px;padding:12px 16px;font-family:monospace;font-size:13px;">
          <a href="${demoUrl}" style="color:#96432b;font-weight:bold;">${demoUrl}</a>
        </p>
        <p>Whenever you're ready for me to put the finishing touches on it, you can upload your logo, real project photos and services via the button below, or reply directly to this email with any changes you'd love to see.</p>
        <p style="margin-top:16px;">Warm regards,<br><strong>Wynn</strong><br>WynnPages Studio</p>
      `,
      primaryCta: {
        label: 'Review Preview & Send Final Details',
        url: demoBriefUrl
      },
      secondaryCta: {
        label: 'Open Live Preview',
        url: demoUrl
      }
    });
  } else if (stage === 'outbound_pitch') {
    const bizLabel = cleanBizLabel;
    const previewLink = shortDemoUrl;
    smsText = buildNurtureStepSms({
      stepKey: 'step1',
      biz: bizLabel,
      demoUrl: previewLink,
      client,
      hasTwoWayNumber: Boolean(cfg && cfg.clicksendOutboundFrom)
    });
    const pitchMail = buildNurtureStepEmail({ stepKey: 'step1', client: { ...client, businessName: bizLabel }, demoUrl: previewLink });
    emailSubject = pitchMail.subject;
    emailHtml = pitchMail.html;
  } else if (stage === 'outbound_paid_confirmed') {
    const bizLabel = client.businessName || client.name || 'your business';
    const revisionUrl = `${origin}/revision?client_id=${encodeURIComponent(client.id || '')}${email ? `&email=${encodeURIComponent(email)}` : ''}`;
    const smsRevisionUrl = `${origin}/revision?client_id=${encodeURIComponent(client.id || '')}`;
    const paidLabel = client.dealStatus === 'flash_deal' || client.dealType === 'flash_deal_50' ? '$299.00 AUD' : '$599.00 AUD';
    smsText = `Hi ${bizLabel}, it's Wynn here! Thank you so much for claiming your website — I'm thrilled to get this live for you. Whenever you're ready, pop in your domain name and any tweaks you'd like me to make right here: ${smsRevisionUrl} Warmly, Wynn`;
    emailSubject = `Thank you & Tax Invoice: Let's finalise your ${bizLabel} website`;
    emailHtml = buildTaxInvoiceEmailHtml({
      businessName: bizLabel,
      customerName: client.name || '',
      customerEmail: email,
      customerPhone: phone,
      amountAud: paidLabel,
      invoiceNumber: client.invoiceNumber || '',
      paidAtAu: formatAuDateTime(new Date(), AU_TIMEZONE),
      invoiceUrl: client.invoiceUrl || '',
      portalUrl: revisionUrl,
      portalLabel: 'Share Any Tweaks & Choose Your Domain',
      abn: cfg.abn || '',
      isOutbound: true
    });
  } else if (stage === 'outbound_revision_submitted') {
    const bizLabel = client.businessName || client.name || 'your business';
    const hasExisting = Boolean(client.existingDomain || client.liveUrl);
    const rawDomainLabel = String(client.liveUrl || client.existingDomain || client.desiredDomains || '').trim();
    const domainLabel = (rawDomainLabel && rawDomainLabel.toUpperCase() !== 'TBD') ? rawDomainLabel : 'your domain';
    const guideNewUrl = buildDomainGuideUrl({ origin, client, tab: 'new' });
    const guideExistingUrl = buildDomainGuideUrl({ origin, client, tab: 'existing' });
    const defaultGuideUrl = hasExisting ? guideExistingUrl : guideNewUrl;
    const smsGuideUrl = `${origin}/domain-guide?cid=${encodeURIComponent(client.id || '')}&tab=${hasExisting ? 'existing' : 'new'}`;

    if (client.domainDelegated || client.domainConciergeRequested) {
      smsText = `Hi ${bizLabel}, Wynn here! I've received all your website updates and domain details, and I'm working on your launch right now. Sit tight — I'll text you the moment your website is officially live! Warmly, Wynn`;
      emailSubject = `Got your updates, ${firstName}! I'm preparing ${bizLabel} for launch`;
      emailHtml = buildAtelierEmailHtml({
        preheader: 'Personal Note from Wynn • Preparing Your Official Launch',
        badge: 'LAUNCHING SOON',
        heading: `Thank you — I'm polishing ${cleanBizLabel} for launch!`,
        bodyHtml: `
          <p>Hi ${cleanBizLabel},</p>
          <p>Just letting you know I've received your website updates${domainLabel ? ` and domain details for <strong>${domainLabel}</strong>` : ''}.</p>
          <p>I'm personally applying your final touches and connecting your domain on our Australian high-speed network over the next <strong>24–48 hours</strong>.</p>
          <p>I'll send you a text and email the moment your official website is live!</p>
          <p style="margin-top:16px;">Warm regards,<br><strong>Wynn</strong><br>WynnPages Studio</p>
        `,
        primaryCta: {
          label: 'Visit WynnPages Studio',
          url: origin
        }
      });
    } else {
      smsText = `Hi ${bizLabel}, Wynn here! I've got your website updates and I'm working on them now. The last little step is connecting your domain name — here's the simple 2-minute guide I put together for you: ${smsGuideUrl} — Let me know if you need a hand!`;
      emailSubject = `Got your updates! Next step: connecting the domain for ${bizLabel}`;
      emailHtml = buildAtelierEmailHtml({
        preheader: 'Personal Note from Wynn • 2-Minute Domain Guide Inside',
        badge: 'FINAL STEP • DOMAIN',
        heading: `I'm polishing ${cleanBizLabel} for launch!`,
        bodyHtml: `
          <p>Hi ${cleanBizLabel},</p>
          <p>Thank you for sending your website updates through! I've started applying your tweaks so everything is ready for launch within <strong>24–48 hours</strong>.</p>
          <p><strong>While I polish the site, let's get your domain connected${domainLabel ? ` (<strong>${domainLabel}</strong>)` : ''}:</strong> I always make sure you own your domain <strong>100% directly under your own name</strong> with zero middleman markups.</p>
          <div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:14px;padding:16px 18px;margin:18px 0;font-size:13px;line-height:1.7;">
            <div style="margin-bottom:8px;"><strong>Option A — Need a new .com.au or .com domain? (~2 mins)</strong><br>Follow the visual guide below to register directly on <strong>VentraIP Australia</strong> in your own name and invite <a href="mailto:hello@wynnpages.com.au" style="color:#96432b;font-weight:bold;">hello@wynnpages.com.au</a> — I'll handle all the technical setup for free.</div>
            <div><strong>Option B — Already own a domain or want me to do it for you? (~60 secs)</strong><br>Choose <em>"I Already Own a Domain"</em> in the guide or simply reply to this email and I'll connect it for you personally.</div>
          </div>
          <p style="margin-top:16px;">Warm regards,<br><strong>Wynn</strong><br>WynnPages Studio</p>
        `,
        primaryCta: {
          label: hasExisting ? 'Connect My Existing Domain' : 'Open 2-Minute Domain Guide',
          url: defaultGuideUrl
        },
        secondaryCta: {
          label: hasExisting ? 'Need a New Domain? View VentraIP Guide' : 'Already Own a Domain? Connect Here',
          url: hasExisting ? guideNewUrl : guideExistingUrl
        }
      });
    }
  } else if (stage === 'outbound_followup') {
    const bizLabel = cleanBizLabel;
    const previewLink = shortDemoUrl;
    const isDeal = client.dealStatus === 'flash_deal';
    const viewsCnt = Number(client.demoViewCount || 0);
    const stepKey = isDeal ? 'step3' : 'step2';
    smsText = buildNurtureStepSms({
      stepKey,
      biz: bizLabel,
      demoUrl: previewLink,
      views: viewsCnt,
      client,
      hasTwoWayNumber: Boolean(cfg && cfg.clicksendOutboundFrom)
    });
    const followMail = buildNurtureStepEmail({ stepKey, client: { ...client, businessName: bizLabel }, demoUrl: previewLink, views: viewsCnt });
    emailSubject = followMail.subject;
    emailHtml = followMail.html;
  } else if (stage === 'site_launched') {
    const rawLiveDomain = (client.liveUrl || client.existingDomain || client.desiredDomains || '').trim();
    const liveUrl = rawLiveDomain.startsWith('http') ? rawLiveDomain : `https://${rawLiveDomain}`;
    smsText = `Hi ${cleanBizLabel}, Wynn here! Your new custom website is officially LIVE on your domain — 100% yours with $0 monthly fees forever! Take a look here: ${shortDemoUrl} — Thank you so much for trusting me with your website! Warmly, Wynn`;
    emailSubject = `Congratulations! Your ${cleanBizLabel} website is officially LIVE`;
    emailHtml = buildAtelierEmailHtml({
      preheader: 'Personal Note from Wynn • Your Website is Officially Live',
      badge: 'OFFICIALLY LIVE',
      heading: `${cleanBizLabel} is now officially live!`,
      bodyHtml: `
        <p>Hi ${firstName},</p>
        <p>Pop the champagne! I've just finished connecting everything, and your hand-crafted website is officially live on our Australian high-speed network and ready to welcome your clients.</p>
        <p>As promised, you own 100% of your website with zero ongoing monthly fees. If you shared a temporary domain password with me during setup, you can safely update your password anytime now.</p>
        <p>Thank you so much for trusting me with your business's digital home — just reply here anytime if you ever need a hand!</p>
        <p style="margin-top:16px;">Warmly,<br><strong>Wynn</strong><br>Founder &amp; Designer, WynnPages Studio</p>
      `,
      primaryCta: {
        label: 'Visit Your Live Website',
        url: liveUrl
      }
    });
  }

  const isOutboundLifecycle = stage === 'outbound_pitch' || stage === 'outbound_followup';
  const smsSenderMode = isOutboundLifecycle ? 'outbound' : 'brand';

  const [smsResult, emailResult] = await Promise.all([
    phone ? Promise.resolve(sendClickSendSms(phone, smsText, cfg, { senderMode: smsSenderMode })).catch((err) => ({ sent: false, reason: (err && err.message) || 'SMS delivery error' })) : Promise.resolve({ sent: false, reason: 'No phone number on record' }),
    email ? Promise.resolve(sendResendEmail({ to: email, subject: emailSubject, html: emailHtml, cfg })).catch((err) => ({ sent: false, reason: (err && err.message) || 'Email delivery skipped' })) : Promise.resolve({ sent: false, reason: 'No email on record' })
  ]);

  let telegramRes = null;
  if (!suppressTelegram && env && (smsResult.sent || emailResult.sent || phone || email)) {
    const stageTitles = {
      outbound_pitch: '🚀 [Bước 1 — Chào hàng lần đầu] Đã gửi mẫu Web xem trước',
      outbound_followup: client.dealStatus === 'flash_deal'
        ? '🔥 [Ưu đãi giảm 50% còn $299] Đã gửi tin chăm sóc & báo giá giảm'
        : '💬 [Chăm sóc mẫu Web] Đã gửi tin hỏi thăm sau chào hàng',
      payment_confirmed: '💳 [Xác nhận đơn hàng] Đã gửi hóa đơn & cổng nhận thông tin',
      outbound_paid_confirmed: '💳 [Khách đã chốt mua mẫu Web] Đã gửi hóa đơn & cổng chỉnh sửa',
      brief_completed: '📝 [Hoàn tất bảng thông tin] Đã gửi hướng dẫn kết nối tên miền',
      outbound_revision_submitted: '✏️ [Khách đã gửi yêu cầu chỉnh sửa] Đã gửi hướng dẫn kết nối tên miền',
      demo_ready: '🎨 [Mẫu Web đã sẵn sàng] Đã gửi lời mời khách xem thử',
      demo_reminder: '👋 [Nhắc xem mẫu Web] Đã gửi tin nhắn hỏi thăm',
      site_launched: '🌐 [Chính thức lên sóng] Đã gửi tin chúc mừng khai trương website'
    };
    const bizTitle = client.businessName || client.name || 'Khách hàng';
    telegramRes = await notifyTelegramAutomatedComms({
      env,
      ctx,
      client,
      triggerType: `lifecycle_${stage}`,
      icon: '📩',
      title: `${stageTitles[stage] || `📩 [Gửi thông báo chăm sóc]`} — ${bizTitle}`,
      views: client.demoViewCount !== undefined ? client.demoViewCount : null,
      smsSent: Boolean(smsResult && smsResult.sent),
      smsSkippedReason: smsResult && smsResult.reason,
      smsTo: (smsResult && smsResult.to) || phone,
      smsText,
      emailSent: Boolean(emailResult && emailResult.sent),
      emailSkippedReason: emailResult && emailResult.reason,
      emailTo: email,
      emailSubject,
      waitForTelegram
    });
  }

  return { smsResult, emailResult, stage, smsText, phone, emailSubject, telegramNotified: Boolean(telegramRes && telegramRes.telegramSent) };
}

function extractFriendlySuburbForSms(client) {
  if (!client) return '';
  if (client.suburb) {
    const clean = String(client.suburb).split(',')[0].replace(/\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/gi, '').replace(/\b\d{4}\b/g, '').trim();
    if (clean && clean.length >= 3 && clean.length <= 30) return clean;
  }
  if (client.businessAddress) {
    const parsed = parseAustralianLocationContext(client.businessAddress, '', '');
    if (parsed && parsed.suburb && parsed.suburb !== 'Australia') return parsed.suburb;
  }
  return '';
}

function buildYesReplyDemoSms({ client, demoUrl }) {
  const url = (demoUrl || (client && (client.demoUrl || client.brandedDemoUrl)) || 'https://wynnpages.com.au').trim();
  const suburb = extractFriendlySuburbForSms(client);
  const phone = String((client && (client.displayPhone || client.phone)) || '').trim();
  const areaPart = suburb ? `your ${suburb} area, ` : '';
  const phonePart = phone ? `${phone} and ` : '';
  return `Legend, here's the link: ${url} - already set up with ${areaPart}${phonePart}Google reviews & a quick quote calculator. Have a scroll when you're off the tools and let me know what you reckon. No pressure at all.`;
}

function buildNurtureStepSms({ stepKey, biz, demoUrl, views = 0, client = null, hasTwoWayNumber = false, abVariant = '' }) {
  const b = formatCleanBusinessDisplayName(biz || (client && (client.businessName || client.name)) || 'your business')
    .replace(/\s*\b(?:Pty\.?\s*Ltd\.?|Ltd\.?|Limited|Australia|Aust\.?)\b\.?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim() || 'your business';
  const url = (demoUrl || (client && (client.demoUrl || client.brandedDemoUrl)) || 'https://wynnpages.com.au').trim();
  const cleanHost = url.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const suburb = extractFriendlySuburbForSms(client);
  const alreadyGotLink = Boolean((client && (client.smsReplyStatus === 'yes' || client.smsDemoLinkSent)) || Number(views || 0) >= 1);
  const variant = String(abVariant || (client && client.smsAbVariant) || 'A').toUpperCase();

  if (stepKey === 'step1' || stepKey === 'aussie_pitch' || stepKey === 'pitch') {
    if (hasTwoWayNumber) {
      // A/B/C Human-to-Human Anti-Scam Variants (ZERO "Reply Y/N" bot smell, ZERO clickable spam links!)
      if (variant === 'B') {
        // Variant B: Ultra-Short Curiosity (1 single SMS segment — reads in 2 seconds like a local mate)
        return `Hey mate, Wynn here. Put together a rough website draft for ${b}${suburb ? ` with your ${suburb} reviews on it` : ''} - want me to send it through to have a look?`;
      }
      if (variant === 'C') {
        // Variant C: Zero-Link Safe Safari Domain (No https:// clickable link, lets cautious tradies inspect safely on their own!)
        return `Hey mate, Wynn here from WynnPages (Aus). Built a sample website for ${b} - didn't put a clickable link so it doesn't look dodgy, you can type ${cleanHost} into Safari when you're off the tools. No pressure at all.`;
      }
      // Variant A (Default): Anti-Scam Transparent (Directly disarms Australian smishing reflex)
      return `Hey mate, Wynn here (web designer in Aus). Put together a quick sample site for ${b} - no link in this text so you know it's not spam. Happy to flick it over if you want a look, just let me know. Cheers`;
    }
    // 1-way fallback when Dedicated AU Mobile Number is not configured
    return `Hey mate, Wynn here from WynnPages (Aus). Built a sample website for ${b} - you can type ${cleanHost} into Safari when you're off the tools ($599 flat, $0/mth forever, tailored with your real jobs & domain). No pressure at all.`;
  }

  if (stepKey === 'aussie_followup_views' || stepKey === 'followup_views') {
    return `Hey mate, Wynn again - saw you had a quick look at the ${b} sample site (${url}), hope it looked sharp on your phone. Happy to swap in your real project photos, logo & domain ($599 flat, $0/mth forever) whenever you're ready. Just reply here if you want any tweaks.`;
  }

  if (stepKey === 'step2' || stepKey === 'day3_reminder') {
    if (alreadyGotLink) {
      return `Hey mate, Wynn again - did you get a chance to check out the ${b} sample site? ${url} Happy to swap in your real project photos, logo or tweak anything if you're keen ($599 flat, $0/mth forever). Just reply here anytime, no pressure.`;
    }
    if (hasTwoWayNumber) {
      if (variant === 'C') {
        return `Hey mate, Wynn here - just bumping my note from the other day. That sample website for ${b} is still sitting live at ${cleanHost} whenever you get a spare minute off the tools. Let me know what you reckon, cheers.`;
      }
      return `Hey mate, Wynn here - just bumping my note from the other day. Still got that sample website draft for ${b} sitting ready if you want a quick squiz - just let me know and I'll send it over, or tell me to leave it.`;
    }
    return `Hey mate, hope you've had a solid week on the tools. Wynn here - that sample website for ${b} is still up at ${cleanHost} ($599 flat, $0/mth forever). Have a quick squiz over a cuppa!`;
  }

  if (stepKey === 'day7_nudge_0views') {
    if (hasTwoWayNumber && !alreadyGotLink) {
      return `Hey mate, Wynn here - still holding that sample site for ${b} before I clear out old previews. Want me to flick it over for a look, or happy for me to leave it?`;
    }
    return `Hey mate, hope you've had a solid week on the tools. Wynn here - that sample website for ${b} is still up at ${cleanHost} ($599 flat, $0/mth forever). Have a quick squiz over a cuppa!`;
  }

  if (stepKey === 'step3' || stepKey === 'day7_deal' || stepKey === 'aussie_flash_deal_299' || stepKey === 'flash_deal_299') {
    return `Hey mate, Wynn here. Since I already built the ${b} site (${cleanHost}) and it's just sitting there, happy to hand it over for half price - $299 one-off, $0/mth forever, all yours with your real photos & domain - if you want it before I clear the preview in a few days. Reply here if keen, or say stop anytime.`;
  }

  if (stepKey === 'step4' || stepKey === 'day9_warning') {
    return `Hey mate, quick heads-up - I'm clearing out the ${b} preview tomorrow so the $299 offer on ${cleanHost} will come down. No stress either way, just didn't want to pull it without letting you know. Cheers, Wynn`;
  }
  return '';
}

function buildNurtureStepEmail({ stepKey, client, demoUrl, views = 0 }) {
  const { biz } = resolveClientDisplayNames(client);
  const previewLink = demoUrl || (client && (client.demoUrl || client.brandedDemoUrl)) || 'https://wynnpages.com.au';
  const pBox = `<div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:12px;padding:12px 16px;margin:14px 0;font-family:monospace;font-size:13px;"><a href="${previewLink}" style="color:#96432b;font-weight:700;text-decoration:none;">${previewLink}</a></div>`;

  if (stepKey === 'step1' || stepKey === 'aussie_pitch' || stepKey === 'pitch') {
    return {
      subject: `Built a website preview for ${biz} to help you win more local landscaping jobs`,
      html: buildAtelierEmailHtml({
        preheader: `Turn local Google searches into direct site-walk enquiries for ${biz} — $599 AUD flat, $0/month forever.`,
        badge: 'BESPOKE LANDSCAPING PREVIEW',
        heading: `A custom website built to win more local jobs for ${biz}.`,
        bodyHtml: `
          <p>Hi ${biz},</p>
          <p>I'm Wynn, an independent web designer here in Australia. I came across <strong>${biz}</strong> on Google Maps and noticed your solid local reputation — but without a dedicated website, homeowners searching for a landscaper, paving, retaining walls or outdoor builds in your area often click straight through to competitors who do have one.</p>
          <p>Rather than sending a generic sales pitch, I went ahead and built a mobile-ready website preview around your business, complete with an interactive <strong>Scope &amp; Investment Estimator</strong> and <strong>1-tap Call / SMS Site Walk buttons</strong> to turn Google lookups into direct enquiries:</p>
          ${pBox}
          <div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:14px;padding:14px 18px;margin:16px 0;font-size:13.5px;line-height:1.65;color:#3d3730;">
            <strong style="color:#96432b;display:block;margin-bottom:6px;">✓ Built to Pay for Itself Off One Job</strong>
            <div style="margin-bottom:4px;">&bull; <strong>100% Tailored to Your Crew:</strong> Sample photos and copy are placeholders — once claimed, I personally swap in your real project photos, logo, licence details &amp; services.</div>
            <div style="margin-bottom:4px;">&bull; <strong>Direct Local Enquiries:</strong> Capture homeowners searching Google and checking referrals without paying ongoing lead-marketplace commissions.</div>
            <div>&bull; <strong>Simple Flat Fee:</strong> <strong>$599 AUD one-off</strong>, <strong>$0/month forever</strong>, free <code>.com.au</code> domain connection &amp; 100% ownership.</div>
          </div>
          <p style="margin-top:14px;">No pressure at all — take a quick look on your phone whenever you're off the tools.</p>
          <p style="margin-top:14px;">Warmly,<br><strong>Wynn</strong><br><span style="font-size:13px;color:#6f665c;">Founder &amp; Designer, WynnPages Studio</span></p>
        `,
        primaryCta: { label: 'Open Your Website Preview', url: previewLink }
      })
    };
  }
  if (stepKey === 'step2' || stepKey === 'day3_reminder' || stepKey === 'aussie_followup_views' || stepKey === 'followup_views') {
    const sawMultiple = Number(views || 0) >= 2;
    return {
      subject: sawMultiple ? `Checking in on your ${biz} website preview (+ customisation)` : `Quick check-in: your custom website preview for ${biz}`,
      html: buildAtelierEmailHtml({
        preheader: sawMultiple ? `Ready whenever you want me to swap in your real project photos, services & .com.au domain.` : `Holding your custom landscaping website preview for ${biz} ($599 AUD flat, $0/month).`,
        badge: 'FRIENDLY CHECK-IN',
        heading: sawMultiple ? `Ready to tailor ${biz} with your real projects.` : `Popping your ${biz} preview back to the top.`,
        bodyHtml: sawMultiple
          ? `<p>Hi ${biz},</p><p>Saw you opened your custom website preview and wanted to make sure everything loaded smoothly on your phone:</p>${pBox}<p>Even when homeowners get your name through word of mouth, the first thing they do is Google your business before calling. Having a sharp, fast website with a built-in scope estimator and 1-tap Call/SMS buttons turns those lookups straight into booked site walks.</p><p>Once claimed (<strong>$599 AUD one-off, $0/month forever</strong>), our private <strong>Customisation Portal</strong> lets you drop in your real project photos, logo, licence details &amp; service areas so I can tailor everything and connect your <code>.com.au</code> domain within 48 hours.</p><p style="margin-top:14px;">Warmly,<br><strong>Wynn</strong><br><span style="font-size:13px;color:#6f665c;">Founder &amp; Designer, WynnPages Studio</span></p>`
          : `<p>Hi ${biz},</p><p>I know how flat out weeks on the tools get, so I'm popping your custom landscaping website preview back to the top in case my earlier note got buried:</p>${pBox}<p>It's designed specifically to help local homeowners find <strong>${biz}</strong> on Google, estimate their project scope, and call or text you directly — with zero agency retainers or lead fees. Sample photos are swapped 100% with your real projects, logo, services &amp; <code>.com.au</code> domain once claimed (<strong>$599 AUD flat, $0/month forever</strong>).</p><p style="margin-top:14px;">Warmly,<br><strong>Wynn</strong><br><span style="font-size:13px;color:#6f665c;">Founder &amp; Designer, WynnPages Studio</span></p>`,
        primaryCta: { label: 'Open Your Website Preview', url: previewLink }
      })
    };
  }
  if (stepKey === 'step3' || stepKey === 'day7_deal' || stepKey === 'aussie_flash_deal_299' || stepKey === 'flash_deal_299') {
    return {
      subject: `50% OFF ($299 AUD) — get your ${biz} website winning local jobs`,
      html: buildAtelierEmailHtml({
        preheader: `50% OFF ($299 AUD instead of $599 AUD, $0/month forever) — valid for 72 hours.`,
        badge: '50% OFF • 72 HOURS',
        heading: `50% Off the landscaping website I built for ${biz}.`,
        bodyHtml: `
          <p>Hi ${biz},</p>
          <p>Since I've already designed and built a custom website preview for <strong>${biz}</strong>, I'd much rather see it out there bringing you direct homeowner enquiries than archiving the build in my studio folder.</p>
          <div style="background-color:#fcf9f3;border:1.5px solid #d49b28;border-radius:16px;padding:18px 20px;margin:16px 0;">
            <div style="font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:#96432b;margin-bottom:6px;">50% OFF Studio Offer &bull; Next 72 Hours</div>
            <div style="font-size:21px;font-weight:800;color:#231f1a;line-height:1.25;">$299 AUD One-Off <span style="font-size:14px;font-weight:500;color:#8c8273;text-decoration:line-through;margin-left:6px;">$599 AUD</span></div>
            <div style="font-size:13px;color:#4a433b;margin-top:6px;line-height:1.6;">Save $300 AUD &bull; <strong>$0/month forever</strong> &bull; Full tailoring with your real project photos, logo, services &amp; free <code>.com.au</code> domain setup — pays for itself off a fraction of a single residential job.</div>
          </div>
          ${pBox}
          <p style="margin-top:14px;">Warmly,<br><strong>Wynn</strong><br><span style="font-size:13px;color:#6f665c;">Founder &amp; Designer, WynnPages Studio</span></p>
        `,
        primaryCta: { label: 'Claim Website for $299 AUD (50% Off)', url: previewLink }
      })
    };
  }
  if (stepKey === 'step4' || stepKey === 'day9_warning') {
    return {
      subject: `Final 24 hours: 50% OFF ($299 AUD) for your ${biz} website preview`,
      html: buildAtelierEmailHtml({
        preheader: `Last reminder: 50% OFF ($299 AUD, save $300) expires tomorrow when your preview archives.`,
        badge: 'FINAL 24 HOURS • 50% OFF',
        heading: `Archiving your ${biz} preview tomorrow.`,
        bodyHtml: `
          <p>Hi ${biz},</p>
          <p>I promise this is my last note so I don't clutter your inbox! Just a gentle heads-up that your custom landscaping website preview and <strong>50% OFF offer ($299 AUD one-off instead of $599 AUD — save $300 AUD, $0/month forever)</strong> expire tomorrow before I clear studio archive space:</p>
          ${pBox}
          <p>Claiming anytime before tomorrow immediately unlocks your <strong>Customisation Portal</strong> so I can swap in your real project photos, logo, services &amp; connect your <code>.com.au</code> domain — giving local homeowners an easy way to find, trust, and call <strong>${biz}</strong> directly.</p>
          <p style="margin-top:14px;">Wishing you a strong season ahead,<br><strong>Wynn</strong><br><span style="font-size:13px;color:#6f665c;">Founder &amp; Designer, WynnPages Studio</span></p>
        `,
        primaryCta: { label: 'Claim for $299 AUD Before It Archives', url: previewLink }
      })
    };
  }
  return null;
}

function parseJsLiteralSafe(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const src = raw.trim().replace(/;\s*$/, '');
  try { return JSON.parse(src); } catch (_) {}

  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === '"') {
      out += ch;
      i++;
      while (i < n) {
        const c = src[i];
        out += c;
        i++;
        if (c === '\\' && i < n) {
          out += src[i];
          i++;
        } else if (c === '"') {
          break;
        }
      }
      continue;
    }
    if (ch === "'") {
      out += '"';
      i++;
      while (i < n) {
        const c = src[i];
        i++;
        if (c === '\\' && i < n) {
          const next = src[i];
          i++;
          if (next === "'") out += "'";
          else if (next === '"') out += '\\"';
          else out += '\\' + next;
        } else if (c === '"') {
          out += '\\"';
        } else if (c === "'") {
          break;
        } else {
          out += c;
        }
      }
      out += '"';
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }

  let jsonStr = '';
  i = 0;
  const m = out.length;
  while (i < m) {
    const ch = out[i];
    if (ch === '"') {
      jsonStr += ch;
      i++;
      while (i < m) {
        const c = out[i];
        jsonStr += c;
        i++;
        if (c === '\\' && i < m) {
          jsonStr += out[i];
          i++;
        } else if (c === '"') {
          break;
        }
      }
      continue;
    }
    const rest = out.slice(i);
    const keyMatch = rest.match(/^([,{]\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)(\s*:)/);
    if (keyMatch) {
      jsonStr += `${keyMatch[1]}"${keyMatch[2]}"${keyMatch[3]}`;
      i += keyMatch[0].length;
      continue;
    }
    jsonStr += ch;
    i++;
  }

  jsonStr = jsonStr.replace(/,(\s*[}\]])/g, '$1');
  try {
    return JSON.parse(jsonStr);
  } catch (_) {
    return null;
  }
}

function parseConfigAndMenuFromHtml(html) {
  let config = null;
  let menu = null;
  if (!html) return { config, menu };

  const cfgMatch = html.match(/window\.ATELIER_CONFIG\s*=\s*(\{[\s\S]*?\n\s*\};)/);
  if (cfgMatch) {
    config = parseJsLiteralSafe(cfgMatch[1]);
  }

  const menuMatch = html.match(/window\.SALON_MENU_DATA\s*=\s*(\[[\s\S]*?\n\s*\];)/);
  if (menuMatch) {
    menu = parseJsLiteralSafe(menuMatch[1]);
  }

  return { config, menu };
}

function updateHtmlWithConfigAndMenu(html, newConfig, newMenu) {
  let updated = html;

  if (newConfig) {
    if (newConfig.palette && ['01', '02', '03', '04', '05'].includes(String(newConfig.palette))) {
      updated = updated.replace(/(<html[^>]*data-palette=")[^"]*(")/i, `$1${newConfig.palette}$2`);
    }
    updated = updated.replace(/(window\.ATELIER_CONFIG\s*=\s*)\{[\s\S]*?\n\s*\};/, (m, p1) => {
      return p1 + JSON.stringify(newConfig, null, 2) + ';';
    });

    if (newConfig.salonName) {
      updated = updated.replace(/(<span id="nav-salon-name"[^>]*>)[^<]*(<\/span>)/g, `$1${newConfig.salonName}$2`);
      updated = updated.replace(/(<span id="copyright-salon"[^>]*>)[^<]*(<\/span>)/g, `$1${newConfig.salonName}$2`);
      updated = updated.replace(/(<title id="page-meta-title">)[^<]*(<\/title>)/g, `$1${newConfig.salonName} — Bespoke Sanctuary | Australia$2`);
    }
    if (newConfig.heroHeadlinePrefix !== undefined) {
      updated = updated.replace(/(<span id="hero-headline-prefix"[^>]*>)[^<]*(<\/span>)/g, `$1${newConfig.heroHeadlinePrefix}$2`);
    }
    if (newConfig.heroHeadlineItalic !== undefined) {
      updated = updated.replace(/(<span id="hero-headline-italic"[^>]*>)[^<]*(<\/span>)/g, `$1${newConfig.heroHeadlineItalic}$2`);
    }
    if (newConfig.heroBadge) {
      updated = updated.replace(/(<span id="hero-badge-text"[^>]*>)[^<]*(<\/span>)/g, `$1${newConfig.heroBadge}$2`);
    }
    if (newConfig.displayPhone) {
      updated = updated.replace(/(<a id="visit-phone-link"[^>]*>)[^<]*(<\/a>)/g, `$1${newConfig.displayPhone}$2`);
      updated = updated.replace(/(href="tel:)[^"]*(")/g, `$1${newConfig.displayPhone.replace(/[^\d+]/g, '')}$2`);
    }
    if (newConfig.address) {
      updated = updated.replace(/(<p id="visit-address"[^>]*>)[^<]*(<\/p>)/g, `$1${newConfig.address}$2`);
    }
    if (newConfig.heroStory) {
      updated = updated.replace(/(<p id="hero-story-text"[^>]*>)[^<]*(<\/p>)/g, `$1${newConfig.heroStory}$2`);
    }
    if (newConfig.logoUrl !== undefined) {
      const nextLogoSrc = newConfig.logoUrl || newConfig.fallbackLogoUrl || 'https://wynnpages.com.au/assets/atelier/nails/default-lux-logo.svg';
      updated = updated.replace(/(<img[^>]*id="nav-logo-img"[^>]*src=")[^"]*(")/i, `$1${nextLogoSrc}$2`);
      updated = updated.replace(/(<img[^>]*id="footer-monogram"[^>]*src=")[^"]*(")/i, `$1${nextLogoSrc}$2`);
    }
    if (newConfig.images) {
      if (newConfig.images.hero) {
        updated = updated.replace(/(<img[\s\S]*?id="hero-oil-img"[\s\S]*?src=")[^"]*(")/, `$1${newConfig.images.hero}$2`);
      }
      if (newConfig.images.biabFeature) {
        updated = updated.replace(/(<img[\s\S]*?id="feature-biab-img"[\s\S]*?src=")[^"]*(")/, `$1${newConfig.images.biabFeature}$2`);
      }
      if (newConfig.images.afterNail || newConfig.images.biabFeature) {
        updated = updated.replace(/(<img[\s\S]*?id="ba-after-img"[\s\S]*?src=")[^"]*(")/, `$1${newConfig.images.afterNail || newConfig.images.biabFeature}$2`);
      }
      if (newConfig.images.beforeNail) {
        updated = updated.replace(/(<img[\s\S]*?id="ba-before-img"[\s\S]*?src=")[^"]*(")/, `$1${newConfig.images.beforeNail}$2`);
      }
    }
  }

  if (newMenu) {
    updated = updated.replace(/(window\.SALON_MENU_DATA\s*=\s*)\[[\s\S]*?\n\s*\];/, (m, p1) => {
      return p1 + JSON.stringify(newMenu, null, 2) + ';';
    });
  }

  return updated;
}

async function executeGeminiAutoRevision({ currentHtml, revData = {}, menuImageBase64 = null, menuImagesBase64 = [], adminInstructions = '', geminiApiKey = '' }) {
  if (!currentHtml) return { ok: false, error: 'Missing demo HTML' };
  const { config, menu } = parseConfigAndMenuFromHtml(currentHtml);
  if (!config) return { ok: false, error: 'Could not parse ATELIER_CONFIG from demo HTML' };

  const changesSummaryList = [];

  // 1. Apply Core Info updates
  if (revData.logoUrl && revData.logoUrl.trim()) {
    changesSummaryList.push('Updated Brand Logo');
    config.logoUrl = revData.logoUrl.trim();
  }
  if (revData.bizName && revData.bizName.trim() && revData.bizName !== config.salonName) {
    changesSummaryList.push(`Business Name: "${config.salonName}" → "${revData.bizName}"`);
    config.salonName = revData.bizName.trim();
  }
  if (revData.phone && revData.phone.trim()) {
    changesSummaryList.push(`Phone: ${revData.phone}`);
    config.displayPhone = revData.phone.trim();
    config.smsPhone = revData.phone.trim();
  }
  if (revData.address && revData.address.trim()) {
    changesSummaryList.push(`Address: ${revData.address}`);
    config.address = revData.address.trim();
    config.mapsQuery = `${revData.address.trim()}, Australia`;
  }
  if (revData.bookingUrl && revData.bookingUrl.trim()) {
    changesSummaryList.push(`Booking: ${revData.bookingUrl}`);
    config.bookingUrl = revData.bookingUrl.trim();
  }
  if (revData.heroHeadline && revData.heroHeadline.trim()) {
    changesSummaryList.push(`Headline: ${revData.heroHeadline}`);
    const parts = revData.heroHeadline.trim().split(' ');
    if (parts.length > 2) {
      config.heroHeadlinePrefix = parts.slice(0, parts.length - 2).join(' ');
      config.heroHeadlineItalic = parts.slice(parts.length - 2).join(' ');
    } else {
      config.heroHeadlinePrefix = '';
      config.heroHeadlineItalic = revData.heroHeadline.trim();
    }
  }
  if (revData.heroStory && revData.heroStory.trim()) {
    changesSummaryList.push('Updated About story');
    config.heroStory = revData.heroStory.trim();
  }
  if (revData.hours && revData.hours.trim()) {
    changesSummaryList.push('Updated Opening Hours');
    const rawHoursLines = revData.hours.split(/[\n|;]/).map(s => s.trim()).filter(Boolean);
    if (rawHoursLines.length) {
      config.hours = rawHoursLines.map(line => {
        const parts = line.split(/:\s*/);
        if (parts.length >= 2) {
          return { days: parts[0].trim(), time: parts.slice(1).join(':').trim() };
        }
        return { days: line, time: '' };
      });
    }
  }

  // 1b. Apply Custom Salon Photos (up to 6 photos uploaded in revision portal)
  if (Array.isArray(revData.salonPhotos) && revData.salonPhotos.length > 0) {
    const validUrls = revData.salonPhotos.map(p => (typeof p === 'string' ? p : (p && p.url) || '')).filter(Boolean);
    if (validUrls.length > 0) {
      config.images = config.images || {};
      if (validUrls[0]) config.images.hero = validUrls[0];
      if (validUrls[1]) config.images.biabFeature = validUrls[1];
      if (validUrls[2]) config.images.pedicureFeature = validUrls[2];
      const existingLookbook = Array.isArray(config.images.lookbook) ? config.images.lookbook : [];
      if (validUrls.length > 0 && existingLookbook.length > 0) {
        config.images.lookbook = existingLookbook.map((item, idx) => {
          const replacementUrl = validUrls[idx % validUrls.length];
          return replacementUrl ? { ...item, src: replacementUrl } : item;
        });
      }
      changesSummaryList.push(`Applied ${validUrls.length} uploaded salon photo(s)`);
    }
  }

  // 2. Apply Menu & Free-Form Notes / Admin Instructions via Gemini Multimodal Vision
  let updatedMenu = menu;
  const allMenuB64 = Array.isArray(menuImagesBase64) && menuImagesBase64.length > 0
    ? menuImagesBase64.filter(Boolean)
    : (menuImageBase64 ? [menuImageBase64] : []);
  const combinedMenuText = String(revData.menuText || revData.menuNotes || '').trim();
  const combinedFinalNotes = String(revData.notes || revData.finalNotes || '').trim();
  const cleanAdminInst = String(adminInstructions || '').trim();
  const hasAiWork = Boolean(combinedMenuText || combinedFinalNotes || cleanAdminInst || allMenuB64.length > 0);

  let lastGeminiErrMsg = '';
  let geminiSuccess = false;
  if (hasAiWork && geminiApiKey) {
    try {
      const parts = [
        {
          text: `You are the Lead Digital Atelier Engineer for WynnPages Australia (wynnpages.com.au).
We are finalizing a client's website revision round.
Your task is to analyze:
1) Any uploaded menu image(s) / PDF(s) (${allMenuB64.length} page(s) attached)
2) The client's menu revision notes & final launch notes
3) Any extra instructions from the Studio Admin

Return ONLY a valid JSON object with this exact structure (no markdown fences):
{
  "updatedMenu": [
    {
      "id": "biab",
      "category": "Category Title",
      "note": "Short category description",
      "items": [
        {
          "name": "Service Name",
          "duration": "60 mins",
          "price": "$85",
          "desc": "Short description of service craftsmanship",
          "badge": "Optional badge like Most Loved or Signature"
        }
      ]
    }
  ],
  "configPatches": {
    "salonName": "optional string if requested",
    "displayPhone": "optional string if requested",
    "address": "optional string if requested",
    "bookingUrl": "optional string if requested",
    "heroBadge": "optional string if requested",
    "heroHeadlinePrefix": "optional string if requested",
    "heroHeadlineItalic": "optional string if requested",
    "heroStory": "optional string if requested",
    "palette": "optional '01'|'02'|'03'|'04'|'05' if colour theme change requested",
    "instagramUrl": "optional string if requested",
    "facebookUrl": "optional string if requested",
    "hours": [{"days": "Mon - Fri", "time": "9:30am - 6:00pm"}]
  },
  "summary": "1-sentence summary of what was updated"
}

CRITICAL RULES:
- All prices MUST be in AUD (e.g. "$95", "$110", "$65").
- If multiple menu images are attached, read and merge ALL categories and services across all pages into "updatedMenu".
- If no menu changes were requested and no menu images are attached, keep the existing menu in "updatedMenu".
- Only include keys in "configPatches" that were explicitly requested in the client's final notes or Admin instructions.`
        }
      ];

      for (const b64Item of allMenuB64) {
        const isPdf = String(b64Item).includes('application/pdf');
        const mimeMatch = String(b64Item).match(/^data:([^;]+);base64,/);
        const mimeType = isPdf ? 'application/pdf' : ((mimeMatch && mimeMatch[1]) || 'image/jpeg');
        const cleanBase64 = String(b64Item).replace(/^data:[^;]+;base64,/, '');
        if (cleanBase64) {
          parts.push({
            inline_data: {
              mime_type: mimeType,
              data: cleanBase64
            }
          });
        }
      }

      parts.push({
        text: `CURRENT DEMO CONFIG:
${JSON.stringify({
  salonName: config.salonName,
  displayPhone: config.displayPhone,
  address: config.address,
  bookingUrl: config.bookingUrl,
  palette: config.palette,
  heroBadge: config.heroBadge,
  heroHeadlinePrefix: config.heroHeadlinePrefix,
  heroHeadlineItalic: config.heroHeadlineItalic,
  heroStory: config.heroStory,
  hours: config.hours,
  instagramUrl: config.instagramUrl,
  facebookUrl: config.facebookUrl
}, null, 2)}

CURRENT DEMO MENU DATA:
${JSON.stringify(menu, null, 2)}

CLIENT'S MENU REVISION REQUEST:
${combinedMenuText || (allMenuB64.length ? `Extract all services and prices from the ${allMenuB64.length} attached menu page(s).` : '(None)')}

CLIENT'S FINAL NOTES / SPECIAL INSTRUCTIONS:
${combinedFinalNotes || '(None)'}

STUDIO ADMIN EXTRA INSTRUCTIONS (HIGHEST PRIORITY):
${cleanAdminInst || '(None)'}`
      });

      const modelsToTry = ['gemini-2.5-flash', 'gemini-2.0-flash'];
      for (const modelName of modelsToTry) {
        const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(geminiApiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              response_mime_type: 'application/json',
              temperature: 0.1
            }
          })
        });

        if (geminiRes.ok) {
          const gData = await geminiRes.json();
          const rawText = (gData?.candidates?.[0]?.content?.parts?.[0]?.text || '')
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          if (rawText) {
            try {
              const parsed = JSON.parse(rawText);
              if (Array.isArray(parsed) && parsed.length) {
                updatedMenu = parsed;
                changesSummaryList.push(`Gemini AI (${modelName}) updated ${parsed.length} menu categories`);
                geminiSuccess = true;
                break;
              } else if (parsed && typeof parsed === 'object') {
                if (Array.isArray(parsed.updatedMenu) && parsed.updatedMenu.length) {
                  updatedMenu = parsed.updatedMenu;
                }
                if (parsed.configPatches && typeof parsed.configPatches === 'object') {
                  const cp = parsed.configPatches;
                  if (cp.salonName) config.salonName = String(cp.salonName).trim();
                  if (cp.displayPhone) {
                    config.displayPhone = String(cp.displayPhone).trim();
                    config.smsPhone = String(cp.displayPhone).trim();
                  }
                  if (cp.address) {
                    config.address = String(cp.address).trim();
                    config.mapsQuery = `${config.address}, Australia`;
                  }
                  if (cp.bookingUrl) config.bookingUrl = String(cp.bookingUrl).trim();
                  if (cp.heroBadge) config.heroBadge = String(cp.heroBadge).trim();
                  if (cp.heroHeadlinePrefix !== undefined) config.heroHeadlinePrefix = String(cp.heroHeadlinePrefix).trim();
                  if (cp.heroHeadlineItalic !== undefined) config.heroHeadlineItalic = String(cp.heroHeadlineItalic).trim();
                  if (cp.heroStory) config.heroStory = String(cp.heroStory).trim();
                  if (cp.palette && ['01', '02', '03', '04', '05'].includes(String(cp.palette))) {
                    config.palette = String(cp.palette);
                  }
                  if (cp.instagramUrl) config.instagramUrl = String(cp.instagramUrl).trim();
                  if (cp.facebookUrl) config.facebookUrl = String(cp.facebookUrl).trim();
                  if (cp.logoUrl) config.logoUrl = String(cp.logoUrl).trim();
                  if (Array.isArray(cp.hours) && cp.hours.length) {
                    config.hours = cp.hours;
                  }
                }
                changesSummaryList.push(parsed.summary || `Gemini AI (${modelName}) updated ${Array.isArray(updatedMenu) ? updatedMenu.length : 0} menu categories${allMenuB64.length ? ` (${allMenuB64.length} menu page(s) OCR'd)` : ''}`);
                geminiSuccess = true;
                break;
              }
            } catch (_) {}
          }
        } else {
          const errJson = await geminiRes.json().catch(() => null);
          lastGeminiErrMsg = (errJson && errJson.error && errJson.error.message) || `HTTP ${geminiRes.status}`;
        }
      }
    } catch (gErr) {
      lastGeminiErrMsg = (gErr && gErr.message) || 'Gemini request failed';
    }
  }

  if (hasAiWork && !geminiSuccess) {
    // Shared deterministic parser: handles palette, phone, salon name, address, booking URL & menu prices without LLM credits
    const allDirectives = [combinedMenuText, combinedFinalNotes, cleanAdminInst].filter(Boolean).join('\n');
    const palNumMatch = allDirectives.match(/(?:palette|bảng\s*màu|màu(?:\s*số)?|theme)\s*[:=#-]?\s*(0?[1-5])\b/i);
    if (palNumMatch) {
      const pNum = palNumMatch[1].padStart(2, '0');
      config.palette = pNum;
      changesSummaryList.push(`Đổi sang Bảng màu ${pNum}`);
    } else if (/rose\s*silk|hồng\s*phấn/i.test(allDirectives)) {
      config.palette = '02';
      changesSummaryList.push('Đổi sang Bảng màu 02 (Rose Silk)');
    } else if (/botanical\s*sage|xanh\s*lá/i.test(allDirectives)) {
      config.palette = '03';
      changesSummaryList.push('Đổi sang Bảng màu 03 (Botanical Sage)');
    } else if (/espresso|nâu\s*trầm/i.test(allDirectives)) {
      config.palette = '04';
      changesSummaryList.push('Đổi sang Bảng màu 04 (Espresso Cashmere)');
    } else if (/coastal|xanh\s*biển|ngọc\s*trai/i.test(allDirectives)) {
      config.palette = '05';
      changesSummaryList.push('Đổi sang Bảng màu 05 (Coastal Pearl)');
    }

    const phoneDirMatch = allDirectives.match(/(?:phone|sđt|số\s*điện\s*thoại|tel|mobile)\s*[:=-]?\s*([+\d][\d\s]{7,15})/i);
    if (phoneDirMatch) {
      const cleanPh = phoneDirMatch[1].trim();
      config.displayPhone = cleanPh;
      config.smsPhone = cleanPh;
      changesSummaryList.push(`Cập nhật SĐT: ${cleanPh}`);
    }

    const bizDirMatch = allDirectives.match(/(?:tên\s*tiệm|salon\s*name|business\s*name|đổi\s*tên(?:\s*thành)?)\s*[:=-]\s*([^\n;]+)/i);
    if (bizDirMatch) {
      const cleanBiz = bizDirMatch[1].trim().replace(/^["']|["']$/g, '');
      if (cleanBiz) {
        config.salonName = cleanBiz;
        changesSummaryList.push(`Đổi tên tiệm: ${cleanBiz}`);
      }
    }

    const addrDirMatch = allDirectives.match(/(?:địa\s*chỉ|address)\s*[:=-]\s*([^\n;]+)/i);
    if (addrDirMatch) {
      const cleanAddr = addrDirMatch[1].trim();
      if (cleanAddr) {
        config.address = cleanAddr;
        config.mapsQuery = `${cleanAddr}, Australia`;
        changesSummaryList.push(`Cập nhật địa chỉ: ${cleanAddr}`);
      }
    }

    const bookDirMatch = allDirectives.match(/(?:booking|link\s*đặt\s*lịch)\s*[:=-]?\s*(https?:\/\/\S+)/i);
    if (bookDirMatch) {
      config.bookingUrl = bookDirMatch[1].trim();
      changesSummaryList.push('Cập nhật link đặt lịch');
    }

    if (Array.isArray(updatedMenu) && updatedMenu.length > 0) {
      const segments = allDirectives.split(/[\n;]+/).map((s) => s.trim()).filter(Boolean);
      let priceUpdatedCount = 0;
      for (const seg of segments) {
        const mPrice = seg.match(/^([^$:\n]{3,60}?)\s*[:=-]?\s*\$(\d{2,4}(?:\.\d{1,2})?)/);
        if (!mPrice) continue;
        const targetName = mPrice[1].toLowerCase().trim();
        const newPriceStr = `${mPrice[2]}`;
        for (const cat of updatedMenu) {
          if (!Array.isArray(cat.items)) continue;
          for (const item of cat.items) {
            const iName = String(item.name || '').toLowerCase();
            if (iName.includes(targetName) || targetName.includes(iName)) {
              item.price = newPriceStr;
              priceUpdatedCount++;
            }
          }
        }
      }
      if (priceUpdatedCount > 0) {
        changesSummaryList.push(`Cập nhật giá ${priceUpdatedCount} dịch vụ trong Menu`);
      }
    }

    if (changesSummaryList.length === 0) {
      const errLow = String(lastGeminiErrMsg || '').toLowerCase();
      if (!geminiApiKey) {
        return {
          ok: false,
          error: 'Chưa cấu hình Gemini API Key trong ⚙️ Cấu hình API. Bạn có thể dán Key mới, dùng cú pháp nhanh ("Bảng màu 02; SĐT: 0412 345 678; BIAB $90"), hoặc bấm "⚡ Copy Lệnh Antigravity (Miễn Phí)"!'
        };
      }
      if (errLow.includes('prepayment credits are depleted') || errLow.includes('quota') || errLow.includes('billing')) {
        return {
          ok: false,
          error: 'Tài khoản Gemini API hiện đang hết tín dụng trả trước (Prepayment credits depleted tại aistudio.google.com). Hãy nạp/đổi Gemini API Key mới trong ⚙️ Cấu hình API, dùng cú pháp nhanh ("Bảng màu 02; SĐT: 0412 345 678; BIAB $90"), hoặc bấm "⚡ Copy Lệnh Antigravity (Miễn Phí)" để AI sửa trực tiếp!'
        };
      }
      if (errLow.includes('blocked')) {
        return {
          ok: false,
          error: 'API Key hiện tại chưa bật quyền Gemini API. Hãy dán Gemini API Key mới từ aistudio.google.com/apikey vào ⚙️ Cấu hình API, hoặc dùng cú pháp nhanh ("Bảng màu 02; SĐT: ...")!'
        };
      }
      return {
        ok: false,
        error: lastGeminiErrMsg
          ? `Không chạy được Gemini AI (${lastGeminiErrMsg}). Hãy dùng cú pháp nhanh ("Bảng màu 02; SĐT: ...") hoặc bấm "⚡ Copy Lệnh Antigravity"!`
          : 'Chưa nhận diện được thay đổi nào từ chỉ đạo. Hãy ghi rõ theo dạng "Bảng màu 02; SĐT: 0412 345 678; BIAB $90".'
      };
    }
  }

  if (changesSummaryList.length === 0) {
    return {
      ok: false,
      error: 'Chưa có yêu cầu chỉnh sửa cụ thể nào được áp dụng. Vui lòng nhập thay đổi vào ô Chỉ đạo của Admin.'
    };
  }

  const updatedHtml = updateHtmlWithConfigAndMenu(currentHtml, config, updatedMenu);
  return {
    ok: true,
    updatedHtml,
    config,
    changesSummary: changesSummaryList.join(' • ')
  };
}

function buildAiPromptForClient(c) {
  const slug = c.demoSlug || slugifyName(c.businessName || c.name || c.id);
  const promptLines = [
    `=== WYNNPAGES ATELIER — ANTIGRAVITY PROJECT BRIEF ===`,
    `Project Slug: ${slug}`,
    `Local Workspace Folder: clients/${slug}/`,
    `Live Demo Subdomain: https://${slug}.wynnpages.com.au`,
    `Client / Account Name: ${c.name || 'N/A'}`,
    `Business Name (Trading Name): ${c.businessName || c.name || 'N/A'}`,
    `Client Email: ${c.email || 'N/A'}`,
    `Client Mobile (SMS): ${c.phone || 'N/A'}`,
    `Display Phone (For Website): ${c.displayPhone || c.phone || 'N/A'}`,
    `Business Address / Service Area: ${c.businessAddress || 'N/A'}`,
    `Social Media & Booking Links: ${c.socialLinks || 'N/A'}`,
    `Brief Type: ${c.briefType || 'organic'} | Stage: ${c.stage || 'brief_completed'}`,
    `Industry / Niche: ${c.industry || 'Nail Salon / Beauty Atelier'}`,
    `Client Color Notes: ${c.brandColors || 'Select best match from Haute Couture Palettes 01–05'}`,
    `Reference Websites / Vibe Links: ${c.vibeLinks || 'N/A'}`,
    `Domain Info: Existing=${c.existingDomain || 'N/A'} | Desired=${c.desiredDomains || 'N/A'} | Official=${c.liveUrl || 'N/A'}`,
    `Uploaded Logo: ${c.logoFileName || 'None (Use Tier A Embossed Gold Wax Monogram Seal)'}`,
    `Uploaded Menu / Price List: ${c.menuFileName || 'None (Use curated Australian AUD sample menu)'}`,
    `Uploaded Photos: ${c.photosFileName || c.hasPhotos || 'None (Use Atelier Fine-Art Oil + Gold-Leaf Vault)'}`
  ];

  if (c.googleRating || c.googleReviewCount || c.googleLeadType) {
    promptLines.push(
      `Google Maps Intelligence: Rating ⭐ ${c.googleRating || 'N/A'} (${c.googleReviewCount || 0} reviews) | Lead Status: ${c.googleLeadType || 'N/A'}`
    );
  }

  if (c.openingHours) {
    promptLines.push(
      `=====================================================`,
      `VERIFIED LOCAL OPENING HOURS (GOOGLE MAPS):`,
      c.openingHours
    );
  }

  if (c.customerReviews) {
    promptLines.push(
      `=====================================================`,
      `TOP 3 REAL 5-STAR CUSTOMER REVIEWS (GOOGLE MAPS):`,
      c.customerReviews
    );
  }

  if (c.placesPhotos && Array.isArray(c.placesPhotos) && c.placesPhotos.length > 0) {
    const photoUrls = c.placesPhotos.slice(0, 6).map((ph, idx) => `Photo ${idx + 1}: /api/places-photo?ref=${encodeURIComponent(ph)}&maxWidth=800`).join('\n');
    promptLines.push(
      `=====================================================`,
      `GOOGLE MAPS REAL CLIENT PHOTOS (${c.placesPhotos.length} captured):`,
      photoUrls,
      ``,
      `MANDATORY ARTWORK DIRECTIVE — CÁCH 2: AI FINE-ART TRANSLATION (Biến ảnh thật thành Tranh Sơn Dầu):`,
      `1. KHÔNG dán ảnh chụp điện thoại thô của tiệm vào website làm mất tính Haute Couture.`,
      `2. Lấy bố cục, kiểu móng (BIAB, French, Almond), dáng tay, góc tiệm thực tế từ các ảnh trên làm mẫu chuẩn (composition reference).`,
      `3. Dùng subagent image-generator dịch sang Tranh Sơn Dầu Pháp (French Fine-Art Oil Painting) kèm dát vàng 24k (gold leaf foil accents), nét cọ sơn dầu nổi (impasto), ánh sáng tự nhiên trên nền vải thô lanh (linen canvas).`,
      `4. Bộ màu tuân thủ 100% Haute Couture Palette ${c.demoPalette || '01'} (${c.brandColors || 'Terracotta Gold'}). Xuất các ảnh vào clients/${slug}/assets/ để gắn vào index.html.`
    );
  }

  if (c.instagramUrl || c.facebookUrl) {
    promptLines.push(
      `Social Media Detected: Instagram: ${c.instagramUrl || 'N/A'} | Facebook: ${c.facebookUrl || 'N/A'}`
    );
  }

  if (c.parkingInfo) {
    promptLines.push(
      `Parking & Boutique Access: ${c.parkingInfo}`
    );
  }

  promptLines.push(
    `=====================================================`,
    `ANTIGRAVITY EXECUTION WORKFLOW:`,
    `1. Pull or initialize the local client workspace: \`node scripts/atelier-sync.mjs pull ${slug}\` (this also downloads any uploaded menu/logo into \`clients/${slug}/_client_uploads/\`).`,
    `2. Read \`clients/GEMINI.md\` and \`clients/${slug}/ATELIER_MANIFEST.md\`. Strictly enforce the WynnPages Bespoke Oil-Painting & Gold-Leaf aesthetic, 5 fixed Haute Couture Palettes (01 Terracotta & Gold, 02 Rose Silk, 03 Botanical Sage, 04 Espresso Cashmere, 05 Coastal Pearl), editorial Cormorant Garamond italic heading accents, and ZERO emojis.`,
    `3. Customize \`clients/${slug}/index.html\` (\`window.ATELIER_CONFIG\` & \`window.SALON_MENU_DATA\`). ${c.openingHours ? 'Use the REAL trading hours in the Visit & Hours section. ' : ''}${c.customerReviews ? 'Weave the REAL 5-star customer reviews into the Testimonials / Word of Mouth section! ' : ''}Transcribe real menu prices from \`_client_uploads/\` if present.`,
    `4. Push live immediately when done: \`node scripts/atelier-sync.mjs push ${slug}\` and verify \`https://${slug}.wynnpages.com.au\`.`
  );

  return promptLines.join('\n');
}

function slugifyName(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function formatCustomerRecord(cust) {
  if (!cust || cust.deleted) return null;
  if (!cust.metadata && typeof cust.demoSlug === 'string' && typeof cust.paymentStatus === 'string') {
    return cust;
  }
  const m = cust.metadata || {};
  const rawStage = m.stage || (m.brief_status === 'completed' ? 'brief_completed' : 'outbound_pending');
  const flowType = m.flow_type || (rawStage.startsWith('outbound_') ? 'outbound' : 'inbound');
  const hasExplicitPaymentEvidence =
    m.payment_status === 'paid' ||
    rawStage === 'outbound_paid' ||
    rawStage === 'launched' ||
    (flowType === 'inbound' &&
      rawStage !== 'checkout_started' &&
      rawStage !== 'unpaid' &&
      m.payment_status !== 'unpaid' &&
      (Boolean(m.checkout_session_id) || m.welcome_sent === 'true' || m.brief_status === 'completed'));
  const paymentStatus = m.payment_status === 'paid'
    ? 'paid'
    : (m.payment_status === 'unpaid' ? 'unpaid' : (hasExplicitPaymentEvidence ? 'paid' : 'unpaid'));
  const displayName = m.business_name || cust.name || m.customer_name || '';
  const demoSlug = m.demo_slug || (flowType === 'outbound' ? (slugifyName(displayName) || cust.id.toLowerCase()) : '');
  const brandedDemoUrl = demoSlug ? `https://${demoSlug}.wynnpages.com.au` : '';
  const record = {
    id: cust.id,
    name: cust.name || m.customer_name || m.business_name || '',
    businessName: m.business_name || '',
    demoSlug,
    brandedDemoUrl,
    email: cust.email || m.customer_email || '',
    phone: cust.phone || m.customer_phone || m.display_phone || '',
    displayPhone: m.display_phone || cust.phone || m.customer_phone || '',
    businessAddress: m.business_address || '',
    socialLinks: m.social_links || '',
    flowType,
    paymentStatus,
    stage: rawStage,
    briefStatus: m.brief_status || 'pending',
    briefType: m.brief_type || 'organic',
    industry: m.industry || '',
    brandColors: m.brand_colors || '',
    vibeLinks: m.vibe_links || '',
    hasDomain: m.has_domain || '',
    existingDomain: m.existing_domain || '',
    desiredDomains: m.desired_domains || '',
    domainAccessNotes: m.domain_access_notes || '',
    dnsMode: m.dns_mode || '',
    cfNameservers: m.cf_nameservers || '',
    cfZoneStatus: m.cf_zone_status || '',
    logoFileId: m.logo_file_id || '',
    logoFileName: m.logo_file_name || '',
    logoDriveUrl: m.logo_drive_url || '',
    menuFileId: m.menu_file_id || '',
    menuFileName: m.menu_file_name || '',
    menuDriveUrl: m.menu_drive_url || '',
    hasPhotos: m.has_photos || '',
    photosFileId: m.photos_file_id || '',
    photosFileName: m.photos_file_name || '',
    photosDriveUrl: m.photos_drive_url || '',
    driveFolderUrl: m.drive_folder_url || '',
    demoUrl: m.demo_url || (flowType === 'outbound' ? brandedDemoUrl : ''),
    paidAtAu: m.paid_at_au || '',
    paidAtIso: m.paid_at_iso || '',
    paymentNotified: m.payment_notified === 'true',
    demoSourceType: m.demo_source_type || 'url',
    demoPalette: m.demo_palette || '01',
    demoFilesCount: Number(m.demo_files_count || 0),
    demoUploadedAt: m.demo_uploaded_at || '',
    liveUrl: m.live_url || '',
    googlePlaceId: m.google_place_id || '',
    googleMapsUri: m.google_maps_uri || '',
    suburb: m.suburb || '',
    googleRating: m.google_rating || '',
    googleReviewCount: m.google_review_count || '',
    googleLeadType: m.google_lead_type || '',
    googleWebsiteUri: m.google_website_uri || '',
    openingHours: m.opening_hours || '',
    customerReviews: m.customer_reviews || '',
    domainDelegated: m.domain_delegated === 'true',
    domainDelegatedAt: m.domain_delegated_at || '',
    domainProvider: m.domain_provider || '',
    checkoutSessionId: m.checkout_session_id || '',
    welcomeSent: m.welcome_sent || 'false',
    lastSmsLog: m.last_sms_log || '',
    lastEmailLog: m.last_email_log || '',
    smsReplyStatus: m.sms_reply_status || '',
    smsOptOut: m.sms_opt_out === 'true',
    smsLastReply: m.sms_last_reply || '',
    smsLastReplyAt: m.sms_last_reply_at || '',
    smsUnread: m.sms_unread === 'true',
    smsDemoLinkSent: m.sms_demo_link_sent === 'true',
    smsAbVariant: m.sms_ab_variant || '',
    scheduledPitchAfter: m.scheduled_pitch_after || '',
    demoSentAt: m.demo_sent_at || '',
    reminderCount: Number(m.reminder_count || 0),
    dealStatus: m.deal_status || 'standard',
    dealActivatedAt: m.deal_activated_at || '',
    dealExpiresAt: m.deal_expires_at || '',
    nurtureStep: m.nurture_step || '',
    nurtureAutoEnabled: m.nurture_auto_enabled !== 'false',
    instagramUrl: m.instagram_url || '',
    facebookUrl: m.facebook_url || '',
    placesPhotos: (() => {
      try {
        if (!m.places_photos) return [];
        const parsed = typeof m.places_photos === 'string' ? JSON.parse(m.places_photos) : m.places_photos;
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) {
        const matches = String(m.places_photos || '').match(/places\/[^",\s\]]+/g);
        return matches || [];
      }
    })(),
    parkingInfo: m.parking_info || '',
    editorialSummary: m.editorial_summary || '',
    launchedAt: m.launched_at || '',
    fbPitchedAt: m.fb_pitched_at || '',
    channelMode: m.channel_mode || (m.fb_pitched_at && !m.demo_sent_at ? 'facebook' : 'sms'),
    turboTestMode: m.turbo_test_mode === 'true',
    sequenceStartedAt: m.sequence_started_at || m.demo_sent_at || m.fb_pitched_at || '',
    step1SentAt: m.step1_sent_at || m.demo_sent_at || m.fb_pitched_at || '',
    step2SentAt: m.step2_sent_at || '',
    step3SentAt: m.step3_sent_at || (m.deal_status === 'flash_deal' ? (m.deal_activated_at || '') : ''),
    step4SentAt: m.step4_sent_at || '',
    step5LockedAt: m.step5_locked_at || (m.deal_status === 'expired' ? (m.deal_expires_at || 'true') : ''),
    fbDueStep: m.fb_due_step || '',
    fbAlertedSteps: m.fb_alerted_steps || '',
    demoViewCount: Number(m.demo_view_count || 0),
    demoFirstViewedAt: m.demo_first_viewed_at || '',
    demoLastViewedAt: m.demo_last_viewed_at || '',
    demoViewerDevice: m.demo_viewer_device || '',
    revisionStatus: m.revision_status || 'none',
    revisionSubmittedAt: m.revision_submitted_at || '',
    revisionAppliedAt: m.revision_applied_at || '',
    revisionSummary: m.revision_summary || '',
    revisionMenuFileName: m.revision_menu_file_name || '',
    revisionMenuFileUrl: m.revision_menu_file_url || '',
    revisionPhotosFileName: m.revision_photos_file_name || '',
    submittedAt: m.submitted_at || new Date((cust.created && cust.created < 1e11 ? cust.created * 1000 : (cust.created || Date.now()))).toISOString(),
    created: cust.created ? (cust.created < 1e11 ? cust.created * 1000 : cust.created) : Date.now(),
    metadata: m
  };
  record.aiPrompt = buildAiPromptForClient(record);
  return record;
}

async function findCustomerBySlugOrId(slugOrId, stripeSecretKey) {
  if (!slugOrId || !stripeSecretKey) return null;
  const cleanSlug = slugifyName(slugOrId);
  if (slugOrId.startsWith('cus_')) {
    const res = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(slugOrId)}`, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
    });
    if (res.ok) {
      const rawCust = await res.json().catch(() => null);
      if (!rawCust || rawCust.deleted) return null;
      return formatCustomerRecord(rawCust);
    }
    return null;
  }
  const listRes = await fetch('https://api.stripe.com/v1/customers?limit=100', {
    method: 'GET',
    headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
  });
  if (!listRes.ok) return null;
  const data = await listRes.json().catch(() => ({}));
  const list = (data.data || []).filter(c => c && !c.deleted).map(formatCustomerRecord).filter(Boolean);
  return list.find(c =>
    c.demoSlug === cleanSlug ||
    slugifyName(c.businessName) === cleanSlug ||
    slugifyName(c.name) === cleanSlug ||
    c.id.toLowerCase() === slugOrId.toLowerCase()
  ) || (cleanSlug.length >= 6 ? list.find(c => {
    const cs = c.demoSlug || slugifyName(c.businessName);
    return cs && (cs.startsWith(cleanSlug) || cleanSlug.startsWith(cs));
  }) : null) || null;
}

function extractCleanHost(rawUrlOrDomain) {
  if (!rawUrlOrDomain || typeof rawUrlOrDomain !== 'string') return '';
  return rawUrlOrDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/\?.*$/, '')
    .replace(/#.*$/, '')
    .replace(/^www\./i, '')
    .replace(/:\d+$/, '')
    .trim();
}

async function findCustomerByLiveDomain(hostname, stripeSecretKey) {
  if (!hostname || !stripeSecretKey) return null;
  const targetRoot = extractCleanHost(hostname);
  if (!targetRoot || targetRoot.endsWith('wynnpages.com.au')) return null;
  const listRes = await fetch('https://api.stripe.com/v1/customers?limit=100', {
    method: 'GET',
    headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
  });
  if (!listRes.ok) return null;
  const data = await listRes.json().catch(() => ({}));
  const list = (data.data || []).map(formatCustomerRecord);
  return list.find(c => {
    const liveHost = extractCleanHost(c.liveUrl);
    const existHost = extractCleanHost(c.existingDomain);
    const desiredHost = extractCleanHost(c.desiredDomains);
    return liveHost === targetRoot || existHost === targetRoot || desiredHost === targetRoot;
  }) || null;
}

function buildCleanLiveHtml(client, origin = '') {
  const bizName = (client && (client.businessName || client.name)) || 'Official Website';
  const safeBiz = bizName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let rawDemo = (client && client.demoUrl) || 'https://wynnpages.com.au';
  if (rawDemo && !rawDemo.startsWith('http')) rawDemo = 'https://' + rawDemo;
  const ogImg = origin ? `${origin}/og-share.jpg` : '/og-share.jpg';
  const canon = origin ? `${origin}/` : '/';
  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeBiz}</title>
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${canon}">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="icon" type="image/png" sizes="192x192" href="/favicon.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${safeBiz}">
  <meta property="og:url" content="${canon}">
  <meta property="og:image" content="${ogImg}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${safeBiz}">
  <meta name="twitter:image" content="${ogImg}">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #f6f1e8; }
    iframe { width: 100%; height: 100%; border: 0; display: block; background: #f6f1e8; -webkit-overflow-scrolling: touch; }
  </style>
</head>
<body>
  <iframe src="${rawDemo.replace(/"/g, '&quot;')}" title="${safeBiz}" allow="fullscreen"></iframe>
</body>
</html>`;
}

async function serveLiveClientSite(liveClient, request, url) {
  let rawDemo = (liveClient && liveClient.demoUrl) || 'https://wynnpages.com.au';
  if (!rawDemo.startsWith('http')) rawDemo = 'https://' + rawDemo;

  try {
    const targetUrl = new URL(url.pathname + url.search, rawDemo);
    const proxyHeaders = new Headers(request.headers);
    proxyHeaders.set('Host', new URL(rawDemo).host);
    proxyHeaders.delete('cf-connecting-ip');
    proxyHeaders.delete('x-real-ip');

    const res = await fetch(targetUrl.toString(), {
      method: request.method,
      headers: proxyHeaders,
      body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
      redirect: 'follow'
    });

    if (res.status < 500) {
      const responseHeaders = new Headers(res.headers);
      responseHeaders.delete('x-frame-options');
      responseHeaders.delete('content-security-policy');
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers: responseHeaders
      });
    }
  } catch (err) {
    // Graceful fallback to full-screen clean container
  }

  return new Response(buildCleanLiveHtml(liveClient), {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}

function getMimeType(filePath) {
  const ext = (filePath || '').split('.').pop().toLowerCase();
  const types = {
    'html': 'text/html; charset=utf-8',
    'htm': 'text/html; charset=utf-8',
    'css': 'text/css; charset=utf-8',
    'js': 'application/javascript; charset=utf-8',
    'mjs': 'application/javascript; charset=utf-8',
    'json': 'application/json; charset=utf-8',
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'webp': 'image/webp',
    'gif': 'image/gif',
    'svg': 'image/svg+xml',
    'ico': 'image/x-icon',
    'woff': 'font/woff',
    'woff2': 'font/woff2',
    'ttf': 'font/ttf',
    'otf': 'font/otf',
    'mp4': 'video/mp4',
    'webm': 'video/webm',
    'pdf': 'application/pdf'
  };
  return types[ext] || 'application/octet-stream';
}

function base64ToUint8Array(base64) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

// Lightweight contact & social scraper from a business's public website
async function extractSocialAndContactFromWebsite(websiteUrl) {
  if (!websiteUrl || !websiteUrl.startsWith('http')) return {};
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2600);
    const res = await fetch(websiteUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });
    clearTimeout(timeoutId);
    if (!res.ok) return {};
    const text = (await res.text()).slice(0, 180000);

    let instagram = '';
    let facebook = '';
    let email = '';
    let booking = '';

    const igMatch = text.match(/https?:\/\/(?:www\.)?instagram\.com\/([a-zA-Z0-9_.]{2,30})/i);
    if (igMatch && !['p', 'explore', 'reel', 'direct', 'stories'].includes(igMatch[1].toLowerCase())) {
      instagram = `https://instagram.com/${igMatch[1]}`;
    }

    const fbMatch = text.match(/https?:\/\/(?:www\.)?facebook\.com\/(?:p\/)?([a-zA-Z0-9_.-]{3,70})/i);
    if (fbMatch && !['sharer', 'share', 'policies', 'dialog', 'privacy', 'tr', 'plugins', 'flx', 'l.php', 'login', 'help', 'groups', 'events', 'watch', 'marketplace', 'gaming', 'public'].includes(fbMatch[1].toLowerCase())) {
      const fullFb = fbMatch[0].replace(/\/+(?:about|photos|reviews|videos|posts).*$/i, '');
      facebook = fullFb.startsWith('http') ? fullFb : `https://${fullFb}`;
    }

    const mailtoMatch = text.match(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
    if (mailtoMatch) {
      const em = mailtoMatch[1].toLowerCase();
      if (!/(sentry|wixpress|example|domain|schema|cloudflare|wix\.com)/.test(em)) {
        email = em;
      }
    }
    if (!email) {
      const emailMatch = text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/i);
      if (emailMatch) {
        const em = emailMatch[1].toLowerCase();
        if (!/(sentry|wixpress|example|domain|schema|cloudflare|wix\.com|jpg|png|webp)/.test(em)) {
          email = em;
        }
      }
    }

    const bkMatch = text.match(/(https?:\/\/(?:www\.)?(?:[a-zA-Z0-9-]+\.)?(?:fresha\.com|timely\.com|square\.site|booksy\.com|heygoldie\.com|vagaro\.com|ovatu\.com)[^\s"'>]+)/i);
    if (bkMatch) {
      booking = bkMatch[1];
    }

    return { instagram, facebook, email, booking };
  } catch (_) {
    return {};
  }
}

function cleanFacebookPageUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    if (!/facebook\.com|fb\.com|m\.me/i.test(u.hostname)) return '';
    const badFirst = ['sharer', 'share', 'policies', 'dialog', 'privacy', 'tr', 'plugins', 'flx', 'l.php', 'login', 'help', 'groups', 'events', 'watch', 'marketplace', 'gaming', 'public', 'hashtag', 'search', 'story.php', 'permalink.php', 'photo.php'];
    const parts = u.pathname.split('/').filter(Boolean);
    if (!parts.length) return '';
    const first = parts[0].toLowerCase();
    if (badFirst.includes(first)) return '';
    if (first === 'profile.php') {
      const id = u.searchParams.get('id');
      return id ? `https://www.facebook.com/profile.php?id=${encodeURIComponent(id)}` : '';
    }
    if (first === 'p' && parts[1]) {
      return `https://www.facebook.com/p/${parts[1]}/`;
    }
    if (first === 'pages' && parts[1] && parts[2]) {
      return `https://www.facebook.com/pages/${parts[1]}/${parts[2]}/`;
    }
    return `https://www.facebook.com/${parts[0]}/`;
  } catch (_) {
    return '';
  }
}

async function discoverSalonFacebookUrl({ bizName = '', address = '', websiteUrl = '' } = {}) {
  const cleanBiz = String(bizName || '').replace(/\s*[-–|•].*$/, '').trim();
  let suburbLoc = '';
  const auSubMatch = String(address || '').match(/,\s*([A-Za-z\s]+?\s+(?:QLD|NSW|VIC|WA|SA|TAS|ACT|NT))(?:\s+\d{4})?/i);
  if (auSubMatch && auSubMatch[1]) {
    suburbLoc = auSubMatch[1].trim();
  } else {
    suburbLoc = String(address || '').replace(/,\s*Australia/i, '').split(',').slice(-2).join(' ').replace(/\b\d{4}\b/g, '').trim();
  }
  const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${cleanBiz} ${suburbLoc} facebook`.trim())}`;

  // 1. Check if websiteUrl itself is Facebook or contains an embedded Facebook link
  if (websiteUrl) {
    if (/facebook\.com|fb\.com/i.test(websiteUrl)) {
      const directFb = cleanFacebookPageUrl(websiteUrl);
      if (directFb) return { facebookUrl: directFb, instagramUrl: '', source: 'direct', googleSearchUrl };
    } else if (websiteUrl.startsWith('http')) {
      const scraped = await extractSocialAndContactFromWebsite(websiteUrl).catch(() => ({}));
      const scrapedFb = cleanFacebookPageUrl(scraped.facebook || '');
      if (scrapedFb) {
        return { facebookUrl: scrapedFb, instagramUrl: scraped.instagram || '', source: 'website_scrape', googleSearchUrl };
      }
    }
  }

  // 2. Query DuckDuckGo HTML web results (mirrors Google Maps "Web results" card)
  if (!cleanBiz) return { facebookUrl: '', instagramUrl: '', source: 'none', googleSearchUrl };
  const queryStr = `${cleanBiz} ${suburbLoc} facebook Australia`.replace(/\s+/g, ' ').trim();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const ddgRes = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(queryStr)}`, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-AU,en;q=0.9'
      }
    });
    clearTimeout(timer);
    if (ddgRes.ok) {
      const html = await ddgRes.text();
      const rawUrls = [
        ...[...html.matchAll(/uddg=([^"&]+)/gi)].map((m) => { try { return decodeURIComponent(m[1]); } catch (_) { return ''; } }),
        ...[...html.matchAll(/https?:\/\/(?:www\.)?facebook\.com\/[^\s"'<>]+/gi)].map((m) => m[0])
      ].filter(Boolean);
      let foundFb = '';
      let foundIg = '';
      for (const u of rawUrls) {
        if (!foundFb && /facebook\.com/i.test(u)) {
          const cleaned = cleanFacebookPageUrl(u);
          if (cleaned) foundFb = cleaned;
        }
        if (!foundIg && /instagram\.com\/([a-zA-Z0-9._]{3,40})/i.test(u) && !/instagram\.com\/(?:p|reel|explore|stories)\//i.test(u)) {
          const igM = u.match(/instagram\.com\/([a-zA-Z0-9._]{3,40})/i);
          if (igM) foundIg = `https://www.instagram.com/${igM[1]}/`;
        }
      }
      if (foundFb || foundIg) {
        return { facebookUrl: foundFb, instagramUrl: foundIg, source: 'web_results', googleSearchUrl };
      }
    }
  } catch (_) {}

  return { facebookUrl: '', instagramUrl: '', source: 'none', googleSearchUrl };
}

function buildExpiredDemoHtml(client) {
  const bizName = (client && (client.businessName || client.name)) || 'Your Business';
  const demoSlug = (client && client.demoSlug) || slugifyName(bizName);
  const demoUrl = (client && (client.demoUrl || client.brandedDemoUrl)) || (demoSlug ? `https://${demoSlug}.wynnpages.com.au` : '');
  const clientPhone = (client && (client.phone || client.displayPhone)) || '';
  const clientEmail = (client && client.email) || '';
  const clientAddress = (client && client.businessAddress) || '';
  const clientId = (client && client.id) || '';

  const expDateStr = client && client.dealExpiresAt ? new Date(client.dealExpiresAt).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }) : 'recently';

  const mailSubject = `Reactivate Website Preview — ${bizName}`;
  const specLines = [
    `• Business Name: ${bizName}`,
    demoUrl ? `• Preview Link: ${demoUrl}` : '',
    clientPhone ? `• Phone: ${clientPhone}` : '',
    clientEmail ? `• Email: ${clientEmail}` : '',
    clientAddress ? `• Address: ${clientAddress}` : '',
    clientId ? `• Studio Reference: ${clientId}` : ''
  ].filter(Boolean).join('\n');

  const mailBody = [
    `Hi WynnPages Studio,`,
    ``,
    `I am the owner of ${bizName} and would love to unlock and reactivate our bespoke website preview ($599 AUD flat, 100% ownership, zero monthly fees).`,
    ``,
    `--- MY BUSINESS DETAILS ---`,
    specLines,
    `---------------------------`,
    ``,
    `Please reactivate our preview link and send through the next steps.`,
    ``,
    `Warm regards,`,
    bizName
  ].join('\n');

  const mailtoHref = `mailto:hello@wynnpages.com.au?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(mailBody)}`;

  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Demo Preview Archived — WynnPages Studio</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: #fbf9f4;
      color: #2b2723;
      font-family: 'Plus Jakarta Sans', -apple-system, sans-serif;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      position: relative;
      overflow-x: hidden;
    }
    body::before {
      content: '';
      position: absolute;
      inset: 0;
      background-image: radial-gradient(#d49b28 0.7px, transparent 0.7px);
      background-size: 24px 24px;
      opacity: 0.18;
      pointer-events: none;
    }
    .expired-card {
      position: relative;
      background: #ffffff;
      border: 1px solid #e7dfcc;
      border-radius: 28px;
      max-width: 600px;
      width: 100%;
      padding: 44px 34px;
      text-align: center;
      box-shadow: 0 25px 60px -15px rgba(150, 67, 43, 0.12), 0 0 0 1px rgba(212, 155, 40, 0.2);
    }
    .atelier-seal {
      width: 64px;
      height: 64px;
      margin: 0 auto 20px;
      background: linear-gradient(135deg, #96432b 0%, #7d3520 100%);
      border-radius: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 10px 24px rgba(150, 67, 43, 0.35);
      border: 1px solid rgba(251, 222, 185, 0.4);
    }
    .atelier-seal img { width: 36px; height: 36px; object-fit: contain; }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #fee2e2;
      color: #991b1b;
      border: 1px solid #fca5a5;
      padding: 4px 14px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin-bottom: 18px;
    }
    h1 {
      font-family: 'Cormorant Garamond', Georgia, serif;
      font-size: 32px;
      font-weight: 700;
      line-height: 1.2;
      color: #1c1917;
      margin-bottom: 12px;
    }
    h1 em {
      font-style: italic;
      color: #96432b;
      font-weight: 600;
    }
    .client-target {
      font-size: 13.5px;
      color: #78716c;
      margin-bottom: 20px;
      font-weight: 600;
    }
    .client-target strong {
      color: #1c1917;
      font-weight: 800;
    }
    .expired-desc {
      font-size: 13px;
      line-height: 1.65;
      color: #57534e;
      margin-bottom: 28px;
      padding: 0 10px;
    }
    .btn-group {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 10px;
    }
    @media (min-width: 560px) {
      .btn-group {
        flex-direction: row;
        flex-wrap: wrap;
        justify-content: center;
        align-items: center;
      }
    }
    .btn-unlock {
      width: 100%;
      background: linear-gradient(135deg, #15803d 0%, #166534 100%);
      color: #ffffff;
      border: 1px solid rgba(187, 247, 208, 0.35);
      padding: 15px 24px;
      border-radius: 14px;
      font-family: inherit;
      font-weight: 800;
      font-size: 13.5px;
      line-height: 1.25;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      box-shadow: 0 12px 24px rgba(22, 101, 52, 0.26);
      transition: all 0.2s;
      margin-bottom: 4px;
    }
    .btn-unlock:hover:not(:disabled) {
      transform: translateY(-1.5px);
      box-shadow: 0 16px 30px rgba(22, 101, 52, 0.36);
    }
    .btn-unlock:disabled {
      opacity: 0.75;
      cursor: wait;
    }
    .unlock-status {
      font-size: 12px;
      font-weight: 600;
      color: #166534;
      margin-top: 8px;
      min-height: 18px;
    }
    .btn-primary {
      background: linear-gradient(135deg, #96432b 0%, #7d3520 100%);
      color: #ffffff;
      padding: 13px 22px;
      border-radius: 14px;
      font-weight: 700;
      font-size: 13px;
      line-height: 1.2;
      white-space: nowrap;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      box-shadow: 0 10px 20px rgba(150, 67, 43, 0.28);
      transition: all 0.2s;
    }
    .btn-primary:hover {
      transform: translateY(-1.5px);
      box-shadow: 0 14px 28px rgba(150, 67, 43, 0.4);
    }
    .btn-secondary {
      background: #fbf9f4;
      color: #44403c;
      border: 1px solid #dcd3be;
      padding: 13px 20px;
      border-radius: 14px;
      font-weight: 600;
      font-size: 13px;
      line-height: 1.2;
      white-space: nowrap;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: all 0.2s;
    }
    .btn-secondary:hover {
      background: #f5eedf;
      border-color: #c9bc9d;
    }
    .footer-note {
      font-size: 11px;
      color: #a8a29e;
      margin-top: 26px;
    }
  </style>
</head>
<body>
  <div class="expired-card">
    <div class="atelier-seal">
      <img src="https://wynnpages.com.au/assets/favicon-light.png" alt="WynnPages Atelier">
    </div>
    <div class="status-pill">
      <span>●</span> Demo Preview Archived
    </div>
    <h1>This Bespoke Website Preview Has <em>Expired</em></h1>
    <p class="client-target">Prepared exclusively for: <strong>${bizName}</strong></p>
    <p class="expired-desc">
      The preview hold and exclusive studio offer for <strong>${bizName}</strong> concluded on <strong>${expDateStr}</strong>.<br><br>
      To protect brand exclusivity and keep every client design private on the <strong>WynnPages Studio Australian High-Speed Network</strong>, this website preview has been moved to our private archive.
      If you are the business owner, you can unlock <strong>48-hour live preview access</strong> instantly with one click below, or email our studio to customise and claim this website ($599 AUD flat, 100% ownership, zero monthly retainers).
    </p>
    <button type="button" id="btn-self-unlock-48h" class="btn-unlock">
      <span>🔓 I'm the Business Owner — Unlock 48-Hour Preview</span>
    </button>
    <div id="unlock-status-msg" class="unlock-status" aria-live="polite"></div>
    <div class="btn-group">
      <a href="${mailtoHref}" class="btn-primary">
        <span>✉️ Email Studio to Reactivate</span>
      </a>
      <a href="https://wynnpages.com.au" target="_blank" rel="noopener" class="btn-secondary">
        <span>Visit WynnPages Studio ↗</span>
      </a>
    </div>
    <p class="footer-note">WynnPages Studio — Australian Bespoke Web Atelier • Flat $599 AUD • Zero Monthly Retainers</p>
  </div>
  <script>
    (function() {
      var btn = document.getElementById('btn-self-unlock-48h');
      var statusEl = document.getElementById('unlock-status-msg');
      if (!btn) return;
      var slug = ${JSON.stringify(demoSlug)};
      var cid = ${JSON.stringify(clientId)};
      var biz = ${JSON.stringify(bizName)};
      btn.addEventListener('click', function() {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳ Unlocking Your 48-Hour Preview...</span>';
        if (statusEl) statusEl.textContent = 'Restoring private preview access on WynnPages Australian Network...';
        fetch('/api/track?slug=' + encodeURIComponent(slug || '') + '&type=self_unlock_48h', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: slug,
            clientId: cid,
            businessName: biz,
            eventType: 'self_unlock_48h'
          })
        })
          .then(function(r) { return r.json().catch(function() { return { ok: r.ok }; }); })
          .then(function(data) {
            if (data && data.ok !== false) {
              btn.innerHTML = "<span>✅ Unlocked for 48 Hours! Loading Preview...</span>";
              if (statusEl) statusEl.textContent = "Success! Redirecting to your live interactive website preview...";
              setTimeout(function() {
                var u = new URL(window.location.href);
                u.searchParams.set("unlocked", String(Date.now()));
                window.location.replace(u.toString());
              }, 350);
            } else {
              btn.disabled = false;
              btn.innerHTML = "<span>🔓 I'm the Business Owner — Unlock 48-Hour Preview</span>";
              if (statusEl) statusEl.textContent = (data && data.error) || "Could not auto-unlock. Please click Email Studio below.";
            }
          })
          .catch(function() {
            var u = new URL(window.location.href);
            u.searchParams.set("unlocked", String(Date.now()));
            window.location.replace(u.toString());
          });
      });
    })();
  </script>
</body>
</html>`;
}

function buildDealTopRibbonHtml(client) {
  // Unified directly into the sleek Atelier Top Claim Ribbon in buildClaimBarSnippet(client)
  // to eliminate duplicate stacked bars on desktop and mobile.
  return '';
}

function buildClaimBarSnippet(client) {
  const rawBiz = String((client && (client.businessName || client.name)) || 'Your Business').trim();
  const bizName = (rawBiz === rawBiz.toLowerCase()) ? rawBiz.replace(/\b\w/g, (c) => c.toUpperCase()) : rawBiz;
  const cid = (client && client.id) || '';
  const email = (client && client.email) || '';
  const dealStatus = String((client && (client.dealStatus || client.deal_status)) || 'standard').toLowerCase();
  const dealExpiresAtRaw = (client && (client.dealExpiresAt || client.deal_expires_at)) || '';
  const nurtureStep = String((client && (client.nurtureStep || client.nurture_step)) || '').toLowerCase();

  const isPaid = Boolean(client && (
    client.paymentStatus === 'paid' ||
    client.payment_status === 'paid' ||
    client.stage === 'outbound_paid' ||
    client.stage === 'launched' ||
    client.stage === 'site_launched'
  ));

  // Check active countdown windows (50% Flash Deal 72h / Final 24h / 48h Self-Unlocked)
  let isFlashDeal = false;
  let isLast24h = false;
  let isSelfUnlocked = false;
  let expiresTimestamp = 0;
  if (!isPaid && dealExpiresAtRaw) {
    const parsedExp = new Date(dealExpiresAtRaw).getTime();
    if (Number.isFinite(parsedExp) && parsedExp > Date.now()) {
      expiresTimestamp = parsedExp;
      const remainingMs = parsedExp - Date.now();
      if (dealStatus === 'flash_deal') {
        isFlashDeal = true;
        if (remainingMs <= 24 * 60 * 60 * 1000) isLast24h = true;
      } else if (nurtureStep === 'self_unlocked_48h' || nurtureStep === 'restored') {
        isSelfUnlocked = true;
      }
    }
  }
  const hasCountdown = !isPaid && expiresTimestamp > Date.now() && (isFlashDeal || isSelfUnlocked);

  const cleanSlug = (client && client.demoSlug) || '';
  const claimHref = isFlashDeal
    ? `https://wynnpages.com.au/api/claim?cid=${encodeURIComponent(cid)}&slug=${encodeURIComponent(cleanSlug)}&deal=flash50&email=${encodeURIComponent(email)}&name=${encodeURIComponent(bizName)}`
    : `https://wynnpages.com.au/api/claim?cid=${encodeURIComponent(cid)}&slug=${encodeURIComponent(cleanSlug)}&email=${encodeURIComponent(email)}&name=${encodeURIComponent(bizName)}`;

  const revisionHref = `https://wynnpages.com.au/revision?client_id=${encodeURIComponent(cid)}&email=${encodeURIComponent(email)}`;

  const desktopCtaLabel = isPaid
    ? 'Customise & Go Live'
    : (isLast24h
      ? 'Claim $299 Before Archive'
      : (isFlashDeal ? 'Claim 50% Deal — $299 AUD' : 'Claim Website — $599 AUD'));
  const mobileCtaLabel = isPaid
    ? 'Setup Site'
    : (isFlashDeal ? 'Claim $299' : 'Claim $599');
  const priceTag = isFlashDeal ? '$299 AUD' : '$599 AUD';
  // Rich contrasting Deep Espresso / Emerald top canopy matching the fixed studio header
  const openThemeColor = isPaid ? '#0D2018' : (isLast24h ? '#2D100C' : (isFlashDeal ? '#24120C' : '#1B120C'));

  return `
  <style id="wynn-claim-ribbon-styles">
    :root {
      --wynn-bar-h: calc(46px + env(safe-area-inset-top, 0px));
    }
    /* Match root <html> background to the Top Espresso Canopy so iOS 26 Safari Liquid Glass
       status bar (clock/Dynamic Island) ALWAYS fuses 100% seamlessly with the Claim Bar! */
    html {
      scroll-padding-top: calc(var(--wynn-bar-h, 46px) + 88px);
      background-color: ${openThemeColor} !important;
    }
    body.wynn-claim-expanded {
      padding-top: var(--wynn-bar-h, 46px);
      min-height: 100dvh;
    }
    /* Coordinate client sticky headers & mobile sticky cards smoothly below the always-sticky Top Studio Canopy */
    body.wynn-claim-expanded header#atelier-header {
      top: calc(var(--wynn-bar-h, 46px) + 8px) !important;
    }
    /* Soft cream feather immediately beneath the dark Top Canopy so scrolled photos dissolve gently into #F7F3EC */
    .wynn-ribbon-bridge {
      position: fixed;
      top: var(--wynn-bar-h, 46px);
      left: 0;
      right: 0;
      height: 24px;
      z-index: 54;
      pointer-events: none;
      background: linear-gradient(180deg, #F7F3EC 0%, rgba(247, 243, 236, 0.92) 48%, rgba(247, 243, 236, 0) 100%);
    }
    @media (max-width: 980px) {
      body.wynn-claim-expanded .calc-summary-card {
        top: calc(var(--wynn-bar-h, 44px) + 68px) !important;
      }
    }

    /* ========================================================================
       WYNNPAGES ALWAYS-STICKY TOP ESPRESSO CANOPY (SOLID COLOR FOR iOS 26 WEBKIT)
       ======================================================================== */
    .claim-bar {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 999990;
      width: 100%;
      padding-top: env(safe-area-inset-top, 0px);
      min-height: 46px;
      /* CRITICAL for iOS 26 WebKit PageColorSampler: MUST be an opaque solid background-color
         (linear-gradient shorthand resets background-color to transparent and breaks iOS status-bar tinting!) */
      background-color: #1B120C !important;
      background-image: none !important;
      border-bottom: 1px solid rgba(212, 175, 106, 0.45) !important;
      box-shadow: 0 8px 22px -14px rgba(20, 12, 8, 0.45) !important;
      color: #F7F2E8;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      box-sizing: border-box;
    }
    /* Solid overscroll canopy extending 240px above y=0 so the entire top of iPhone (status bar + bounce) is ONE solid color */
    .claim-bar::before {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: 100%;
      height: 240px;
      background-color: inherit;
      pointer-events: none;
    }
    .claim-bar.deal-active {
      background-color: #24120C !important;
      border-bottom: 1px solid rgba(232, 185, 72, 0.72) !important;
    }
    .claim-bar.last24-active {
      background-color: #2D100C !important;
      border-bottom: 1px solid rgba(248, 196, 113, 0.85) !important;
    }
    .claim-bar.claimed-active {
      background-color: #0D2018 !important;
      border-bottom: 1px solid rgba(52, 211, 153, 0.48) !important;
    }

    .claim-ribbon-inner {
      max-width: 1200px;
      margin: 0 auto;
      padding: 6px 16px;
      min-height: 46px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-sizing: border-box;
    }

    .claim-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1 1 auto;
    }

    .claim-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1 1 auto;
      overflow: hidden;
    }
    .claim-pill-tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2.5px 8px;
      border-radius: 999px;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      white-space: nowrap;
      flex-shrink: 0;
      background: rgba(212, 175, 106, 0.16);
      border: 1px solid rgba(212, 175, 106, 0.44);
      color: #F3D99B;
    }
    .claim-pill-tag.is-deal {
      background: linear-gradient(135deg, #F4D27A 0%, #D49B28 100%);
      border-color: rgba(255, 248, 228, 0.72);
      color: #1D130A;
    }
    .claim-pill-tag.is-paid {
      background: rgba(52, 211, 153, 0.18);
      border-color: rgba(110, 231, 183, 0.48);
      color: #A7F3D0;
    }

    .claim-copy-stack {
      display: flex;
      align-items: baseline;
      gap: 8px;
      min-width: 0;
      overflow: hidden;
    }
    .claim-biz-highlight {
      font-size: 13px;
      font-weight: 700;
      color: #FFFFFF;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .claim-sub-note {
      font-size: 11.5px;
      font-weight: 500;
      color: rgba(246, 238, 224, 0.76);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .claim-sub-mobile {
      display: none;
      font-size: 9.5px;
      font-weight: 500;
      line-height: 1.15;
      color: rgba(235, 206, 148, 0.88);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .claim-cd-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(232, 185, 72, 0.14);
      border: 1px solid rgba(232, 185, 72, 0.40);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
      font-size: 10.5px;
      font-weight: 700;
      color: #FCE2A6;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .claim-actions {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-shrink: 0;
    }
    .claim-info-btn {
      width: 28px;
      height: 28px;
      padding: 0;
      border-radius: 999px;
      border: 1px solid rgba(235, 198, 120, 0.30);
      background: rgba(255, 250, 240, 0.06);
      color: rgba(247, 242, 232, 0.84);
      display: inline-grid;
      place-items: center;
      cursor: pointer;
      flex-shrink: 0;
      line-height: 0;
      transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
    }
    .claim-info-btn:hover,
    .claim-info-btn[aria-expanded="true"] {
      background: rgba(212, 175, 106, 0.22);
      border-color: rgba(235, 198, 120, 0.65);
      color: #FFFFFF;
    }

    .claim-btn {
      position: relative;
      overflow: hidden;
      flex-shrink: 0;
      background: linear-gradient(135deg, #E4C076 0%, #C59A4B 60%, #A97D32 100%) !important;
      color: #1B110B !important;
      text-decoration: none;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.01em;
      padding: 7px 14px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid rgba(255, 249, 232, 0.56);
      box-shadow: 0 6px 18px -6px rgba(212, 175, 106, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.48);
      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.24s ease;
      white-space: nowrap;
      box-sizing: border-box;
    }
    .claim-btn.claim-deal-btn {
      background: linear-gradient(135deg, #D24A2C 0%, #9E2F18 100%) !important;
      color: #FFFFFF !important;
      border-color: rgba(244, 210, 122, 0.72);
      box-shadow: 0 8px 20px -6px rgba(210, 74, 44, 0.62);
    }
    .claim-btn.claim-claimed-btn {
      background: linear-gradient(135deg, #10B981 0%, #059669 100%) !important;
      color: #FFFFFF !important;
      border-color: rgba(167, 243, 208, 0.58);
      box-shadow: 0 8px 20px -6px rgba(16, 185, 129, 0.48);
    }
    .claim-btn::after {
      content: '';
      position: absolute;
      top: -30%;
      left: -130%;
      width: 65%;
      height: 160%;
      background: linear-gradient(108deg, transparent 20%, rgba(255, 255, 255, 0.38) 50%, transparent 80%);
      transform: skewX(-20deg);
      pointer-events: none;
      animation: claim-sheen 5.2s ease-in-out infinite;
    }
    .claim-btn:hover {
      transform: translateY(-1px);
      box-shadow: 0 10px 24px -6px rgba(212, 175, 106, 0.68);
    }
    .claim-btn-mobile-text {
      display: none;
    }
    .claim-arrow {
      transition: transform 0.2s ease;
      display: inline-block;
    }
    .claim-btn:hover .claim-arrow {
      transform: translateX(2.5px);
    }
    @keyframes claim-sheen {
      0%, 68% { left: -130%; opacity: 0; }
      74% { opacity: 1; }
      88% { left: 160%; opacity: 0.9; }
      92%, 100% { left: 160%; opacity: 0; }
    }

    /* Matching Deep Espresso Details Popover directly beneath the Top Canopy */
    .claim-popover {
      position: fixed;
      top: calc(var(--wynn-bar-h, 46px) + 8px);
      right: 16px;
      z-index: 999992;
      width: min(370px, calc(100vw - 24px));
      padding: 18px 18px 16px;
      border-radius: 20px;
      background: linear-gradient(155deg, rgba(35, 23, 16, 0.98) 0%, rgba(22, 14, 10, 0.99) 100%);
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      border: 1px solid rgba(212, 175, 106, 0.45);
      box-shadow: 0 24px 54px -14px rgba(15, 9, 6, 0.62);
      color: #F7F2E8;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      opacity: 0;
      transform: translate3d(0, -8px, 0) scale(0.98);
      pointer-events: none;
      transition: opacity 0.24s ease, transform 0.30s cubic-bezier(0.22, 1, 0.36, 1);
      box-sizing: border-box;
    }
    .claim-popover.is-open {
      opacity: 1;
      transform: translate3d(0, 0, 0) scale(1);
      pointer-events: auto;
    }
    .claim-popover-kicker {
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #E6C67E;
    }
    .claim-popover-title {
      font-size: 16px;
      font-weight: 700;
      color: #FFFFFF;
      margin: 5px 0 10px;
      line-height: 1.3;
    }
    .claim-popover-list {
      list-style: none;
      margin: 0 0 14px;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 7px;
      font-size: 12px;
      color: rgba(247, 242, 232, 0.86);
      line-height: 1.45;
    }
    .claim-popover-list li {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }
    .claim-popover-check {
      color: #E6C67E;
      font-weight: 800;
      flex-shrink: 0;
    }
    .claim-popover-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-top: 11px;
      border-top: 1px solid rgba(212, 175, 106, 0.22);
    }
    .claim-popover-studio {
      font-size: 11.5px;
      font-weight: 600;
      color: #E6C67E;
      text-decoration: none;
    }
    .claim-popover-studio:hover {
      text-decoration: underline;
    }

    /* Preserved Header Brand Identity & Book Visit CTA Mobile Responsiveness (for Nail Salon demos) */
    #atelier-float-dock {
      display: none !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }
    #atelier-nav-shell {
      min-width: 0 !important;
    }
    #atelier-nav-shell > a:first-child {
      min-width: 0 !important;
      flex: 1 1 auto !important;
      overflow: hidden !important;
    }
    #atelier-nav-shell > a:first-child > div:last-child {
      min-width: 0 !important;
      flex: 1 1 auto !important;
      overflow: hidden !important;
    }
    #nav-salon-name {
      display: block !important;
      min-width: 0 !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      max-width: 100% !important;
    }
    #nav-salon-sub {
      min-width: 0 !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      max-width: 100% !important;
    }
    #atelier-header button[data-open-booking],
    header button[data-open-booking] {
      white-space: nowrap !important;
      flex-shrink: 0 !important;
      display: inline-flex !important;
      align-items: center !important;
      gap: 6px !important;
      padding-left: 14px !important;
      padding-right: 14px !important;
    }
    #atelier-header button[data-open-booking] svg:not(:first-child),
    header button[data-open-booking] svg:not(:first-child),
    #atelier-header button[data-open-booking] .wynn-merged-phone-icon ~ svg,
    header button[data-open-booking] .wynn-merged-phone-icon ~ svg {
      display: none !important;
    }
    #atelier-header #btn-mobile-menu,
    header #btn-mobile-menu {
      flex-shrink: 0 !important;
    }

    @media (max-width: 820px) {
      .claim-sub-note {
        display: none;
      }
    }

    @media (max-width: 640px) {
      :root {
        --wynn-bar-h: 38px;
      }
      .claim-bar {
        min-height: 38px;
      }
      .claim-ribbon-inner {
        padding: 4px 12px;
        min-height: 38px;
        gap: 7px;
      }
      .claim-left {
        gap: 6px;
      }
      .claim-meta {
        gap: 5px;
      }
      .claim-pill-tag {
        display: none;
      }
      .claim-pill-tag.is-deal,
      .claim-pill-tag.is-urgent,
      .claim-pill-tag.is-paid {
        display: inline-flex;
        padding: 2px 6px;
        font-size: 8.5px;
      }
      .claim-copy-stack {
        flex-direction: column;
        align-items: flex-start;
        gap: 1px;
        width: 100%;
      }
      .claim-biz-highlight {
        font-size: 12px;
        line-height: 1.15;
        max-width: 100%;
      }
      .claim-sub-note {
        display: none;
      }
      .claim-sub-mobile {
        display: block;
      }
      .claim-cd-pill {
        display: none;
      }
      .claim-btn {
        padding: 6.5px 11px;
        font-size: 11.5px;
        gap: 4px;
      }
      .claim-btn-desktop-text {
        display: none;
      }
      .claim-btn-mobile-text {
        display: inline;
      }
      .claim-info-btn {
        width: 26px;
        height: 26px;
      }
      .claim-collapse-btn {
        width: 26px;
        height: 26px;
      }
      .claim-popover {
        right: 12px;
        left: 12px;
        width: auto;
      }
      /* Keep collapsed pill cleanly ABOVE mobile Call/SMS/Book sticky dock */
      .claim-restore-tab {
        right: 12px;
        bottom: calc(78px + env(safe-area-inset-bottom, 0px));
        padding: 7.5px 13px;
        font-size: 11.5px;
      }
    }
    .claim-pill-tag.is-urgent {
      background: linear-gradient(135deg, #EF4444 0%, #B91C1C 100%);
      border-color: rgba(254, 226, 226, 0.75);
      color: #FFFFFF;
      animation: claim-urgent-pulse 2.2s ease-in-out infinite;
    }
    @keyframes claim-urgent-pulse {
      0%, 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.35); }
      50% { box-shadow: 0 0 12px 1px rgba(248, 113, 113, 0.65); }
    }
    .claim-popover-cd {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 12px;
      background: rgba(232, 185, 72, 0.14);
      border: 1px solid rgba(232, 185, 72, 0.40);
      margin-bottom: 12px;
      font-size: 11px;
      color: #FCE2A6;
    }
    .claim-popover-cd strong {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
      font-size: 12px;
      color: #FFFFFF;
    }
    .claim-mobile-cd {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
      color: #FCE2A6;
      font-weight: 700;
    }
  </style>

  <div class="wynn-ribbon-bridge" aria-hidden="true"></div>
  <aside id="wynn-claim-bar" class="claim-bar ${isFlashDeal ? 'deal-active' : ''} ${isLast24h ? 'last24-active' : ''} ${isPaid ? 'claimed-active' : ''}" data-open-theme="${openThemeColor}" aria-label="WynnPages Studio Website Preview">
    <div class="claim-ribbon-inner">
      <div class="claim-left">
        <div class="claim-meta">
          ${isPaid ? `
            <span class="claim-pill-tag is-paid">Claimed</span>
            <div class="claim-copy-stack">
              <strong class="claim-biz-highlight">${bizName}</strong>
              <span class="claim-sub-note">100% client ownership &bull; Ready to customise</span>
              <span class="claim-sub-mobile">100% yours &bull; Go live</span>
            </div>
          ` : `
            ${isLast24h
              ? '<span class="claim-pill-tag is-urgent">Final 24h</span>'
              : (isFlashDeal
                ? '<span class="claim-pill-tag is-deal">50% Off</span>'
                : (isSelfUnlocked ? '<span class="claim-pill-tag is-deal">48h Access</span>' : '<span class="claim-pill-tag">Preview</span>'))}
            <div class="claim-copy-stack">
              <strong class="claim-biz-highlight">${bizName}</strong>
              <span class="claim-sub-note">${isLast24h ? 'Last chance • $299 AUD flat (Save $300), $0/mth' : (isFlashDeal ? '72-hr flash offer • $299 AUD flat, $0/mth' : (isSelfUnlocked ? '48-hour unlocked preview • $599 AUD flat, $0/mth' : 'Tailored with your brand, projects &amp; domain • $0/mth'))}</span>
              <span class="claim-sub-mobile">${hasCountdown ? '<span class="claim-mobile-cd" id="claim-cd-mobile">Ends in --h:--m:--s</span>' : 'Bespoke preview &bull; $0/mth'}</span>
            </div>
            ${hasCountdown ? '<span class="claim-cd-pill" id="claim-cd-display">--h:--m:--s</span>' : ''}
          `}
        </div>
      </div>

      <div class="claim-actions">
        <button type="button" id="wynn-claim-info-btn" class="claim-info-btn" aria-label="Preview details" aria-expanded="false" aria-controls="wynn-claim-popover" title="What's included">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
        </button>
        ${isPaid ? `
          <a href="${revisionHref}" class="claim-btn claim-claimed-btn">
            <span class="claim-btn-desktop-text">${desktopCtaLabel}</span>
            <span class="claim-btn-mobile-text">${mobileCtaLabel}</span>
            <span class="claim-arrow">&rarr;</span>
          </a>
        ` : `
          <a href="${claimHref}" class="claim-btn ${isFlashDeal ? 'claim-deal-btn' : ''}">
            <span class="claim-btn-desktop-text">${desktopCtaLabel}</span>
            <span class="claim-btn-mobile-text">${mobileCtaLabel}</span>
            <span class="claim-arrow">&rarr;</span>
          </a>
        `}
      </div>
    </div>
  </aside>

  <div id="wynn-claim-popover" class="claim-popover" role="dialog" aria-label="Website preview details">
    <span class="claim-popover-kicker">${isPaid ? 'Officially Claimed' : (isLast24h ? 'Final 24 Hours • 50% Off' : (isFlashDeal ? '72-Hour Atelier Sponsorship' : (isSelfUnlocked ? '48-Hour Unlocked Access' : 'WynnPages Studio Preview')))}</span>
    <p class="claim-popover-title">Bespoke website crafted for ${bizName}</p>
    ${hasCountdown ? `
      <div class="claim-popover-cd">
        <span>${isFlashDeal ? '50% Off window ends in:' : 'Preview window ends in:'}</span>
        <strong id="claim-cd-popover">--h:--m:--s</strong>
      </div>
    ` : ''}
    <ul class="claim-popover-list">
      <li><span class="claim-popover-check">✓</span><span>All sample text &amp; photos are 100% replaced with your real branding, projects &amp; pricing.</span></li>
      <li><span class="claim-popover-check">✓</span><span>Custom <strong>.com.au</strong> domain connection &amp; high-speed Australian SSL hosting included.</span></li>
      <li><span class="claim-popover-check">✓</span><span><strong>${priceTag}</strong> one-off flat fee${isFlashDeal ? ' <span style="text-decoration:line-through;opacity:0.6;">$599 AUD</span>' : ''} &mdash; $0/month forever &amp; 100% ownership.</span></li>
    </ul>
    <div class="claim-popover-foot">
      <a href="https://wynnpages.com.au" target="_blank" rel="noopener" class="claim-popover-studio">wynnpages.com.au &nearr;</a>
      <a href="${isPaid ? revisionHref : claimHref}" class="claim-btn ${isPaid ? 'claim-claimed-btn' : (isFlashDeal ? 'claim-deal-btn' : '')}" style="padding:7px 14px;font-size:11.5px;">
        <span>${isPaid ? 'Open Portal' : 'Claim Now'}</span>
        <span class="claim-arrow">&rarr;</span>
      </a>
    </div>
  </div>

  <script>
    (function(){
      var bar = document.getElementById('wynn-claim-bar');
      var infoBtn = document.getElementById('wynn-claim-info-btn');
      var popover = document.getElementById('wynn-claim-popover');
      if (!bar) return;

      document.body.classList.add('wynn-claim-expanded');
      document.body.classList.remove('wynn-claim-collapsed');

      function syncBarHeight() {
        var h = Math.round(bar.getBoundingClientRect().height || 46);
        document.documentElement.style.setProperty('--wynn-bar-h', h + 'px');
      }

      function setPopoverOpen(open) {
        if (!popover || !infoBtn) return;
        popover.classList.toggle('is-open', Boolean(open));
        infoBtn.setAttribute('aria-expanded', String(Boolean(open)));
      }

      syncBarHeight();
      window.addEventListener('resize', syncBarHeight, { passive: true });
      if (typeof ResizeObserver !== 'undefined') {
        try { new ResizeObserver(syncBarHeight).observe(bar); } catch (_) {}
      }

      if (infoBtn && popover) {
        infoBtn.addEventListener('click', function(ev) {
          ev.preventDefault();
          ev.stopPropagation();
          setPopoverOpen(!popover.classList.contains('is-open'));
        });
        document.addEventListener('click', function(ev) {
          if (!popover.classList.contains('is-open')) return;
          if (!popover.contains(ev.target) && !infoBtn.contains(ev.target)) {
            setPopoverOpen(false);
          }
        });
        document.addEventListener('keydown', function(ev) {
          if (ev.key === 'Escape' && popover.classList.contains('is-open')) {
            setPopoverOpen(false);
          }
        });
      }

      // Preserve merged phone icon into legacy sticky header "Book Visit" button
      try {
        var hdrBookBtn = document.querySelector('#atelier-header button[data-open-booking], header button[data-open-booking]');
        if (hdrBookBtn) {
          var svgs = hdrBookBtn.querySelectorAll('svg');
          svgs.forEach(function(s, idx) {
            if (s.closest('.wynn-merged-phone-icon')) return;
            if (s.getAttribute('viewBox') === '0 0 16 16' || s.innerHTML.indexOf('M3.5 8h9') !== -1 || idx > 0) {
              s.remove();
            }
          });
          if (!hdrBookBtn.querySelector('.wynn-merged-phone-icon') && !hdrBookBtn.querySelector('path[d*="22 16.92"]')) {
            var phoneSpan = document.createElement('span');
            phoneSpan.className = 'wynn-merged-phone-icon';
            phoneSpan.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;';
            phoneSpan.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
            hdrBookBtn.insertBefore(phoneSpan, hdrBookBtn.firstChild);
          }
        }
      } catch (_) {}
    })();
  </script>
  ${hasCountdown ? `
  <script>
    (function(){
      var exp = ${expiresTimestamp};
      if (!exp) return;
      function updateCd() {
        var diff = exp - Date.now();
        var el = document.getElementById('claim-cd-display');
        var elMob = document.getElementById('claim-cd-mobile');
        var elPop = document.getElementById('claim-cd-popover');
        if (diff <= 0) {
          if (el) el.textContent = 'Expired';
          if (elMob) elMob.textContent = 'Offer expired';
          if (elPop) elPop.textContent = 'Expired';
          setTimeout(function(){ window.location.reload(); }, 2500);
          return;
        }
        var days = Math.floor(diff / (1000 * 60 * 60 * 24));
        var hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        var mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        var secs = Math.floor((diff % (1000 * 60)) / 1000);
        var str = (days > 0 ? (days + 'd ') : '') +
                  (hours < 10 ? '0' : '') + hours + 'h:' +
                  (mins < 10 ? '0' : '') + mins + 'm:' +
                  (secs < 10 ? '0' : '') + secs + 's';
        if (el) el.textContent = '⏳ ' + str;
        if (elMob) elMob.textContent = '⏳ ' + str;
        if (elPop) elPop.textContent = str;
      }
      updateCd();
      setInterval(updateCd, 1000);
    })();
  </script>
  ` : ''}`;
}

function injectClaimBarIntoHtml(rawHtml, client) {
  let isFlashDeal = false;
  if (client && client.dealStatus === 'flash_deal' && client.dealExpiresAt) {
    if (new Date(client.dealExpiresAt).getTime() > Date.now()) {
      isFlashDeal = true;
    }
  }

  const cleanSlug = slugifyName((client && (client.demoSlug || client.id || client.businessName)) || '');
  const cidVal = (client && client.id && !String(client.id).startsWith('local_') ? client.id : '').replace(/'/g, '');
  const beaconScript = cleanSlug ? `
  <script>
    (function(){
      try {
        var s = '${cleanSlug}';
        var cid = '${cidVal}';
        if (!s) return;
        var q = window.location.search || '';
        if (q.indexOf('admin=') !== -1 || q.indexOf('preview=') !== -1 || q.indexOf('bar=1') !== -1) return;
        if (document.cookie && /(?:^|;\\s*)wynn_admin=1(?:;|$)/.test(document.cookie)) return;
        if (window.localStorage && window.localStorage.getItem('wynn_admin_key')) return;
        function sendTrack(evType) {
          try {
            var payload = JSON.stringify({
              slug: s,
              clientId: cid,
              eventType: evType || 'demo_view'
            });
            var endpoint = '/api/track?slug=' + encodeURIComponent(s) + '&type=' + encodeURIComponent(evType || 'demo_view');
            if (navigator.sendBeacon) {
              var blob = new Blob([payload], { type: 'application/json' });
              if (navigator.sendBeacon(endpoint, blob)) return;
            }
            fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: payload,
              keepalive: true
            }).catch(function(){});
          } catch(e){}
        }
        var ssKey = 'wynn_dv_ss_' + s;
        var viewTracked = Boolean(window.sessionStorage && window.sessionStorage.getItem(ssKey));
        var delayReady = false;
        var humanInteracted = false;
        function tryFireHumanView() {
          if (viewTracked || !delayReady || !humanInteracted) return;
          viewTracked = true;
          try { if (window.sessionStorage) window.sessionStorage.setItem(ssKey, String(Date.now())); } catch(_) {}
          sendTrack('demo_view');
        }
        if (!viewTracked) {
          setTimeout(function() {
            delayReady = true;
            tryFireHumanView();
          }, 3000);
          var markHuman = function(ev) {
            if (!ev || ev.isTrusted === false) return;
            humanInteracted = true;
            tryFireHumanView();
          };
          var initX = null, initY = null;
          var onMoveHuman = function(ev) {
            if (!ev || ev.isTrusted === false) return;
            if (initX === null) { initX = ev.clientX; initY = ev.clientY; return; }
            if (Math.abs(ev.clientX - initX) + Math.abs(ev.clientY - initY) > 12) {
              humanInteracted = true;
              window.removeEventListener('mousemove', onMoveHuman, true);
              tryFireHumanView();
            }
          };
          ['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(function(evtName) {
            window.addEventListener(evtName, markHuman, { once: true, passive: true });
          });
          window.addEventListener('mousemove', onMoveHuman, { passive: true, capture: true });
        }
        document.addEventListener('click', function(ev) {
          var el = ev.target && ev.target.closest ? ev.target.closest('.claim-btn') : null;
          if (el) sendTrack('claim_click');
        }, true);
      } catch(e){}
    })();
  </script>` : '';

  const topRibbonSnippet = buildClaimBarSnippet(client);
  let html = rawHtml;

  // Set <meta name="theme-color"> SERVER-SIDE before initial paint so iOS Safari paints the ENTIRE
  // top status bar / Dynamic Island seamlessly matching the always-sticky Espresso / Emerald Claim Canopy!
  const themeMatch = topRibbonSnippet.match(/data-open-theme="(#[0-9A-Fa-f]{6})"/);
  const canopyHex = (themeMatch && themeMatch[1]) || '#1B120C';
  if (/<meta\s+name=["']theme-color["'][^>]*>/i.test(html)) {
    html = html.replace(/<meta\s+name=["']theme-color["'][^>]*>/i, `<meta name="theme-color" content="${canopyHex}">`);
  } else if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `  <meta name="theme-color" content="${canopyHex}">\n</head>`);
  }

  // Inject the always-sticky Top Claim Canopy directly at the top of <body>
  if (/<body[^>]*>/i.test(html)) {
    html = html.replace(/(<body[^>]*>)/i, `$1${topRibbonSnippet}`);
  } else {
    html = topRibbonSnippet + html;
  }

  if (beaconScript) {
    if (html.includes('</body>')) {
      return html.replace('</body>', `${beaconScript}</body>`);
    }
    return html + beaconScript;
  }
  return html;
}

function buildBrandedPreviewHtml(client, options = {}) {
  const isPaid = client && (client.paymentStatus === 'paid' || client.stage === 'launched');
  const isDealExpired = client && (client.dealStatus === 'expired' || client.dealStatus === 'purged');
  if (!isPaid && isDealExpired && !options.bypass) {
    return buildExpiredDemoHtml(client);
  }

  const rawBiz = String((client && (client.businessName || client.name)) || 'Your Business').trim();
  const bizName = (rawBiz === rawBiz.toLowerCase()) ? rawBiz.replace(/\b\w/g, (c) => c.toUpperCase()) : rawBiz;
  let rawDemo = (client && client.demoUrl) || 'https://wynnpages.com.au';
  if (rawDemo && !rawDemo.startsWith('http')) rawDemo = 'https://' + rawDemo;
  const slug = (client && client.demoSlug) || '';
  const isSelfLoop = slug && rawDemo.toLowerCase().includes(`${slug}.wynnpages.com.au`);
  const bodyContent = isSelfLoop
    ? `<div style="flex:1 1 auto;min-height:0;overflow:auto;display:flex;align-items:center;justify-content:center;background:#f6f1e8;color:#2b251e;font-family:'Plus Jakarta Sans',sans-serif;padding:28px 24px;text-align:center;">
        <div style="max-width:500px;background:#fcf9f3;padding:40px 36px;border-radius:28px;border:1px solid rgba(197,160,89,0.42);box-shadow:0 20px 44px -16px rgba(43,37,30,0.12);">
          <div style="width:56px;height:56px;border-radius:999px;background:radial-gradient(circle at 32% 28%,#fffdf9 0%,#f5e5c0 62%,#dfc082 100%);border:1px solid rgba(212,155,40,0.45);box-shadow:inset 0 2px 4px rgba(255,255,255,0.85),0 8px 20px rgba(150,67,43,0.16);display:flex;align-items:center;justify-content:center;margin:0 auto 18px;"><img src="https://wynnpages.com.au/assets/favicon.png" alt="WynnPages Studio" style="width:32px;height:32px;object-fit:contain;display:block;"></div>
          <p style="font-size:10px;letter-spacing:0.18em;text-transform:uppercase;font-weight:700;color:#96432b;margin-bottom:8px;">WynnPages Australian Web Atelier</p>
          <h2 style="font-family:'Cormorant Garamond',Georgia,serif;font-size:30px;font-weight:600;color:#2b251e;line-height:1.15;margin-bottom:10px;">Bespoke Concept in <em style="color:#96432b;">Final Preparation.</em></h2>
          <p style="font-size:13px;color:#6b5e51;line-height:1.65;margin-bottom:22px;">
            Our Australian design engineers are putting the finishing touches on the custom website preview crafted exclusively for <strong>${bizName}</strong>.
          </p>
          <a href="https://wynnpages.com.au" style="display:inline-block;padding:11px 22px;border-radius:999px;background:#2b251e;color:#faf6f0;font-size:12px;font-weight:600;text-decoration:none;">Explore WynnPages Studio &rarr;</a>
        </div>
      </div>`
    : `<iframe src="${rawDemo.replace(/"/g, '&quot;')}" title="${bizName.replace(/"/g, '&quot;')} Demo Preview" allow="fullscreen"></iframe>`;

  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${bizName} — Bespoke Website Preview</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="icon" type="image/png" sizes="192x192" href="/favicon.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${bizName.replace(/"/g, '&quot;')} — Bespoke Website Preview">
  <meta property="og:image" content="/og-share.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="/og-share.jpg">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100dvh; overflow: hidden; background: #1c1917; font-family: 'Plus Jakarta Sans', -apple-system, sans-serif; display: flex; flex-direction: column; }
    iframe { width: 100%; flex: 1 1 auto; min-height: 0; border: 0; display: block; background: #f6f1e8; }
  </style>
</head>
<body>
  ${buildClaimBarSnippet(client)}
  ${bodyContent}
</body>
</html>`;
}

function buildClientMonogramFaviconSvg(bizName, palette = '01') {
  const cleanAlpha = String(bizName || '').replace(/[^A-Za-z]/g, '');
  const initial = (cleanAlpha.charAt(0) || 'A').toUpperCase();
  const themes = {
    '01': { bg1: '#FCF9F3', bg2: '#F3DFB2', ring: '#D49B28', accent: '#96432B' },
    '02': { bg1: '#FFFDFB', bg2: '#F5DFD4', ring: '#C89378', accent: '#9E5850' },
    '03': { bg1: '#FAFCF8', bg2: '#DCE6DF', ring: '#B59461', accent: '#466052' },
    '04': { bg1: '#FCF9F4', bg2: '#EFE0BE', ring: '#C69C47', accent: '#5C4033' },
    '05': { bg1: '#FAFCFD', bg2: '#DDE6EC', ring: '#C4A267', accent: '#3D5A6C' }
  };
  const t = themes[palette] || themes['01'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <defs>
    <radialGradient id="wax" cx="32%" cy="28%" r="72%">
      <stop offset="0%" stop-color="${t.bg1}"/>
      <stop offset="72%" stop-color="${t.bg2}"/>
      <stop offset="100%" stop-color="${t.bg2}"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="30" fill="url(#wax)" stroke="${t.ring}" stroke-width="2.2"/>
  <circle cx="32" cy="32" r="25.5" fill="none" stroke="${t.ring}" stroke-width="0.9" stroke-opacity="0.55"/>
  <text x="32" y="42.5" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="700" font-size="31" fill="${t.accent}">${initial}</text>
</svg>`;
}

function buildClientRobotsTxt(origin) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}

function buildClientSitemapXml(origin, meta) {
  const lastmod = (meta && meta.uploadedAt ? String(meta.uploadedAt).slice(0, 10) : new Date().toISOString().slice(0, 10));
  const pages = new Set(['/']);
  if (meta && Array.isArray(meta.filesList)) {
    for (const f of meta.filesList) {
      if (typeof f === 'string' && /\.html$/i.test(f)) {
        const clean = f === '/index.html' ? '/' : f.replace(/\/index\.html$/i, '/');
        pages.add(clean.startsWith('/') ? clean : '/' + clean);
      }
    }
  }
  const urlNodes = Array.from(pages).map((p) => {
    const loc = `${origin}${p}`.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const prio = p === '/' ? '1.0' : '0.8';
    return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${prio}</priority>\n  </url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
}

function ensureClientHtmlSeoTags(rawHtml, client, reqUrl, isPathDemo = false, slug = '') {
  if (!rawHtml || typeof rawHtml !== 'string') return rawHtml;
  const assetOrigin = isPathDemo && slug ? `https://${slug}.wynnpages.com.au` : reqUrl.origin;
  const cleanPath = (isPathDemo || reqUrl.pathname === '/index.html' || reqUrl.pathname === '') ? '/' : reqUrl.pathname;
  const canonicalUrl = `${assetOrigin}${cleanPath}`;
  const ogShareUrl = `${assetOrigin}/og-share.jpg`;
  const bizName = ((client && (client.businessName || client.name)) || slug || 'Boutique Sanctuary').replace(/"/g, '&quot;');

  let html = rawHtml;

  // 1. Replace any accidental WynnPages studio favicon in <head> with client's bespoke favicon
  html = html.replace(
    /<link[^>]+rel=["'](?:shortcut\s+)?icon["'][^>]+wynnpages\.com\.au\/assets\/favicon[^>]*>/gi,
    `<link rel="icon" type="image/svg+xml" href="/favicon.svg">\n  <link rel="icon" type="image/png" sizes="192x192" href="/favicon.png">\n  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">`
  );

  // 2. Canonical URL
  if (/<link[^>]+rel=["']canonical["'][^>]*>/i.test(html)) {
    html = html.replace(/<link([^>]+)rel=["']canonical["']([^>]*)>/i, `<link rel="canonical" id="page-canonical" href="${canonicalUrl}">`);
  } else if (html.includes('</head>')) {
    html = html.replace('</head>', `  <link rel="canonical" href="${canonicalUrl}">\n</head>`);
  }

  // 3. Meta Robots (ready for Google Search Console indexing)
  if (!/<meta[^>]+name=["']robots["'][^>]*>/i.test(html) && html.includes('</head>')) {
    html = html.replace('</head>', `  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">\n</head>`);
  }

  // 4. Absolute og:url, og:image, twitter:image for Facebook / iMessage / WhatsApp / Zalo
  if (/<meta[^>]+property=["']og:url["'][^>]*>/i.test(html)) {
    html = html.replace(/<meta[^>]+property=["']og:url["'][^>]*>/i, `<meta property="og:url" id="og-url" content="${canonicalUrl}">`);
  } else if (html.includes('</head>')) {
    html = html.replace('</head>', `  <meta property="og:url" content="${canonicalUrl}">\n</head>`);
  }

  if (/<meta[^>]+property=["']og:image["'][^>]*>/i.test(html)) {
    html = html.replace(
      /<meta([^>]+)property=["']og:image["']([^>]*)content=["'](?:\.\/|\/og-share\.jpg|https:\/\/wynnpages\.com\.au\/assets\/atelier\/nails\/(?:hero-sanctuary|p0[2-5]\/hero)\.jpg)["']([^>]*)>/i,
      `<meta property="og:image" id="og-image" content="${ogShareUrl}">`
    );
  } else if (html.includes('</head>')) {
    html = html.replace(
      '</head>',
      `  <meta property="og:image" content="${ogShareUrl}">\n  <meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">\n</head>`
    );
  }

  if (/<meta[^>]+name=["']twitter:image["'][^>]*>/i.test(html)) {
    html = html.replace(
      /<meta([^>]+)name=["']twitter:image["']([^>]*)content=["'](?:\.\/|\/og-share\.jpg|https:\/\/wynnpages\.com\.au\/assets\/atelier\/nails\/(?:hero-sanctuary|p0[2-5]\/hero)\.jpg)["']([^>]*)>/i,
      `<meta name="twitter:image" id="tw-image" content="${ogShareUrl}">`
    );
  } else if (html.includes('</head>')) {
    html = html.replace(
      '</head>',
      `  <meta name="twitter:card" content="summary_large_image">\n  <meta name="twitter:title" content="${bizName}">\n  <meta name="twitter:image" content="${ogShareUrl}">\n</head>`
    );
  }

  // 5. Upgrade relative /og-share.jpg inside JSON-LD to absolute URL and replace any template placeholder "Maison Élan" in SEO/OG/JSON-LD tags
  html = html.replace(/"image":\s*"\/og-share\.jpg"/g, `"url": "${canonicalUrl}",\n      "image": "${ogShareUrl}"`);
  if (bizName && bizName !== 'Maison Élan') {
    html = html
      .replace(/(<meta[^>]+property=["']og:(?:site_name|title|image:alt)["'][^>]*content=["'][^"']*?)Maison Élan/gi, `$1${bizName}`)
      .replace(/(<meta[^>]+name=["']twitter:title["'][^>]*content=["'][^"']*?)Maison Élan/gi, `$1${bizName}`)
      .replace(/"name":\s*"Maison Élan"/g, `"name": "${bizName.replace(/"/g, '\\"')}"`);
  }

  return html;
}

function escapeTelegramHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function recordStudioActivity(env, payload = {}, ctx = null) {
  if (!env || !payload) return null;
  return recordActivityAndNotify({
    type: payload.type || 'system',
    icon: payload.icon || '',
    title: payload.title || 'WynnPages Studio Activity',
    message: payload.message || '',
    clientName: payload.clientName || '',
    slug: payload.slug || '',
    dedupeKey: payload.dedupeKey || '',
    dedupeTtl: payload.dedupeTtl || 3600,
    waitForTelegram: Boolean(payload.waitForTelegram),
    env,
    ctx
  });
}

function translateTelegramReasonVi(reason) {
  const r = String(reason || '').trim();
  if (!r) return '';
  if (/no phone number/i.test(r)) return 'Chưa có số điện thoại';
  if (/no email/i.test(r)) return 'Chưa có địa chỉ Email';
  if (/send failed/i.test(r)) return 'Gửi tin nhắn thất bại';
  if (/sms delivery error|sms error/i.test(r)) return 'Lỗi kết nối cổng gửi SMS';
  if (/email delivery skipped/i.test(r)) return 'Đã bỏ qua gửi thư điện tử';
  if (/not configured|missing|chưa cấu hình/i.test(r)) return 'Chưa cấu hình đầy đủ';
  return r;
}

function resolveTelegramTypeLabelVi(triggerType, customLabel = '') {
  if (customLabel) return customLabel;
  const map = {
    scheduled_sms_sent: 'Tin nhắn hẹn giờ tự động',
    scheduled_sms_failed: 'Tin nhắn hẹn giờ tự động (bị lỗi)',
    post_payment_comms: 'Hóa đơn & cổng gửi ảnh/thông tin sau thanh toán',
    lifecycle_outbound_pitch: 'Bước 1 — Gửi mẫu Web xem trước lần đầu',
    lifecycle_outbound_followup: 'Bước 2 — Hỏi thăm chăm sóc sau chào hàng',
    lifecycle_payment_confirmed: 'Xác nhận đơn hàng — Gửi hóa đơn & cổng nhận thông tin',
    lifecycle_outbound_paid_confirmed: 'Chốt đơn mua mẫu Web — Gửi hóa đơn & cổng chỉnh sửa',
    lifecycle_brief_completed: 'Sau khi điền thông tin — Hướng dẫn kết nối tên miền',
    lifecycle_outbound_revision_submitted: 'Sau khi gửi yêu cầu sửa — Hướng dẫn kết nối tên miền',
    lifecycle_demo_ready: 'Thông báo mẫu Web đã sẵn sàng để xem',
    lifecycle_demo_reminder: 'Nhắc nhẹ xem mẫu Web',
    lifecycle_site_launched: 'Chúc mừng website chính thức lên sóng',
    autopilot_step2: 'Bước 2 — Chăm sóc tự động sau 3 ngày',
    autopilot_step3_deal299: 'Bước 3 — Ưu đãi giảm 50% còn $299 AUD (72 giờ)',
    autopilot_step4_warning: 'Bước 4 — Nhắc nhẹ lần cuối trước khi đóng đường dẫn (24h cuối)',
    nurture_day7_nudge_0views: 'Ngày 7 — Nhắc nhẹ xem mẫu Web (khách chưa mở xem lần nào)',
    nurture_flash_deal_299: 'Ưu đãi đặc biệt giảm 50% còn $299 AUD (có hiệu lực 72 giờ)',
    turbo_step1_pitch: 'Bước 1 — Gửi mẫu Web xem trước lần đầu (chạy thử)',
    dns_email_sent: 'Thư hướng dẫn cài đặt tên miền'
  };
  return map[triggerType] || 'Thông báo chăm sóc khách hàng';
}

async function notifyTelegramAutomatedComms({
  env,
  ctx = null,
  client = {},
  triggerType = 'automated_comms',
  icon = '📲',
  title,
  messageTypeLabel = '',
  views = null,
  smsSent = false,
  smsSkippedReason = '',
  smsTo = '',
  smsText = '',
  emailSent = false,
  emailSkippedReason = '',
  emailTo = '',
  emailSubject = '',
  extraNote = '',
  waitForTelegram = false
}) {
  if (!env) return null;
  const biz = (client && (client.businessName || client.name)) || 'Khách hàng';
  const slug = (client && client.demoSlug) || '';
  const demoUrl = (client && (client.demoUrl || client.brandedDemoUrl)) || (slug ? `https://${slug}.wynnpages.com.au` : '');
  const resolvedTypeLabel = resolveTelegramTypeLabelVi(triggerType, messageTypeLabel);
  const lines = [];
  lines.push(`🏢 Khách hàng: ${biz}`);
  lines.push(`🏷 Loại tin gửi: ${resolvedTypeLabel}`);

  if (smsText || smsTo || smsSent || smsSkippedReason) {
    lines.push(
      smsSent
        ? `📱 Tin nhắn SMS: ✅ Đã gửi thành công tới số ${smsTo || (client && client.phone) || 'Không rõ'}`
        : `📱 Tin nhắn SMS: ⚠️ Chưa gửi (${translateTelegramReasonVi(smsSkippedReason) || 'Chưa có số điện thoại / Bỏ qua'})`
    );
  }

  if (emailSubject || emailTo || emailSent || emailSkippedReason) {
    lines.push(
      emailSent
        ? `📧 Thư điện tử (Email): ✅ Đã gửi thành công tới ${emailTo || (client && client.email) || 'Không rõ'}`
        : `📧 Thư điện tử (Email): ⚠️ Chưa gửi (${translateTelegramReasonVi(emailSkippedReason) || 'Chưa có Email / Chưa cấu hình'})`
    );
  }

  if (views !== null && views !== undefined) {
    lines.push(`👀 Lượt xem mẫu Web: ${Number(views || 0)} lượt`);
  }
  if (extraNote) {
    lines.push(`📝 Ghi chú: ${extraNote}`);
  }
  if (demoUrl) {
    lines.push(`🌐 Đường dẫn mẫu Web: ${demoUrl}`);
  }

  return recordActivityAndNotify({
    type: triggerType,
    icon,
    title: title || `📲 Đã gửi thông báo cho ${biz}`,
    message: lines.join('\n'),
    clientName: biz,
    slug,
    dedupeKey: '',
    waitForTelegram,
    env,
    ctx
  }).catch(() => null);
}

// Record in-app activity feed event in D1/KV and broadcast instant push (Telegram Bot)
async function recordActivityAndNotify({ type, icon: customIcon = '', title, message, clientName, slug, dedupeKey = '', dedupeTtl = 86400, waitForTelegram = false, env, ctx }) {
  if (!env) return null;
  if (dedupeKey) {
    const acquired = await acquireD1RateLock(env, dedupeKey, dedupeTtl);
    if (!acquired) return { ok: true, deduped: true };
  }
  const nowIso = new Date().toISOString();
  const eventId = 'evt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);

  let icon = customIcon || '🔔';
  if (!customIcon) {
    if (type === 'demo_viewed') icon = '👀';
    else if (type === 'claim_clicked') icon = '💳';
    else if (type === 'payment_received') icon = '💰';
    else if (type === 'revision_submitted' || type === 'brief_completed') icon = '📝';
    else if (type === 'domain_updated') icon = '🌐';
    else if (type === 'demo_self_unlocked') icon = '🔓';
    else if (type === 'ai_revision_applied') icon = '🤖';
  }

  const newEvent = {
    id: eventId,
    type: type || 'system',
    icon,
    title: title || 'WynnPages Activity',
    message: message || '',
    clientName: clientName || '',
    slug: slug || '',
    timestamp: nowIso
  };

  // 1. Store activity in D1 activity_events table (zero KV writes when D1 is available)
  const db = getD1(env);
  if (db) {
    await ensureD1Schema(env);
    await db.prepare(
      `INSERT INTO activity_events (id, type, icon, title, message, client_name, slug, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(newEvent.id, newEvent.type, newEvent.icon, newEvent.title, newEvent.message, newEvent.clientName, newEvent.slug, newEvent.timestamp).run().catch(() => {});
  } else if (env.WYNN_KV) {
    try {
      const existingEvents = (await env.WYNN_KV.get('activity_events', 'json').catch(() => null)) || [];
      const updatedEvents = [newEvent, ...existingEvents.filter(e => e.id !== eventId)].slice(0, 30);
      await env.WYNN_KV.put('activity_events', JSON.stringify(updatedEvents)).catch(() => {});
    } catch (_) {}
  }

  // 2. Dispatch Telegram Bot Alert (HTML parse_mode + automatic plain-text fallback so underscores/filenames never fail)
  const sendTelegram = async () => {
    try {
      const rt = await loadSyncedRuntime(env);
      const botToken = rt.cfg.telegramBotToken || '';
      const chatId = rt.cfg.telegramChatId || '';
      if (botToken && chatId) {
        const cleanSlugLink = slug && slug !== 'test' ? `https://${slugifyName(slug)}.wynnpages.com.au` : '';
        const timeStr = formatAuDateTime(new Date(), AU_TIMEZONE);
        const htmlLinks = [
          cleanSlugLink ? `<a href="${cleanSlugLink}">🌐 Xem mẫu Web khách</a>` : '',
          `<a href="https://wynnpages.com.au/admin">🛠 Trang quản trị Studio</a>`
        ].filter(Boolean).join('  •  ');
        const htmlText = `${icon} <b>${escapeTelegramHtml(title || 'Hoạt động mới từ WynnPages')}</b>\n\n${escapeTelegramHtml(message || '')}\n\n🕒 <i>${escapeTelegramHtml(timeStr)}</i>\n👉 ${htmlLinks}`;

        const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
        const res = await fetch(tgUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: htmlText,
            parse_mode: 'HTML',
            disable_web_page_preview: true
          })
        });
        if (res.ok) return true;
        // Plain-text fallback guarantee
        const plainText = `${icon} ${title || 'Hoạt động mới từ WynnPages'}\n\n${message || ''}\n\n🕒 ${timeStr}\n👉 Trang quản trị: https://wynnpages.com.au/admin${cleanSlugLink ? `\n🌐 Mẫu Web khách: ${cleanSlugLink}` : ''}`;
        const fbRes = await fetch(tgUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: plainText,
            disable_web_page_preview: true
          })
        }).catch(() => null);
        return Boolean(fbRes && fbRes.ok);
      }
    } catch (tgErr) {
      console.error('[Telegram notify error]', tgErr);
    }
    return false;
  };

  if (waitForTelegram || !ctx || typeof ctx.waitUntil !== 'function') {
    newEvent.telegramSent = await sendTelegram();
  } else {
    runInBg(ctx, sendTelegram());
    newEvent.telegramSent = true;
  }
  return newEvent;
}

// Track client viewing their bespoke demo website (atomic D1 + KV mirror + async Stripe sync)
async function trackDemoView({ slug, request, env, client, stripeSecretKey, ctx }) {
  if (!slug || !env) return null;
  try {
    const url = request ? new URL(request.url) : null;
    const cookieHeader = (request && request.headers.get('cookie')) || '';
    if (url && (url.searchParams.get('admin') || url.searchParams.get('preview') || url.searchParams.get('bar') === '1')) {
      return null;
    }
    if (cookieHeader.includes('wynn_admin_key') || cookieHeader.includes('wynn_admin_session')) {
      return null;
    }
    const cleanSlug = slugifyName(slug);
    const userAgent = (request && request.headers.get('user-agent')) || '';
    if (request && (!userAgent || isCloudScannerRequest(request, userAgent))) {
      return null;
    }
    const isMobile = /mobile|iphone|android|ipad/i.test(userAgent);
    const device = isMobile ? 'Mobile' : 'Desktop';
    const now = new Date().toISOString();
    const targetId = (client && client.id) || '';
    const bizName = (client && (client.businessName || client.name)) || cleanSlug;

    const d1Track = await recordD1TrackingEvent(env, {
      slug: cleanSlug,
      clientId: targetId,
      eventType: 'demo_view',
      device,
      userAgent,
      businessName: bizName
    });

    let viewCount = Number(d1Track.viewCount || 0);
    let firstViewedAt = now;
    if (!getD1(env) && env.WYNN_KV) {
      const kvKey = `demo_views:${cleanSlug}`;
      const existing = await env.WYNN_KV.get(kvKey, 'json').catch(() => null);
      viewCount = Math.max(viewCount, Number(existing?.viewCount || 0) + 1, 1);
      firstViewedAt = existing?.firstViewedAt || now;
      await env.WYNN_KV.put(kvKey, JSON.stringify({
        slug: cleanSlug,
        viewCount,
        firstViewedAt,
        lastViewedAt: now,
        lastDevice: device
      })).catch(() => {});
    }

    const updateObj = {
      slug: cleanSlug,
      viewCount,
      firstViewedAt,
      lastViewedAt: now,
      lastDevice: device
    };

    // Real-Time Event & Telegram Alert (Rate-limited to 1 alert per 30 minutes via D1 rate_locks)
    const lockKey = `demo_notify_lock:${cleanSlug}`;
    const lockAcquired = await acquireD1RateLock(env, lockKey, 1800);
    if (lockAcquired) {
      const deviceVi = device === 'Mobile' ? 'Điện thoại' : 'Máy tính';
      await recordActivityAndNotify({
        type: 'demo_viewed',
        title: '👀 Khách đang mở xem mẫu Web!',
        message: `"${bizName}" vừa mở xem trang web mẫu của tiệm (bằng ${deviceVi})!`,
        clientName: bizName,
        slug: cleanSlug,
        env,
        ctx
      });
    }

    // Asynchronously update Stripe customer metadata inside ctx.waitUntil
    if (stripeSecretKey && (targetId || cleanSlug)) {
      const bgStripe = async () => {
        try {
          let cid = targetId;
          if (!cid) {
            const found = await findCustomerBySlugOrId(cleanSlug, stripeSecretKey);
            if (found && found.id) cid = found.id;
          }
          if (!cid) return;
          const body = new URLSearchParams();
          body.append('metadata[demo_view_count]', String(viewCount));
          body.append('metadata[demo_first_viewed_at]', firstViewedAt);
          body.append('metadata[demo_last_viewed_at]', now);
          body.append('metadata[demo_viewer_device]', device);
          await fetch(`https://api.stripe.com/v1/customers/${cid}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: body.toString()
          });
        } catch (_) {}
      };
      runInBg(ctx, bgStripe());
    }
    return updateObj;
  } catch (_) {
    return null;
  }
}

function parseAustralianLocationContext(rawAddress = '', fallbackSuburb = '', fallbackLocation = '') {
  const STATE_META = {
    QLD: { full: 'Queensland', region: 'South East Queensland', licence: 'QBCC Licensed Structural Landscaper', authority: 'QBCC', hubs: ['Brisbane', 'Sunshine Coast', 'Gold Coast'] },
    NSW: { full: 'New South Wales', region: 'Greater Sydney & NSW', licence: 'NSW Fair Trading Licensed Landscaper', authority: 'NSW Fair Trading', hubs: ['Sydney', 'Northern Beaches', 'Western Sydney'] },
    VIC: { full: 'Victoria', region: 'Greater Melbourne & VIC', licence: 'VBA Registered Landscaper', authority: 'VBA', hubs: ['Melbourne', 'Bayside', 'Mornington Peninsula'] },
    WA:  { full: 'Western Australia', region: 'Greater Perth & WA', licence: 'WA Licensed Structural Landscaper', authority: 'WA Building', hubs: ['Perth', 'Fremantle', 'Joondalup'] },
    SA:  { full: 'South Australia', region: 'Greater Adelaide & SA', licence: 'SA Licensed Structural Landscaper', authority: 'CBS South Australia', hubs: ['Adelaide', 'Adelaide Hills', 'Fleurieu'] },
    TAS: { full: 'Tasmania', region: 'Tasmania', licence: 'Tasmania Licensed Landscaper', authority: 'CBOS Tasmania', hubs: ['Hobart', 'Launceston', 'Tasmania'] },
    ACT: { full: 'ACT', region: 'Canberra & ACT', licence: 'ACT Licensed Structural Landscaper', authority: 'Access Canberra', hubs: ['Canberra', 'Belconnen', 'Woden'] },
    NT:  { full: 'Northern Territory', region: 'Darwin & NT', licence: 'NT Licensed Structural Landscaper', authority: 'NT Building', hubs: ['Darwin', 'Palmerston', 'Top End'] }
  };

  const candidates = [String(fallbackSuburb || ''), String(rawAddress || ''), String(fallbackLocation || '')].filter(Boolean);
  let suburb = '';
  let state = '';
  let postcode = '';

  for (const src of candidates) {
    // Match "Suburb, QLD 4510" or "12 Smith St, Caboolture QLD 4510, Australia"
    const m = src.match(/(?:^|,\s*)([A-Za-z][A-Za-z\s'-]{1,36}?)[,\s]+(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)(?:\s+(\d{4}))?\b/i);
    if (m) {
      let candSub = m[1].trim().replace(/^\d+[A-Za-z]?(?:\/\d+[A-Za-z]?)?\s+/, '');
      // If street type was captured (e.g. "12 High St"), try taking last comma segment before state
      if (/\b(?:st|street|rd|road|ave|avenue|dr|drive|ct|court|cl|close|pl|place|ln|lane|pde|parade|cres|crescent|hwy|highway|way|bvd|blvd)\b/i.test(candSub)) {
        const parts = src.split(',').map((s) => s.trim()).filter(Boolean);
        const stPart = parts.find((p) => /\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/i.test(p));
        if (stPart) {
          const m2 = stPart.match(/^([A-Za-z][A-Za-z\s'-]{1,32}?)\s+(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)(?:\s+(\d{4}))?/i);
          if (m2) candSub = m2[1].trim();
        }
      }
      suburb = candSub.replace(/\b\w/g, (c) => c.toUpperCase());
      state = m[2].toUpperCase();
      postcode = m[3] || '';
      break;
    }
  }

  if (!state) {
    const joined = candidates.join(' ');
    const stOnly = joined.match(/\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/i);
    if (stOnly) state = stOnly[1].toUpperCase();
  }
  if (!state) state = 'QLD';
  const meta = STATE_META[state] || STATE_META.QLD;
  if (!suburb) suburb = meta.hubs[0];

  const cleanSubUpper = suburb.toUpperCase();
  const regionUpper = cleanSubUpper === meta.hubs[0].toUpperCase()
    ? `${cleanSubUpper}, ${state}`
    : `${cleanSubUpper} • ${state}`;

  const eyebrowParts = [cleanSubUpper];
  for (const h of meta.hubs) {
    if (eyebrowParts.length >= 3) break;
    if (h.toUpperCase() !== cleanSubUpper) eyebrowParts.push(h.toUpperCase());
  }
  const eyebrowText = eyebrowParts.join(' &bull; ');

  return {
    suburb,
    state,
    postcode,
    stateFull: meta.full,
    regionName: `${suburb}, ${state}`,
    regionUpper,
    eyebrowText,
    licence: meta.licence,
    authority: meta.authority,
    hubs: meta.hubs
  };
}

function compactOpeningHoursLines(hoursList = []) {
  if (!Array.isArray(hoursList) || !hoursList.length) return [];
  const parsed = hoursList
    .map((line) => {
      const m = String(line || '').match(/^([A-Za-z]+)\s*:\s*(.+)$/);
      if (!m) return null;
      return { day: m[1].trim(), hours: m[2].trim().replace(/\u202f|\u2009/g, ' ').replace(/–|—/g, '–') };
    })
    .filter(Boolean);
  if (!parsed.length) return hoursList.slice(0, 4).map((s) => String(s).trim());

  const groups = [];
  for (const item of parsed) {
    const prev = groups[groups.length - 1];
    if (prev && prev.hours === item.hours) {
      prev.endDay = item.day;
    } else {
      groups.push({ startDay: item.day, endDay: item.day, hours: item.hours });
    }
  }
  return groups.slice(0, 4).map((g) =>
    g.startDay === g.endDay ? `${g.startDay}: ${g.hours}` : `${g.startDay} &ndash; ${g.endDay}: ${g.hours}`
  );
}

function parseTopReviewsList(rawReviews, fallbackReviewsStr = '') {
  if (Array.isArray(rawReviews) && rawReviews.length) {
    return rawReviews
      .map((r) => ({
        author: String((r && (r.author || r.authorAttribution?.displayName)) || 'Local Homeowner').trim(),
        rating: Number((r && r.rating) || 5),
        text: String((r && (r.text?.text || r.text)) || '').trim()
      }))
      .filter((r) => r.text.length >= 16)
      .slice(0, 3);
  }
  if (fallbackReviewsStr && typeof fallbackReviewsStr === 'string') {
    const items = [];
    const parts = fallbackReviewsStr.split(/\s*\|\s*/);
    for (const part of parts) {
      const m = part.match(/^(?:\d+\.\s*)?([^(]+?)\s*\(\d★\)\s*:\s*"([\s\S]+?)"$/);
      if (m && m[2].trim().length >= 16) {
        items.push({ author: m[1].trim(), rating: 5, text: m[2].trim() });
      }
    }
    return items.slice(0, 3);
  }
  return [];
}

function buildLandscapingCrestFaviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="bg" x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2E1F16"/><stop offset="100%" stop-color="#19100B"/>
    </linearGradient>
    <linearGradient id="gold" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F7E3B5"/><stop offset="50%" stop-color="#D4AF6A"/><stop offset="100%" stop-color="#9E7632"/>
    </linearGradient>
  </defs>
  <path d="M8 58V28C8 14.75 18.75 4 32 4C45.25 4 56 14.75 56 28V58C56 59.66 54.66 61 53 61H11C9.34 61 8 59.66 8 58Z" fill="url(#bg)" stroke="url(#gold)" stroke-width="2.2"/>
  <path d="M13 55V28.5C13 18.01 21.51 9.5 32 9.5C42.49 9.5 51 18.01 51 28.5V55H13Z" stroke="url(#gold)" stroke-width="1.4" stroke-opacity="0.72"/>
  <path d="M32 14.2L33.4 17.8L37 19.2L33.4 20.6L32 24.2L30.6 20.6L27 19.2L30.6 17.8L32 14.2Z" fill="url(#gold)"/>
  <path d="M19 30.2H45M21 27.8H43M23 30.2V46.8M41 30.2V46.8" stroke="url(#gold)" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M27.2 46.8C28.7 41.2 31.7 37.0 36.6 33.8" stroke="url(#gold)" stroke-width="1.5" stroke-linecap="round"/>
  <ellipse cx="29.4" cy="40.6" rx="3.0" ry="1.35" transform="rotate(-36 29.4 40.6)" fill="url(#gold)"/>
  <ellipse cx="33.8" cy="39.0" rx="3.0" ry="1.35" transform="rotate(24 33.8 39.0)" fill="url(#gold)"/>
  <ellipse cx="33.0" cy="35.1" rx="2.7" ry="1.25" transform="rotate(-28 33.0 35.1)" fill="url(#gold)"/>
  <path d="M19 47.2H45M16.4 51.2H47.6" stroke="url(#gold)" stroke-width="1.75" stroke-linecap="round"/>
</svg>`;
}

async function fetchGooglePlaceDetailsForHydration(placeId, apiKey) {
  if (!placeId || !apiKey) return null;
  try {
    const cleanId = String(placeId).replace(/^places\//, '');
    const fieldMask = [
      'displayName',
      'formattedAddress',
      'nationalPhoneNumber',
      'internationalPhoneNumber',
      'rating',
      'userRatingCount',
      'googleMapsUri',
      'regularOpeningHours',
      'reviews',
      'editorialSummary'
    ].join(',');
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(cleanId)}`, {
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask
      }
    });
    if (!res.ok) return null;
    const p = await res.json().catch(() => null);
    if (!p) return null;
    const topReviews = Array.isArray(p.reviews)
      ? p.reviews
          .filter((r) => (r.rating || 0) >= 4 && (r.text?.text || '').trim().length >= 16)
          .slice(0, 3)
          .map((r) => ({
            author: r.authorAttribution?.displayName || 'Local Homeowner',
            rating: r.rating || 5,
            text: (r.text?.text || '').trim().slice(0, 260)
          }))
      : [];
    return {
      address: p.formattedAddress || '',
      phone: p.nationalPhoneNumber || p.internationalPhoneNumber || '',
      rating: typeof p.rating === 'number' ? p.rating : 0,
      reviewCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : 0,
      googleMapsUri: p.googleMapsUri || '',
      openingHoursList: Array.isArray(p.regularOpeningHours?.weekdayDescriptions) ? p.regularOpeningHours.weekdayDescriptions : [],
      topReviews,
      editorialSummary: (p.editorialSummary?.text || '').trim()
    };
  } catch (_) {
    return null;
  }
}

async function hydrateAndStoreTemplateOnServer({ env, requestUrl, client, templateKey, richLeadData = null, googlePlacesApiKey = '' }) {
  if (!env || !env.ASSETS || !env.WYNN_KV || !client) return null;
  const slug = slugifyName(client.demoSlug || client.businessName || client.name || '');
  if (!slug) return null;

  const tplKey = String(templateKey || client.demoPalette || '').trim();
  const searchCtx = `${slug} ${client.businessName || ''} ${client.name || ''} ${client.industry || ''}`;
  const isLandscaping = tplKey === 'tradie-craft-landscaping' || /(landscap|garden|outdoor|paving|paver|pergola|deck|retaining|turf|lawn|poolscape|sandstone|courtyard|horticult|fenc)/i.test(searchCtx);
  const isTradie = isLandscaping || tplKey.startsWith('tradie-') || /(water|plumb|drain|gas|elec|build|construct|tile|tiling|roof|carpenter|concret|tradie|hvac|paint|solar|tool|hardware|civil|commercial)/i.test(searchCtx);

  let assetPath = '/templates/tradie-master/4-craft-landscaping.html';
  if (tplKey.startsWith('nails-')) {
    assetPath = '/templates/nails-atelier.html';
  } else if (isLandscaping) {
    assetPath = '/templates/tradie-master/4-craft-landscaping.html';
  } else if (tplKey === 'tradie-luxury' || (!tplKey.startsWith('tradie-') && isTradie && /(build|architect|renov|luxury|home|interior|carpenter)/i.test(searchCtx))) {
    assetPath = '/templates/tradie-master/2-luxury-builder.html';
  } else if (tplKey === 'tradie-b2b' || (!tplKey.startsWith('tradie-') && isTradie && /(tile|tiling|commercial|civil|concret|steel|screed|waterproof|b2b|tool|hardware)/i.test(searchCtx))) {
    assetPath = '/templates/tradie-master/3-b2b-contractor.html';
  } else if (tplKey === 'tradie-emergency') {
    assetPath = '/templates/tradie-master/1-emergency-plumber.html';
  } else if (/(nail|manicure|pedicure|lash|brow|salon|beauty|spa)/i.test(searchCtx)) {
    assetPath = '/templates/nails-atelier.html';
  }

  try {
    const assetOrigin = 'https://wynnpages.com.au';
    let res = await env.ASSETS.fetch(new Request(`${assetOrigin}${assetPath}`));
    if (res && res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (loc) res = await env.ASSETS.fetch(new Request(new URL(loc, assetOrigin).toString()));
    }
    if (!res || !res.ok) {
      const cleanPath = assetPath.replace(/\.html$/i, '');
      res = await env.ASSETS.fetch(new Request(`${assetOrigin}${cleanPath}`));
      if (res && res.status >= 300 && res.status < 400) {
        const loc2 = res.headers.get('location');
        if (loc2) res = await env.ASSETS.fetch(new Request(new URL(loc2, assetOrigin).toString()));
      }
    }
    if (!res || !res.ok) return null;

    // Combine structured lead data passed directly from Admin Import + client metadata + live Google Places fallback
    const extra = richLeadData || {};
    let topReviews = parseTopReviewsList(extra.topReviews, client.customerReviews || extra.customerReviews || '');
    let openingHoursList = Array.isArray(extra.openingHoursList) && extra.openingHoursList.length
      ? extra.openingHoursList
      : (client.openingHours ? String(client.openingHours).split(/\s*\|\s*/).filter(Boolean) : []);
    let rawAddress = String(extra.businessAddress || extra.address || client.businessAddress || client.address || '').trim();
    let rawSuburb = String(extra.suburb || client.suburb || '').trim();
    let rawGoogleMapsUri = String(extra.googleMapsUri || client.googleMapsUri || '').trim();
    let gRating = Number(extra.googleRating || client.googleRating || 0);
    let gReviewCount = Number(extra.googleReviewCount || client.googleReviewCount || 0);
    let placeId = String(extra.googlePlaceId || client.googlePlaceId || '').trim();

    // Auto-enrich directly from Google Places Details API when placeId exists & reviews/hours weren't supplied
    if (placeId && googlePlacesApiKey && (topReviews.length === 0 || openingHoursList.length === 0 || !rawAddress)) {
      const fetched = await fetchGooglePlaceDetailsForHydration(placeId, googlePlacesApiKey);
      if (fetched) {
        if (!rawAddress && fetched.address) rawAddress = fetched.address;
        if (!rawGoogleMapsUri && fetched.googleMapsUri) rawGoogleMapsUri = fetched.googleMapsUri;
        if (!gRating && fetched.rating) gRating = fetched.rating;
        if (!gReviewCount && fetched.reviewCount) gReviewCount = fetched.reviewCount;
        if (topReviews.length === 0 && fetched.topReviews.length) topReviews = fetched.topReviews;
        if (openingHoursList.length === 0 && fetched.openingHoursList.length) openingHoursList = fetched.openingHoursList;
      }
    }

    const escHtml = (s) => String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    let html = await res.text();
    const bizName = String(client.businessName || client.name || slug || 'Your Business').trim();
    const shortBiz = bizName
      .replace(/\s*\b(?:Pty\.?\s*Ltd\.?|Ltd\.?|Limited|Inc\.?|Australia|Aust\.?)\b\.?/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim() || bizName;
    const safeBiz = escHtml(bizName);
    const safeShortBiz = escHtml(shortBiz);
    const initial = (shortBiz.replace(/[^A-Za-z]/g, '').charAt(0) || 'A').toUpperCase();
    const rawPhoneStr = String(client.displayPhone || client.phone || extra.phone || '1300 999 999').trim();
    const digitsOnly = rawPhoneStr.replace(/\D/g, '');
    const dPhone = (digitsOnly.length === 10 && digitsOnly.startsWith('04'))
      ? `${digitsOnly.slice(0, 4)} ${digitsOnly.slice(4, 7)} ${digitsOnly.slice(7)}`
      : (digitsOnly.length === 11 && digitsOnly.startsWith('614')
        ? `0${digitsOnly.slice(2, 5)} ${digitsOnly.slice(5, 8)} ${digitsOnly.slice(8)}`
        : rawPhoneStr);
    const sPhone = dPhone.replace(/[^0-9+]/g, '') || '1300999999';
    const loc = parseAustralianLocationContext(rawAddress, rawSuburb, extra.scannedLocation || '');
    const liveOrigin = `https://${slug}.wynnpages.com.au`;

    const hydratedFields = ['businessName', 'phone', 'region'];

    if (assetPath.includes('tradie-master')) {
      // 1. Sync JS strings & window.ATELIER_CONFIG BEFORE HTML-escaped brand replacements so "&" stays clean in JS/SMS
      const jsShortBiz = shortBiz.replace(/[`$\\]/g, '');
      html = html.replace(/Hi Alder & Stone/g, `Hi ${jsShortBiz}`);
      html = html.replace(/(businessName:\s*)"[^"]*"/, `$1${JSON.stringify(bizName)}`);
      html = html.replace(/(shortName:\s*)"[^"]*"/, `$1${JSON.stringify(shortBiz)}`);
      html = html.replace(/(regionLabel:\s*)"[^"]*"/, `$1${JSON.stringify(loc.regionUpper)}`);
      html = html.replace(/(displayPhone:\s*)"[^"]*"/, `$1${JSON.stringify(dPhone)}`);
      html = html.replace(/(smsPhone:\s*)"[^"]*"/, `$1${JSON.stringify(sPhone)}`);
      html = html.replace(/(licence:\s*)"[^"]*"/, `$1${JSON.stringify(loc.licence)}`);

      // 2. SEO <title>, Meta Description, Canonical, OG & Twitter Tags + Visible Brand Names
      html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeBiz} | Architectural Landscaping &amp; Outdoor Living — ${escHtml(loc.regionName)}</title>`);
      html = html.replace(
        /<meta name="description" content="[^"]*">/i,
        `<meta name="description" content="${safeBiz} — Bespoke landscaping, paving, retaining walls, timber pergolas &amp; outdoor living across ${escHtml(loc.suburb)} &amp; ${escHtml(loc.stateFull)}. Call ${escHtml(dPhone)} for a complimentary site walk.">`
      );
      html = html.replace(/https:\/\/alderstone\.wynnpages\.com\.au\/?/gi, `${liveOrigin}/`);
      html = html.replace(/Alder &amp; Stone Landscapes|Alder & Stone Landscapes/g, safeBiz);
      html = html.replace(/Alder &amp; Stone|Alder & Stone/g, safeShortBiz);
      html = html.replace(/RAPID PLUMBING|AURA ARCHITECTURE|APEX COMM-TILING|ELITE BUILDERS/g, safeShortBiz);
      html = html.replace(/<span class="brand-monogram">A<\/span>/g, `<span class="brand-monogram">${initial}</span>`);

      // 3. Phone & SMS links everywhere
      html = html.replace(/1300 999 999|1800 123 456/g, escHtml(dPhone));
      html = html.replace(/tel:1300999999|tel:1800123456/g, `tel:${sPhone}`);
      html = html.replace(/sms:1300999999|sms:1800123456/g, `sms:${sPhone}`);

      // 4. Location, Region, State & Licensing (Removes fake Alder & Stone #1508429 & adapts to ANY Australian state!)
      html = html.replace(/SOUTH EAST QUEENSLAND/g, escHtml(loc.regionUpper));
      html = html.replace(/South East Queensland/g, escHtml(loc.regionName));
      html = html.replace(/BRISBANE &bull; NOOSA &bull; GOLD COAST/g, loc.eyebrowText);
      html = html.replace(/across Brisbane, Noosa &amp; the Gold Coast/gi, `across ${escHtml(loc.suburb)} &amp; ${escHtml(loc.stateFull)}`);
      html = html.replace(/Brisbane, Noosa &amp; the Gold Coast/gi, `${escHtml(loc.suburb)} &amp; ${escHtml(loc.stateFull)}`);
      html = html.replace(/Trusted across Brisbane, <em>Noosa &amp; the Coast\.<\/em>/i, `Trusted across ${escHtml(loc.suburb)} &amp; <em>${escHtml(loc.stateFull)}.</em>`);
      html = html.replace(/crafted across Queensland\./gi, `crafted across ${escHtml(loc.suburb)} &amp; ${escHtml(loc.stateFull)}.`);
      html = html.replace(/ARCHITECTURAL LANDSCAPING &bull; SEQ/g, `LANDSCAPING &amp; OUTDOOR &bull; ${loc.state}`);
      html = html.replace(/e\.g\. Ascot 4007, New Farm, Noosa Heads\.\.\./g, `e.g. ${escHtml(loc.suburb)}${loc.postcode ? ' ' + loc.postcode : ''} &amp; nearby suburbs...`);

      // Remove fake #1508429 licence & adapt licensing wording accurately to client's state
      html = html.replace(/QBCC Structural Landscape Licence #1508429/g, escHtml(loc.licence));
      html = html.replace(/QBCC Structural Licence #1508429/g, escHtml(loc.licence));
      html = html.replace(/QBCC Licence #1508429/g, escHtml(loc.licence));
      html = html.replace(/active QBCC Structural Landscaping Licence \(#1508429\)/g, `full trade licensing &amp; compliance in ${escHtml(loc.stateFull)}`);
      if (loc.state !== 'QLD') {
        html = html.replace(/QBCC Structural Licence/g, escHtml(loc.licence.replace(' & $20M Insured', '')));
        html = html.replace(/Fixed-Price QBCC Quote/g, 'Fixed-Price Trade Quote');
        html = html.replace(/Concept 3D, QBCC Contract, Full Project Management/g, 'Concept Plan, Fixed Contract &amp; Full Project Management');
        html = html.replace(/licensed QBCC execution/gi, 'licensed trade execution');
        html = html.replace(/a fixed-price QBCC contract/gi, 'an itemised fixed-price contract');
        html = html.replace(/fixed-price QBCC contract/gi, 'itemised fixed-price contract');
        html = html.replace(/an itemised fixed-price QBCC quote/gi, 'an itemised fixed-price quote');
        html = html.replace(/a fixed-price QBCC quote/gi, 'an itemised fixed-price quote');
        html = html.replace(/fixed-price QBCC quote/gi, 'itemised fixed-price quote');
        html = html.replace(/In-house trades &amp; QBCC contract/gi, 'In-house trades &amp; fixed contract');
        html = html.replace(/HIA\/QBCC contract/gi, 'HIA / Master Landscapers contract');
        html = html.replace(/RPEQ structural engineer/gi, 'certified structural engineer');
        html = html.replace(/RPEQ-engineered/gi, 'certified structural');
        html = html.replace(/RPEQ Retaining/gi, 'Engineered Retaining');
        html = html.replace(/RPEQ engineering/gi, 'structural engineering');
        html = html.replace(/Helidon sandstone/gi, 'natural Australian sandstone');
        html = html.replace(/QBCC-licensed/gi, 'fully licensed');
        html = html.replace(/Queensland’s climate|Queensland's climate/gi, `${escHtml(loc.stateFull)}’s climate`);
        html = html.replace(/Queensland turnkey/gi, `${escHtml(loc.stateFull)} turnkey`);
        html = html.replace(/Queensland Pool Safety Standards/gi, `${escHtml(loc.stateFull)} Pool Safety Standards`);
      }

      // 4. Real Google Rating & Review Count in Hero Trust Strip
      if (gRating >= 4.0) {
        const ratingStr = gRating.toFixed(1);
        const countStr = gReviewCount > 0 ? `${gReviewCount} Google Reviews` : 'Verified Google Rating';
        html = html.replace(/4\.9 Google Rating \(80\+ QLD Homes\)/g, `${ratingStr} Google Rating (${countStr})`);
        hydratedFields.push(`rating:${ratingStr}(${gReviewCount})`);
      } else {
        html = html.replace(/4\.9 Google Rating \(80\+ QLD Homes\)/g, `5-Star Craftsmanship (${escHtml(loc.suburb)}, ${loc.state})`);
      }

      // 5. Real Google Maps Reviews (Injects actual homeowner reviews from Google Maps when available!)
      if (topReviews.length >= 1) {
        const gridStyle = topReviews.length === 1
          ? ' style="grid-template-columns: minmax(0, 620px); justify-content: center;"'
          : (topReviews.length === 2 ? ' style="grid-template-columns: repeat(2, minmax(0, 1fr));"' : '');
        const revealDirs = ['fan-left', '', 'fan-right'];
        const reviewsHtml = topReviews.map((rv, idx) => {
          const stars = '&#9733;'.repeat(Math.max(4, Math.min(5, Math.round(rv.rating || 5))));
          let rawQuote = String(rv.text || '').replace(/^["“”]+|["“”]+$/g, '').replace(/\s+/g, ' ').trim();
          if (rawQuote.length >= 245 && !/[.!?…]$/.test(rawQuote)) {
            const cutIdx = rawQuote.lastIndexOf(' ', 240);
            rawQuote = (cutIdx > 120 ? rawQuote.slice(0, cutIdx) : rawQuote.slice(0, 240)).replace(/[,;:\-\s]+$/, '') + '…';
          }
          const cleanQuote = escHtml(rawQuote);
          const cleanAuthor = escHtml(rv.author || 'Local Homeowner');
          const dirAttr = revealDirs[idx] ? `data-reveal="${revealDirs[idx]}"` : 'data-reveal';
          return `          <article class="review-card" ${dirAttr} style="--delay: ${idx * 130}ms;">
            <p class="review-quote">&ldquo;${cleanQuote}&rdquo;</p>
            <div class="review-meta">
              <div>
                <strong>${cleanAuthor}</strong>
                <span>Verified Google Review &bull; ${escHtml(loc.suburb)}, ${loc.state}</span>
              </div>
              <span class="gold-stars" aria-label="${rv.rating || 5} stars">${stars}</span>
            </div>
          </article>`;
        }).join('\n\n');

        html = html.replace(
          /<div class="reviews-grid">[\s\S]*?<\/div>\s*<\/div>\s*<\/section>/,
          `<div class="reviews-grid"${gridStyle}>\n${reviewsHtml}\n        </div>\n      </div>\n    </section>`
        );
        hydratedFields.push(`reviews:${topReviews.length}`);
      } else {
        // Adapt fallback testimonial suburbs to client's real suburb & state if no text reviews were returned
        html = html.replace(/our Ascot street/g, `our ${escHtml(loc.suburb)} street`);
        html = html.replace(/Ascot, QLD/g, `${escHtml(loc.suburb)}, ${loc.state}`);
        html = html.replace(/Bulimba, QLD/g, `${escHtml(loc.hubs[0] || loc.suburb)}, ${loc.state}`);
        html = html.replace(/Noosa Heads, QLD/g, `${escHtml(loc.hubs[1] || loc.suburb)}, ${loc.state}`);
      }

      // 6. Real Service Regions + Address + Opening Hours + Google Maps/Social Links in Footer
      const regionLines = [
        `<p>${escHtml(loc.suburb)}${loc.postcode ? ' ' + escHtml(loc.postcode) : ''} &amp; Immediate Surrounds</p>`,
        `<p>Greater ${escHtml(loc.hubs[0])} Residential Corridors</p>`,
        `<p>${escHtml(loc.hubs[1] || loc.stateFull)} &amp; Surrounding Suburbs</p>`,
        rawAddress ? `<p style="font-size:12px;color:var(--ink-muted);margin-top:6px;">Base: ${escHtml(rawAddress.replace(/,\s*Australia$/i, ''))}</p>` : ''
      ].filter(Boolean).join('\n          ');

      html = html.replace(
        /(<div class="footer-col">\s*<h4>Service Regions<\/h4>)[\s\S]*?(<\/div>)/,
        `$1\n          ${regionLines}\n        $2`
      );

      const compactHours = compactOpeningHoursLines(openingHoursList);
      const hoursHtml = compactHours.length
        ? compactHours.map((h) => `<p>${h}</p>`).join('\n          ')
        : `<p>Monday &ndash; Friday: 7:00 am &ndash; 5:00 pm</p>\n          <p>Saturday: By Appointment / Site Walks</p>`;
      if (compactHours.length) hydratedFields.push(`hours:${compactHours.length}`);

      const socialFooterLinks = [];
      if (rawGoogleMapsUri) {
        socialFooterLinks.push(`<a href="${escHtml(rawGoogleMapsUri)}" target="_blank" rel="noopener noreferrer" style="color:var(--terracotta);font-weight:600;">Google Business Profile &nearr;</a>`);
        hydratedFields.push('googleMapsLink');
      }
      const fbUrl = String(extra.facebookUrl || client.facebookUrl || '').trim();
      const igUrl = String(extra.instagramUrl || client.instagramUrl || '').trim();
      if (fbUrl) socialFooterLinks.push(`<a href="${escHtml(fbUrl)}" target="_blank" rel="noopener noreferrer">Facebook Page &nearr;</a>`);
      if (igUrl) socialFooterLinks.push(`<a href="${escHtml(igUrl)}" target="_blank" rel="noopener noreferrer">Instagram &nearr;</a>`);

      html = html.replace(
        /(<div class="footer-col">\s*<h4>Studio &amp; Site Desk<\/h4>)[\s\S]*?(<\/div>)/,
        `$1\n          <a href="tel:${sPhone}">Telephone: ${escHtml(dPhone)}</a>\n          <a href="sms:${sPhone}">SMS Site Plans / Photos: ${escHtml(dPhone)}</a>\n          ${hoursHtml}${socialFooterLinks.length ? '\n          ' + socialFooterLinks.join('\n          ') : ''}\n        $2`
      );

      // 7. Update JSON-LD Structured Data cleanly with real Google Business details
      const jsonLdObj = {
        '@context': 'https://schema.org',
        '@type': 'HomeAndConstructionBusiness',
        name: bizName,
        url: `${liveOrigin}/`,
        image: 'https://wynnpages.com.au/assets/atelier/tradie-landscaping/og-alder-stone.jpg?v=20261214v2',
        description: `Bespoke landscaping, paving, retaining walls, timber pergolas & outdoor living in ${loc.suburb}, ${loc.state}.`,
        telephone: dPhone,
        priceRange: '$$$',
        currenciesAccepted: 'AUD',
        address: {
          '@type': 'PostalAddress',
          streetAddress: rawAddress ? rawAddress.replace(/,\s*Australia$/i, '') : `${loc.suburb}, ${loc.state}`,
          addressLocality: loc.suburb,
          addressRegion: loc.state,
          ...(loc.postcode ? { postalCode: loc.postcode } : {}),
          addressCountry: 'AU'
        },
        areaServed: [loc.suburb, ...loc.hubs.filter((h) => h.toLowerCase() !== loc.suburb.toLowerCase())],
        ...(rawGoogleMapsUri ? { sameAs: [rawGoogleMapsUri, fbUrl, igUrl].filter(Boolean) } : {}),
        ...(gRating >= 4.0 && gReviewCount > 0 ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: gRating.toFixed(1),
            reviewCount: String(gReviewCount)
          }
        } : {})
      };
      html = html.replace(
        /<script type="application\/ld\+json">[\s\S]*?<\/script>/i,
        `<script type="application/ld+json">\n${JSON.stringify(jsonLdObj, null, 2)}\n  </script>`
      );
    } else {
      const pal = ['01', '02', '03', '04', '05'].includes(tplKey.replace('nails-', '')) ? tplKey.replace('nails-', '') : '01';
      html = html.replace(/data-palette="0[1-5]"/, `data-palette="${pal}"`);
      html = html.replace(/(salonName:\s*)"[^"]*"/, `$1${JSON.stringify(bizName)}`);
      html = html.replace(/(monogram:\s*)"[^"]*"/, `$1${JSON.stringify(initial)}`);
      if (dPhone) html = html.replace(/(displayPhone:\s*)"[^"]*"/, `$1${JSON.stringify(dPhone)}`);
      if (sPhone) html = html.replace(/(smsPhone:\s*)"[^"]*"/, `$1${JSON.stringify(sPhone)}`);
    }

    const nowIso = new Date().toISOString();
    const robotsTxt = `User-agent: *\nAllow: /\n\nSitemap: ${liveOrigin}/sitemap.xml\n`;
    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${liveOrigin}/</loc>\n    <lastmod>${nowIso.slice(0, 10)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`;

    const kvWrites = [
      env.WYNN_KV.put(`site_asset:${slug}:/index.html`, html, {
        metadata: { mimeType: 'text/html; charset=utf-8', size: html.length, updatedAt: nowIso }
      }),
      env.WYNN_KV.put(`site_asset:${slug}:/robots.txt`, robotsTxt, {
        metadata: { mimeType: 'text/plain; charset=utf-8', size: robotsTxt.length, updatedAt: nowIso }
      }),
      env.WYNN_KV.put(`site_asset:${slug}:/sitemap.xml`, sitemapXml, {
        metadata: { mimeType: 'application/xml; charset=utf-8', size: sitemapXml.length, updatedAt: nowIso }
      })
    ];
    if (assetPath.includes('4-craft-landscaping')) {
      const favSvg = buildLandscapingCrestFaviconSvg();
      kvWrites.push(env.WYNN_KV.put(`site_asset:${slug}:/favicon.svg`, favSvg, {
        metadata: { mimeType: 'image/svg+xml', size: favSvg.length, updatedAt: nowIso }
      }));
    }
    kvWrites.push(env.WYNN_KV.put(`site_meta:${slug}`, JSON.stringify({
      slug,
      customerId: client.id || '',
      businessName: bizName,
      industry: isLandscaping ? 'landscaping' : (client.industry || ''),
      template: assetPath.includes('4-craft-landscaping') ? 'tradie-craft-landscaping' : (tplKey || 'tradie-craft-landscaping'),
      palette: tplKey || (isLandscaping ? 'tradie-craft-landscaping' : (isTradie ? 'tradie-emergency' : '01')),
      hydratedFields,
      uploadedAt: nowIso,
      filesCount: assetPath.includes('4-craft-landscaping') ? 4 : 3,
      filesList: assetPath.includes('4-craft-landscaping')
        ? ['/index.html', '/favicon.svg', '/robots.txt', '/sitemap.xml']
        : ['/index.html', '/robots.txt', '/sitemap.xml']
    })));
    await Promise.all(kvWrites);
    return { html, hydratedFields, slug, demoUrl: liveOrigin };
  } catch (_) {
    return null;
  }
}

async function serveClientSpecialSeoOrAsset({ slug, client, reqPath, url, request, env, ctx, stripeSecretKey, isLiveDomain, isPathDemo, forceBar }) {
  const cleanSlug = slugifyName(slug);
  const baseOrigin = isPathDemo && cleanSlug ? `https://${cleanSlug}.wynnpages.com.au` : url.origin;

  // 1. HTML pages from KV
  if (env && env.WYNN_KV && cleanSlug && (reqPath === '/index.html' || reqPath.endsWith('.html'))) {
    let rawHtml = await env.WYNN_KV.get(`site_asset:${cleanSlug}:${reqPath}`, 'text');
    let resolvedClient = client || null;
    if (!resolvedClient) {
      const dbCheck = getD1(env);
      if (dbCheck) {
        await ensureD1Schema(env);
        let d1Row = await dbCheck.prepare('SELECT * FROM clients WHERE LOWER(demo_slug) = LOWER(?) LIMIT 1').bind(cleanSlug).first().catch(() => null);
        if (!d1Row && cleanSlug.length >= 6) {
          d1Row = await dbCheck.prepare('SELECT * FROM clients WHERE LOWER(demo_slug) LIKE LOWER(?) LIMIT 1').bind(`${cleanSlug}%`).first().catch(() => null);
        }
        if (d1Row) {
          let parsedMeta = {};
          if (d1Row.metadata_json) {
            try { parsedMeta = JSON.parse(d1Row.metadata_json) || {}; } catch (_) {}
          }
          resolvedClient = {
            ...parsedMeta,
            id: d1Row.id || parsedMeta.id,
            businessName: parsedMeta.businessName || d1Row.business_name || d1Row.name || cleanSlug,
            name: parsedMeta.name || d1Row.name || d1Row.business_name || cleanSlug,
            phone: parsedMeta.phone || d1Row.phone || '',
            displayPhone: parsedMeta.displayPhone || d1Row.phone || '',
            demoSlug: d1Row.demo_slug || parsedMeta.demoSlug || cleanSlug,
            paymentStatus: d1Row.payment_status || parsedMeta.paymentStatus,
            stage: d1Row.stage || parsedMeta.stage,
            liveUrl: d1Row.live_url || parsedMeta.liveUrl
          };
        }
      }
    }
    if (!resolvedClient && stripeSecretKey) {
      resolvedClient = await findCustomerBySlugOrId(slug, stripeSecretKey);
    }
    if (!rawHtml && reqPath === '/index.html' && resolvedClient && !isLiveDomain) {
      const hydrated = await hydrateAndStoreTemplateOnServer({
        env,
        requestUrl: url.toString(),
        client: resolvedClient,
        templateKey: resolvedClient.demoPalette,
        googlePlacesApiKey: (env && env.GOOGLE_PLACES_API_KEY) || ''
      });
      if (hydrated && hydrated.html) rawHtml = hydrated.html;
    }
    if (rawHtml) {
      const STUDIO_SHOWCASE_SLUGS = new Set(['alderstone']);
      const isStudioShowcase = STUDIO_SHOWCASE_SLUGS.has(cleanSlug);

      // CRITICAL PROTECTION: Never serve orphaned demo HTML if the client was deleted from CRM & Stripe
      if (!isLiveDomain && !resolvedClient && !isStudioShowcase) {
        runInBg(ctx, purgeDemoSiteAssetsFromKv(env, cleanSlug));
        return null;
      }

      const isPaid = isStudioShowcase || (resolvedClient && (resolvedClient.paymentStatus === 'paid' || resolvedClient.stage === 'launched'));
      const bypass = url.searchParams.get('preview') || url.searchParams.get('admin') || url.searchParams.get('unlocked');
      const isDealExpired = !isStudioShowcase && resolvedClient && (resolvedClient.dealStatus === 'expired' || resolvedClient.dealStatus === 'purged');
      if (!isLiveDomain && !isPaid && isDealExpired && !bypass) {
        return new Response(buildExpiredDemoHtml(resolvedClient), {
          status: 403,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
            'Pragma': 'no-cache',
            'Expires': '0',
            'X-Robots-Tag': 'noindex, nofollow'
          }
        });
      }

      let finalHtml = ensureClientHtmlSeoTags(rawHtml, resolvedClient, url, isPathDemo, cleanSlug);
      const barParam = String(url.searchParams.get('bar') || '').toLowerCase();
      const hasBarPreview = ['1', 'deal', 'last24', 'paid'].includes(barParam) || Boolean(forceBar);
      if (!isLiveDomain && (!isStudioShowcase || hasBarPreview) && (!resolvedClient || resolvedClient.stage !== 'launched' || hasBarPreview)) {
        let barClient = { ...(resolvedClient || { businessName: slug, demoSlug: cleanSlug }) };
        // Studio QA preview overrides (?bar=deal, ?bar=last24, ?bar=paid) to inspect every funnel stage live
        if (barParam === 'deal') {
          barClient.paymentStatus = 'unpaid';
          barClient.stage = 'outbound_pitched';
          barClient.dealStatus = 'flash_deal';
          barClient.dealExpiresAt = new Date(Date.now() + 71 * 3600 * 1000).toISOString();
        } else if (barParam === 'last24') {
          barClient.paymentStatus = 'unpaid';
          barClient.stage = 'outbound_pitched';
          barClient.dealStatus = 'flash_deal';
          barClient.dealExpiresAt = new Date(Date.now() + 14 * 3600 * 1000).toISOString();
        } else if (barParam === 'paid') {
          barClient.paymentStatus = 'paid';
          barClient.stage = 'outbound_paid';
        }
        finalHtml = injectClaimBarIntoHtml(finalHtml, barClient);
      }
      return new Response(finalHtml, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      });
    }
  }

  // 2. Per-Client /robots.txt (Google Search Console ready)
  if (reqPath === '/robots.txt') {
    if (env && env.WYNN_KV && cleanSlug) {
      const customRobots = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/robots.txt`, 'text');
      if (customRobots) {
        return new Response(customRobots, {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
        });
      }
    }
    return new Response(buildClientRobotsTxt(baseOrigin), {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
    });
  }

  // 3. Per-Client /sitemap.xml (Google Search Console ready)
  if (reqPath === '/sitemap.xml') {
    if (env && env.WYNN_KV && cleanSlug) {
      const customSitemap = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/sitemap.xml`, 'text');
      if (customSitemap) {
        return new Response(customSitemap, {
          status: 200,
          headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
        });
      }
      const meta = await env.WYNN_KV.get(`site_meta:${cleanSlug}`, 'json').catch(() => null);
      return new Response(buildClientSitemapXml(baseOrigin, meta), {
        status: 200,
        headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
      });
    }
    return new Response(buildClientSitemapXml(baseOrigin, null), {
      status: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
    });
  }

  // 4. Per-Client Bespoke Favicon (/favicon.svg, /favicon.png, /favicon.ico, /apple-touch-icon.png)
  if (
    reqPath === '/favicon.svg' ||
    reqPath === '/favicon.png' ||
    reqPath === '/favicon.ico' ||
    reqPath === '/apple-touch-icon.png'
  ) {
    if (env && env.WYNN_KV && cleanSlug) {
      const directObj = await env.WYNN_KV.getWithMetadata(`site_asset:${cleanSlug}:${reqPath}`, 'arrayBuffer');
      if (directObj && directObj.value) {
        const mime = (directObj.metadata && directObj.metadata.mimeType) || getMimeType(reqPath);
        return new Response(directObj.value, {
          status: 200,
          headers: { 'Content-Type': mime, 'Cache-Control': 'public, max-age=0, must-revalidate' }
        });
      }
      if (reqPath !== '/favicon.svg') {
        const pngFallback = await env.WYNN_KV.getWithMetadata(`site_asset:${cleanSlug}:/favicon.png`, 'arrayBuffer');
        if (pngFallback && pngFallback.value) {
          return new Response(pngFallback.value, {
            status: 200,
            headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=0, must-revalidate' }
          });
        }
      }
      const svgStored = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/favicon.svg`, 'text');
      if (svgStored) {
        return new Response(svgStored, {
          status: 200,
          headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=0, must-revalidate' }
        });
      }
    }
    const meta = (env && env.WYNN_KV && cleanSlug)
      ? await env.WYNN_KV.get(`site_meta:${cleanSlug}`, 'json').catch(() => null)
      : null;
    const resolvedClient = client || ((!meta || !meta.businessName) && stripeSecretKey ? await findCustomerBySlugOrId(slug, stripeSecretKey) : null);
    const bizName = (meta && meta.businessName) || (resolvedClient && (resolvedClient.businessName || resolvedClient.name)) || slug || 'Atelier';
    const palette = (meta && meta.palette) || '01';
    return new Response(buildClientMonogramFaviconSvg(bizName, palette), {
      status: 200,
      headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' }
    });
  }

  // 5. Per-Client Social Share Image (/og-share.jpg -> 1200x630 JPEG)
  if (reqPath === '/og-share.jpg') {
    let meta = null;
    if (env && env.WYNN_KV && cleanSlug) {
      const ogObj = await env.WYNN_KV.getWithMetadata(`site_asset:${cleanSlug}:/og-share.jpg`, 'arrayBuffer');
      if (ogObj && ogObj.value) {
        return new Response(ogObj.value, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' }
        });
      }
      meta = await env.WYNN_KV.get(`site_meta:${cleanSlug}`, 'json').catch(() => null);
    }
    // Industry & palette-matched JPEG fallback so social shares never 404 or show mismatched industry art
    const isLandscapingSite = cleanSlug === 'alderstone' ||
      (meta && /landscap|tradie|craft-landscaping|outdoor/i.test(`${meta.template || ''} ${meta.industry || ''} ${meta.niche || ''}`));
    const pal = (meta && ['02', '03', '04', '05'].includes(meta.palette)) ? meta.palette : '01';
    const fallbackAssetPath = isLandscapingSite
      ? '/assets/atelier/tradie-landscaping/og-alder-stone.jpg'
      : (pal === '01' ? '/assets/atelier/nails/hero-sanctuary.jpg' : `/assets/atelier/nails/p${pal}/hero.jpg`);
    const fallbackUrl = new URL(fallbackAssetPath, 'https://wynnpages.com.au');
    if (env && env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(new Request(fallbackUrl.toString()));
      if (assetRes.ok) {
        return new Response(assetRes.body, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' }
        });
      }
    }
    return Response.redirect(`https://wynnpages.com.au${fallbackAssetPath}`, 302);
  }

  // 6. Standard KV static assets
  if (env && env.WYNN_KV && cleanSlug) {
    const assetObj = await env.WYNN_KV.getWithMetadata(`site_asset:${cleanSlug}:${reqPath}`, 'arrayBuffer');
    if (assetObj && assetObj.value) {
      const mimeType = (assetObj.metadata && assetObj.metadata.mimeType) || getMimeType(reqPath);
      return new Response(assetObj.value, {
        status: 200,
        headers: { 'Content-Type': mimeType, 'Cache-Control': 'public, max-age=0, must-revalidate' }
      });
    }
  }

  return null;
}

async function uploadStripeFile(fileObj, stripeSecretKey) {
  if (!fileObj || !fileObj.dataUrl || typeof fileObj.dataUrl !== 'string') {
    return null;
  }
  try {
    const matches = fileObj.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!matches) return null;
    const mimeType = matches[1] || 'application/octet-stream';
    const base64Data = matches[2];
    const binaryStr = atob(base64Data);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    const formData = new FormData();
    formData.append('purpose', 'dispute_evidence');
    const blob = new Blob([bytes], { type: mimeType });
    formData.append('file', blob, fileObj.name || 'upload.bin');

    const res = await fetch('https://files.stripe.com/v1/files', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${stripeSecretKey}`
      },
      body: formData
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.id || null;
  } catch (e) {
    return null;
  }
}

async function uploadGoogleDriveFile(fileObj, folderName, webhookUrl) {
  if (!webhookUrl || !fileObj || !fileObj.dataUrl || typeof fileObj.dataUrl !== 'string') {
    return null;
  }
  try {
    const matches = fileObj.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!matches) return null;
    const mimeType = matches[1] || 'application/octet-stream';
    const base64Data = matches[2];
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderName: folderName || 'WynnPages Client Assets',
        fileName: fileObj.name || 'upload.bin',
        mimeType,
        base64Data
      })
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return {
      fileUrl: data.fileUrl || data.url || '',
      folderUrl: data.folderUrl || ''
    };
  } catch (e) {
    return null;
  }
}

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

const DEFAULT_CF_NAMESERVERS = 'olga.ns.cloudflare.com, toby.ns.cloudflare.com';

async function getValidCloudflareToken(env, forceRefresh = false, tokenOverride = '') {
  if (tokenOverride && tokenOverride.trim()) return tokenOverride.trim();
  if (env && env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_API_TOKEN.trim()) {
    return env.CLOUDFLARE_API_TOKEN.trim();
  }
  if (!env || !env.WYNN_KV) return null;

  const directToken = await env.WYNN_KV.get('cf_api_token');
  if (directToken && directToken.trim()) return directToken.trim();

  let state = await env.WYNN_KV.get('cf_oauth_state', 'json').catch(() => null);
  if (!state || !state.accessToken) return null;

  const isStale = !state.updatedAt || (Date.now() - state.updatedAt > 30 * 60 * 1000);
  if ((forceRefresh || isStale) && state.refreshToken) {
    try {
      const tokenParams = new URLSearchParams();
      tokenParams.append('grant_type', 'refresh_token');
      tokenParams.append('refresh_token', state.refreshToken);
      tokenParams.append('client_id', '54d11594-84e4-41aa-b438-e81b8fa78ee7');
      const refreshRes = await fetch('https://dash.cloudflare.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams.toString()
      });
      if (refreshRes.ok) {
        const refreshData = await refreshRes.json().catch(() => ({}));
        if (refreshData.access_token) {
          state = {
            accessToken: refreshData.access_token,
            refreshToken: refreshData.refresh_token || state.refreshToken,
            updatedAt: Date.now()
          };
          await env.WYNN_KV.put('cf_oauth_state', JSON.stringify(state));
        }
      }
    } catch (_) { }
  }
  return state.accessToken ? state.accessToken.trim() : null;
}

async function removeCloudflareWorkerDomain(rawHostname, env, tokenOverride = '') {
  const host = rawHostname.includes('.') ? rawHostname : `${slugifyName(rawHostname)}.wynnpages.com.au`;
  if (!host || host === 'wynnpages.com.au' || host === 'www.wynnpages.com.au') return false;
  const accountId = '8daebe5da641a8b2fc3185586ba888e2';

  try {
    let accessToken = await getValidCloudflareToken(env, false, tokenOverride);
    if (!accessToken) return false;

    async function tryList(token) {
      return fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/domains`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
    }

    let res = await tryList(accessToken);
    if (!res.ok) {
      accessToken = await getValidCloudflareToken(env, true, tokenOverride);
      if (accessToken) res = await tryList(accessToken);
    }

    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));
    const domains = data.result || [];
    const match = domains.find(d => d.hostname === host);
    if (match && match.id) {
      const delRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/domains/${match.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      return delRes.ok;
    }
  } catch (e) {
    // Non-blocking
  }
  return false;
}

async function ensureCloudflareSubdomain(rawSlug, env, tokenOverride = '') {
  const slug = slugifyName(rawSlug);
  if (!slug || slug === 'www' || !env || !env.WYNN_KV) return false;
  const hostname = `${slug}.wynnpages.com.au`;
  const accountId = '8daebe5da641a8b2fc3185586ba888e2';
  const zoneId = '51b59bcb624848db459c145765a5b108';

  try {
    const alreadyDone = await env.WYNN_KV.get(`sub_${slug}`);
    if (alreadyDone === '1') return true;

    let accessToken = await getValidCloudflareToken(env, false, tokenOverride);
    if (!accessToken) return false;

    async function tryAttach(token) {
      return fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/domains`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          zone_id: zoneId,
          hostname,
          service: 'wynnpages',
          environment: 'production'
        })
      });
    }

    let res = await tryAttach(accessToken);
    if (!res.ok) {
      accessToken = await getValidCloudflareToken(env, true, tokenOverride);
      if (accessToken) res = await tryAttach(accessToken);
    }

    if (res.ok) {
      await env.WYNN_KV.put(`sub_${slug}`, '1');
      return true;
    }
  } catch (e) {
    // Non-blocking
  }
  return false;
}

async function ensureCustomLiveDomainOnCloudflare(rawDomain, env, tokenOverride = '') {
  const rootDomain = extractCleanHost(rawDomain);
  if (
    !rootDomain ||
    !rootDomain.includes('.') ||
    rootDomain.endsWith('wynnpages.com.au') ||
    rootDomain.endsWith('pages.dev') ||
    rootDomain.endsWith('workers.dev') ||
    !env ||
    !env.WYNN_KV
  ) {
    return { attached: false, reason: 'skipped' };
  }

  const accountId = '8daebe5da641a8b2fc3185586ba888e2';
  try {
    let accessToken = await getValidCloudflareToken(env, false, tokenOverride);
    if (!accessToken) {
      return {
        attached: false,
        reason: 'no_token',
        rootDomain,
        nameservers: DEFAULT_CF_NAMESERVERS
      };
    }

    let zoneRes = await fetch(
      `https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(rootDomain)}`,
      { headers: { 'Authorization': `Bearer ${accessToken}` } }
    );
    if (!zoneRes.ok) {
      accessToken = await getValidCloudflareToken(env, true, tokenOverride);
      if (accessToken) {
        zoneRes = await fetch(
          `https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(rootDomain)}`,
          { headers: { 'Authorization': `Bearer ${accessToken}` } }
        );
      }
    }
    const zoneData = await zoneRes.json().catch(() => ({}));
    let zoneObj = zoneData.result && zoneData.result[0];

    // If the client's domain is not in Cloudflare yet, automatically add the Zone to Cloudflare!
    if (!zoneObj || !zoneObj.id) {
      let createZoneRes = await fetch('https://api.cloudflare.com/client/v4/zones', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: rootDomain,
          account: { id: accountId },
          type: 'full'
        })
      });
      if (!createZoneRes.ok) {
        accessToken = await getValidCloudflareToken(env, true, tokenOverride);
        if (accessToken) {
          createZoneRes = await fetch('https://api.cloudflare.com/client/v4/zones', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              name: rootDomain,
              account: { id: accountId },
              type: 'full'
            })
          });
        }
      }
      const createZoneData = await createZoneRes.json().catch(() => ({}));
      if (createZoneData && createZoneData.result && createZoneData.result.id) {
        zoneObj = createZoneData.result;
      }
    }

    if (!zoneObj || !zoneObj.id) {
      return {
        attached: false,
        reason: 'zone_pending_registration',
        rootDomain,
        nameservers: DEFAULT_CF_NAMESERVERS
      };
    }

    const nameservers = (Array.isArray(zoneObj.name_servers) && zoneObj.name_servers.length)
      ? zoneObj.name_servers.join(', ')
      : DEFAULT_CF_NAMESERVERS;
    const hostnames = [rootDomain, `www.${rootDomain}`];
    for (const h of hostnames) {
      await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/domains`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          zone_id: zoneObj.id,
          hostname: h,
          service: 'wynnpages',
          environment: 'production'
        })
      });
    }
    await env.WYNN_KV.put(`livedom_${rootDomain}`, '1');
    return {
      attached: true,
      rootDomain,
      zoneId: zoneObj.id,
      zoneStatus: zoneObj.status || 'pending',
      nameservers
    };
  } catch (e) {
    return {
      attached: false,
      reason: e.message,
      rootDomain,
      nameservers: DEFAULT_CF_NAMESERVERS
    };
  }
}

async function findStripeCustomerByEmail(email, stripeSecretKey) {
  if (!email) return null;
  const res = await fetch(
    `https://api.stripe.com/v1/customers?email=${encodeURIComponent(email)}&limit=1`,
    {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${stripeSecretKey}` }
    }
  );
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return data.data && data.data.length > 0 ? data.data[0] : null;
}

function getIndustryNicheTerms(industry) {
  const ind = (industry || '').toLowerCase();
  if (/(nail|beauty|hair|barber|lash|spa|massage|skin|wellness)/.test(ind)) {
    return { noun: 'salon', sponsorship: 'Atelier Sponsorship' };
  }
  if (/(cafe|coffee|restaurant|bakery|bar|bistro|dining|eatery|pizza)/.test(ind)) {
    return { noun: 'venue', sponsorship: 'Studio Sponsorship' };
  }
  if (/(plumb|electr|tradie|builder|paint|carpenter|roof|cleaning|solar|hvac|landscap)/.test(ind)) {
    return { noun: 'business', sponsorship: 'Studio Sponsorship' };
  }
  if (/(clinic|dental|chiro|physio|health|medical|doctor|vet)/.test(ind)) {
    return { noun: 'practice', sponsorship: 'Studio Sponsorship' };
  }
  if (/(boutique|fashion|retail|store|shop|florist)/.test(ind)) {
    return { noun: 'boutique', sponsorship: 'Studio Sponsorship' };
  }
  return { noun: 'business', sponsorship: 'Studio Sponsorship' };
}

async function runScheduledAutopilot(env, options = {}) {
  const force = Boolean(options.force);
  const { cfg } = await loadSyncedRuntime(env);
  if (!cfg.stripeSecretKey) {
    return { ok: false, error: 'Chưa cấu hình Stripe API Key' };
  }

  let settings = { enabled: true, autoSms: true, autoDeal: true, autoExpire: true };
  const dbAp = getD1(env);
  if (dbAp) {
    await ensureD1Schema(env);
    const apRow = await dbAp.prepare('SELECT value FROM settings WHERE key = ?').bind('studio_autopilot_settings').first().catch(() => null);
    if (apRow && apRow.value) {
      try { settings = { ...settings, ...JSON.parse(apRow.value) }; } catch (_) {}
    } else if (env && env.WYNN_KV) {
      const saved = await env.WYNN_KV.get('studio_autopilot_settings', 'json').catch(() => null);
      if (saved && typeof saved === 'object') {
        settings = { ...settings, ...saved };
        await dbAp.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING')
          .bind('studio_autopilot_settings', JSON.stringify(settings), new Date().toISOString()).run().catch(() => {});
      }
    }
  } else if (env && env.WYNN_KV) {
    const saved = await env.WYNN_KV.get('studio_autopilot_settings', 'json').catch(() => null);
    if (saved && typeof saved === 'object') {
      settings = { ...settings, ...saved };
    }
  }

  if (!settings.enabled && !force) {
    return { ok: true, skipped: true, reason: 'Cloud Autopilot đang tắt' };
  }

  let allCustomers = [];
  try {
    let hasMore = true;
    let startingAfter = null;
    while (hasMore && allCustomers.length < 250) {
      let fetchUrl = 'https://api.stripe.com/v1/customers?limit=100';
      if (startingAfter) fetchUrl += `&starting_after=${encodeURIComponent(startingAfter)}`;
      const cRes = await fetch(fetchUrl, {
        headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
      });
      if (!cRes.ok) break;
      const cData = await cRes.json();
      const list = Array.isArray(cData.data) ? cData.data : [];
      allCustomers.push(...list);
      hasMore = cData.has_more && list.length > 0;
      if (list.length > 0) startingAfter = list[list.length - 1].id;
    }
  } catch (err) {
    return { ok: false, error: `Failed to fetch Stripe customers: ${err.message}` };
  }

  const reports = [];
  const updatedClients = [];
  let smsSentCount = 0;
  let dealActivatedCount = 0;
  let expiredCount = 0;
  let scannedCount = 0;

  async function patchCustAndSync(custId, uP) {
    const pRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(custId)}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: uP.toString()
    }).catch(() => null);
    if (pRes && pRes.ok) {
      const updated = formatCustomerRecord(await pRes.json());
      if (updated) {
        await upsertD1Client(env, updated);
        updatedClients.push(updated);
      }
      return updated;
    }
    return null;
  }

  const getClientLocalAuTime = (client, nowMs) => {
    const loc = parseAustralianLocationContext(client.businessAddress || '', client.suburb || '', '');
    const tzMap = {
      QLD: 'Australia/Brisbane',
      NSW: 'Australia/Sydney',
      ACT: 'Australia/Sydney',
      VIC: 'Australia/Melbourne',
      TAS: 'Australia/Hobart',
      SA: 'Australia/Adelaide',
      WA: 'Australia/Perth',
      NT: 'Australia/Darwin'
    };
    const tz = tzMap[loc.state] || 'Australia/Brisbane';
    try {
      const parts = new Intl.DateTimeFormat('en-AU', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
        hour12: false
      }).formatToParts(new Date(nowMs));
      const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0) % 24;
      const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
      const weekday = String(parts.find((p) => p.type === 'weekday')?.value || '');
      const minutesOfDay = hour * 60 + minute;
      return {
        state: loc.state,
        tz,
        hour,
        minute,
        weekday,
        minutesOfDay,
        // Tradie Golden Window: 5:30 PM – 7:30 PM local time (off the tools, relaxing on the couch!)
        isPitchGoldenHour: minutesOfDay >= (17 * 60 + 30) && minutesOfDay <= (19 * 60 + 30),
        // Follow-up Golden Window: 5:00 PM – 7:45 PM local time
        isFollowupGoldenHour: minutesOfDay >= (17 * 60) && minutesOfDay <= (19 * 60 + 45)
      };
    } catch (_) {
      return { state: 'QLD', tz: 'Australia/Brisbane', hour: 18, minute: 0, weekday: 'Thu', minutesOfDay: 1080, isPitchGoldenHour: true, isFollowupGoldenHour: true };
    }
  };

  let scheduledPitchDispatched = 0;

  for (const rawCust of allCustomers) {
    const c = formatCustomerRecord(rawCust);
    if (!c) continue;
    const isOutbound = c.source === 'admin_lead_hunter' || c.source === 'outbound_admin' || c.outboundPitched || c.isOutboundLead || Boolean(c.demoUrl || c.brandedDemoUrl);
    const isPaid = c.paymentStatus === 'paid' || c.stage === 'launched' || c.stage === 'site_launched' || Boolean(c.launchedAt);
    if (!isOutbound || isPaid) continue;
    if (c.smsOptOut === true || c.smsReplyStatus === 'opt_out') continue;
    const isTurbo = c.turboTestMode === true;
    if (c.nurtureAutoEnabled === false && !isTurbo) continue;

    const sentTime = c.sequenceStartedAt || c.demoSentAt || c.fbPitchedAt;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const localAu = getClientLocalAuTime(c, now);

    // Phase 0: Scheduled Local-Timezone Golden-Hour Auto-Pitch (Step 1)
    // Fires automatically between 17:30 and 19:30 in THAT tradie's own AU state timezone (max 2/tick for natural pacing!)
    if (!sentTime) {
      if (c.scheduledPitchAfter && c.phone && settings.autoSms && cfg.clicksendApiKey && scheduledPitchDispatched < 2) {
        const afterMs = new Date(c.scheduledPitchAfter).getTime();
        if (Number.isFinite(afterMs) && now >= afterMs && localAu.isPitchGoldenHour) {
          const biz0 = c.businessName || c.name || 'your business';
          const demoUrl0 = c.demoUrl || c.brandedDemoUrl || (c.demoSlug ? `https://${c.demoSlug}.wynnpages.com.au` : `https://${c.id}.wynnpages.com.au`);
          const abVar0 = ['A', 'B', 'C'].includes(String(c.smsAbVariant || '').toUpperCase()) ? String(c.smsAbVariant).toUpperCase() : 'A';
          const pitchSms0 = buildNurtureStepSms({
            stepKey: 'step1',
            biz: biz0,
            demoUrl: demoUrl0,
            views: 0,
            client: c,
            hasTwoWayNumber: Boolean(cfg.clicksendOutboundFrom),
            abVariant: abVar0
          });
          const smsRes0 = await sendClickSendSms({ to: c.phone, message: pitchSms0, cfg, senderMode: 'outbound' });
          if (smsRes0 && smsRes0.sent) {
            scheduledPitchDispatched++;
            smsSentCount++;
            const uP0 = new URLSearchParams();
            uP0.append('metadata[demo_sent_at]', nowIso);
            uP0.append('metadata[sequence_started_at]', nowIso);
            uP0.append('metadata[step1_sent_at]', nowIso);
            uP0.append('metadata[stage]', 'outbound_pitched');
            uP0.append('metadata[nurture_step]', 'aussie_pitch');
            uP0.append('metadata[sms_ab_variant]', abVar0);
            uP0.append('metadata[scheduled_pitch_after]', '');
            uP0.append('metadata[channel_mode]', 'sms');
            uP0.append('metadata[deal_status]', 'standard');
            uP0.append('metadata[last_sms_log]', `OK (${smsRes0.to || c.phone}) [aussie_pitch:${abVar0}:auto_${localAu.state}] @ ${nowIso}`.slice(0, 480));
            await patchCustAndSync(c.id, uP0);
            await recordSmsHistory({
              customerId: c.id,
              env,
              stripeSecretKey: cfg.stripeSecretKey,
              type: 'aussie_pitch',
              to: c.phone,
              text: pitchSms0,
              status: true,
              reason: `Auto Golden Hour ${localAu.hour}:${String(localAu.minute).padStart(2, '0')} ${localAu.state} [Mẫu ${abVar0}]`
            });
            await notifyTelegramAutomatedComms({
              env,
              ctx: options.ctx || null,
              client: c,
              triggerType: 'autopilot_scheduled_step1',
              icon: '⏰',
              title: `⏰ [Auto Giờ Vàng ${localAu.hour}:${String(localAu.minute).padStart(2, '0')} ${localAu.state} • Mẫu ${abVar0}] Đã gửi Bước 1 tới ${biz0}`,
              messageTypeLabel: `Tự động gửi trong khung giờ vàng 17:30–19:30 địa phương (A/B Mẫu ${abVar0})`,
              views: 0,
              smsSent: true,
              smsTo: smsRes0.to || c.phone,
              smsText: pitchSms0,
              waitForTelegram: true
            });
            reports.push(`[Auto Giờ Vàng ${localAu.state} • Mẫu ${abVar0}] Đã gửi Bước 1 tới ${biz0}`);
          }
        }
      }
      continue;
    }

    scannedCount++;
    const sentTimeMs = typeof sentTime === 'number' ? (sentTime < 1e11 ? sentTime * 1000 : sentTime) : new Date(sentTime).getTime();
    if (!sentTimeMs || isNaN(sentTimeMs)) continue;
    const elapsedMs = Math.max(0, now - sentTimeMs);
    const daysElapsed = elapsedMs / (1000 * 3600 * 24);
    const minsElapsed = elapsedMs / (1000 * 60);
    const biz = c.businessName || c.name || 'Boutique';
    const demoUrl = c.demoUrl || c.brandedDemoUrl || (c.demoSlug ? `https://${c.demoSlug}.wynnpages.com.au` : `https://${c.id}.wynnpages.com.au`);
    const isFbMode = c.channelMode === 'facebook' || !c.phone;
    const alertedList = String(c.fbAlertedSteps || '').split(',').map(s => s.trim()).filter(Boolean);
    // For real SMS clients (non-turbo, non-manual-force), hold automated Steps 2/3/4 until the tradie's local 17:00–19:45 window!
    if (!isTurbo && !force && !isFbMode && !localAu.isFollowupGoldenHour) continue;

    const parseMs = (val) => {
      if (!val) return 0;
      const t = typeof val === 'number' ? (val < 1e11 ? val * 1000 : val) : new Date(val).getTime();
      return (t && !isNaN(t)) ? t : 0;
    };
    const rawStep2Ms = parseMs(c.step2SentAt);
    const rawStep3Ms = parseMs(c.step3SentAt || c.dealActivatedAt);
    const rawStep4Ms = parseMs(c.step4SentAt);

    // Ignore stale step timestamps from an older test cycle if sequenceStartedAt was restarted more recently
    const step2SentMs = (rawStep2Ms && rawStep2Ms >= sentTimeMs - 5000) ? rawStep2Ms : 0;
    const step3SentMs = (rawStep3Ms && rawStep3Ms >= sentTimeMs - 5000) ? rawStep3Ms : 0;
    const step4SentMs = (rawStep4Ms && rawStep4Ms >= sentTimeMs - 5000) ? rawStep4Ms : 0;

    const step2Done = Boolean(step2SentMs) || c.nurtureStep === 'day3_reminder' || c.nurtureStep === 'aussie_followup_views' || c.nurtureStep === 'followup_views' || (isFbMode && alertedList.includes('day3'));
    const step3Done = Boolean(step3SentMs) || (c.dealStatus === 'flash_deal' && (!isFbMode || c.nurtureStep === 'day7_deal_active' || alertedList.includes('day6'))) || c.nurtureStep === 'aussie_flash_deal_299';
    const step4Done = Boolean(step4SentMs) || c.nurtureStep === 'day9_warning' || (isFbMode && alertedList.includes('day9'));
    let step5Done = Boolean(c.step5LockedAt) || c.dealStatus === 'expired' || c.dealStatus === 'purged';

    // 0. Auto-Heal Step-Skipping Bug: If a client (e.g. cus_VVRo44StsdaaN / cafe) jumped to Step 5 expired before Steps 2, 3, or 4 were sent, reset its prematurely locked state so the sequence runs sequentially
    const skippedPriorSteps = !step2Done || !step3Done || !step4Done;
    if (
      c.dealStatus !== 'purged' &&
      skippedPriorSteps &&
      (step5Done || c.nurtureStep === 'demo_expired' || c.nurtureStep === 'done_expired' || c.id === 'cus_VVRo44StsdaaN' || c.demoSlug === 'cafe')
    ) {
      if (step5Done || c.nurtureStep === 'demo_expired' || c.nurtureStep === 'done_expired') {
        const healParams = new URLSearchParams();
        const restoredDealStatus = step3Done ? 'flash_deal' : 'standard';
        const restoredNurtureStep = step4Done
          ? 'day9_warning'
          : (step3Done ? 'day7_deal_active' : (step2Done ? 'day3_reminder' : 'aussie_pitch'));
        healParams.append('metadata[deal_status]', restoredDealStatus);
        healParams.append('metadata[step5_locked_at]', '');
        healParams.append('metadata[deal_expires_at]', step3Done ? new Date(now + 72 * 3600 * 1000).toISOString() : '');
        healParams.append('metadata[nurture_step]', restoredNurtureStep);
        await patchCustAndSync(c.id, healParams);
        c.dealStatus = restoredDealStatus;
        c.step5LockedAt = '';
        c.nurtureStep = restoredNurtureStep;
        step5Done = false;
        reports.push(`[Auto-Heal] Khôi phục trạng thái nhảy cóc Step 5 cho: ${biz}`);
      }
    }

    // 1. Step 2: Day 3 / T+15m (Follow-up) — MUST run first if unsent!
    const step2Due = !step2Done && (isTurbo ? minsElapsed >= 15 : daysElapsed >= 2.6);
    if (step2Due && c.dealStatus !== 'expired' && c.dealStatus !== 'purged') {
      const cleanSlugD3 = slugifyName(c.demoSlug || c.businessName || c.name || '');
      let d3Views = Number(c.demoViewCount || 0);
      if (dbAp) {
        const r3 = await dbAp.prepare('SELECT view_count FROM clients WHERE id = ?').bind(c.id).first().catch(() => null);
        if (r3 && r3.view_count) d3Views = Math.max(d3Views, Number(r3.view_count));
      }
      if (env && env.WYNN_KV && cleanSlugD3) {
        const kv3 = await env.WYNN_KV.get(`demo_views:${cleanSlugD3}`, 'json').catch(() => null);
        if (kv3 && kv3.viewCount) d3Views = Math.max(d3Views, Number(kv3.viewCount));
      }

      if (isFbMode) {
        if (c.fbDueStep !== 'day3' || !alertedList.includes('day3')) {
          const nextAlerted = Array.from(new Set([...alertedList, 'day3'])).join(',');
          const uP = new URLSearchParams();
          uP.append('metadata[fb_due_step]', 'day3');
          uP.append('metadata[fb_alerted_steps]', nextAlerted);
          uP.append('metadata[step2_sent_at]', nowIso);
          await patchCustAndSync(c.id, uP);
          if (!alertedList.includes('day3')) {
            await recordStudioActivity(env, {
              type: 'fb_due_day3',
              icon: '💬',
              title: `Đến hạn nhắn Facebook Bước 2 (Hỏi thăm): ${biz}`,
              message: `Đã đến ${isTurbo ? 'phút 15 (chạy thử)' : 'ngày thứ 3'} cho khách Facebook "${biz}" (${d3Views} lượt xem mẫu Web). Hãy mở trang quản trị, bấm vào Bước 2 để chép lời hỏi thăm và gửi qua Messenger.`,
              clientName: biz,
              slug: c.demoSlug || ''
            }, options.ctx);
          }
          reports.push(`[${isTurbo ? 'Phút 15' : 'Ngày 3'} - FB] Nhắc Admin gửi FB hỏi thăm (${d3Views} views): ${biz}`);
        }
        continue;
      } else if ((settings.autoSms || force || isTurbo) && ((c.phone && cfg.clicksendApiKey) || (c.email && cfg.resendApiKey))) {
        const reminderMsg = buildNurtureStepSms({ stepKey: 'step2', biz, demoUrl, views: d3Views, client: c, hasTwoWayNumber: Boolean(cfg.clicksendOutboundFrom) });
        let smsRes = { sent: false, reason: c.phone ? 'Chưa cấu hình ClickSend' : 'Chưa có SĐT' };
        if (c.phone && cfg.clicksendApiKey) {
          smsRes = await sendClickSendSms(c.phone, reminderMsg, cfg, { senderMode: 'outbound' });
        }
        let emailSent = false;
        let emailRes = { sent: false, reason: c.email ? 'Chưa cấu hình Resend' : 'Chưa có Email' };
        let mailPayload = null;
        if (c.email && cfg.resendApiKey) {
          mailPayload = buildNurtureStepEmail({ stepKey: 'step2', client: c, demoUrl, views: d3Views });
          if (mailPayload) {
            const mRes = await sendResendEmail({ to: c.email, subject: mailPayload.subject, html: mailPayload.html, cfg }).catch((e) => ({ sent: false, reason: e.message }));
            if (mRes) emailRes = mRes;
            emailSent = Boolean(mRes && mRes.sent);
          }
        }
        const uP = new URLSearchParams();
        uP.append('metadata[nurture_step]', 'day3_reminder');
        uP.append('metadata[step2_sent_at]', nowIso);
        uP.append('metadata[fb_due_step]', '');
        if (c.phone && smsRes) uP.append('metadata[last_sms_log]', `${smsRes.sent ? 'OK' : 'ERR'} (${c.phone}) [day3_reminder] @ ${nowIso}`.slice(0, 480));
        if (emailSent) uP.append('metadata[last_email_log]', `OK (${c.email}) [day3_reminder] @ ${nowIso}`.slice(0, 480));
        await patchCustAndSync(c.id, uP);
        if (c.phone) {
          await recordSmsHistory({
            customerId: c.id,
            env,
            stripeSecretKey: cfg.stripeSecretKey,
            type: 'day3_reminder',
            to: c.phone,
            text: reminderMsg,
            status: smsRes.sent,
            reason: smsRes.reason
          });
        }
        await notifyTelegramAutomatedComms({
          env,
          ctx: options.ctx || null,
          client: c,
          triggerType: 'autopilot_step2',
          icon: isTurbo ? '⚡' : '🤖',
          title: `${isTurbo ? '⚡ [Chạy thử phút 15 — Bước 2]' : '🤖 [Tự động ngày 3 — Bước 2]'} Đã gửi tin hỏi thăm tới ${biz}`,
          messageTypeLabel: Number(d3Views || 0) >= 2
            ? 'Bước 2 — Hỏi thăm & hướng dẫn chỉnh sửa sau 3 ngày (Khách đã mở xem mẫu Web)'
            : 'Bước 2 — Tin nhắc nhẹ xem mẫu Web sau 3 ngày (Khách chưa mở xem)',
          views: d3Views,
          smsSent: Boolean(smsRes && smsRes.sent),
          smsSkippedReason: smsRes && smsRes.reason,
          smsTo: (smsRes && smsRes.to) || c.phone,
          smsText: reminderMsg,
          emailSent,
          emailSkippedReason: emailRes && emailRes.reason,
          emailTo: c.email,
          emailSubject: (mailPayload && mailPayload.subject) || '',
          waitForTelegram: true
        });
        if (smsRes.sent) smsSentCount++;
        reports.push(`[${isTurbo ? 'Phút 15' : 'Ngày 3'}] Gửi SMS${emailSent ? '+Email' : ''} Hỏi thăm (${d3Views} views): ${biz}`);
        continue;
      }
    }

    // 2. Step 3: Day 6 / T+30m (Flash Deal 50% $299 AUD / 72h Activation) — ONLY after Step 2 is done!
    const minsSinceStep2 = step2SentMs ? (now - step2SentMs) / (1000 * 60) : minsElapsed;
    const daysSinceStep2 = step2SentMs ? (now - step2SentMs) / (1000 * 3600 * 24) : daysElapsed;
    const step3Due = step2Done && !step3Done && (
      isTurbo
        ? (step2SentMs ? minsSinceStep2 >= 15 : minsElapsed >= 30)
        : (step2SentMs ? daysSinceStep2 >= 2.6 : daysElapsed >= 5.6)
    );
    if (step3Due && c.dealStatus !== 'expired' && c.dealStatus !== 'purged') {
      if (settings.autoDeal || force || isTurbo) {
        const dealExpiresAt = new Date(now + 72 * 3600 * 1000).toISOString();
        const uP = new URLSearchParams();
        uP.append('metadata[deal_status]', 'flash_deal');
        uP.append('metadata[deal_activated_at]', nowIso);
        uP.append('metadata[deal_expires_at]', dealExpiresAt);
        uP.append('metadata[step3_sent_at]', nowIso);

        if (isFbMode) {
          const nextAlerted = Array.from(new Set([...alertedList, 'day6'])).join(',');
          uP.append('metadata[fb_due_step]', 'day6');
          uP.append('metadata[fb_alerted_steps]', nextAlerted);
          await patchCustAndSync(c.id, uP);
          dealActivatedCount++;
          if (!alertedList.includes('day6')) {
            await recordStudioActivity(env, {
              type: 'fb_due_day6',
              icon: '⚡',
              title: `Đã giảm giá còn $299 AUD & đến hạn nhắn Facebook Bước 3: ${biz}`,
              message: `Trang mẫu của "${biz}" đã tự động giảm còn $299 AUD (trong 72 giờ). Hãy mở trang quản trị bấm Bước 3 để chép tin nhắn ưu đãi 50% và gửi qua Messenger.`,
              clientName: biz,
              slug: c.demoSlug || '',
              waitForTelegram: true
            }, options.ctx);
          }
          reports.push(`[${isTurbo ? 'Phút 30' : 'Ngày 6'} - FB] Hạ Demo $299 AUD (72h) + Nhắc Admin gửi FB: ${biz}`);
          continue;
        }

        uP.append('metadata[nurture_step]', 'day7_deal_active');
        uP.append('metadata[fb_due_step]', '');
        let smsSent = false;
        let dealMsg = buildNurtureStepSms({ stepKey: 'step3', biz, demoUrl, client: c, hasTwoWayNumber: Boolean(cfg.clicksendOutboundFrom) });
        let smsRes = { sent: false, reason: c.phone ? 'Chưa cấu hình ClickSend' : 'Chưa có SĐT' };
        if ((settings.autoSms || force || isTurbo) && c.phone && cfg.clicksendApiKey) {
          smsRes = await sendClickSendSms(c.phone, dealMsg, cfg, { senderMode: 'outbound' });
          smsSent = Boolean(smsRes && smsRes.sent);
          if (smsSent) smsSentCount++;
          if (smsRes) uP.append('metadata[last_sms_log]', `${smsRes.sent ? 'OK' : 'ERR'} (${c.phone}) [day7_deal] @ ${nowIso}`.slice(0, 480));
        }
        let emailSent = false;
        let emailRes = { sent: false, reason: c.email ? 'Chưa cấu hình Resend' : 'Chưa có Email' };
        let mailPayload = null;
        if (c.email && cfg.resendApiKey) {
          mailPayload = buildNurtureStepEmail({ stepKey: 'step3', client: c, demoUrl });
          if (mailPayload) {
            const mRes = await sendResendEmail({ to: c.email, subject: mailPayload.subject, html: mailPayload.html, cfg }).catch((e) => ({ sent: false, reason: e.message }));
            if (mRes) emailRes = mRes;
            emailSent = Boolean(mRes && mRes.sent);
            if (emailSent) uP.append('metadata[last_email_log]', `OK (${c.email}) [day7_deal] @ ${nowIso}`.slice(0, 480));
          }
        }
        await patchCustAndSync(c.id, uP);
        if (c.phone && smsRes) {
          await recordSmsHistory({
            customerId: c.id,
            env,
            stripeSecretKey: cfg.stripeSecretKey,
            type: 'day7_deal',
            to: c.phone,
            text: dealMsg,
            status: smsRes.sent,
            reason: smsRes.reason
          });
        }
        await notifyTelegramAutomatedComms({
          env,
          ctx: options.ctx || null,
          client: c,
          triggerType: 'autopilot_step3_deal299',
          icon: '🔥',
          title: `${isTurbo ? '⚡ [Chạy thử phút 30 — Bước 3]' : '🔥 [Tự động ngày 6/7 — Bước 3]'} Đã giảm giá 50% ($299 AUD) & gửi tin tới ${biz}`,
          messageTypeLabel: 'Bước 3 — Tin nhắn ưu đãi giảm 50% còn $299 AUD (áp dụng 72 giờ)',
          views: Number(c.demoViewCount || 0),
          smsSent,
          smsSkippedReason: smsRes && smsRes.reason,
          smsTo: (smsRes && smsRes.to) || c.phone,
          smsText: dealMsg,
          emailSent,
          emailSkippedReason: emailRes && emailRes.reason,
          emailTo: c.email,
          emailSubject: (mailPayload && mailPayload.subject) || '',
          extraNote: `Ưu đãi $299 AUD hết hạn lúc: ${formatAuDateTime(new Date(dealExpiresAt), AU_TIMEZONE)}`,
          waitForTelegram: true
        });
        dealActivatedCount++;
        reports.push(`[${isTurbo ? 'Phút 30' : 'Ngày 6'}] Kích hoạt Deal 50% ($299 AUD / 72h)${smsSent ? ' + gửi SMS' : ''}${emailSent ? '+Email' : ''}: ${biz}`);
        continue;
      }
    }

    // 3. Step 4: Day 9 / T+45m (24h Final Warning) — ONLY after Steps 2 & 3 are done!
    const minsSinceStep3 = step3SentMs ? (now - step3SentMs) / (1000 * 60) : minsElapsed;
    const daysSinceStep3 = step3SentMs ? (now - step3SentMs) / (1000 * 3600 * 24) : daysElapsed;
    const step4Due = step2Done && step3Done && !step4Done && (
      isTurbo
        ? (step3SentMs ? minsSinceStep3 >= 15 : minsElapsed >= 45)
        : (step3SentMs ? daysSinceStep3 >= 2.5 : daysElapsed >= 8.6)
    );
    if (step4Due && c.dealStatus !== 'expired' && c.dealStatus !== 'purged') {
      if (isFbMode) {
        if (c.fbDueStep !== 'day9' || !alertedList.includes('day9')) {
          const nextAlerted = Array.from(new Set([...alertedList, 'day9'])).join(',');
          const uP = new URLSearchParams();
          uP.append('metadata[fb_due_step]', 'day9');
          uP.append('metadata[fb_alerted_steps]', nextAlerted);
          uP.append('metadata[step4_sent_at]', nowIso);
          await patchCustAndSync(c.id, uP);
          if (!alertedList.includes('day9')) {
            await recordStudioActivity(env, {
              type: 'fb_due_day9',
              icon: '💬',
              title: `Đến hạn nhắn Facebook Bước 4 (Nhắc 24 giờ cuối): ${biz}`,
              message: `Đã đến ${isTurbo ? 'phút 45 (chạy thử)' : 'ngày thứ 9'} cho khách Facebook "${biz}". Hãy mở trang quản trị bấm Bước 4 để chép tin nhắn nhắc 24 giờ cuối và gửi qua Messenger.`,
              clientName: biz,
              slug: c.demoSlug || '',
              waitForTelegram: true
            }, options.ctx);
          }
          reports.push(`[${isTurbo ? 'Phút 45' : 'Ngày 9'} - FB] Nhắc Admin gửi tin 24h cuối: ${biz}`);
        }
        continue;
      } else if ((settings.autoSms || force || isTurbo) && ((c.phone && cfg.clicksendApiKey) || (c.email && cfg.resendApiKey))) {
        const warningMsg = buildNurtureStepSms({ stepKey: 'step4', biz, demoUrl, client: c, hasTwoWayNumber: Boolean(cfg.clicksendOutboundFrom) });
        let smsRes = { sent: false, reason: c.phone ? 'Chưa cấu hình ClickSend' : 'Chưa có SĐT' };
        if (c.phone && cfg.clicksendApiKey) {
          smsRes = await sendClickSendSms(c.phone, warningMsg, cfg, { senderMode: 'outbound' });
        }
        let emailSent = false;
        let emailRes = { sent: false, reason: c.email ? 'Chưa cấu hình Resend' : 'Chưa có Email' };
        let mailPayload = null;
        if (c.email && cfg.resendApiKey) {
          mailPayload = buildNurtureStepEmail({ stepKey: 'step4', client: c, demoUrl });
          if (mailPayload) {
            const mRes = await sendResendEmail({ to: c.email, subject: mailPayload.subject, html: mailPayload.html, cfg }).catch((e) => ({ sent: false, reason: e.message }));
            if (mRes) emailRes = mRes;
            emailSent = Boolean(mRes && mRes.sent);
          }
        }
        const uP = new URLSearchParams();
        uP.append('metadata[nurture_step]', 'day9_warning');
        uP.append('metadata[step4_sent_at]', nowIso);
        uP.append('metadata[fb_due_step]', '');
        if (c.phone && smsRes) uP.append('metadata[last_sms_log]', `${smsRes.sent ? 'OK' : 'ERR'} (${c.phone}) [day9_warning] @ ${nowIso}`.slice(0, 480));
        if (emailSent) uP.append('metadata[last_email_log]', `OK (${c.email}) [day9_warning] @ ${nowIso}`.slice(0, 480));
        await patchCustAndSync(c.id, uP);
        if (c.phone) {
          await recordSmsHistory({
            customerId: c.id,
            env,
            stripeSecretKey: cfg.stripeSecretKey,
            type: 'day9_warning',
            to: c.phone,
            text: warningMsg,
            status: smsRes.sent,
            reason: smsRes.reason
          });
        }
        await notifyTelegramAutomatedComms({
          env,
          ctx: options.ctx || null,
          client: c,
          triggerType: 'autopilot_step4_warning',
          icon: '⏳',
          title: `${isTurbo ? '⚡ [Chạy thử phút 45 — Bước 4]' : '⏳ [Tự động ngày 9 — Bước 4]'} Đã gửi tin nhắc 24 giờ cuối tới ${biz}`,
          messageTypeLabel: 'Bước 4 — Tin nhắn nhắc lần cuối trước khi đóng trang xem trước (Ngày 9)',
          views: Number(c.demoViewCount || 0),
          smsSent: Boolean(smsRes && smsRes.sent),
          smsSkippedReason: smsRes && smsRes.reason,
          smsTo: (smsRes && smsRes.to) || c.phone,
          smsText: warningMsg,
          emailSent,
          emailSkippedReason: emailRes && emailRes.reason,
          emailTo: c.email,
          emailSubject: (mailPayload && mailPayload.subject) || '',
          waitForTelegram: true
        });
        if (smsRes.sent) smsSentCount++;
        reports.push(`[${isTurbo ? 'Phút 45' : 'Ngày 9'}] Gửi SMS${emailSent ? '+Email' : ''} Cảnh báo 24h cuối: ${biz}`);
        continue;
      }
    }

    // 4. Step 5: Day 10+ / T+60m (Hard Expire Demo) — ONLY after Steps 2, 3, and 4 have all been sent!
    const minsSinceStep4 = step4SentMs ? (now - step4SentMs) / (1000 * 60) : minsElapsed;
    const daysSinceStep4 = step4SentMs ? (now - step4SentMs) / (1000 * 3600 * 24) : daysElapsed;
    const hasActiveSelfUnlockWindow = (c.nurtureStep === 'self_unlocked_48h' || c.nurtureStep === 'restored') && c.dealExpiresAt && new Date(c.dealExpiresAt).getTime() > now;
    const step5Due = step2Done && step3Done && step4Done && !step5Done && !hasActiveSelfUnlockWindow && (
      isTurbo
        ? (step4SentMs ? minsSinceStep4 >= 15 : minsElapsed >= 60)
        : (step4SentMs ? daysSinceStep4 >= 0.9 : daysElapsed >= 9.8)
    );
    if (step5Due) {
      if (settings.autoExpire || force || isTurbo) {
        const uP = new URLSearchParams();
        uP.append('metadata[deal_status]', 'expired');
        uP.append('metadata[deal_expires_at]', nowIso);
        uP.append('metadata[step5_locked_at]', nowIso);
        uP.append('metadata[nurture_step]', 'demo_expired');
        uP.append('metadata[fb_due_step]', '');
        await patchCustAndSync(c.id, uP);
        expiredCount++;
        await recordStudioActivity(env, {
          type: 'demo_expired',
          icon: '🔒',
          title: `Đã tự động khoá mẫu Web (${isTurbo ? 'Chạy thử phút 60' : 'Hết hạn ngày 10'}): ${biz}`,
          message: `Trang mẫu (${demoUrl}) đã tự động đóng tạm thời sau khi kết thúc chu kỳ gửi tin chăm sóc.`,
          clientName: biz,
          slug: c.demoSlug || '',
          waitForTelegram: true
        }, options.ctx);
        reports.push(`[${isTurbo ? 'Phút 60' : `Ngày ${Math.round(daysElapsed)}`}] Khoá Demo 403: ${biz}`);
        continue;
      }
    }
  }

  if (updatedClients.length > 0) {
    runInBg(options.ctx, syncClientsKvSnapshot(env));
  }

  const lastRunRecord = {
    timestamp: new Date().toISOString(),
    scannedCount,
    smsSentCount,
    dealActivatedCount,
    expiredCount,
    reports: reports.slice(0, 50)
  };
  if (dbAp) {
    if (force || smsSentCount > 0 || dealActivatedCount > 0 || expiredCount > 0 || updatedClients.length > 0) {
      await dbAp.prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
      ).bind('studio_autopilot_last_run', JSON.stringify(lastRunRecord), new Date().toISOString()).run().catch(() => {});
    }
  } else if (env && env.WYNN_KV && (force || smsSentCount > 0 || dealActivatedCount > 0 || expiredCount > 0 || updatedClients.length > 0)) {
    await env.WYNN_KV.put('studio_autopilot_last_run', JSON.stringify(lastRunRecord)).catch(() => {});
  }

  return { ok: true, settings, lastRun: lastRunRecord, updatedClients };
}

let _lastBgSchedulerTickMs = 0;
let _applePayDomainAssocText = '';
const _pmdEnsuredDomains = new Set();

async function fetchStripeApplePayDomainAssoc() {
  if (_applePayDomainAssocText) return _applePayDomainAssocText;
  const res = await fetch('https://stripe.com/files/apple-pay/apple-developer-merchantid-domain-association', {
    cf: { cacheEverything: true, cacheTtl: 86400 }
  }).catch(() => null);
  if (res && res.ok) {
    const txt = await res.text();
    if (txt && txt.length > 100) {
      _applePayDomainAssocText = txt;
      return txt;
    }
  }
  return '';
}

async function ensureStripePaymentMethodDomain(cfg, domainName = 'wynnpages.com.au', forceValidate = false) {
  const cleanDomain = String(domainName || 'wynnpages.com.au').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (!cfg || !cfg.stripeSecretKey || !cleanDomain || cleanDomain === 'localhost' || cleanDomain.endsWith('.workers.dev')) {
    return { ok: false, skipped: true, reason: 'Invalid domain or missing Stripe key' };
  }
  const authHeader = { 'Authorization': `Bearer ${cfg.stripeSecretKey}` };
  let pmd = null;

  const listRes = await fetch(`https://api.stripe.com/v1/payment_method_domains?domain_name=${encodeURIComponent(cleanDomain)}&limit=5`, {
    headers: authHeader
  }).catch(() => null);
  if (listRes && listRes.ok) {
    const listJson = await listRes.json().catch(() => ({}));
    if (Array.isArray(listJson.data) && listJson.data.length > 0) {
      pmd = listJson.data[0];
    }
  }

  if (!pmd) {
    const createRes = await fetch('https://api.stripe.com/v1/payment_method_domains', {
      method: 'POST',
      headers: {
        ...authHeader,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ domain_name: cleanDomain, enabled: 'true' }).toString()
    }).catch(() => null);
    if (createRes) {
      const createdJson = await createRes.json().catch(() => ({}));
      if (!createRes.ok) {
        return { ok: false, error: (createdJson.error && createdJson.error.message) || 'Failed to register payment method domain', raw: createdJson };
      }
      pmd = createdJson;
    }
  } else if (!pmd.enabled) {
    const enableRes = await fetch(`https://api.stripe.com/v1/payment_method_domains/${encodeURIComponent(pmd.id)}`, {
      method: 'POST',
      headers: {
        ...authHeader,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ enabled: 'true' }).toString()
    }).catch(() => null);
    if (enableRes && enableRes.ok) {
      pmd = await enableRes.json().catch(() => pmd);
    }
  }

  if (pmd && pmd.id) {
    const apActive = pmd.apple_pay && pmd.apple_pay.status === 'active';
    const gpActive = pmd.google_pay && pmd.google_pay.status === 'active';
    if (forceValidate || !apActive || !gpActive) {
      const valRes = await fetch(`https://api.stripe.com/v1/payment_method_domains/${encodeURIComponent(pmd.id)}/validate`, {
        method: 'POST',
        headers: authHeader
      }).catch(() => null);
      if (valRes) {
        const valJson = await valRes.json().catch(() => ({}));
        if (valRes.ok && valJson.id) {
          pmd = valJson;
        } else {
          return { ok: false, domain: pmd, validationError: (valJson.error && valJson.error.message) || 'Domain validation failed', rawValidation: valJson };
        }
      }
    }
  }

  return { ok: Boolean(pmd && pmd.id), domain: pmd };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 0. Apple Pay Domain Verification File (Required for Stripe Apple Pay & Google Pay Domain Validation)
    if (url.pathname === '/.well-known/apple-developer-merchantid-domain-association') {
      const assocText = await fetchStripeApplePayDomainAssoc();
      if (!assocText) {
        return new Response('Unable to fetch Apple Pay domain association', { status: 502 });
      }
      return new Response(assocText, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    // 1. CORS Preflight
    // Handle CORS preflight globally (supports REST + Stripe webhook)
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, x-admin-key, stripe-signature'
        }
      });
    }

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-admin-key, stripe-signature',
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache'
    };

    const { cfg: syncedCfg } = await loadSyncedRuntime(env);
    let runtimeCreds = syncedCfg;
    const cfg = syncedCfg;

    // 1b. Background Auto-Scheduler Tick (throttled once per 60s via memory + D1 rate lock so scheduled SMS & 5-step sequence fire even when admin.html is closed)
    if (url.pathname !== '/api/run-scheduled-sms' && Date.now() - _lastBgSchedulerTickMs >= 60000) {
      _lastBgSchedulerTickMs = Date.now();
      runInBg(ctx, (async () => {
        try {
          const acquired = await acquireD1RateLock(env, 'bg_auto_scheduler_60s', 55);
          if (!acquired) return;
          await Promise.allSettled([
            processDueScheduledSms(env, ctx),
            runScheduledAutopilot(env, { force: false, fromPing: true, ctx })
          ]);
        } catch (_) {}
      })());
    }

    // 1a. Wildcard Subdomain Demo (`https://lushnailbar.wynnpages.com.au`), Clean Path (`/d/lushnailbar`), & Custom Official Client Domains
    const hostLower = url.hostname.toLowerCase();
    const isSubdomainDemo =
      hostLower.endsWith('.wynnpages.com.au') &&
      hostLower !== 'wynnpages.com.au' &&
      hostLower !== 'www.wynnpages.com.au';
    const isPathDemo = url.pathname.startsWith('/d/') && url.pathname.length > 3;
    const isCustomClientDomain =
      !hostLower.endsWith('wynnpages.com.au') &&
      !hostLower.endsWith('.workers.dev') &&
      !hostLower.endsWith('.pages.dev') &&
      hostLower !== 'localhost' &&
      hostLower !== '127.0.0.1';

    if (isCustomClientDomain && !url.pathname.startsWith('/api/')) {
      const liveClient = await findCustomerByLiveDomain(hostLower, cfg.stripeSecretKey);
      if (liveClient) {
        const reqPath = url.pathname === '/' || url.pathname === '' ? '/index.html' : url.pathname;
        if (liveClient.demoSlug) {
          const kvOrSeoRes = await serveClientSpecialSeoOrAsset({
            slug: liveClient.demoSlug,
            client: liveClient,
            reqPath,
            url,
            request,
            env,
            ctx,
            stripeSecretKey: cfg.stripeSecretKey,
            isLiveDomain: true,
            isPathDemo: false,
            forceBar: false
          });
          if (kvOrSeoRes) return kvOrSeoRes;
        }
        return serveLiveClientSite(liveClient, request, url);
      }
    }

    if ((isSubdomainDemo || isPathDemo) && !url.pathname.startsWith('/api/')) {
      let targetSlug = '';
      let reqPath = url.pathname;
      if (isSubdomainDemo) {
        targetSlug = hostLower.replace(/\.wynnpages\.com\.au$/i, '');
        if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
      } else {
        const sub = url.pathname.replace(/^\/d\//i, '');
        const firstSlash = sub.indexOf('/');
        if (firstSlash === -1) {
          targetSlug = sub;
          reqPath = '/index.html';
        } else {
          targetSlug = sub.slice(0, firstSlash);
          reqPath = sub.slice(firstSlash);
          if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
        }
      }

      const barMode = String(url.searchParams.get('bar') || '').toLowerCase();
      const forceBar = ['1', 'deal', 'last24', 'paid'].includes(barMode);
      const kvOrSeoRes = await serveClientSpecialSeoOrAsset({
        slug: targetSlug,
        client: null,
        reqPath,
        url,
        request,
        env,
        ctx,
        stripeSecretKey: cfg.stripeSecretKey,
        isLiveDomain: false,
        isPathDemo,
        forceBar
      });
      if (kvOrSeoRes) return kvOrSeoRes;

      // If not in KV, fall back to existing iframe preview for root
      if (reqPath === '/index.html' || reqPath === '/') {
        const client = await findCustomerBySlugOrId(targetSlug, cfg.stripeSecretKey);
        if (client) {
          if (client.stage === 'launched' && client.liveUrl && !forceBar) {
            const cleanLive = client.liveUrl.startsWith('http') ? client.liveUrl : `https://${client.liveUrl}`;
            return Response.redirect(cleanLive, 302);
          }
          const isPaid = (client.paymentStatus === 'paid' || client.stage === 'launched');
          const bypass = url.searchParams.get('preview') || url.searchParams.get('admin') || url.searchParams.get('unlocked');
          const isDealExpired = (client.dealStatus === 'expired' || client.dealStatus === 'purged');
          if (!isPaid && isDealExpired && !bypass) {
            return new Response(buildExpiredDemoHtml(client), {
              status: 403,
              headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
                'Pragma': 'no-cache',
                'Expires': '0',
                'X-Robots-Tag': 'noindex, nofollow'
              }
            });
          }
          let html = '';
          if (client.stage === 'launched' && !forceBar) {
            html = buildCleanLiveHtml(client, url.origin);
          } else {
            const autoHydrated = await hydrateAndStoreTemplateOnServer({
              env,
              requestUrl: url.toString(),
              client,
              templateKey: client.demoPalette,
              googlePlacesApiKey: (env && env.GOOGLE_PLACES_API_KEY) || ''
            });
            if (autoHydrated && autoHydrated.html) {
              const seoHtml = ensureClientHtmlSeoTags(autoHydrated.html, client, url, isPathDemo, targetSlug);
              html = injectClaimBarIntoHtml(seoHtml, client);
            } else {
              html = buildBrandedPreviewHtml(client, { bypass: Boolean(bypass) });
            }
          }
          return new Response(html, {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
              'Pragma': 'no-cache',
              'Expires': '0'
            }
          });
        }
      }

      // If this is a subdomain demo, NEVER allow unhandled assets to fall through to env.ASSETS (which triggers Cloudflare 403 Forbidden)
      if (isSubdomainDemo) {
        if (reqPath === '/index.html' || reqPath === '/') {
          return new Response(buildExpiredDemoHtml({ businessName: targetSlug }), {
            status: 403,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
              'Pragma': 'no-cache',
              'Expires': '0',
              'X-Robots-Tag': 'noindex, nofollow'
            }
          });
        }
        return new Response('Asset not found', {
          status: 404,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0'
          }
        });
      }
    }

    // 1-redirect. Permanent 301 Redirect deprecated /demo-success to modern Haute Couture /revision portal
    if (url.pathname === '/demo-success' || url.pathname === '/demo-success.html') {
      const cid = url.searchParams.get('cid') || '';
      const email = url.searchParams.get('email') || '';
      const sessionId = url.searchParams.get('session_id') || '';
      const target = `/revision?cid=${encodeURIComponent(cid)}&email=${encodeURIComponent(email)}&session_id=${encodeURIComponent(sessionId)}`;
      return Response.redirect(new URL(target, url.origin).toString(), 301);
    }

    // 1-admin. Clean Studio Command Center Route: /admin is served directly by Cloudflare Assets (Clean URLs) with no-store headers
    if (url.pathname === '/admin') {
      if (env.ASSETS) {
        const assetRes = await env.ASSETS.fetch(request);
        const newHeaders = new Headers(assetRes.headers);
        newHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers: newHeaders
        });
      }
    }

    // 1a-track. Public Demo View Tracking Beacon (Alias for /api/track)
    if (url.pathname === '/api/track-view' && (request.method === 'POST' || request.method === 'GET')) {
      const forwardedUrl = new URL(request.url);
      forwardedUrl.pathname = '/api/track';
      return await this.fetch(new Request(forwardedUrl.toString(), request), env, ctx);
    }

    // 1aa. Google Places Photo Media Proxy (GET /api/places-photo?ref=places/.../photos/...&maxWidth=800)
    if (url.pathname === '/api/places-photo' && request.method === 'GET') {
      const photoRef = (url.searchParams.get('ref') || '').trim();
      const maxWidth = parseInt(url.searchParams.get('maxWidth') || '800', 10);
      const maxHeight = parseInt(url.searchParams.get('maxHeight') || '800', 10);
      const effectivePlacesKey = (cfg.googlePlacesApiKey || '').trim();
      if (!photoRef || !effectivePlacesKey) {
        return new Response('Missing photo reference or API key', { status: 400 });
      }
      try {
        const cleanRef = photoRef.replace(/^\/+/, '');
        const gUrl = `https://places.googleapis.com/v1/${cleanRef}/media?maxWidthPx=${maxWidth}&maxHeightPx=${maxHeight}&key=${effectivePlacesKey}`;
        const pRes = await fetch(gUrl, { redirect: 'follow' });
        if (!pRes.ok) {
          return new Response('Failed to load photo', { status: pRes.status });
        }
        const contentType = pRes.headers.get('content-type') || 'image/jpeg';
        return new Response(pRes.body, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=604800, immutable',
            'Access-Control-Allow-Origin': '*'
          }
        });
      } catch (err) {
        return new Response(err.message, { status: 500 });
      }
    }

    // 1b. Public Client Preview Info (GET /api/client-public?cid=cus_...)
    if (url.pathname === '/api/client-public' && request.method === 'GET') {
      const cid = (url.searchParams.get('cid') || '').trim();
      if (!cid || !cfg.stripeSecretKey) {
        return new Response(JSON.stringify({ ok: false }), { status: 400, headers: corsHeaders });
      }
      const res = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(cid)}`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
      });
      if (!res.ok) {
        return new Response(JSON.stringify({ ok: false }), { status: 404, headers: corsHeaders });
      }
      const cust = await res.json();
      const rec = formatCustomerRecord(cust);
      return new Response(
        JSON.stringify({
          ok: true,
          id: rec.id,
          name: rec.name,
          businessName: rec.businessName,
          email: rec.email,
          demoUrl: rec.demoUrl
        }),
        { status: 200, headers: corsHeaders }
      );
    }

    // 1c-invoice. Printable Official Australian Tax Invoice Page (GET /invoice)
    if (url.pathname === '/invoice' && request.method === 'GET') {
      const cid = (url.searchParams.get('cid') || url.searchParams.get('client_id') || '').trim();
      const piParam = (url.searchParams.get('pi') || url.searchParams.get('payment_intent') || '').trim();
      const sidParam = (url.searchParams.get('sid') || url.searchParams.get('session_id') || '').trim();
      const invNoParam = (url.searchParams.get('inv') || '').trim();
      const amtParam = (url.searchParams.get('amt') || '').trim();
      const flowParam = (url.searchParams.get('flow') || '').trim();

      let invClient = null;
      if (cid && cfg.stripeSecretKey) {
        invClient = await findCustomerBySlugOrId(cid, cfg.stripeSecretKey).catch(() => null);
      }
      let d1Inv = null;
      const dbInv = getD1(env);
      if (dbInv && (cid || piParam)) {
        await ensureD1Schema(env);
        d1Inv = await dbInv.prepare(
          'SELECT * FROM clients WHERE id = ? OR LOWER(demo_slug) = LOWER(?) LIMIT 1'
        ).bind(cid || piParam, cid || piParam).first().catch(() => null);
      }
      let piFallback = null;
      if (piParam && piParam.startsWith('pi_') && cfg.stripeSecretKey && (!invClient || !invClient.email)) {
        piFallback = await fetchExpandedPaymentIntent(piParam, cfg.stripeSecretKey).catch(() => null);
      }
      const piMeta = (piFallback && piFallback.metadata) || {};
      const d1Meta = (d1Inv && d1Inv.metadata_json) ? (() => { try { return JSON.parse(d1Inv.metadata_json); } catch (_) { return {}; } })() : {};
      const resolvedCid = (invClient && invClient.id) || (d1Inv && d1Inv.id) || piMeta.customer_id || cid;
      const isSampleInvoice = invNoParam === 'WP-2026SAMPLE' || url.searchParams.get('sample') === '1';
      const resolvedBiz = (invClient && invClient.businessName)
        || (d1Inv && (d1Inv.business_name || d1Inv.name))
        || piMeta.business_name
        || piMeta.customer_name
        || url.searchParams.get('biz')
        || (isSampleInvoice ? 'Lux Nails Bar' : 'Valued Client');
      const resolvedEmail = (invClient && invClient.email)
        || (d1Inv && d1Inv.email)
        || (piFallback && piFallback.receipt_email)
        || piMeta.customer_email
        || (url.searchParams.get('email') || '');
      const resolvedPhone = (invClient && invClient.phone)
        || (d1Inv && d1Inv.phone)
        || piMeta.customer_phone
        || (url.searchParams.get('phone') || '');
      const resolvedAddr = (invClient && invClient.businessAddress) || d1Meta.businessAddress || (isSampleInvoice ? 'Brisbane QLD, Australia' : '');
      const piAmtCents = piFallback ? Number(piFallback.amount_received || piFallback.amount || 0) : 0;
      const isFlash = amtParam === '299'
        || piAmtCents === 29900
        || (invClient && (invClient.dealStatus === 'flash_deal' || invClient.dealType === 'flash_deal_50'))
        || piMeta.deal_type === 'flash_deal_50';
      const resolvedAmt = amtParam
        ? `$${Number(amtParam).toFixed(2)} AUD`
        : (piAmtCents > 0 ? `$${(piAmtCents / 100).toFixed(2)} AUD` : (isFlash ? '$299.00 AUD' : '$599.00 AUD'));
      const resolvedInv = invNoParam || (invClient && invClient.invoiceNumber) || d1Meta.invoiceNumber || ('WP-' + String(piParam || sidParam || resolvedCid || '20260001').slice(-8).toUpperCase());
      const resolvedPaidAtAu = (invClient && invClient.paidAtAu)
        || d1Meta.paidAtAu
        || (piFallback && piFallback.created ? formatAuDateTime(new Date(piFallback.created * 1000), AU_TIMEZONE) : '')
        || formatAuDateTime(new Date(), AU_TIMEZONE);
      const resolvedFlow = flowParam
        || (invClient && invClient.flowType)
        || d1Meta.flowType
        || piMeta.flow_type
        || (isSampleInvoice || (invClient && (invClient.demoSlug || invClient.demoUrl)) ? 'outbound' : 'inbound');
      const portalLink = resolvedFlow === 'inbound'
        ? `${url.origin}/onboarding?client_id=${encodeURIComponent(resolvedCid || 'sample')}&type=organic${piParam ? `&payment_intent=${encodeURIComponent(piParam)}` : ''}${resolvedEmail ? `&email=${encodeURIComponent(resolvedEmail)}` : ''}`
        : `${url.origin}/revision?client_id=${encodeURIComponent(resolvedCid || 'sample')}${resolvedEmail ? `&email=${encodeURIComponent(resolvedEmail)}` : ''}`;

      return new Response(buildPrintableTaxInvoicePageHtml({
        businessName: resolvedBiz,
        customerEmail: resolvedEmail,
        customerPhone: resolvedPhone,
        businessAddress: resolvedAddr,
        amountAud: resolvedAmt,
        invoiceNumber: resolvedInv,
        paidAtAu: resolvedPaidAtAu,
        abn: cfg.abn || '',
        portalUrl: portalLink,
        isFlashDeal: isFlash
      }), {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate'
        }
      });
    }

    // 1c-intent. Create On-Site PaymentIntent (POST /api/checkout-intent) supporting Apple Pay, Google Pay, Afterpay, Zip & Card
    if (url.pathname === '/api/checkout-intent' && request.method === 'POST') {
      try {
        if (!cfg.stripeSecretKey) {
          return new Response(JSON.stringify({ ok: false, error: 'Payment gateway not configured' }), { status: 500, headers: corsHeaders });
        }
        const body = await request.json().catch(() => ({}));
        let cid = String(body.cid || body.client_id || '').trim();
        let slugHint = slugifyName(String(body.slug || ''));
        let email = String(body.email || '').trim();
        let bizName = String(body.name || body.businessName || '').trim();
        let phone = String(body.phone || '').trim();
        let demoUrl = String(body.demo || '').trim();
        const dealParam = String(body.deal || '').trim();
        const rawFlowParam = String(body.flow || '').trim();
        const hasOutboundHint = Boolean(cid || slugHint || demoUrl);
        const flowParam = rawFlowParam === 'inbound'
          ? 'inbound'
          : (rawFlowParam === 'outbound' ? 'outbound' : (hasOutboundHint ? 'outbound' : 'inbound'));

        if (!_pmdEnsuredDomains.has(url.hostname)) {
          _pmdEnsuredDomains.add(url.hostname);
          runInBg(ctx, ensureStripePaymentMethodDomain(cfg, url.hostname, false).catch(() => {}));
        }

        let cust = null;
        if (cid && cid.startsWith('cus_')) {
          const cRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(cid)}`, {
            headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
          }).catch(() => null);
          if (cRes && cRes.ok) {
            cust = await cRes.json().catch(() => null);
          } else {
            cust = await ensureStripeCustomerMigrated(env, cid, cfg.stripeSecretKey);
            if (cust && cust.id) cid = cust.id;
          }
        }
        if (!cust && email) {
          cust = await findStripeCustomerByEmail(email, cfg.stripeSecretKey);
          if (cust && cust.id) cid = cust.id;
        }
        if (!cust && (slugHint || demoUrl)) {
          const fallbackSlug = slugHint || slugifyName(extractCleanHost(demoUrl).replace(/\.wynnpages\.com\.au$/i, ''));
          if (fallbackSlug) {
            cust = await ensureStripeCustomerMigrated(env, fallbackSlug, cfg.stripeSecretKey);
            if (cust && cust.id) cid = cust.id;
          }
        }

        const custRec = cust ? formatCustomerRecord(cust) : null;
        if (custRec) {
          if (!email) email = custRec.email || '';
          if (!bizName) bizName = custRec.businessName || custRec.name || '';
          if (!phone) phone = custRec.phone || custRec.displayPhone || '';
          if (flowParam === 'outbound' && !demoUrl) demoUrl = custRec.demoUrl || (custRec.demoSlug ? `https://${custRec.demoSlug}.wynnpages.com.au` : '');
          if (!slugHint) slugHint = custRec.demoSlug || '';
        }
        const dbCheckout = getD1(env);
        let d1CheckoutRec = null;
        if (dbCheckout && (cid || slugHint || email)) {
          await ensureD1Schema(env);
          const lookupKey = cid || slugHint || email;
          const d1Row = await dbCheckout.prepare(
            'SELECT * FROM clients WHERE id = ? OR LOWER(demo_slug) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1'
          ).bind(lookupKey, slugHint || lookupKey, email || lookupKey).first().catch(() => null);
          if (d1Row) {
            let metaParsed = {};
            if (d1Row.metadata_json) { try { metaParsed = JSON.parse(d1Row.metadata_json); } catch (_) {} }
            d1CheckoutRec = {
              id: d1Row.id,
              businessName: d1Row.business_name || d1Row.name || metaParsed.businessName || '',
              email: d1Row.email || metaParsed.email || '',
              phone: d1Row.phone || metaParsed.phone || '',
              demoUrl: d1Row.demo_url || metaParsed.demoUrl || '',
              demoSlug: d1Row.demo_slug || metaParsed.demoSlug || '',
              businessAddress: metaParsed.businessAddress || '',
              dealStatus: metaParsed.dealStatus || '',
              dealExpiresAt: metaParsed.dealExpiresAt || ''
            };
            if (!cid && d1CheckoutRec.id) cid = d1CheckoutRec.id;
            if (!email && d1CheckoutRec.email) email = d1CheckoutRec.email;
            if (!bizName && d1CheckoutRec.businessName) bizName = d1CheckoutRec.businessName;
            if (!phone && d1CheckoutRec.phone) phone = d1CheckoutRec.phone;
            if (flowParam === 'outbound' && !demoUrl && d1CheckoutRec.demoUrl) demoUrl = d1CheckoutRec.demoUrl;
            if (!slugHint && d1CheckoutRec.demoSlug) slugHint = d1CheckoutRec.demoSlug;
          }
        }
        const resolvedAddr = (custRec && custRec.businessAddress) || (d1CheckoutRec && d1CheckoutRec.businessAddress) || '';
        const shippingAu = parseAuShippingFromAddress(resolvedAddr, bizName || 'Studio Owner');

        let isFlashDeal50 = dealParam === 'flash50';
        let dealExpiresAt = '';
        const activeDealSource = (custRec && custRec.dealStatus === 'flash_deal') ? custRec : d1CheckoutRec;
        if (activeDealSource && activeDealSource.dealStatus === 'flash_deal' && activeDealSource.dealExpiresAt) {
          const expMs = new Date(activeDealSource.dealExpiresAt).getTime();
          if (expMs > Date.now()) {
            isFlashDeal50 = true;
            dealExpiresAt = activeDealSource.dealExpiresAt;
          }
        }
        if (isFlashDeal50 && !dealExpiresAt) {
          dealExpiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
        }

        const unitAmount = isFlashDeal50 ? 29900 : 59900;
        const amountAud = Math.round(unitAmount / 100);
        const resolvedSlug = slugHint || (custRec && custRec.demoSlug) || (d1CheckoutRec && d1CheckoutRec.demoSlug) || '';
        const verifiedDemoUrl = (flowParam === 'outbound' && demoUrl && (custRec || d1CheckoutRec)) ? demoUrl : '';

        const piParams = new URLSearchParams();
        piParams.append('amount', String(unitAmount));
        piParams.append('currency', 'aud');
        piParams.append('automatic_payment_methods[enabled]', 'true');
        piParams.append('automatic_payment_methods[allow_redirects]', 'always');
        piParams.append('description', isFlashDeal50
          ? `WynnPages Bespoke Website (50% Sponsorship) — ${bizName || 'Client'}`
          : `WynnPages Bespoke Website Design & Build — ${bizName || 'Client'}`);
        if (cust && cust.id) piParams.append('customer', cust.id);
        if (email) piParams.append('receipt_email', email);
        piParams.append('shipping[name]', shippingAu.name);
        piParams.append('shipping[address][line1]', shippingAu.address.line1);
        piParams.append('shipping[address][city]', shippingAu.address.city);
        piParams.append('shipping[address][state]', shippingAu.address.state);
        piParams.append('shipping[address][postal_code]', shippingAu.address.postal_code);
        piParams.append('shipping[address][country]', 'AU');
        if (phone) piParams.append('shipping[phone]', phone);

        piParams.append('metadata[studio]', 'WynnPages Australia');
        piParams.append('metadata[flow_type]', flowParam);
        if (cid) piParams.append('metadata[customer_id]', cid);
        if (bizName) {
          piParams.append('metadata[business_name]', bizName);
          piParams.append('metadata[customer_name]', bizName);
        }
        if (email) piParams.append('metadata[customer_email]', email);
        if (phone) piParams.append('metadata[customer_phone]', phone);
        if (resolvedSlug) piParams.append('metadata[demo_slug]', resolvedSlug);
        if (verifiedDemoUrl) piParams.append('metadata[demo_url]', verifiedDemoUrl);
        if (isFlashDeal50) piParams.append('metadata[deal_type]', 'flash_deal_50');

        const piRes = await fetch('https://api.stripe.com/v1/payment_intents', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${cfg.stripeSecretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: piParams.toString()
        });
        const piData = await piRes.json();
        if (!piRes.ok || !piData.client_secret) {
          const msg = piData.error ? piData.error.message : 'Unable to initialise PaymentIntent';
          return new Response(JSON.stringify({ ok: false, error: msg }), { status: 400, headers: corsHeaders });
        }
        const activeMethodTypes = Array.isArray(piData.payment_method_types) ? piData.payment_method_types : ['card', 'afterpay_clearpay', 'zip'];

        return new Response(JSON.stringify({
          ok: true,
          clientSecret: piData.client_secret,
          paymentIntentId: piData.id,
          publishableKey: cfg.stripePublishableKey,
          activeMethodTypes,
          amountAud,
          isFlashDeal: isFlashDeal50,
          dealExpiresAt,
          flowType: flowParam,
          clientId: cid,
          shipping: shippingAu,
          client: {
            id: cid,
            businessName: bizName,
            name: (custRec && custRec.name) || bizName,
            email,
            phone,
            address: resolvedAddr,
            demoSlug: resolvedSlug,
            demoUrl: verifiedDemoUrl
          }
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 1c-intent-sync. Sync user-edited email/business name/phone before confirming PaymentIntent
    if (url.pathname === '/api/checkout-intent-sync' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const piId = String(body.paymentIntentId || '').trim();
        const cid = String(body.cid || '').trim();
        const bizName = String(body.businessName || '').trim();
        const email = String(body.email || '').trim();
        const phone = String(body.phone || '').trim();
        if (piId && piId.startsWith('pi_') && cfg.stripeSecretKey) {
          const up = new URLSearchParams();
          if (email) {
            up.append('receipt_email', email);
            up.append('metadata[customer_email]', email);
          }
          if (bizName) {
            up.append('metadata[business_name]', bizName);
            up.append('metadata[customer_name]', bizName);
            up.append('shipping[name]', bizName);
          }
          if (phone) up.append('metadata[customer_phone]', phone);
          if (cid) up.append('metadata[customer_id]', cid);
          await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(piId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${cfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: up.toString()
          }).catch(() => {});
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 1c. Outbound Demo 1-Click Claim -> Redirects to On-Site Haute Couture /checkout
    if (url.pathname === '/api/claim' && (request.method === 'GET' || request.method === 'POST')) {
      try {
        let cid = (url.searchParams.get('cid') || '').trim();
        let slug = (url.searchParams.get('slug') || '').trim();
        let email = (url.searchParams.get('email') || '').trim();
        let bizName = (url.searchParams.get('name') || '').trim();
        let demoUrl = (url.searchParams.get('demo') || '').trim();
        const deal = (url.searchParams.get('deal') || '').trim();
        const wantJson = url.searchParams.get('format') === 'json';

        const coUrl = new URL('/checkout', url.origin);
        if (cid) coUrl.searchParams.set('cid', cid);
        if (slug) coUrl.searchParams.set('slug', slug);
        if (email) coUrl.searchParams.set('email', email);
        if (bizName) coUrl.searchParams.set('name', bizName);
        if (demoUrl) coUrl.searchParams.set('demo', demoUrl);
        if (deal) coUrl.searchParams.set('deal', deal);
        coUrl.searchParams.set('flow', 'outbound');

        if (wantJson) {
          return new Response(JSON.stringify({ ok: true, url: coUrl.toString() }), { status: 200, headers: corsHeaders });
        }
        return Response.redirect(coUrl.toString(), 303);
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 2. Homepage Onboarding Checkout Session -> Redirects to On-Site Haute Couture /checkout
    if (url.pathname === '/api/create-checkout-session' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const email = (body.email || '').trim();
        const name = (body.name || '').trim();
        const phone = (body.phone || '').trim();

        if (!email) {
          return new Response(JSON.stringify({ error: 'Email address is required.' }), {
            status: 400,
            headers: corsHeaders
          });
        }

        if (!cfg.stripeSecretKey) {
          return new Response(
            JSON.stringify({ error: 'STRIPE_SECRET_KEY is not configured.' }),
            { status: 500, headers: corsHeaders }
          );
        }

        const existingCust = await findStripeCustomerByEmail(email, cfg.stripeSecretKey);
        const custParams = new URLSearchParams();
        custParams.append('email', email);
        if (name) custParams.append('name', name);
        if (phone) custParams.append('phone', phone);
        custParams.append('metadata[studio]', 'WynnPages Australia');
        if (name) custParams.append('metadata[customer_name]', name);
        if (phone) custParams.append('metadata[customer_phone]', phone);
        custParams.append('metadata[customer_email]', email);
        if (!existingCust || !existingCust.metadata || !existingCust.metadata.stage) {
          custParams.append('metadata[stage]', 'checkout_started');
        }

        const custUrl = existingCust
          ? `https://api.stripe.com/v1/customers/${encodeURIComponent(existingCust.id)}`
          : 'https://api.stripe.com/v1/customers';
        const custRes = await fetch(custUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${cfg.stripeSecretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: custParams.toString()
        });
        const savedCustomer = await custRes.json().catch(() => ({}));
        const inboundCid = (savedCustomer && savedCustomer.id) ? savedCustomer.id : '';

        const coUrl = new URL('/checkout', url.origin);
        coUrl.searchParams.set('flow', 'inbound');
        if (inboundCid) coUrl.searchParams.set('cid', inboundCid);
        if (email) coUrl.searchParams.set('email', email);
        if (name) coUrl.searchParams.set('name', name);
        if (phone) coUrl.searchParams.set('phone', phone);

        return new Response(
          JSON.stringify({
            sessionId: inboundCid,
            url: coUrl.toString()
          }),
          { status: 200, headers: corsHeaders }
        );
      } catch (err) {
        return new Response(
          JSON.stringify({ error: err.message || 'An unexpected error occurred.' }),
          { status: 500, headers: corsHeaders }
        );
      }
    }

    // 3. Post-Payment Verification & Automated Tax Invoice / Email / SMS / Telegram Trigger
    if ((url.pathname === '/api/verify-session' || url.pathname === '/api/verify-payment') && (request.method === 'POST' || request.method === 'GET')) {
      try {
        let sessionId = (url.searchParams.get('session_id') || url.searchParams.get('sessionId') || '').trim();
        let paymentIntentId = (url.searchParams.get('payment_intent') || url.searchParams.get('paymentIntentId') || url.searchParams.get('pi') || '').trim();
        let overrideEmail = '';
        let overrideBusinessName = '';
        let overridePhone = '';
        let overrideCustomerId = '';
        if (request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          if (!sessionId) sessionId = (body.sessionId || body.session_id || '').trim();
          if (!paymentIntentId) paymentIntentId = (body.paymentIntentId || body.payment_intent || '').trim();
          overrideEmail = String(body.email || '').trim();
          overrideBusinessName = String(body.businessName || body.name || '').trim();
          overridePhone = String(body.phone || '').trim();
          overrideCustomerId = String(body.customerId || body.cid || '').trim();
        }
        if (((!sessionId || !sessionId.startsWith('cs_')) && (!paymentIntentId || !paymentIntentId.startsWith('pi_'))) || !cfg.stripeSecretKey) {
          return new Response(JSON.stringify({ ok: false, error: 'Missing or invalid payment identifier' }), { status: 200, headers: corsHeaders });
        }

        const result = await finalizeStripePaymentAndNotify({
          sessionId,
          paymentIntentId,
          overrideEmail,
          overrideBusinessName,
          overridePhone,
          overrideCustomerId,
          origin: url.origin,
          env,
          ctx,
          cfg
        });

        return new Response(JSON.stringify(result), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 200, headers: corsHeaders });
      }
    }

    // 4. Atelier Onboarding Brief Submission Endpoint (Stage 2 Trigger)
    if (url.pathname === '/api/submit-brief' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        if (!cfg.stripeSecretKey) {
          return new Response(
            JSON.stringify({ error: 'Server configuration error: missing Stripe key.' }),
            { status: 500, headers: corsHeaders }
          );
        }

        const sessionId = (body.sessionId || '').trim();
        let email = (body.email || '').trim();
        let customerName = (body.name || '').trim();
        let customerPhone = (body.phone || '').trim();
        let paymentIntentId = '';
        let existingCustomerId = (body.customerId || '').trim();

        const briefType = (body.briefType || 'organic').trim();
        const businessName = (body.businessName || '').trim();
        const industry = (body.industry || '').trim();
        const displayPhone = (body.displayPhone || '').trim();
        const businessAddress = (body.businessAddress || '').trim();
        const socialLinks = (body.socialLinks || '').trim();
        const brandColors = (body.brandColors || '').trim();
        const vibeLinks = (body.vibeLinks || '').trim();
        const hasDomain = (body.hasDomain || '').trim();
        const existingDomain = (body.existingDomain || '').trim();
        const desiredDomains = (body.desiredDomains || '').trim();
        const domainAccessNotes = (body.domainAccessNotes || '').trim();
        const logoLink = (body.logoLink || '').trim();
        const menuLink = (body.menuLink || '').trim();
        const hasPhotos = (body.hasPhotos || '').trim();
        const photosLink = (body.photosLink || '').trim();

        if (!customerName && businessName) customerName = businessName;
        if (!customerPhone && displayPhone) customerPhone = displayPhone;

        // Optional file uploads to Stripe Files API + Google Drive Webhook
        let logoFileId = null;
        let menuFileId = null;
        let photosFileId = null;
        let logoDriveUrl = '';
        let menuDriveUrl = '';
        let photosDriveUrl = '';
        let driveFolderUrl = '';
        const driveFolderName = businessName || customerName || email || 'WynnPages Client';

        if (body.logoFile && body.logoFile.dataUrl) {
          logoFileId = await uploadStripeFile(body.logoFile, cfg.stripeSecretKey);
          const dRes = await uploadGoogleDriveFile(body.logoFile, driveFolderName, cfg.googleDriveWebhookUrl);
          if (dRes) {
            logoDriveUrl = dRes.fileUrl || '';
            if (dRes.folderUrl) driveFolderUrl = dRes.folderUrl;
          }
        }
        if (body.menuFile && body.menuFile.dataUrl) {
          menuFileId = await uploadStripeFile(body.menuFile, cfg.stripeSecretKey);
          const dRes = await uploadGoogleDriveFile(body.menuFile, driveFolderName, cfg.googleDriveWebhookUrl);
          if (dRes) {
            menuDriveUrl = dRes.fileUrl || '';
            if (dRes.folderUrl) driveFolderUrl = dRes.folderUrl;
          }
        }
        if (body.photosFile && body.photosFile.dataUrl) {
          photosFileId = await uploadStripeFile(body.photosFile, cfg.stripeSecretKey);
          const dRes = await uploadGoogleDriveFile(body.photosFile, driveFolderName, cfg.googleDriveWebhookUrl);
          if (dRes) {
            photosDriveUrl = dRes.fileUrl || '';
            if (dRes.folderUrl) driveFolderUrl = dRes.folderUrl;
          }
        }

        // Inspect Checkout Session (cs_) OR PaymentIntent (pi_) if sessionId is present
        if (sessionId && sessionId.startsWith('cs_')) {
          const sessionRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
          });
          if (sessionRes.ok) {
            const sessionData = await sessionRes.json();
            if (!email && sessionData.customer_details && sessionData.customer_details.email) {
              email = sessionData.customer_details.email;
            }
            if (!email && sessionData.customer_email) {
              email = sessionData.customer_email;
            }
            if (sessionData.metadata) {
              if (!customerName) customerName = sessionData.metadata.customer_name || '';
              if (!customerPhone) customerPhone = sessionData.metadata.customer_phone || '';
            }
            if (!customerName && sessionData.customer_details && sessionData.customer_details.name) {
              customerName = sessionData.customer_details.name;
            }
            if (typeof sessionData.payment_intent === 'string') {
              paymentIntentId = sessionData.payment_intent;
            }
            if (typeof sessionData.customer === 'string') {
              existingCustomerId = sessionData.customer;
            }
          }
        } else if (sessionId && sessionId.startsWith('pi_')) {
          paymentIntentId = sessionId;
          const piRes = await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(sessionId)}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
          }).catch(() => null);
          if (piRes && piRes.ok) {
            const piObj = await piRes.json().catch(() => null);
            if (piObj) {
              if (!email) email = piObj.receipt_email || (piObj.metadata && piObj.metadata.customer_email) || '';
              if (!customerName) customerName = (piObj.metadata && (piObj.metadata.business_name || piObj.metadata.customer_name)) || '';
              if (!customerPhone) customerPhone = (piObj.metadata && piObj.metadata.customer_phone) || '';
              if (!existingCustomerId && typeof piObj.customer === 'string') {
                existingCustomerId = piObj.customer;
              }
            }
          }
        }

        // Look up existing customer by customerId or email if not linked via session
        let existingCustObj = null;
        if (existingCustomerId && existingCustomerId.startsWith('cus_')) {
          const cRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(existingCustomerId)}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
          });
          if (cRes.ok) existingCustObj = await cRes.json();
        }
        if (!existingCustObj && email) {
          const found = await findStripeCustomerByEmail(email, cfg.stripeSecretKey);
          if (found) {
            existingCustObj = found;
            existingCustomerId = found.id;
          }
        }
        if (existingCustObj) {
          if (!customerName) customerName = existingCustObj.name || (existingCustObj.metadata && existingCustObj.metadata.customer_name) || '';
          if (!customerPhone) customerPhone = existingCustObj.phone || (existingCustObj.metadata && existingCustObj.metadata.customer_phone) || '';
        }

        const existingStage = (existingCustObj && existingCustObj.metadata && existingCustObj.metadata.stage) || '';
        const existingFlow = (existingCustObj && existingCustObj.metadata && existingCustObj.metadata.flow_type) || '';
        const keepOutboundStage = (briefType === 'demo' || existingFlow === 'outbound') && existingStage.startsWith('outbound_');

        const isExistingDom = hasDomain === 'I already own a domain' || hasDomain === 'Yes, I have one';
        const rawDomainSummary = isExistingDom ? existingDomain : desiredDomains;
        const candidateHost = extractCleanHost(rawDomainSummary);

        let autoLiveUrl = (existingCustObj && existingCustObj.metadata && existingCustObj.metadata.live_url) || '';
        if (
          !autoLiveUrl &&
          candidateHost &&
          candidateHost.includes('.') &&
          !candidateHost.endsWith('wynnpages.com.au') &&
          !candidateHost.endsWith('pages.dev') &&
          !candidateHost.endsWith('workers.dev')
        ) {
          autoLiveUrl = candidateHost;
        }

        const cleanExistingDomain = isExistingDom && candidateHost && !candidateHost.endsWith('wynnpages.com.au') && !candidateHost.endsWith('pages.dev')
          ? candidateHost
          : (existingDomain || '').slice(0, 490);
        const cleanDesiredDomains = !isExistingDom && candidateHost && !candidateHost.endsWith('wynnpages.com.au') && !candidateHost.endsWith('pages.dev')
          ? candidateHost
          : (desiredDomains || '').slice(0, 490);
        const domainSummary = isExistingDom ? cleanExistingDomain : cleanDesiredDomains;

        const dnsMode = (body.dnsMode || '').trim();
        const domainDelegated = Boolean(body.domainDelegated);
        const nowIso = new Date().toISOString();

        const metadataEntries = {
          studio: 'WynnPages Australia',
          stage: keepOutboundStage ? existingStage : 'brief_completed',
          brief_status: 'completed',
          brief_type: briefType,
          submitted_at: nowIso,
          customer_email: email.slice(0, 490),
          customer_name: customerName.slice(0, 490),
          customer_phone: customerPhone.slice(0, 490),
          business_name: businessName.slice(0, 490),
          display_phone: displayPhone.slice(0, 490),
          business_address: businessAddress.slice(0, 490),
          social_links: socialLinks.slice(0, 490),
          industry: industry.slice(0, 490),
          brand_colors: brandColors.slice(0, 490),
          vibe_links: vibeLinks.slice(0, 490),
          has_domain: hasDomain.slice(0, 490),
          dns_mode: dnsMode.slice(0, 120),
          existing_domain: cleanExistingDomain,
          desired_domains: cleanDesiredDomains,
          domain_access_notes: domainAccessNotes.slice(0, 490),
          logo_file_id: logoFileId || '',
          logo_file_name: (body.logoFile && body.logoFile.name ? body.logoFile.name : logoLink).slice(0, 490),
          logo_drive_url: logoDriveUrl.slice(0, 490),
          menu_file_id: menuFileId || '',
          menu_file_name: (body.menuFile && body.menuFile.name ? body.menuFile.name : menuLink).slice(0, 490),
          menu_drive_url: menuDriveUrl.slice(0, 490),
          has_photos: hasPhotos.slice(0, 490),
          photos_file_id: photosFileId || '',
          photos_file_name: (body.photosFile && body.photosFile.name ? body.photosFile.name : photosLink).slice(0, 490),
          photos_drive_url: photosDriveUrl.slice(0, 490),
          drive_folder_url: driveFolderUrl.slice(0, 490)
        };
        if (domainDelegated) {
          metadataEntries.domain_delegated = 'true';
          metadataEntries.domain_delegated_at = nowIso;
        }
        if (autoLiveUrl) {
          metadataEntries.live_url = autoLiveUrl;
        }

        const summaryDesc = `WynnPages Brief [${briefType.toUpperCase()}] • ${industry || 'Custom Demo'} • Domain: ${domainSummary || 'TBD'}`;

        // Update PaymentIntent if available
        if (paymentIntentId) {
          const piParams = new URLSearchParams();
          piParams.append('description', summaryDesc.slice(0, 350));
          for (const [k, v] of Object.entries(metadataEntries)) {
            if (v) piParams.append(`metadata[${k}]`, v);
          }
          await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${cfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: piParams.toString()
          });
        }

        // Create or Update Stripe Customer record
        const custParams = new URLSearchParams();
        if (email) custParams.append('email', email);
        if (customerName) custParams.append('name', customerName);
        if (customerPhone) custParams.append('phone', customerPhone);
        custParams.append('description', summaryDesc.slice(0, 350));
        for (const [k, v] of Object.entries(metadataEntries)) {
          if (v) custParams.append(`metadata[${k}]`, v);
        }
        if (sessionId) custParams.append('metadata[checkout_session_id]', sessionId);

        const custEndpoint = existingCustomerId
          ? `https://api.stripe.com/v1/customers/${encodeURIComponent(existingCustomerId)}`
          : 'https://api.stripe.com/v1/customers';

        const custRes = await fetch(custEndpoint, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${cfg.stripeSecretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: custParams.toString()
        });

        const custData = await custRes.json().catch(() => ({}));

        // Only auto-provision a network Zone during brief submit if domain already exists (or client already registered & delegated it)
        let bindRes = null;
        if (autoLiveUrl && (isExistingDom || domainDelegated) && env && env.WYNN_KV) {
          bindRes = await ensureCustomLiveDomainOnCloudflare(autoLiveUrl, env, cfg.cfApiToken);
          if (bindRes && bindRes.nameservers && custData && custData.id) {
            const nsP = new URLSearchParams();
            nsP.append('metadata[cf_nameservers]', bindRes.nameservers.slice(0, 490));
            if (bindRes.zoneStatus) {
              nsP.append('metadata[cf_zone_status]', String(bindRes.zoneStatus));
            }
            await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(custData.id)}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${cfg.stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
              },
              body: nsP.toString()
            }).catch(() => { });
          }
        }

        // Notify studio admin immediately if client already provided registrar access / delegation inside /demo-success
        if (domainDelegated && cfg.resendApiKey) {
          const customerLabel = businessName || customerName || 'Client';
          const domainLabel = autoLiveUrl || domainSummary || 'TBD';
          const adminHtml = `
            <div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#fcf9f3;border:1px solid #e5dec9;border-radius:18px;">
              <h2 style="color:#96432b;margin-top:0;font-size:20px;">🎉 Client Submitted Brief + Domain Access!</h2>
              <p style="font-size:14px;color:#2b251e;line-height:1.5;"><strong>${customerLabel}</strong> completed confirmation and provided domain access right away.</p>
              <div style="background:#fff;border:1px solid #d5cebf;border-radius:12px;padding:14px;margin:16px 0;font-size:13px;line-height:1.6;">
                <div><strong>Business:</strong> ${customerLabel}</div>
                <div><strong>Domain:</strong> <code style="font-weight:bold;color:#96432b;">${domainLabel}</code></div>
                <div><strong>Email:</strong> ${email || 'N/A'}</div>
                ${domainAccessNotes ? `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #ddd;"><strong>Access / Notes:</strong><br><pre style="font-family:monospace;background:#f8f9fa;padding:8px;border-radius:6px;margin-top:4px;white-space:pre-wrap;">${domainAccessNotes}</pre></div>` : ''}
              </div>
              <p style="margin-top:20px;"><a href="https://wynnpages.com.au/admin" style="display:inline-block;background:#96432b;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:12px 22px;border-radius:12px;">Open WynnPages Admin →</a></p>
            </div>`;
          runInBg(ctx, sendResendEmail({
            to: 'hello@wynnpages.com.au',
            subject: `⚡ [DOMAIN READY] ${customerLabel} (${domainLabel}) submitted access!`,
            html: adminHtml,
            cfg
          }));
        }

        // Trigger Stage 2 SMS + Email to Client & Record Realtime Telegram Alert
        const resolvedNsStr = (bindRes && bindRes.attached && bindRes.nameservers) ? bindRes.nameservers : '';
        const clientRecord = {
          id: (custData && custData.id) || existingCustomerId || '',
          name: customerName,
          businessName,
          email,
          phone: customerPhone,
          demoSlug: slugifyName(businessName || customerName || ''),
          briefType,
          industry,
          brandColors,
          vibeLinks,
          existingDomain: cleanExistingDomain,
          desiredDomains: cleanDesiredDomains,
          liveUrl: autoLiveUrl || '',
          stage: 'brief_completed',
          paymentStatus: 'paid',
          dnsMode,
          domainDelegated,
          domainAccessNotes,
          cfNameservers: resolvedNsStr
        };

        await upsertD1Client(env, clientRecord);
        await syncClientsKvSnapshot(env);
        const dbClearDraft = getD1(env);
        if (dbClearDraft) {
          const draftKeysToClear = [];
          if (clientRecord.id) draftKeysToClear.push(`onboarding_draft:cid:${clientRecord.id}`);
          if (email) draftKeysToClear.push(`onboarding_draft:email:${email.toLowerCase()}`);
          if (sessionId) draftKeysToClear.push(`onboarding_draft:sid:${sessionId}`);
          if (draftKeysToClear.length) {
            await dbClearDraft.batch(draftKeysToClear.map((k) => dbClearDraft.prepare('DELETE FROM settings WHERE key = ?').bind(k))).catch(() => {});
          }
        }
        const briefLabel = businessName || customerName || email || 'Khách hàng mới';
        await recordActivityAndNotify({
          type: 'brief_completed',
          title: '📝 Khách vừa hoàn tất bảng thông tin thiết kế web!',
          message: `${briefLabel} vừa hoàn tất 4 bước điền thông tin thiết kế web${domainSummary ? ` (Tên miền: ${domainSummary})` : ''}.`,
          clientName: briefLabel,
          slug: clientRecord.demoSlug || '',
          env,
          ctx
        });

        const notification = await triggerLifecycleNotification({
          stage: 'brief_completed',
          client: clientRecord,
          origin: url.origin,
          cfg,
          env,
          ctx,
          waitForTelegram: true
        });

        const nsList = resolvedNsStr ? resolvedNsStr.split(',').map((s) => s.trim()).filter(Boolean) : [];
        return new Response(
          JSON.stringify({
            ok: true,
            customerId: custData.id || existingCustomerId || null,
            paymentIntentId: paymentIntentId || null,
            logoFileId,
            menuFileId,
            nameservers: nsList,
            zoneStatus: (bindRes && bindRes.zoneStatus) || null,
            notification
          }),
          { status: 200, headers: corsHeaders }
        );
      } catch (err) {
        return new Response(
          JSON.stringify({ error: err.message || 'Could not save brief.' }),
          { status: 500, headers: corsHeaders }
        );
      }
    }

    // 4b. Client Domain Delegation Confirmation (POST /api/domain-delegated)
    if (url.pathname === '/api/domain-delegated' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const cid = (body.customerId || body.cid || '').trim();
        const email = (body.email || '').trim().toLowerCase();
        const rawDomain = (body.domain || '').trim();
        const bizName = (body.businessName || body.name || '').trim();
        const accessNotes = (body.accessNotes || body.notes || '').trim();
        const provider = (body.provider || 'VentraIP Australia').trim();
        const cleanHost = extractCleanHost(rawDomain);

        let cust = null;
        if (cid && cfg.stripeSecretKey) {
          const cRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(cid)}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
          });
          if (cRes.ok) cust = await cRes.json();
        }
        if (!cust && email && cfg.stripeSecretKey) {
          cust = await findStripeCustomerByEmail(email, cfg.stripeSecretKey);
        }

        const nowIso = new Date().toISOString();
        let bindResult = null;
        if (cleanHost && cleanHost.includes('.') && !cleanHost.endsWith('wynnpages.com.au') && env && env.WYNN_KV) {
          bindResult = await ensureCustomLiveDomainOnCloudflare(cleanHost, env, cfg.cfApiToken);
        }

        if (cust && cust.id && cfg.stripeSecretKey) {
          const uParams = new URLSearchParams();
          uParams.append('metadata[domain_delegated]', 'true');
          uParams.append('metadata[domain_delegated_at]', nowIso);
          uParams.append('metadata[domain_provider]', provider.slice(0, 490));
          if (cleanHost && !cleanHost.endsWith('wynnpages.com.au')) {
            uParams.append('metadata[live_url]', cleanHost.slice(0, 490));
          }
          if (accessNotes) {
            uParams.append('metadata[domain_access_notes]', accessNotes.slice(0, 490));
          }
          if (bindResult && bindResult.nameservers) {
            uParams.append('metadata[cf_nameservers]', bindResult.nameservers.slice(0, 490));
          }
          const patchCustRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(cust.id)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${cfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uParams.toString()
          }).catch(() => null);
          if (patchCustRes && patchCustRes.ok) {
            await upsertD1Client(env, formatCustomerRecord(await patchCustRes.json()));
          }
        }

        // Notify studio admin via Resend
        const customerLabel = bizName || (cust && (cust.metadata && cust.metadata.business_name || cust.name)) || 'A client';
        const domainLabel = cleanHost || (cust && cust.metadata && cust.metadata.live_url) || rawDomain || 'TBD';

        await recordActivityAndNotify({
          type: 'domain_updated',
          title: '🌐 Khách đã cập nhật tên miền mới!',
          message: `${customerLabel} vừa cập nhật thông tin tên miền ${domainLabel}. Đã sẵn sàng cài đặt trỏ tên miền!`,
          clientName: customerLabel,
          slug: domainLabel,
          env,
          ctx
        });

        if (cfg.resendApiKey) {
          const emailHtml = `
            <div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#fcf9f3;border:1px solid #e5dec9;border-radius:18px;">
              <h2 style="color:#96432b;margin-top:0;font-size:20px;">🎉 Client Completed Domain Setup!</h2>
              <p style="font-size:14px;color:#2b251e;line-height:1.5;"><strong>${customerLabel}</strong> has confirmed domain setup on <strong>${provider}</strong>.</p>
              <div style="background:#fff;border:1px solid #d5cebf;border-radius:12px;padding:14px;margin:16px 0;font-size:13px;line-height:1.6;">
                <div><strong>Business:</strong> ${customerLabel}</div>
                <div><strong>Domain:</strong> <code style="font-weight:bold;color:#96432b;">${domainLabel}</code></div>
                <div><strong>Provider:</strong> ${provider}</div>
                <div><strong>Email:</strong> ${email || (cust && cust.email) || 'N/A'}</div>
                ${accessNotes ? `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #ddd;"><strong>Login / Notes:</strong><br><pre style="font-family:monospace;background:#f8f9fa;padding:8px;border-radius:6px;margin-top:4px;white-space:pre-wrap;">${accessNotes}</pre></div>` : ''}
              </div>
              <p style="margin-top:20px;"><a href="https://wynnpages.com.au/admin" style="display:inline-block;background:#96432b;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:12px 22px;border-radius:12px;">Open WynnPages Admin to Launch →</a></p>
            </div>
          `;
          await sendResendEmail({
            to: 'hello@wynnpages.com.au',
            subject: `⚡ [DOMAIN READY] ${customerLabel} (${domainLabel}) completed setup!`,
            html: emailHtml,
            cfg
          }).catch(() => { });
        }

        return new Response(JSON.stringify({
          ok: true,
          delegatedAt: nowIso,
          cleanHost,
          nameservers: bindResult ? bindResult.nameservers : null
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 4b-activity. Activity Feed & Real-Time Push Notification Engine (D1 + KV Synced)
    if (url.pathname === '/api/activity-feed' && request.method === 'GET') {
      const auth = verifyAdminAuth(request, env, cfg);
      if (!auth.ok) {
        return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: buildAdminHeaders(corsHeaders) });
      }
      const db = getD1(env);
      let events = [];
      let recentTracking = [];
      let rateLocks = [];
      if (db) {
        await ensureD1Schema(env);
        const [rowsRes, trkRes, lockRes] = await Promise.all([
          db.prepare('SELECT id, type, icon, title, message, client_name, slug, timestamp FROM activity_events ORDER BY timestamp DESC LIMIT 20').all().catch(() => null),
          db.prepare('SELECT id, slug, client_id, event_type, device, user_agent, created_at FROM tracking_events ORDER BY created_at DESC LIMIT 15').all().catch(() => null),
          db.prepare("SELECT lock_key, expires_at FROM rate_locks WHERE lock_key LIKE 'demo_notify_lock:%' OR lock_key LIKE 'demo_view_ip_lock:%' ORDER BY expires_at DESC LIMIT 20").all().catch(() => null)
        ]);
        if (rowsRes && Array.isArray(rowsRes.results)) {
          events = rowsRes.results.map((r) => ({
            id: r.id,
            type: r.type,
            icon: r.icon,
            title: r.title,
            message: r.message,
            clientName: r.client_name,
            slug: r.slug,
            timestamp: r.timestamp
          }));
        }
        if (trkRes && Array.isArray(trkRes.results)) recentTracking = trkRes.results;
        if (lockRes && Array.isArray(lockRes.results)) rateLocks = lockRes.results;
      } else if (env && env.WYNN_KV) {
        events = ((await env.WYNN_KV.get('activity_events', 'json').catch(() => null)) || []).slice(0, 20);
      }
      return new Response(JSON.stringify({ ok: true, events, recentTracking, rateLocks }), { status: 200, headers: buildAdminHeaders(corsHeaders) });
    }

    if (url.pathname === '/api/activity-feed/clear' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const auth = verifyAdminAuth(request, env, cfg, body);
      if (!auth.ok) {
        return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: buildAdminHeaders(corsHeaders) });
      }
      const db = getD1(env);
      if (db) {
        await ensureD1Schema(env);
        await db.prepare('DELETE FROM activity_events').run().catch(() => {});
      } else if (env && env.WYNN_KV) {
        await env.WYNN_KV.put('activity_events', JSON.stringify([])).catch(() => {});
      }
      return new Response(JSON.stringify({ ok: true, events: [] }), { status: 200, headers: buildAdminHeaders(corsHeaders) });
    }

    if (url.pathname === '/api/telegram-config' && request.method === 'GET') {
      const auth = verifyAdminAuth(request, env, cfg);
      if (!auth.ok) {
        return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: buildAdminHeaders(corsHeaders) });
      }
      const rt = await loadSyncedRuntime(env);
      return new Response(JSON.stringify({
        ok: true,
        botToken: rt.cfg.telegramBotToken || '',
        chatId: rt.cfg.telegramChatId || '',
        hasBot: Boolean(rt.cfg.telegramBotToken)
      }), { status: 200, headers: buildAdminHeaders(corsHeaders) });
    }

    if (url.pathname === '/api/telegram-config' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const auth = verifyAdminAuth(request, env, cfg, body);
      if (!auth.ok) {
        return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: buildAdminHeaders(corsHeaders) });
      }
      const botToken = (body.botToken || '').trim();
      const chatId = (body.chatId || '').trim();
      await saveSyncedSettings(env, { telegramBotToken: botToken, telegramChatId: chatId }, { clearEmpty: true });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: buildAdminHeaders(corsHeaders) });
    }

    if (url.pathname === '/api/test-notify' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const auth = verifyAdminAuth(request, env, cfg, body);
      if (!auth.ok) {
        return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: buildAdminHeaders(corsHeaders) });
      }
      const customMsg = (body.message || '').trim() || 'Đây là thông báo kiểm tra kết nối từ WynnPages Studio gửi đến Telegram trên điện thoại của bạn!';
      await recordActivityAndNotify({
        type: 'payment_received',
        title: '🔔 Kiểm tra thông báo về điện thoại',
        message: customMsg,
        clientName: 'Kiểm tra hệ thống WynnPages',
        slug: 'test',
        env,
        ctx
      });
      return new Response(JSON.stringify({ ok: true, message: 'Đã phát tín hiệu thông báo thử nghiệm!' }), { status: 200, headers: buildAdminHeaders(corsHeaders) });
    }

    // 4c. Upload Demo Bundle to Cloudflare KV Native Hosting (POST /api/upload-demo-bundle)
    if (url.pathname === '/api/upload-demo-bundle' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const auth = verifyAdminAuth(request, env, cfg, body);
        if (!auth.ok) {
          return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
        }

        if (!env || !env.WYNN_KV) {
          return new Response(JSON.stringify({ error: 'Cloudflare KV (WYNN_KV) is not bound or available!' }), { status: 500, headers: corsHeaders });
        }

        const customerId = (body.customerId || '').trim();
        const rawSlug = (body.slug || '').trim();
        const files = Array.isArray(body.files) ? body.files : [];

        if (!files.length) {
          return new Response(JSON.stringify({ error: 'Không có file nào trong gói tải lên!' }), { status: 400, headers: corsHeaders });
        }

        let cust = null;
        let effectiveCfg = getConfig(env, body.credentials || {});
        if (customerId && effectiveCfg.stripeSecretKey) {
          const cRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (cRes.ok) cust = await cRes.json();
        }

        const formatted = cust ? formatCustomerRecord(cust) : null;
        const targetSlug = slugifyName(rawSlug || (formatted && (formatted.demoSlug || formatted.businessName || formatted.name)) || 'demo');
        if (!targetSlug) {
          return new Response(JSON.stringify({ error: 'Slug không hợp lệ!' }), { status: 400, headers: corsHeaders });
        }

        const nowIso = new Date().toISOString();

        // 1. Check previous manifest to clean up obsolete deleted files (preserving uploaded client logos & media unless purged)
        const isPartial = body.partialUpdate === true;
        const metaKey = `site_meta:${targetSlug}`;
        const prevMeta = await env.WYNN_KV.get(metaKey, 'json').catch(() => null);
        const isPreservedAsset = (p) => body.purgeCustomAssets !== true && /^\/assets\/(lux-logo\.svg|logo\.svg|client-logo\.|client-photo-|menu-revision)/i.test(p);

        const idxFile = files.find(f => f && (f.path === '/index.html' || f.path === 'index.html') && f.text);
        if (idxFile && idxFile.text && body.purgeCustomAssets !== true) {
          const prevHtml = await env.WYNN_KV.get(`site_asset:${targetSlug}:/index.html`, 'text').catch(() => null);
          const prevParsed = prevHtml ? parseConfigAndMenuFromHtml(prevHtml) : null;
          const prevCfg = prevParsed && prevParsed.config;
          const incomingParsed = parseConfigAndMenuFromHtml(idxFile.text);
          const incomingCfg = incomingParsed && incomingParsed.config;
          const preservedLogo = prevCfg ? String(prevCfg.wordmarkUrl || prevCfg.logoUrl || '').trim() : '';
          if (preservedLogo && incomingCfg && !String(incomingCfg.logoUrl || '').trim()) {
            const nextCfg = { ...incomingCfg, logoUrl: preservedLogo };
            idxFile.text = updateHtmlWithConfigAndMenu(idxFile.text, nextCfg, null);
          }
        }

        const newPathsSet = new Set(files.map(f => {
          let p = (f.path || '').trim();
          if (!p.startsWith('/')) p = '/' + p;
          return p;
        }));
        const preservedPaths = (prevMeta && Array.isArray(prevMeta.filesList))
          ? prevMeta.filesList.filter(p => isPreservedAsset(p) && !newPathsSet.has(p))
          : [];

        if (!isPartial && prevMeta && Array.isArray(prevMeta.filesList)) {
          const obsoleteDeletes = prevMeta.filesList
            .filter(oldPath => !newPathsSet.has(oldPath) && !isPreservedAsset(oldPath))
            .map(oldPath => env.WYNN_KV.delete(`site_asset:${targetSlug}:${oldPath}`).catch(() => { }));
          if (obsoleteDeletes.length) {
            if (ctx && typeof ctx.waitUntil === 'function') {
              ctx.waitUntil(Promise.all(obsoleteDeletes));
            } else {
              await Promise.all(obsoleteDeletes);
            }
          }
        }

        // 2. Put all files into KV concurrently
        await Promise.all(files.map(async (file) => {
          let normPath = (file.path || '').trim();
          if (!normPath.startsWith('/')) normPath = '/' + normPath;
          const assetKey = `site_asset:${targetSlug}:${normPath}`;
          const mimeType = file.type || getMimeType(normPath);

          if (file.base64) {
            const bytes = base64ToUint8Array(file.base64);
            await env.WYNN_KV.put(assetKey, bytes.buffer, {
              metadata: { mimeType, size: bytes.length, updatedAt: nowIso }
            });
          } else if (file.text !== undefined) {
            await env.WYNN_KV.put(assetKey, file.text, {
              metadata: { mimeType, size: file.text.length, updatedAt: nowIso }
            });
          }
        }));

        // 3. Save site metadata (extract palette & salonName from index.html if present)
        let detectedPalette = body.palette || '';
        let detectedBizName = body.businessName || '';
        if (idxFile && idxFile.text) {
          if (!detectedPalette) {
            const palMatch = idxFile.text.match(/data-palette=["'](0[1-5])["']/);
            if (palMatch) detectedPalette = palMatch[1];
          }
          if (!detectedBizName) {
            const nameMatch = idxFile.text.match(/salonName:\s*"([^"]+)"/);
            if (nameMatch) detectedBizName = nameMatch[1];
          }
        }
        const mergedFilesList = isPartial && prevMeta && Array.isArray(prevMeta.filesList)
          ? Array.from(new Set([...prevMeta.filesList, ...newPathsSet]))
          : Array.from(new Set([...preservedPaths, ...newPathsSet]));

        await env.WYNN_KV.put(metaKey, JSON.stringify({
          slug: targetSlug,
          customerId: customerId || (cust && cust.id) || '',
          businessName: detectedBizName || (prevMeta && prevMeta.businessName) || '',
          palette: detectedPalette || (prevMeta && prevMeta.palette) || '01',
          uploadedAt: nowIso,
          filesCount: mergedFilesList.length,
          filesList: mergedFilesList
        }));

        // 4. Update customer in Stripe if customerId exists (or auto-resolve by slug)
        const brandedDemoUrl = `https://${targetSlug}.wynnpages.com.au`;
        let resolvedCustomerId = customerId;
        if (!resolvedCustomerId && effectiveCfg.stripeSecretKey) {
          const matched = await findCustomerBySlugOrId(targetSlug, effectiveCfg.stripeSecretKey).catch(() => null);
          if (matched && matched.id) resolvedCustomerId = matched.id;
        }
        let updatedCustRecord = null;
        if (resolvedCustomerId && effectiveCfg.stripeSecretKey) {
          const uParams = new URLSearchParams();
          uParams.append('metadata[demo_source_type]', 'kv');
          uParams.append('metadata[demo_files_count]', String(mergedFilesList.length));
          uParams.append('metadata[demo_uploaded_at]', nowIso);
          uParams.append('metadata[demo_slug]', targetSlug);
          uParams.append('metadata[demo_url]', brandedDemoUrl);
          if (detectedPalette) {
            uParams.append('metadata[demo_palette]', detectedPalette);
          }

          const uRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(resolvedCustomerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uParams.toString()
          });
          if (uRes.ok) {
            const uData = await uRes.json();
            updatedCustRecord = formatCustomerRecord(uData);
          }
        }

        // 5. Ensure subdomain route in background
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(ensureCloudflareSubdomain(targetSlug, env).catch(() => { }));
        } else {
          await ensureCloudflareSubdomain(targetSlug, env).catch(() => { });
        }

        return new Response(JSON.stringify({
          ok: true,
          slug: targetSlug,
          demoUrl: brandedDemoUrl,
          filesCount: files.length,
          client: updatedCustRecord
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 4d. Export Client Demo Bundle for Antigravity Local Editing (GET /api/demo-bundle?slug=xxx&key=...)
    if (url.pathname === '/api/demo-bundle' && request.method === 'GET') {
      try {
        const providedKey = url.searchParams.get('key') || request.headers.get('x-admin-key') || '';
        if (providedKey !== cfg.adminKey) {
          return new Response(JSON.stringify({ error: 'Unauthorized. Invalid Admin Passcode.' }), { status: 401, headers: corsHeaders });
        }

        const rawSlugOrId = (url.searchParams.get('slug') || url.searchParams.get('cid') || '').trim();
        if (!rawSlugOrId) {
          return new Response(JSON.stringify({ error: 'Missing ?slug= or ?cid= parameter.' }), { status: 400, headers: corsHeaders });
        }

        const client = cfg.stripeSecretKey
          ? await findCustomerBySlugOrId(rawSlugOrId, cfg.stripeSecretKey).catch(() => null)
          : null;
        const targetSlug = slugifyName((client && client.demoSlug) || rawSlugOrId);

        let meta = null;
        const files = [];
        if (env && env.WYNN_KV && targetSlug) {
          meta = await env.WYNN_KV.get(`site_meta:${targetSlug}`, 'json').catch(() => null);
          const pathsToRead = (meta && Array.isArray(meta.filesList) && meta.filesList.length)
            ? meta.filesList
            : ['/index.html'];

          for (const p of pathsToRead) {
            const normPath = p.startsWith('/') ? p : '/' + p;
            const assetKey = `site_asset:${targetSlug}:${normPath}`;
            const isText = /\.(html?|css|m?js|json|svg|txt|md|xml)$/i.test(normPath);
            if (isText) {
              const txt = await env.WYNN_KV.get(assetKey, 'text').catch(() => null);
              if (txt !== null) {
                files.push({ path: normPath, type: getMimeType(normPath), text: txt });
              }
            } else {
              const obj = await env.WYNN_KV.getWithMetadata(assetKey, 'arrayBuffer').catch(() => null);
              if (obj && obj.value) {
                files.push({
                  path: normPath,
                  type: (obj.metadata && obj.metadata.mimeType) || getMimeType(normPath),
                  base64: arrayBufferToBase64(obj.value)
                });
              }
            }
          }
        }

        return new Response(JSON.stringify({
          ok: true,
          slug: targetSlug,
          demoUrl: `https://${targetSlug}.wynnpages.com.au`,
          client,
          meta,
          files
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 4d. Lossless In-Place Palette Switcher (POST /api/switch-palette)
    if (url.pathname === '/api/switch-palette' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const auth = verifyAdminAuth(request, env, cfg, body);
        if (!auth.ok) {
          return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
        }

        if (!env || !env.WYNN_KV) {
          return new Response(JSON.stringify({ error: 'Cloudflare KV (WYNN_KV) is not bound or available!' }), { status: 500, headers: corsHeaders });
        }

        const validPalettes = ['01', '02', '03', '04', '05'];
        const targetPalette = String(body.palette || '').trim();
        if (!validPalettes.includes(targetPalette)) {
          return new Response(JSON.stringify({ error: 'Mã bộ màu không hợp lệ (hỗ trợ 01 - 05).' }), { status: 400, headers: corsHeaders });
        }

        const rawSlug = (body.slug || '').trim();
        const customerId = (body.customerId || '').trim();
        let targetSlug = slugifyName(rawSlug);
        let effectiveCfg = getConfig(env, body.credentials || {});

        if (!targetSlug && customerId && effectiveCfg.stripeSecretKey) {
          const cRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (cRes.ok) {
            const cust = await cRes.json();
            const formatted = formatCustomerRecord(cust);
            targetSlug = formatted.demoSlug;
          }
        }

        if (!targetSlug) {
          return new Response(JSON.stringify({ error: 'Thiếu slug tiệm cần đổi màu.' }), { status: 400, headers: corsHeaders });
        }

        // 1. Fetch index.html from KV
        const assetKey = `site_asset:${targetSlug}:/index.html`;
        let htmlText = await env.WYNN_KV.get(assetKey);
        if (!htmlText) {
          return new Response(JSON.stringify({ error: `Không tìm thấy index.html trong KV cho slug "${targetSlug}"!` }), { status: 404, headers: corsHeaders });
        }

        // 2. Perform lossless in-place replacement of data-palette and config.palette
        if (/data-palette=["']0[1-5]["']/.test(htmlText)) {
          htmlText = htmlText.replace(/data-palette=["']0[1-5]["']/, `data-palette="${targetPalette}"`);
        } else {
          htmlText = htmlText.replace(/<html([^>]*)>/, `<html$1 data-palette="${targetPalette}">`);
        }

        if (/palette:\s*['"]0[1-5]['"]/.test(htmlText)) {
          htmlText = htmlText.replace(/palette:\s*['"]0[1-5]['"]/, `palette: '${targetPalette}'`);
        }

        const nowIso = new Date().toISOString();
        await env.WYNN_KV.put(assetKey, htmlText, {
          metadata: { mimeType: 'text/html; charset=utf-8', size: htmlText.length, updatedAt: nowIso }
        });

        // 3. Update site_meta in KV
        const metaKey = `site_meta:${targetSlug}`;
        const prevMeta = await env.WYNN_KV.get(metaKey, 'json').catch(() => null);
        if (prevMeta) {
          prevMeta.palette = targetPalette;
          prevMeta.updatedAt = nowIso;
          await env.WYNN_KV.put(metaKey, JSON.stringify(prevMeta));
        }

        // 4. Update Stripe customer metadata if customerId is present
        let resolvedCustomerId = customerId;
        if (!resolvedCustomerId && effectiveCfg.stripeSecretKey) {
          const matched = await findCustomerBySlugOrId(targetSlug, effectiveCfg.stripeSecretKey).catch(() => null);
          if (matched && matched.id) resolvedCustomerId = matched.id;
        }
        if (resolvedCustomerId && effectiveCfg.stripeSecretKey) {
          const uParams = new URLSearchParams();
          uParams.append('metadata[demo_palette]', targetPalette);
          await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(resolvedCustomerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uParams.toString()
          }).catch(() => {});
        }

        return new Response(JSON.stringify({
          ok: true,
          slug: targetSlug,
          palette: targetPalette,
          message: `Đã đổi chuẩn màu ${targetPalette} thành công!`
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message || 'Lỗi server khi đổi màu!' }), { status: 500, headers: corsHeaders });
      }
    }

    // ================================================================
    // POST-PAYMENT REVISION PORTAL API ENDPOINTS
    // ================================================================

    // 4e. Extract Demo Data for Side-by-Side Revision Portal (GET /api/revision/get-demo-data)
    if (url.pathname === '/api/revision/get-demo-data' && request.method === 'GET') {
      try {
        const cid = (url.searchParams.get('cid') || url.searchParams.get('client_id') || '').trim();
        const email = (url.searchParams.get('email') || '').trim();
        const sessionId = (url.searchParams.get('session_id') || '').trim();
        const paymentIntentId = (url.searchParams.get('payment_intent') || url.searchParams.get('pi') || '').trim();

        let paymentReconcile = null;
        if (((sessionId && sessionId.startsWith('cs_')) || (paymentIntentId && paymentIntentId.startsWith('pi_'))) && cfg.stripeSecretKey) {
          paymentReconcile = await finalizeStripePaymentAndNotify({
            sessionId,
            paymentIntentId,
            origin: url.origin,
            env,
            ctx,
            cfg
          }).catch(() => null);
        }

        const effectiveCid = (paymentReconcile && paymentReconcile.cid) || cid;
        const effectiveEmail = (paymentReconcile && paymentReconcile.email) || email;

        let cust = null;
        if (effectiveCid && effectiveCid.startsWith('cus_') && cfg.stripeSecretKey) {
          cust = await findCustomerBySlugOrId(effectiveCid, cfg.stripeSecretKey);
        }
        if (!cust && effectiveEmail && cfg.stripeSecretKey) {
          cust = await findStripeCustomerByEmail(effectiveEmail, cfg.stripeSecretKey);
        }

        // Fallback/enrich from D1 clients table
        const dbRev = getD1(env);
        let d1Meta = null;
        if (dbRev) {
          await ensureD1Schema(env);
          let d1Row = null;
          if (effectiveCid) {
            d1Row = await dbRev.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(effectiveCid).first().catch(() => null);
          }
          if (!d1Row && (cust && cust.id)) {
            d1Row = await dbRev.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(cust.id).first().catch(() => null);
          }
          if (!d1Row && effectiveEmail) {
            d1Row = await dbRev.prepare('SELECT * FROM clients WHERE lower(email) = lower(?) LIMIT 1').bind(effectiveEmail).first().catch(() => null);
          }
          if (d1Row && d1Row.metadata_json) {
            try { d1Meta = JSON.parse(d1Row.metadata_json); } catch (_) {}
          }
          if (!d1Meta && d1Row) {
            d1Meta = {
              id: d1Row.id,
              email: d1Row.email,
              name: d1Row.name,
              businessName: d1Row.business_name,
              phone: d1Row.phone,
              demoSlug: d1Row.demo_slug,
              demoUrl: d1Row.demo_url,
              liveUrl: d1Row.live_url
            };
          }
        }

        if (!cust && !d1Meta) {
          return new Response(JSON.stringify({ ok: false, error: 'Customer not found' }), {
            status: 404,
            headers: corsHeaders
          });
        }

        const clientRecord = cust ? formatCustomerRecord(cust) : d1Meta;
        const resolvedClientId = (cust && cust.id) || (d1Meta && d1Meta.id) || effectiveCid;
        const cleanSlug = slugifyName(clientRecord.demoSlug || clientRecord.businessName || '');

        // Check revision data in D1 first, then KV, then Stripe metadata
        let savedRevData = (d1Meta && d1Meta.revisionData) || null;
        if (!savedRevData && env && env.WYNN_KV && resolvedClientId) {
          savedRevData = await env.WYNN_KV.get(`revision_data:${resolvedClientId}`, 'json').catch(() => null);
        }
        if (!savedRevData && cust && cust.metadata && cust.metadata.revision_json) {
          try {
            savedRevData = JSON.parse(cust.metadata.revision_json);
          } catch (_) {}
        }

        // Try to parse ATELIER_CONFIG, SALON_MENU_DATA, and live <img> tags from demo HTML in KV
        let demoConfig = null;
        let demoMenu = null;
        let rawDemoHtml = null;
        if (env && env.WYNN_KV && cleanSlug) {
          rawDemoHtml = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/index.html`, 'text').catch(() => null);
          if (rawDemoHtml) {
            const parsed = parseConfigAndMenuFromHtml(rawDemoHtml);
            demoConfig = parsed.config;
            demoMenu = parsed.menu;
          }
        }

        // Dynamically extract ACTUAL live Demo artwork / photos from the client's Demo HTML & config
        const demoBaseOrigin = cleanSlug ? `https://${cleanSlug}.wynnpages.com.au` : url.origin;
        const resolveDemoAssetUrl = (u) => {
          if (!u || typeof u !== 'string') return '';
          const trimmed = u.trim();
          if (!trimmed) return '';
          if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) return trimmed;
          if (trimmed.startsWith('./')) return `${demoBaseOrigin}/${trimmed.slice(2)}`;
          if (trimmed.startsWith('/')) {
            if (trimmed.startsWith('/assets/atelier/') || trimmed.startsWith('/api/places-photo')) {
              return `https://wynnpages.com.au${trimmed}`;
            }
            return `${demoBaseOrigin}${trimmed}`;
          }
          return `${demoBaseOrigin}/${trimmed}`;
        };

        const palMatch = rawDemoHtml && rawDemoHtml.match(/data-palette=["'](0[1-5])["']/);
        const activePalette = (demoConfig && demoConfig.palette) || (palMatch && palMatch[1]) || clientRecord.demoPalette || '01';
        const vaultBase = 'https://wynnpages.com.au/assets/atelier/nails';
        const paletteVaultMap = {
          '01': {
            hero: `${vaultBase}/hero-sanctuary.jpg`,
            biab: `${vaultBase}/biab-artistry.jpg`,
            pedi: `${vaultBase}/botanical-pedicure.jpg`,
            french: `${vaultBase}/micro-french-lookbook.jpg`
          },
          '02': {
            hero: `${vaultBase}/p02/hero.jpg`,
            biab: `${vaultBase}/p02/biab.jpg`,
            pedi: `${vaultBase}/p02/pedicure.jpg`,
            french: `${vaultBase}/p02/lookbook.jpg`
          },
          '03': {
            hero: `${vaultBase}/p03/hero.jpg`,
            biab: `${vaultBase}/p03/biab.jpg`,
            pedi: `${vaultBase}/p03/pedicure.jpg`,
            french: `${vaultBase}/p03/lookbook.jpg`
          },
          '04': {
            hero: `${vaultBase}/p04/hero.jpg`,
            biab: `${vaultBase}/p04/biab.jpg`,
            pedi: `${vaultBase}/p04/pedicure.jpg`,
            french: `${vaultBase}/p04/lookbook.jpg`
          },
          '05': {
            hero: `${vaultBase}/p05/hero.jpg`,
            biab: `${vaultBase}/p05/biab.jpg`,
            pedi: `${vaultBase}/p05/pedicure.jpg`,
            french: `${vaultBase}/p05/lookbook.jpg`
          }
        };
        const palDefaults = paletteVaultMap[activePalette] || paletteVaultMap['01'];

        const extractImgById = (htmlStr, idName) => {
          if (!htmlStr) return '';
          const re1 = new RegExp(`<img[^>]*id=["']${idName}["'][^>]*src=["']([^"']+)["']`, 'i');
          const m1 = htmlStr.match(re1);
          if (m1 && m1[1]) return m1[1];
          const re2 = new RegExp(`<img[^>]*src=["']([^"']+)["'][^>]*id=["']${idName}["']`, 'i');
          const m2 = htmlStr.match(re2);
          return (m2 && m2[1]) || '';
        };

        const demoPhotosList = [];
        const seenPhotoUrls = new Set();
        const pushDemoPhoto = (rawUrl, label) => {
          const fullUrl = resolveDemoAssetUrl(rawUrl);
          if (!fullUrl || seenPhotoUrls.has(fullUrl)) return;
          if (/favicon|logo|og-share/i.test(fullUrl)) return;
          seenPhotoUrls.add(fullUrl);
          const isDefaultStock = /\/assets\/atelier\/nails\/(?:p0[2-5]\/)?(?:hero-sanctuary|biab-artistry|botanical-pedicure|micro-french-lookbook|hero|biab|pedicure|lookbook)\.jpg$/i.test(fullUrl);
          demoPhotosList.push({
            url: fullUrl,
            label: label || `Demo Photo ${demoPhotosList.length + 1}`,
            isCustom: !isDefaultStock
          });
        };

        const cfgImgs = (demoConfig && demoConfig.images) || {};
        pushDemoPhoto(cfgImgs.hero || extractImgById(rawDemoHtml, 'hero-oil-img') || palDefaults.hero, 'Sanctuary Hero');
        pushDemoPhoto(cfgImgs.biabFeature || extractImgById(rawDemoHtml, 'feature-biab-img') || extractImgById(rawDemoHtml, 'ba-after-img') || palDefaults.biab, 'Signature Nail Craft');
        pushDemoPhoto(cfgImgs.pedicureFeature || extractImgById(rawDemoHtml, 'feature-pedicure-img') || extractImgById(rawDemoHtml, 'feature-pedi-img') || extractImgById(rawDemoHtml, 'ba-before-img') || palDefaults.pedi, 'Botanical Pedicure');

        if (Array.isArray(cfgImgs.lookbook)) {
          cfgImgs.lookbook.forEach((item, idx) => {
            const u = typeof item === 'string' ? item : (item && (item.src || item.url || item.image));
            const lbl = (item && (item.title || item.caption || item.label)) || `Lookbook ${idx + 1}`;
            if (u) pushDemoPhoto(u, lbl);
          });
        }

        if (rawDemoHtml) {
          const lookbookSectionMatch = rawDemoHtml.match(/<section[^>]*id=["']lookbook["'][\s\S]*?<\/section>/i);
          const scanChunk = lookbookSectionMatch ? lookbookSectionMatch[0] : rawDemoHtml;
          const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
          let mImg;
          while ((mImg = imgRegex.exec(scanChunk)) !== null && demoPhotosList.length < 6) {
            const srcVal = mImg[1];
            const altMatch = mImg[0].match(/alt=["']([^"']+)["']/i);
            const altText = altMatch && altMatch[1] ? altMatch[1].split(/[—•|-]/)[0].trim().slice(0, 28) : '';
            pushDemoPhoto(srcVal, altText || `Gallery ${demoPhotosList.length + 1}`);
          }
        }

        if (demoPhotosList.length < 4) {
          pushDemoPhoto(palDefaults.french, 'Micro-French');
        }

        const hasCustomDemoPhotos = demoPhotosList.some(p => p.isCustom);
        const resolvedLogoUrl = resolveDemoAssetUrl((demoConfig && (demoConfig.wordmarkUrl || demoConfig.logoUrl)) || clientRecord.logoDriveUrl || '');

        const clientResp = {
          id: resolvedClientId,
          email: clientRecord.email || effectiveEmail || '',
          dealStatus: clientRecord.dealStatus || 'standard',
          liveUrl: clientRecord.liveUrl || '',
          existingDomain: clientRecord.existingDomain || '',
          desiredDomains: clientRecord.desiredDomains || '',
          domainDelegated: Boolean(clientRecord.domainDelegated),
          logoUrl: resolvedLogoUrl,
          businessName: (demoConfig && demoConfig.salonName) || clientRecord.businessName || clientRecord.name,
          displayPhone: (demoConfig && demoConfig.displayPhone) || clientRecord.displayPhone || clientRecord.phone,
          phone: clientRecord.phone || (demoConfig && demoConfig.smsPhone),
          businessAddress: (demoConfig && demoConfig.address) || clientRecord.businessAddress,
          address: (demoConfig && demoConfig.address) || clientRecord.businessAddress,
          hours: (demoConfig && demoConfig.hours) || null,
          openingHours: clientRecord.openingHours || '',
          bookingUrl: (demoConfig && demoConfig.bookingUrl) || '',
          heroBadge: (demoConfig && demoConfig.heroBadge) || '',
          heroHeadline: (demoConfig && ((demoConfig.heroHeadlinePrefix || '') + ' ' + (demoConfig.heroHeadlineItalic || '')).trim()) || 'Quiet luxury for artful hands.',
          heroStory: (demoConfig && demoConfig.heroStory) || '',
          menu: demoMenu || null,
          photos: demoPhotosList.map(p => p.url),
          demoPhotos: demoPhotosList,
          hasCustomDemoPhotos,
          demoPalette: activePalette,
          demoUrl: clientRecord.demoUrl || clientRecord.brandedDemoUrl,
          demoSlug: clientRecord.demoSlug || cleanSlug
        };

        const revStatus = (cust && cust.metadata && cust.metadata.revision_status)
          || (d1Meta && d1Meta.revisionStatus)
          || (savedRevData && savedRevData.submittedAt ? 'submitted' : (savedRevData ? 'draft' : 'pending'));
        const revSubmittedAt = (cust && cust.metadata && cust.metadata.revision_submitted_at)
          || (d1Meta && d1Meta.revisionSubmittedAt)
          || (savedRevData && savedRevData.submittedAt)
          || '';
        const revDraftAt = (d1Meta && d1Meta.revisionDraftAt)
          || (savedRevData && savedRevData.draftSavedAt)
          || '';

        return new Response(JSON.stringify({
          ok: true,
          client: clientResp,
          revisionStatus: revStatus,
          revisionSubmittedAt: revSubmittedAt,
          revisionDraftAt: revDraftAt,
          revisionData: savedRevData
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 4f. Submit & Lock OR Save Draft of Revision Round (POST /api/revision/submit | POST /api/revision/save-draft)
    if ((url.pathname === '/api/revision/submit' || url.pathname === '/api/revision/save-draft') && request.method === 'POST') {
      try {
        const isDraft = url.pathname === '/api/revision/save-draft';
        const body = await request.json().catch(() => ({}));
        const cid = (body.cid || body.client_id || '').trim();
        const email = (body.email || '').trim();
        if (!cid && !email) {
          return new Response(JSON.stringify({ ok: false, error: 'Missing cid or email' }), { status: 400, headers: corsHeaders });
        }

        let cust = null;
        if (cid && cid.startsWith('cus_') && cfg.stripeSecretKey) {
          cust = await findCustomerBySlugOrId(cid, cfg.stripeSecretKey);
        }
        if (!cust && email && cfg.stripeSecretKey) {
          cust = await findStripeCustomerByEmail(email, cfg.stripeSecretKey);
        }

        const dbRevPost = getD1(env);
        let d1RowMeta = null;
        if (dbRevPost) {
          await ensureD1Schema(env);
          let d1Row = null;
          if (cid) d1Row = await dbRevPost.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(cid).first().catch(() => null);
          if (!d1Row && cust && cust.id) d1Row = await dbRevPost.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(cust.id).first().catch(() => null);
          if (!d1Row && email) d1Row = await dbRevPost.prepare('SELECT * FROM clients WHERE lower(email) = lower(?) LIMIT 1').bind(email).first().catch(() => null);
          if (d1Row && d1Row.metadata_json) {
            try { d1RowMeta = JSON.parse(d1Row.metadata_json); } catch (_) {}
          }
          if (!d1RowMeta && d1Row) {
            d1RowMeta = {
              id: d1Row.id,
              email: d1Row.email,
              name: d1Row.name,
              businessName: d1Row.business_name,
              phone: d1Row.phone,
              demoSlug: d1Row.demo_slug,
              demoUrl: d1Row.demo_url,
              liveUrl: d1Row.live_url
            };
          }
        }

        if (!cust && !d1RowMeta) {
          return new Response(JSON.stringify({ ok: false, error: 'Customer not found' }), { status: 404, headers: corsHeaders });
        }

        const nowIso = new Date().toISOString();
        const clientRecord = cust ? formatCustomerRecord(cust) : d1RowMeta;
        const resolvedClientId = (cust && cust.id) || (d1RowMeta && d1RowMeta.id) || cid;
        const cleanSlug = slugifyName(clientRecord.demoSlug || clientRecord.businessName || '');

        let prevRevData = (d1RowMeta && d1RowMeta.revisionData) || null;
        if (!prevRevData && env && env.WYNN_KV && resolvedClientId) {
          prevRevData = await env.WYNN_KV.get(`revision_data:${resolvedClientId}`, 'json').catch(() => null);
        }

        // Save uploaded multi-file Menu list (up to 4 files) & Salon Photos (up to 6 photos)
        let savedMenuFiles = Array.isArray(prevRevData && prevRevData.menuFiles) ? prevRevData.menuFiles : [];
        let savedMenuUrl = (prevRevData && prevRevData.menuFileUrl) || '';

        if (Array.isArray(body.menuFiles)) {
          const nextMenuFiles = [];
          const menuB64List = [];
          const incomingMenus = body.menuFiles.slice(0, 4);
          for (let i = 0; i < incomingMenus.length; i++) {
            const item = incomingMenus[i];
            if (!item) continue;
            const rawName = String(item.name || `menu-${i + 1}.jpg`).trim();
            if (item.dataUrl && String(item.dataUrl).startsWith('data:') && env && env.WYNN_KV) {
              const isPdf = String(item.dataUrl).startsWith('data:application/pdf');
              const mExt = isPdf ? 'pdf' : ((rawName.includes('.') ? rawName.split('.').pop().toLowerCase() : 'jpg').replace(/[^a-z0-9]/g, '') || 'jpg');
              const assetPath = `/assets/menu-revision-${i + 1}.${mExt}`;
              const mKey = `site_asset:${cleanSlug}:${assetPath}`;
              const base64Data = String(item.dataUrl).replace(/^data:[^;]+;base64,/, '');
              const binaryBuf = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
              const mimeType = isPdf ? 'application/pdf' : 'image/jpeg';
              await env.WYNN_KV.put(mKey, binaryBuf.buffer, {
                metadata: { mimeType, contentType: mimeType }
              }).catch(() => {});
              menuB64List.push(item.dataUrl);
              if (i === 0) {
                await env.WYNN_KV.put(`revision_file:${resolvedClientId}:menu`, item.dataUrl).catch(() => {});
              }
              const publicUrl = `https://${cleanSlug}.wynnpages.com.au${assetPath}?t=${Date.now()}`;
              nextMenuFiles.push({ name: rawName, url: publicUrl, assetPath, type: mimeType });
            } else if (item.url) {
              nextMenuFiles.push({ name: rawName, url: String(item.url), type: item.type || 'image/jpeg' });
            }
          }
          if (menuB64List.length > 0 && env && env.WYNN_KV) {
            await env.WYNN_KV.put(`revision_file:${resolvedClientId}:menu_list`, JSON.stringify(menuB64List)).catch(() => {});
          }
          savedMenuFiles = nextMenuFiles;
          savedMenuUrl = (savedMenuFiles[0] && savedMenuFiles[0].url) || '';
        } else if (body.menuFileBase64 && env && env.WYNN_KV) {
          const mExt = (body.menuFileName && body.menuFileName.includes('.')) ? body.menuFileName.split('.').pop() : 'jpg';
          const mKey = `site_asset:${cleanSlug}:/assets/menu-revision.${mExt}`;
          const base64Data = body.menuFileBase64.replace(/^data:[^;]+;base64,/, '');
          const binaryBuf = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
          const mimeType = body.menuFileBase64.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg';
          await env.WYNN_KV.put(mKey, binaryBuf.buffer, {
            metadata: { mimeType, contentType: mimeType }
          }).catch(() => {});
          await env.WYNN_KV.put(`revision_file:${resolvedClientId}:menu`, body.menuFileBase64).catch(() => {});
          savedMenuUrl = `https://${cleanSlug}.wynnpages.com.au/assets/menu-revision.${mExt}`;
          savedMenuFiles = [{ name: body.menuFileName || `menu.${mExt}`, url: savedMenuUrl, type: mimeType }];
        }

        let savedSalonPhotos = Array.isArray(prevRevData && prevRevData.salonPhotos) ? prevRevData.salonPhotos : [];
        if (Array.isArray(body.salonPhotos)) {
          const nextSalonPhotos = [];
          const incomingPhotos = body.salonPhotos.slice(0, 6);
          for (let i = 0; i < incomingPhotos.length; i++) {
            const item = incomingPhotos[i];
            if (!item) continue;
            const rawName = String(item.name || `salon-photo-${i + 1}.jpg`).trim();
            if (item.dataUrl && String(item.dataUrl).startsWith('data:') && env && env.WYNN_KV) {
              const pExt = (rawName.includes('.') ? rawName.split('.').pop().toLowerCase() : 'jpg').replace(/[^a-z0-9]/g, '') || 'jpg';
              const assetPath = `/assets/client-photo-${i + 1}.${pExt}`;
              const pKey = `site_asset:${cleanSlug}:${assetPath}`;
              const base64Data = String(item.dataUrl).replace(/^data:[^;]+;base64,/, '');
              const binaryBuf = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
              await env.WYNN_KV.put(pKey, binaryBuf.buffer, {
                metadata: { mimeType: 'image/jpeg', contentType: 'image/jpeg' }
              }).catch(() => {});
              if (i === 0) {
                await env.WYNN_KV.put(`revision_file:${resolvedClientId}:photos`, item.dataUrl).catch(() => {});
              }
              const publicUrl = `https://${cleanSlug}.wynnpages.com.au${assetPath}?t=${Date.now()}`;
              nextSalonPhotos.push({ name: rawName, url: publicUrl, type: 'image/jpeg' });
            } else if (item.url) {
              nextSalonPhotos.push({ name: rawName, url: String(item.url), type: item.type || 'image/jpeg' });
            }
          }
          savedSalonPhotos = nextSalonPhotos;
        } else if (body.photosFileBase64 && env && env.WYNN_KV) {
          await env.WYNN_KV.put(`revision_file:${resolvedClientId}:photos`, body.photosFileBase64).catch(() => {});
        }

        const resolvedMenuFileName = savedMenuFiles.length
          ? savedMenuFiles.map(f => f.name).join(', ')
          : (body.menuFileName || (prevRevData && prevRevData.menuFileName) || '');
        const resolvedPhotosFileName = savedSalonPhotos.length
          ? savedSalonPhotos.map(f => f.name).join(', ')
          : (body.photosFileName || (prevRevData && prevRevData.photosFileName) || '');

        // Save optional uploaded Brand Logo into KV (`site_asset:${cleanSlug}:/assets/client-logo.${ext}`)
        let savedLogoUrl = (prevRevData && prevRevData.logoUrl) || '';
        let savedLogoFileName = (prevRevData && prevRevData.logoFileName) || '';
        let savedLogoAssetPath = '';
        if (body.logoFile && body.logoFile.dataUrl && String(body.logoFile.dataUrl).startsWith('data:') && env && env.WYNN_KV && cleanSlug) {
          const rawLogoName = String(body.logoFile.name || 'client-logo.png').trim();
          const dataStr = String(body.logoFile.dataUrl);
          const mimeMatch = dataStr.match(/^data:([^;,]+)(?:;[^,]*)?,(.*)$/s);
          const lMime = (mimeMatch && mimeMatch[1]) || body.logoFile.type || 'image/png';
          const isSvg = lMime.includes('svg') || rawLogoName.toLowerCase().endsWith('.svg');
          const lExt = isSvg ? 'svg' : (lMime.includes('jpeg') || lMime.includes('jpg') ? 'jpg' : (lMime.includes('webp') ? 'webp' : 'png'));
          savedLogoAssetPath = `/assets/client-logo.${lExt}`;
          const lKey = `site_asset:${cleanSlug}:${savedLogoAssetPath}`;
          if (dataStr.includes(';base64,')) {
            const b64Part = dataStr.replace(/^data:[^;]+;base64,/, '');
            const binBuf = Uint8Array.from(atob(b64Part), ch => ch.charCodeAt(0));
            await env.WYNN_KV.put(lKey, binBuf.buffer, {
              metadata: { mimeType: lMime, contentType: lMime, updatedAt: nowIso }
            }).catch(() => {});
          } else if (mimeMatch && mimeMatch[2]) {
            const textPayload = decodeURIComponent(mimeMatch[2]);
            await env.WYNN_KV.put(lKey, textPayload, {
              metadata: { mimeType: lMime, contentType: lMime, updatedAt: nowIso }
            }).catch(() => {});
          }
          savedLogoUrl = `https://${cleanSlug}.wynnpages.com.au${savedLogoAssetPath}?t=${Date.now()}`;
          savedLogoFileName = rawLogoName;

          const curMetaKey = `site_meta:${cleanSlug}`;
          const curMeta = await env.WYNN_KV.get(curMetaKey, 'json').catch(() => null);
          if (curMeta && Array.isArray(curMeta.filesList)) {
            curMeta.filesList = Array.from(new Set([...curMeta.filesList, savedLogoAssetPath]));
            curMeta.filesCount = curMeta.filesList.length;
            await env.WYNN_KV.put(curMetaKey, JSON.stringify(curMeta)).catch(() => {});
          }

          if (!isDraft) {
            const liveHtml = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/index.html`, 'text').catch(() => null);
            if (liveHtml) {
              const parsedLive = parseConfigAndMenuFromHtml(liveHtml);
              if (parsedLive && parsedLive.config) {
                parsedLive.config.logoUrl = savedLogoAssetPath;
                const patchedHtml = updateHtmlWithConfigAndMenu(liveHtml, parsedLive.config, null);
                await env.WYNN_KV.put(`site_asset:${cleanSlug}:/index.html`, patchedHtml, {
                  metadata: { mimeType: 'text/html; charset=utf-8', updatedAt: nowIso }
                }).catch(() => {});
              }
            }
          }
        } else if (body.logoFile && body.logoFile.url) {
          savedLogoUrl = String(body.logoFile.url);
          savedLogoFileName = String(body.logoFile.name || 'client-logo.png');
        } else if (body.logoFile === null) {
          savedLogoUrl = '';
          savedLogoFileName = '';
        }

        const revPayload = {
          cid: resolvedClientId,
          email: (cust && cust.email) || clientRecord.email || email,
          bizName: body.bizName || '',
          phone: body.phone || '',
          address: body.address || '',
          hours: body.hours || '',
          bookingUrl: body.bookingUrl || '',
          heroHeadline: body.heroHeadline || '',
          heroStory: body.heroStory || '',
          menuText: body.menuText || '',
          menuFileName: resolvedMenuFileName,
          menuFileUrl: savedMenuUrl,
          menuFiles: savedMenuFiles,
          photosFileName: resolvedPhotosFileName,
          salonPhotos: savedSalonPhotos,
          logoUrl: savedLogoUrl,
          logoFileName: savedLogoFileName,
          domainConciergeRequested: Boolean(body.domainConciergeRequested),
          desiredDomain: body.desiredDomain || '',
          notes: body.notes || '',
          ...(isDraft ? { draftSavedAt: nowIso, isDraft: true } : { submittedAt: nowIso, isDraft: false })
        };

        // Store revision JSON in KV as well (explicit save/submit action, not polling)
        if (env && env.WYNN_KV) {
          await env.WYNN_KV.put(`revision_data:${resolvedClientId}`, JSON.stringify(revPayload)).catch(() => {});
        }

        // If Save Draft: store in D1 & Stripe draft status WITHOUT locking and WITHOUT sending notifications
        if (isDraft) {
          if (cust && cust.id && cfg.stripeSecretKey) {
            const draftP = new URLSearchParams();
            draftP.append('metadata[revision_status]', 'draft');
            draftP.append('metadata[revision_draft_at]', nowIso);
            await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(cust.id)}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${cfg.stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
              },
              body: draftP.toString()
            }).catch(() => {});
          }
          await upsertD1Client(env, {
            ...clientRecord,
            id: resolvedClientId,
            revisionStatus: 'draft',
            revisionDraftAt: nowIso,
            revisionData: revPayload
          });
          return new Response(JSON.stringify({
            ok: true,
            draft: true,
            savedAt: nowIso,
            revisionData: revPayload,
            message: 'Draft saved! You can safely close this page and return later.'
          }), { status: 200, headers: corsHeaders });
        }

        // Build summary text for Stripe metadata
        const summaryParts = [];
        if (savedLogoFileName) summaryParts.push(`Logo: ${savedLogoFileName}`);
        if (revPayload.bizName) summaryParts.push(`Name: ${revPayload.bizName}`);
        if (revPayload.phone) summaryParts.push(`Phone: ${revPayload.phone}`);
        if (revPayload.address) summaryParts.push(`Addr: ${revPayload.address}`);
        if (revPayload.menuText || revPayload.menuFileName) summaryParts.push(`Menu: ${revPayload.menuFileName || 'Text tweaks'}`);
        if (savedSalonPhotos.length) summaryParts.push(`Photos: ${savedSalonPhotos.length} uploaded`);
        if (revPayload.domainConciergeRequested) summaryParts.push(`Domain Help Requested (${revPayload.desiredDomain || 'Concierge'})`);
        if (revPayload.notes) summaryParts.push(`Notes: ${revPayload.notes}`);
        const revSummary = summaryParts.join(' • ') || 'Comprehensive 1-round revisions submitted';

        // Notify Studio Admin (App/Telegram) immediately with detailed breakdown
        const notifyBizName = revPayload.bizName || clientRecord.businessName || 'Khách hàng';
        const tgDetails = [
          `🏢 Tiệm: ${notifyBizName}`,
          savedLogoFileName ? `✨ Logo mới tải lên: ${savedLogoFileName}` : '',
          revPayload.phone ? `📞 Số điện thoại hiển thị: ${revPayload.phone}` : '',
          revPayload.address ? `📍 Địa chỉ tiệm: ${revPayload.address}` : '',
          revPayload.hours ? `🕒 Giờ mở cửa: ${revPayload.hours}` : '',
          savedMenuFiles.length ? `📋 Ảnh bảng giá tải lên: ${savedMenuFiles.length} trang (${revPayload.menuFileName})` : '',
          revPayload.menuText ? `✏️ Ghi chú sửa giá: ${revPayload.menuText.slice(0, 160)}` : '',
          savedSalonPhotos.length ? `📸 Ảnh tiệm tải lên: ${savedSalonPhotos.length} ảnh` : '',
          revPayload.desiredDomain ? `🌐 Tên miền mong muốn: ${revPayload.desiredDomain}` : '',
          revPayload.domainConciergeRequested ? `🆘 KHÁCH NHỜ STUDIO CÀI ĐẶT TÊN MIỀN TRỌN GÓI TỪ A–Z!` : '',
          revPayload.notes ? `💬 Yêu cầu thêm: ${revPayload.notes.slice(0, 200)}` : '',
          `\n👉 Hãy mở trang quản trị bấm nút "Sửa Đổi & AI" để hệ thống tự động cập nhật ngay!`
        ].filter(Boolean).join('\n');

        await recordActivityAndNotify({
          type: 'revision_submitted',
          title: revPayload.domainConciergeRequested
            ? '🆘 Khách gửi yêu cầu sửa Web & nhờ cài tên miền A–Z!'
            : '📝 Khách đã gửi yêu cầu chỉnh sửa Web!',
          message: tgDetails,
          clientName: notifyBizName,
          slug: cleanSlug,
          env,
          ctx
        });
        await upsertD1Client(env, {
          ...clientRecord,
          id: resolvedClientId,
          businessName: revPayload.bizName || clientRecord.businessName,
          displayPhone: revPayload.phone || clientRecord.displayPhone,
          businessAddress: revPayload.address || clientRecord.businessAddress,
          desiredDomains: revPayload.desiredDomain || clientRecord.desiredDomains,
          domainConciergeRequested: Boolean(revPayload.domainConciergeRequested),
          revisionStatus: 'submitted',
          revisionSubmittedAt: nowIso,
          revisionSummary: revSummary,
          revisionMenuFileName: revPayload.menuFileName || '',
          revisionMenuFileUrl: savedMenuUrl || '',
          revisionPhotosFileName: revPayload.photosFileName || '',
          revisionData: revPayload
        });

        // Always send Confirmation / Domain Guide Email + SMS to Client on final revision submission
        const clientNotifyTask = triggerLifecycleNotification({
          stage: 'outbound_revision_submitted',
          client: {
            id: resolvedClientId,
            name: clientRecord.name || revPayload.bizName || '',
            businessName: revPayload.bizName || clientRecord.businessName || clientRecord.name || '',
            email: (cust && cust.email) || email || clientRecord.email || '',
            phone: clientRecord.phone || clientRecord.displayPhone || revPayload.phone || '',
            liveUrl: clientRecord.liveUrl || '',
            existingDomain: clientRecord.existingDomain || '',
            desiredDomains: revPayload.desiredDomain || clientRecord.desiredDomains || '',
            domainDelegated: Boolean(clientRecord.domainDelegated),
            domainConciergeRequested: Boolean(revPayload.domainConciergeRequested)
          },
          origin: url.origin,
          cfg,
          env,
          ctx,
          waitForTelegram: true
        }).catch((err) => ({ error: err.message }));

        let adminEmailTask = Promise.resolve(null);
        if (cfg.resendApiKey) {
          const bizLabel = revPayload.bizName || clientRecord.businessName || 'Client';
          const emailHtml = `
            <div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#fcf9f3;border:1px solid #e5dec9;border-radius:18px;">
              <h2 style="color:#96432b;margin-top:0;font-size:20px;">⚡ [1-ROUND REVISION SUBMITTED] ${bizLabel}!</h2>
              <p style="font-size:14px;color:#2b251e;line-height:1.5;"><strong>${bizLabel}</strong> just submitted their single complimentary revision round on the portal.</p>
              <div style="background:#fff;border:1px solid #d5cebf;border-radius:12px;padding:14px;margin:16px 0;font-size:13px;line-height:1.6;">
                <div><strong>Business:</strong> ${bizLabel}</div>
                <div><strong>Summary:</strong> ${revSummary}</div>
                ${revPayload.menuText ? `<div><strong>Menu Tweaks:</strong> <pre style="background:#f8f9fa;padding:8px;border-radius:6px;font-family:monospace;white-space:pre-wrap;">${revPayload.menuText}</pre></div>` : ''}
                ${savedMenuUrl ? `<div><strong>Uploaded Menu:</strong> <a href="${savedMenuUrl}" target="_blank">${revPayload.menuFileName || 'View Menu'}</a></div>` : ''}
                ${revPayload.notes ? `<div><strong>Final Notes:</strong> <em>"${revPayload.notes}"</em></div>` : ''}
              </div>
              <p style="margin-top:20px;"><a href="https://wynnpages.com.au/admin" style="display:inline-block;background:#96432b;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:12px 22px;border-radius:12px;">Open Admin &amp; Run 1-Click AI Auto-Edit →</a></p>
            </div>
          `;
          adminEmailTask = sendResendEmail({
            to: 'hello@wynnpages.com.au',
            subject: `⚡ [1-ROUND REVISION] ${bizLabel} submitted updates!`,
            html: emailHtml,
            cfg
          }).catch(() => null);
        }

        const [clientNotifyRes] = await Promise.all([clientNotifyTask, adminEmailTask]);
        const domainGuideDelivered = Boolean(
          clientNotifyRes && (
            (clientNotifyRes.emailResult && clientNotifyRes.emailResult.sent) ||
            (clientNotifyRes.smsResult && clientNotifyRes.smsResult.sent)
          )
        );

        // Update Stripe Customer metadata (revision lock + domain guide delivery logs)
        if (cfg.stripeSecretKey && cust && cust.id) {
          const uP = new URLSearchParams();
          uP.append('metadata[revision_status]', 'submitted');
          uP.append('metadata[revision_submitted_at]', nowIso);
          uP.append('metadata[revision_summary]', revSummary.slice(0, 480));
          if (revPayload.menuFileName) uP.append('metadata[revision_menu_file_name]', revPayload.menuFileName.slice(0, 200));
          if (savedMenuUrl) uP.append('metadata[revision_menu_file_url]', savedMenuUrl.slice(0, 480));
          if (revPayload.photosFileName) uP.append('metadata[revision_photos_file_name]', revPayload.photosFileName.slice(0, 200));
          if (domainGuideDelivered) {
            uP.append('metadata[domain_guide_sent]', 'true');
            uP.append('metadata[domain_guide_sent_at]', nowIso);
          }
          if (clientNotifyRes && clientNotifyRes.smsResult) {
            const smsSummary = clientNotifyRes.smsResult.sent
              ? `OK (${clientNotifyRes.smsResult.to}) [outbound_revision_submitted] @ ${nowIso}`
              : `ERR: ${clientNotifyRes.smsResult.reason || 'Skipped'} [outbound_revision_submitted]`;
            uP.append('metadata[last_sms_log]', smsSummary.slice(0, 480));
          }
          if (clientNotifyRes && clientNotifyRes.emailResult) {
            const emailSummary = clientNotifyRes.emailResult.sent
              ? `OK (${clientNotifyRes.emailResult.to}) [outbound_revision_submitted] @ ${nowIso}`
              : `ERR: ${clientNotifyRes.emailResult.reason || 'Skipped'} [outbound_revision_submitted]`;
            uP.append('metadata[last_email_log]', emailSummary.slice(0, 480));
          }

          await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(cust.id)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${cfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          }).catch(() => {});
        }

        const updatedClientForD1 = {
          ...clientRecord,
          id: resolvedClientId,
          businessName: clientRecord.businessName,
          revisionStatus: 'submitted',
          revisionSubmittedAt: nowIso,
          revisionData: revPayload
        };
        await upsertD1Client(env, updatedClientForD1);
        await syncClientsKvSnapshot(env);

        return new Response(JSON.stringify({
          ok: true,
          message: 'Revisions locked and submitted successfully.',
          domainGuideSent: domainGuideDelivered,
          notification: clientNotifyRes
        }), {
          status: 200,
          headers: corsHeaders
        });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 4f-2. Get Revision Attached File (GET /api/revision/get-file?cid=...&type=menu|photos)
    if (url.pathname === '/api/revision/get-file' && request.method === 'GET') {
      try {
        const cid = (url.searchParams.get('cid') || '').trim();
        const type = (url.searchParams.get('type') || 'menu').trim(); // 'menu' or 'photos'
        if (!cid) {
          return new Response('Missing cid', { status: 400 });
        }

        let base64Data = null;
        if (env && env.WYNN_KV) {
          base64Data = await env.WYNN_KV.get(`revision_file:${cid}:${type}`, 'text').catch(() => null);
        }

        if (!base64Data) {
          return new Response('File not found in KV', { status: 404 });
        }

        // Format is data:[mime];base64,[data]
        let mime = 'image/jpeg';
        let rawB64 = base64Data;
        const match = base64Data.match(/^data:([^;]+);base64,(.+)$/s);
        if (match) {
          mime = match[1];
          rawB64 = match[2];
        }

        const binStr = atob(rawB64);
        const len = binStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binStr.charCodeAt(i);
        }

        return new Response(bytes.buffer, {
          status: 200,
          headers: {
            'Content-Type': mime,
            'Cache-Control': 'public, max-age=86400',
            ...corsHeaders
          }
        });
      } catch (err) {
        return new Response('Error retrieving file: ' + err.message, { status: 500 });
      }
    }

    // 4f-3. Onboarding Brief Cloud Save Draft & Resume (GET /api/onboarding/get-draft | POST /api/onboarding/save-draft)
    if (url.pathname === '/api/onboarding/get-draft' && request.method === 'GET') {
      try {
        const cid = (url.searchParams.get('cid') || url.searchParams.get('client_id') || '').trim();
        const email = (url.searchParams.get('email') || '').trim().toLowerCase();
        const sessionId = (url.searchParams.get('session_id') || '').trim();
        const keys = [];
        if (cid) keys.push(`onboarding_draft:cid:${cid}`);
        if (email) keys.push(`onboarding_draft:email:${email}`);
        if (sessionId) keys.push(`onboarding_draft:sid:${sessionId}`);

        let draft = null;
        const dbOb = getD1(env);
        if (dbOb && keys.length > 0) {
          await ensureD1Schema(env);
          for (const k of keys) {
            const row = await dbOb.prepare('SELECT value, updated_at FROM settings WHERE key = ? LIMIT 1').bind(k).first().catch(() => null);
            if (row && row.value) {
              try {
                draft = JSON.parse(row.value);
                if (draft) break;
              } catch (_) {}
            }
          }
        }
        return new Response(JSON.stringify({ ok: true, draft }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    if (url.pathname === '/api/onboarding/save-draft' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const cid = String(body.cid || body.client_id || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const sessionId = String(body.sessionId || body.session_id || '').trim();
        const nowIso = new Date().toISOString();

        const keys = [];
        if (cid) keys.push(`onboarding_draft:cid:${cid}`);
        if (email) keys.push(`onboarding_draft:email:${email}`);
        if (sessionId) keys.push(`onboarding_draft:sid:${sessionId}`);

        if (keys.length === 0) {
          return new Response(JSON.stringify({ ok: false, error: 'Please enter your email or open via your personal onboarding link to save a draft.' }), { status: 400, headers: corsHeaders });
        }

        const draftPayload = {
          cid,
          email: String(body.email || '').trim(),
          sessionId,
          briefType: String(body.briefType || 'organic'),
          currentStep: Number(body.currentStep || 1),
          businessName: String(body.businessName || ''),
          displayPhone: String(body.displayPhone || ''),
          businessAddress: String(body.businessAddress || ''),
          socialLinks: String(body.socialLinks || ''),
          logoFileName: String(body.logoFileName || ''),
          logoLink: String(body.logoLink || ''),
          menuFileName: String(body.menuFileName || ''),
          menuLink: String(body.menuLink || ''),
          hasPhotos: String(body.hasPhotos || ''),
          photosFileName: String(body.photosFileName || ''),
          photosLink: String(body.photosLink || ''),
          brandColors: String(body.brandColors || ''),
          vibeLinks: String(body.vibeLinks || ''),
          hasDomain: String(body.hasDomain || ''),
          existingDomain: String(body.existingDomain || ''),
          desiredDomains: String(body.desiredDomains || ''),
          savedAt: nowIso
        };

        const dbOb = getD1(env);
        if (dbOb) {
          await ensureD1Schema(env);
          const payloadStr = JSON.stringify(draftPayload);
          const stmts = keys.map((k) =>
            dbOb.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
              .bind(k, payloadStr, nowIso)
          );
          await dbOb.batch(stmts).catch(() => {});
        }

        return new Response(JSON.stringify({
          ok: true,
          savedAt: nowIso,
          message: 'Draft saved! You can safely close this page and return later.'
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 4g-0. Admin 1-Click Cloud AI Oil Painting & Google Photos Applier (POST /api/admin/generate-ai-art)
    if (url.pathname === '/api/admin/generate-ai-art' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const auth = verifyAdminAuth(request, env, cfg, body);
        if (!auth.ok) {
          return new Response(JSON.stringify({ ok: false, error: auth.error }), { status: auth.status, headers: corsHeaders });
        }
        const cid = String(body.cid || '').trim();
        const reqSlug = slugifyName(body.slug || cid);
        const mode = String(body.mode || 'ai_oil_painting').trim();
        const customPrompt = String(body.customPrompt || '').trim();
        if (!cid && !reqSlug) {
          return new Response(JSON.stringify({ ok: false, error: 'Missing cid or slug' }), { status: 400, headers: corsHeaders });
        }

        let clientRecord = null;
        const dbArt = getD1(env);
        if (dbArt) {
          await ensureD1Schema(env);
          let aRow = await dbArt.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(cid).first().catch(() => null);
          if (!aRow && reqSlug) {
            aRow = await dbArt.prepare('SELECT * FROM clients WHERE LOWER(demo_slug) = LOWER(?) LIMIT 1').bind(reqSlug).first().catch(() => null);
          }
          if (aRow) {
            let aMeta = {};
            try { aMeta = JSON.parse(aRow.metadata_json || '{}'); } catch (_) {}
            clientRecord = {
              ...aMeta,
              id: aRow.id,
              businessName: aRow.business_name || aMeta.businessName || aRow.name,
              demoSlug: aRow.demo_slug || aMeta.demoSlug || slugifyName(aRow.business_name || aRow.name || '')
            };
          }
        }
        if (cfg.stripeSecretKey) {
          const sRec = await findCustomerBySlugOrId(cid, cfg.stripeSecretKey).catch(() => null);
          if (sRec) clientRecord = { ...(clientRecord || {}), ...sRec };
        }
        if (!clientRecord) {
          return new Response(JSON.stringify({ ok: false, error: 'Client not found' }), { status: 404, headers: corsHeaders });
        }

        const cleanSlug = slugifyName(clientRecord.demoSlug || clientRecord.businessName || '');
        if (!cleanSlug || !env || !env.WYNN_KV) {
          return new Response(JSON.stringify({ ok: false, error: 'Demo slug or KV unavailable' }), { status: 400, headers: corsHeaders });
        }

        const currentHtml = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/index.html`, 'text').catch(() => null);
        if (!currentHtml) {
          return new Response(JSON.stringify({ ok: false, error: 'Chưa có file HTML Demo trong KV cho tiệm này.' }), { status: 404, headers: corsHeaders });
        }

        const { config, menu } = parseConfigAndMenuFromHtml(currentHtml);
        if (!config) {
          return new Response(JSON.stringify({ ok: false, error: 'Không đọc được ATELIER_CONFIG từ bản Demo.' }), { status: 400, headers: corsHeaders });
        }

        const activePal = ['01', '02', '03', '04', '05'].includes(String(config.palette || clientRecord.demoPalette))
          ? String(config.palette || clientRecord.demoPalette)
          : '01';
        const vaultBase = 'https://wynnpages.com.au/assets/atelier/nails';
        const vaultMap = {
          '01': { hero: `${vaultBase}/hero-sanctuary.jpg`, beforeNail: `${vaultBase}/before-natural-nails.jpg`, afterNail: `${vaultBase}/biab-artistry.jpg`, biab: `${vaultBase}/biab-artistry.jpg`, pedi: `${vaultBase}/botanical-pedicure.jpg`, lookbook: [`${vaultBase}/lookbook-gilded-french.jpg`, `${vaultBase}/lookbook-pearl-glaze.jpg`, `${vaultBase}/lookbook-velvet-rose.jpg`, `${vaultBase}/lookbook-bare-cashmere.jpg`] },
          '02': { hero: `${vaultBase}/p02/hero.jpg`, beforeNail: `${vaultBase}/before-natural-nails.jpg`, afterNail: `${vaultBase}/biab-artistry.jpg`, biab: `${vaultBase}/p02/biab.jpg`, pedi: `${vaultBase}/p02/pedicure.jpg`, lookbook: [`${vaultBase}/p02/lookbook-1.jpg`, `${vaultBase}/p02/lookbook-2.jpg`, `${vaultBase}/lookbook-velvet-rose.jpg`, `${vaultBase}/lookbook-bare-cashmere.jpg`] },
          '03': { hero: `${vaultBase}/p03/hero.jpg`, beforeNail: `${vaultBase}/before-natural-nails.jpg`, afterNail: `${vaultBase}/biab-artistry.jpg`, biab: `${vaultBase}/p03/biab.jpg`, pedi: `${vaultBase}/p03/pedicure.jpg`, lookbook: [`${vaultBase}/lookbook-velvet-rose.jpg`, `${vaultBase}/p03/lookbook-1.jpg`, `${vaultBase}/p03/lookbook-2.jpg`, `${vaultBase}/lookbook-bare-cashmere.jpg`] },
          '04': { hero: `${vaultBase}/p04/hero.jpg`, beforeNail: `${vaultBase}/before-natural-nails.jpg`, afterNail: `${vaultBase}/biab-artistry.jpg`, biab: `${vaultBase}/p04/biab.jpg`, pedi: `${vaultBase}/p04/pedicure.jpg`, lookbook: [`${vaultBase}/p04/lookbook-1.jpg`, `${vaultBase}/lookbook-velvet-rose.jpg`, `${vaultBase}/p04/lookbook-2.jpg`, `${vaultBase}/lookbook-bare-cashmere.jpg`] },
          '05': { hero: `${vaultBase}/p05/hero.jpg`, beforeNail: `${vaultBase}/before-natural-nails.jpg`, afterNail: `${vaultBase}/biab-artistry.jpg`, biab: `${vaultBase}/p05/biab.jpg`, pedi: `${vaultBase}/p05/pedicure.jpg`, lookbook: [`${vaultBase}/p05/lookbook-1.jpg`, `${vaultBase}/lookbook-velvet-rose.jpg`, `${vaultBase}/p05/lookbook-2.jpg`, `${vaultBase}/lookbook-bare-cashmere.jpg`] }
        };
        const pv = vaultMap[activePal] || vaultMap['01'];
        const photosList = Array.isArray(clientRecord.placesPhotos) && clientRecord.placesPhotos.length
          ? clientRecord.placesPhotos
          : (Array.isArray(body.photos) ? body.photos : []);

        await env.WYNN_KV.put(`site_asset:${cleanSlug}:/index.pre-ai-backup.html`, currentHtml).catch(() => {});
        if (mode === 'restore_vault') {
          config.images = config.images || {};
          config.images.hero = pv.hero;
          config.images.beforeNail = pv.beforeNail;
          config.images.afterNail = pv.afterNail;
          config.images.biabFeature = pv.biab;
          config.images.pedicureFeature = pv.pedi;
          if (Array.isArray(config.images.lookbook)) {
            config.images.lookbook = config.images.lookbook.map((it, idx) => ({ ...it, src: pv.lookbook[idx % pv.lookbook.length] }));
          }
          const updatedHtml = updateHtmlWithConfigAndMenu(currentHtml, config, menu);
          await env.WYNN_KV.put(`site_asset:${cleanSlug}:/index.html`, updatedHtml);
          return new Response(JSON.stringify({
            ok: true,
            mode,
            previewUrl: `https://${cleanSlug}.wynnpages.com.au`,
            summary: `Đã khôi phục bộ tranh sơn dầu mặc định (Bảng màu ${activePal})!`
          }), { status: 200, headers: corsHeaders });
        }

        if (mode === 'apply_google_photos') {
          if (!photosList.length) {
            return new Response(JSON.stringify({ ok: false, error: 'Tiệm này chưa có ảnh Google Maps được lưu trong hồ sơ.' }), { status: 400, headers: corsHeaders });
          }
          const photoUrls = photosList.slice(0, 6).map((ref) =>
            String(ref).startsWith('http') ? String(ref) : `https://wynnpages.com.au/api/places-photo?ref=${encodeURIComponent(ref)}&maxWidth=1200`
          );
          config.images = config.images || {};
          if (photoUrls[0]) config.images.hero = photoUrls[0];
          if (photoUrls[1]) config.images.biabFeature = photoUrls[1];
          if (photoUrls[2]) config.images.pedicureFeature = photoUrls[2];
          if (Array.isArray(config.images.lookbook) && config.images.lookbook.length) {
            config.images.lookbook = config.images.lookbook.map((it, idx) => ({
              ...it,
              src: photoUrls[idx % photoUrls.length]
            }));
          }
          const updatedHtml = updateHtmlWithConfigAndMenu(currentHtml, config, menu);
          await env.WYNN_KV.put(`site_asset:${cleanSlug}:/index.html`, updatedHtml);
          return new Response(JSON.stringify({
            ok: true,
            mode,
            previewUrl: `https://${cleanSlug}.wynnpages.com.au`,
            appliedPhotos: photoUrls,
            summary: `Đã áp dụng ${photoUrls.length} ảnh thật Google Maps của tiệm lên trang Demo!`
          }), { status: 200, headers: corsHeaders });
        }

        const geminiApiKey = String(body.geminiApiKey || cfg.geminiApiKey || '').trim();
        if (!geminiApiKey) {
          return new Response(JSON.stringify({
            ok: false,
            error: 'Chưa có Gemini API Key! Hãy tạo miễn phí tại aistudio.google.com/apikey và dán vào mục ⚙️ Cấu hình API để vẽ tranh trực tiếp trên Cloud.'
          }), { status: 400, headers: corsHeaders });
        }

        const paletteLabelMap = {
          '01': 'Terracotta Gold, warm travertine cream, champagne, and 24k gold leaf',
          '02': 'Rose Silk, soft camellia blush, warm alabaster, and rose-gold leaf',
          '03': 'Botanical Sage, eucalyptus green, warm travertine stone, and antique brass gold leaf',
          '04': 'Espresso Cashmere, warm cedar, smoked pearl, and brushed 24k gold leaf',
          '05': 'Coastal Pearl, oyster limestone, mineral sea-glass, and champagne gold leaf'
        };
        const palDesc = paletteLabelMap[activePal] || paletteLabelMap['01'];
        const bizLabel = config.salonName || clientRecord.businessName || 'Australian Nail Sanctuary';

        let refPhotoBase64 = '';
        let refPhotoMime = 'image/jpeg';
        if (photosList[0] && cfg.googlePlacesApiKey) {
          try {
            const cleanRef = String(photosList[0]).replace(/^\/+/, '');
            const gUrl = String(photosList[0]).startsWith('http')
              ? String(photosList[0])
              : `https://places.googleapis.com/v1/${cleanRef}/media?maxWidthPx=800&maxHeightPx=800&key=${cfg.googlePlacesApiKey}`;
            const pRes = await fetch(gUrl, { redirect: 'follow' });
            if (pRes.ok) {
              refPhotoMime = pRes.headers.get('content-type') || 'image/jpeg';
              const buf = await pRes.arrayBuffer();
              if (buf && buf.byteLength > 0) {
                refPhotoBase64 = arrayBufferToBase64(buf);
              }
            }
          } catch (_) {}
        }

        const artPrompt = customPrompt || `Transform this luxury Australian nail & beauty sanctuary ("${bizLabel}") into a museum-grade French Impressionist oil painting on fine woven linen canvas with visible impasto brushstrokes and delicate 24k Kintsugi gold-leaf accents. Color palette: ${palDesc}. Sunlit serene architectural interior, unhurried quiet luxury atmosphere, zero text or watermarks.`;
        let generatedBase64 = '';
        let generatedMime = 'image/png';
        let usedModel = '';
        let lastApiError = '';

        const imgGenModels = ['gemini-2.0-flash-preview-image-generation', 'gemini-2.0-flash-exp-image-generation'];
        for (const mName of imgGenModels) {
          const reqParts = [];
          if (refPhotoBase64) {
            reqParts.push({ inline_data: { mime_type: refPhotoMime, data: refPhotoBase64 } });
          }
          reqParts.push({ text: artPrompt });

          const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent?key=${encodeURIComponent(geminiApiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: reqParts }],
              generationConfig: {
                responseModalities: ['TEXT', 'IMAGE']
              }
            })
          }).catch(() => null);

          if (gRes && gRes.ok) {
            const gJson = await gRes.json().catch(() => null);
            const cParts = gJson?.candidates?.[0]?.content?.parts || [];
            const imgPart = cParts.find((p) => p && (p.inlineData || p.inline_data));
            const inlineObj = imgPart && (imgPart.inlineData || imgPart.inline_data);
            if (inlineObj && inlineObj.data) {
              generatedBase64 = inlineObj.data;
              generatedMime = inlineObj.mimeType || inlineObj.mime_type || 'image/png';
              usedModel = mName;
              break;
            }
          } else if (gRes) {
            const eJson = await gRes.json().catch(() => null);
            lastApiError = (eJson && eJson.error && eJson.error.message) || `HTTP ${gRes.status}`;
          }
        }

        if (!generatedBase64) {
          const imRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(geminiApiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              instances: [{ prompt: artPrompt }],
              parameters: { sampleCount: 1, aspectRatio: '3:4', outputOptions: { mimeType: 'image/jpeg' } }
            })
          }).catch(() => null);
          if (imRes && imRes.ok) {
            const imJson = await imRes.json().catch(() => null);
            const pred = imJson?.predictions?.[0];
            if (pred && pred.bytesBase64Encoded) {
              generatedBase64 = pred.bytesBase64Encoded;
              generatedMime = pred.mimeType || 'image/jpeg';
              usedModel = 'imagen-3.0-generate-002';
            }
          } else if (imRes && !lastApiError) {
            const eJson = await imRes.json().catch(() => null);
            lastApiError = (eJson && eJson.error && eJson.error.message) || `HTTP ${imRes.status}`;
          }
        }

        if (!generatedBase64) {
          const errLow = String(lastApiError || '').toLowerCase();
          let friendlyArtErr = `Không tạo được tranh từ Gemini API (${lastApiError || 'Kiểm tra lại Gemini API Key tại aistudio.google.com/apikey'}).`;
          if (errLow.includes('prepayment credits are depleted') || errLow.includes('billing') || errLow.includes('quota')) {
            friendlyArtErr = 'Tài khoản Gemini API đang hết tín dụng trả trước (Prepayment credits depleted tại aistudio.google.com). Hãy nạp/đổi Gemini API Key mới trong ⚙️ Cấu hình API, hoặc dùng nút "📸 2. Dùng Ảnh Thật Google Maps" / "⚡ Copy Lệnh Antigravity (Miễn Phí)" ở ngay dưới!';
          } else if (errLow.includes('blocked')) {
            friendlyArtErr = 'Key hiện tại bị khoá quyền gọi Gemini API (API_KEY_SERVICE_BLOCKED). Hãy tạo 1 Gemini API Key mới tại aistudio.google.com/apikey và dán vào mục ⚙️ Cấu hình API!';
          }
          return new Response(JSON.stringify({
            ok: false,
            error: friendlyArtErr
          }), { status: 400, headers: corsHeaders });
        }

        const ext = generatedMime.includes('png') ? 'png' : 'jpg';
        const assetPath = `/assets/ai-oil-hero.${ext}`;
        const binaryBuf = Uint8Array.from(atob(generatedBase64), (c) => c.charCodeAt(0));
        await env.WYNN_KV.put(`site_asset:${cleanSlug}:${assetPath}`, binaryBuf.buffer, {
          metadata: { mimeType: generatedMime, contentType: generatedMime }
        });

        const publicArtUrl = `https://${cleanSlug}.wynnpages.com.au${assetPath}?t=${Date.now()}`;
        config.images = config.images || {};
        config.images.hero = publicArtUrl;

        const updatedHtml = updateHtmlWithConfigAndMenu(currentHtml, config, menu);
        await env.WYNN_KV.put(`site_asset:${cleanSlug}:/index.html`, updatedHtml);

        return new Response(JSON.stringify({
          ok: true,
          mode,
          model: usedModel,
          artworkUrl: publicArtUrl,
          previewUrl: `https://${cleanSlug}.wynnpages.com.au`,
          summary: `Đã vẽ tranh sơn dầu bằng ${usedModel}${refPhotoBase64 ? ' (dịch từ ảnh Google Maps thực tế của tiệm)' : ''} và cập nhật trực tiếp lên trang Demo!`
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 4g. Admin 1-Click Gemini AI Auto-Editor (POST /api/admin/apply-ai-revision) & Undo (POST /api/admin/undo-ai-revision)
    if (url.pathname === '/api/admin/undo-ai-revision' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const auth = verifyAdminAuth(request, env, cfg, body);
        if (!auth.ok) {
          return new Response(JSON.stringify({ ok: false, error: auth.error }), { status: auth.status, headers: corsHeaders });
        }
        const cid = (body.cid || '').trim();
        if (!cid) {
          return new Response(JSON.stringify({ ok: false, error: 'Missing cid' }), { status: 400, headers: corsHeaders });
        }
        let cleanSlug = '';
        const dbU = getD1(env);
        if (dbU) {
          await ensureD1Schema(env);
          const uRow = await dbU.prepare('SELECT demo_slug, business_name FROM clients WHERE id = ? LIMIT 1').bind(cid).first().catch(() => null);
          if (uRow) cleanSlug = slugifyName(uRow.demo_slug || uRow.business_name || '');
        }
        if (!cleanSlug && cfg.stripeSecretKey) {
          const cRec = await findCustomerBySlugOrId(cid, cfg.stripeSecretKey);
          if (cRec) cleanSlug = slugifyName(cRec.demoSlug || cRec.businessName || '');
        }
        if (!cleanSlug || !env || !env.WYNN_KV) {
          return new Response(JSON.stringify({ ok: false, error: 'Client demo slug not found.' }), { status: 404, headers: corsHeaders });
        }
        const backupHtml = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/index.pre-ai-backup.html`, 'text').catch(() => null);
        if (!backupHtml) {
          return new Response(JSON.stringify({ ok: false, error: 'Chưa có bản sao lưu trước khi chạy AI cho tiệm này.' }), { status: 404, headers: corsHeaders });
        }
        await env.WYNN_KV.put(`site_asset:${cleanSlug}:/index.html`, backupHtml);
        return new Response(JSON.stringify({
          ok: true,
          message: 'Restored pre-AI backup HTML successfully!',
          previewUrl: `https://${cleanSlug}.wynnpages.com.au`
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    if (url.pathname === '/api/admin/apply-ai-revision' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const auth = verifyAdminAuth(request, env, cfg, body);
        if (!auth.ok) {
          return new Response(JSON.stringify({ ok: false, error: auth.error }), { status: auth.status, headers: corsHeaders });
        }

        const cid = (body.cid || '').trim();
        const reqSlug = slugifyName(body.slug || cid);
        const adminInstructions = String(body.adminInstructions || '').trim();
        if (!cid && !reqSlug) {
          return new Response(JSON.stringify({ ok: false, error: 'Missing cid' }), { status: 400, headers: corsHeaders });
        }

        // Resolve client from D1 first, then Stripe (avoiding double formatCustomerRecord)
        let clientRecord = null;
        let revData = null;
        const dbAi = getD1(env);
        if (dbAi) {
          await ensureD1Schema(env);
          let aiRow = await dbAi.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(cid).first().catch(() => null);
          if (!aiRow && reqSlug) {
            aiRow = await dbAi.prepare('SELECT * FROM clients WHERE LOWER(demo_slug) = LOWER(?) LIMIT 1').bind(reqSlug).first().catch(() => null);
          }
          if (aiRow) {
            let aiMeta = {};
            try { aiMeta = JSON.parse(aiRow.metadata_json || '{}'); } catch (_) {}
            if (aiMeta && aiMeta.revisionData) revData = aiMeta.revisionData;
            clientRecord = {
              ...aiMeta,
              id: aiRow.id,
              businessName: aiRow.business_name || aiMeta.businessName || aiRow.name,
              demoSlug: aiRow.demo_slug || aiMeta.demoSlug || slugifyName(aiRow.business_name || aiRow.name || '')
            };
          }
        }
        if (cfg.stripeSecretKey) {
          const stripeRec = await findCustomerBySlugOrId(cid, cfg.stripeSecretKey).catch(() => null);
          if (stripeRec) {
            clientRecord = { ...(clientRecord || {}), ...stripeRec };
          }
        }
        if (!clientRecord) {
          return new Response(JSON.stringify({ ok: false, error: 'Customer not found' }), { status: 404, headers: corsHeaders });
        }

        const resolvedClientId = clientRecord.id || cid;
        const cleanSlug = slugifyName(clientRecord.demoSlug || clientRecord.businessName || '');

        if (!revData && env && env.WYNN_KV) {
          revData = await env.WYNN_KV.get(`revision_data:${resolvedClientId}`, 'json').catch(() => null);
        }
        if (!revData && clientRecord.metadata && clientRecord.metadata.revision_json) {
          try { revData = JSON.parse(clientRecord.metadata.revision_json); } catch (_) {}
        }
        if (!revData && !adminInstructions) {
          return new Response(JSON.stringify({ ok: false, error: 'No revision data or admin instructions found for this client.' }), { status: 400, headers: corsHeaders });
        }
        if (!revData) revData = {};

        // Read current HTML
        let currentHtml = '';
        if (env && env.WYNN_KV && cleanSlug) {
          currentHtml = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/index.html`, 'text').catch(() => null);
        }
        if (!currentHtml) {
          return new Response(JSON.stringify({ ok: false, error: 'Live demo HTML not found in KV.' }), { status: 400, headers: corsHeaders });
        }

        // Read all uploaded menu pages (up to 4 pages) for Gemini Vision OCR
        let menuImagesBase64 = [];
        if (env && env.WYNN_KV) {
          const listJson = await env.WYNN_KV.get(`revision_file:${resolvedClientId}:menu_list`, 'json').catch(() => null);
          if (Array.isArray(listJson) && listJson.length > 0) {
            menuImagesBase64 = listJson.filter(Boolean);
          } else {
            const singleMenu = await env.WYNN_KV.get(`revision_file:${resolvedClientId}:menu`, 'text').catch(() => null);
            if (singleMenu) menuImagesBase64.push(singleMenu);
            for (let idx = 2; idx <= 4; idx++) {
              for (const ext of ['jpg', 'jpeg', 'png', 'pdf']) {
                const buf = await env.WYNN_KV.get(`site_asset:${cleanSlug}:/assets/menu-revision-${idx}.${ext}`, 'arrayBuffer').catch(() => null);
                if (buf && buf.byteLength > 0) {
                  const b64 = arrayBufferToBase64(buf);
                  const mime = ext === 'pdf' ? 'application/pdf' : (ext === 'png' ? 'image/png' : 'image/jpeg');
                  menuImagesBase64.push(`data:${mime};base64,${b64}`);
                  break;
                }
              }
            }
          }
        }

        // Determine Gemini Key
        const geminiApiKey = (body.geminiApiKey || cfg.geminiApiKey || cfg.googlePlacesApiKey || '').trim();

        // Apply revisions to ATELIER_CONFIG & SALON_MENU_DATA
        const applyRes = await executeGeminiAutoRevision({
          currentHtml,
          revData,
          menuImageBase64: menuImagesBase64[0] || null,
          menuImagesBase64,
          adminInstructions,
          geminiApiKey
        });

        if (!applyRes.ok || !applyRes.updatedHtml) {
          return new Response(JSON.stringify({ ok: false, error: applyRes.error || 'AI revision failed' }), { status: 400, headers: corsHeaders });
        }

        // Save pre-AI backup snapshot + Save updated HTML to KV
        if (env && env.WYNN_KV && cleanSlug) {
          await env.WYNN_KV.put(`site_asset:${cleanSlug}:/index.pre-ai-backup.html`, currentHtml).catch(() => {});
          await env.WYNN_KV.put(`site_asset:${cleanSlug}:/index.html`, applyRes.updatedHtml).catch(() => {});
        }

        // Update Stripe metadata
        const nowIso = new Date().toISOString();
        if (cfg.stripeSecretKey && resolvedClientId.startsWith('cus_')) {
          const uP = new URLSearchParams();
          uP.append('metadata[revision_status]', 'applied');
          uP.append('metadata[revision_applied_at]', nowIso);
          if (revData.bizName) uP.append('metadata[business_name]', revData.bizName.slice(0, 480));
          if (revData.phone) uP.append('metadata[display_phone]', revData.phone.slice(0, 480));
          if (revData.address) uP.append('metadata[business_address]', revData.address.slice(0, 480));

          await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(resolvedClientId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${cfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          }).catch(() => {});
        }

        const finalBizName = (applyRes.config && applyRes.config.salonName) || revData.bizName || clientRecord.businessName || cleanSlug;
        const updatedClientForD1 = {
          ...clientRecord,
          id: resolvedClientId,
          businessName: finalBizName,
          displayPhone: (applyRes.config && applyRes.config.displayPhone) || revData.phone || clientRecord.displayPhone,
          businessAddress: (applyRes.config && applyRes.config.address) || revData.address || clientRecord.businessAddress,
          demoPalette: (applyRes.config && applyRes.config.palette) || clientRecord.demoPalette,
          revisionStatus: 'applied',
          revisionAppliedAt: nowIso
        };
        await upsertD1Client(env, updatedClientForD1);

        runInBg(ctx, recordActivityAndNotify({
          type: 'ai_revision_applied',
          icon: '🤖',
          title: `Trợ lý AI đã tự động cập nhật website: ${finalBizName}`,
          message: `Tóm tắt thay đổi: ${applyRes.changesSummary || 'Đã cập nhật thông tin và bảng giá mới.'}\n(Hệ thống đã lưu sẵn bản sao lưu trước khi sửa để khôi phục bất cứ lúc nào).`,
          clientName: finalBizName,
          slug: cleanSlug,
          env,
          ctx
        }));

        return new Response(JSON.stringify({
          ok: true,
          message: 'AI auto-revisions applied successfully!',
          previewUrl: `https://${cleanSlug}.wynnpages.com.au`,
          changesSummary: applyRes.changesSummary || 'Updated configuration and menu items.'
        }), { status: 200, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 5. AI & Admin Brief Retrieval Endpoint (GET /api/briefs)
    if (url.pathname === '/api/briefs' && request.method === 'GET') {
      const auth = verifyAdminAuth(request, env, cfg);
      if (!auth.ok) {
        return new Response(
          JSON.stringify({ error: auth.error }),
          { status: auth.status, headers: corsHeaders }
        );
      }

      if (!cfg.stripeSecretKey) {
        return new Response(JSON.stringify({ error: 'Missing STRIPE_SECRET_KEY' }), { status: 500, headers: corsHeaders });
      }

      const filterEmail = (url.searchParams.get('email') || '').trim().toLowerCase();
      const limit = url.searchParams.get('limit') || '50';

      const stripeUrl = filterEmail
        ? `https://api.stripe.com/v1/customers?email=${encodeURIComponent(filterEmail)}&limit=10`
        : `https://api.stripe.com/v1/customers?limit=${encodeURIComponent(limit)}`;

      const res = await fetch(stripeUrl, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
      });
      const data = await res.json().catch(() => ({}));
      let rawList = Array.isArray(data.data) ? data.data.filter(c => c && !c.deleted) : [];

      // Auto-migrate any customers from legacy env.STRIPE_SECRET_KEY (e.g. sk_test_) into active cfg.stripeSecretKey (sk_live_) & D1
      const envStripeKey = String((env && env.STRIPE_SECRET_KEY) || '').trim();
      if (envStripeKey && isValidStripeSecretKey(envStripeKey) && envStripeKey !== cfg.stripeSecretKey && !filterEmail) {
        try {
          const deletedLegacyList = (env && env.WYNN_KV)
            ? (await env.WYNN_KV.get('deleted_legacy_slugs', 'json').catch(() => null))
            : null;
          const deletedLegacySet = new Set(Array.isArray(deletedLegacyList) ? deletedLegacyList.map(x => String(x || '').toLowerCase()) : []);
          const legacyRes = await fetch('https://api.stripe.com/v1/customers?limit=100', {
            headers: { 'Authorization': `Bearer ${envStripeKey}` }
          }).catch(() => null);
          if (legacyRes && legacyRes.ok) {
            const legacyData = await legacyRes.json().catch(() => ({}));
            const legacyCustomers = Array.isArray(legacyData.data) ? legacyData.data.filter(c => c && !c.deleted) : [];
            const activeSlugs = new Set(rawList.map(c => slugifyName((c.metadata && c.metadata.demo_slug) || (c.metadata && c.metadata.business_name) || c.name || '')));
            for (const oldC of legacyCustomers) {
              const oldFormatted = formatCustomerRecord(oldC);
              const oldSlug = slugifyName(oldFormatted.demoSlug || oldFormatted.businessName || oldFormatted.name || '');
              if (deletedLegacySet.has(oldSlug) || deletedLegacySet.has(String(oldFormatted.id || '').toLowerCase())) {
                continue;
              }
              if (oldSlug && !activeSlugs.has(oldSlug)) {
                await upsertD1Client(env, oldFormatted);
                const migrated = await ensureStripeCustomerMigrated(env, oldFormatted.id, cfg.stripeSecretKey).catch(() => null);
                if (migrated && migrated.id) {
                  rawList.push(migrated);
                  activeSlugs.add(oldSlug);
                }
              }
            }
          }
        } catch (_) {}
      }

      const clients = rawList.map(formatCustomerRecord);

      // Also merge any D1 clients that are not yet in rawList so the Admin list is never blank
      const d1FallbackIdx = await getD1ClientsIndex(env);
      const existingIds = new Set(clients.map(c => c.id));
      const existingSlugs = new Set(clients.map(c => slugifyName(c.demoSlug || c.businessName || c.name || '')).filter(Boolean));
      for (const r of d1FallbackIdx.rows) {
        const rSlug = slugifyName(r.demo_slug || r.business_name || r.name || '');
        if (!existingIds.has(r.id) && (!rSlug || !existingSlugs.has(rSlug))) {
          let parsedMeta = {};
          try { parsedMeta = JSON.parse(r.metadata_json || '{}'); } catch (_) {}
          clients.push({
            ...parsedMeta,
            id: r.id,
            email: r.email || parsedMeta.email || '',
            name: r.name || parsedMeta.name || '',
            businessName: r.business_name || parsedMeta.businessName || '',
            phone: r.phone || parsedMeta.phone || '',
            demoSlug: r.demo_slug || parsedMeta.demoSlug || '',
            demoUrl: r.demo_url || parsedMeta.demoUrl || '',
            liveUrl: r.live_url || parsedMeta.liveUrl || '',
            stage: r.stage || parsedMeta.stage || 'outbound_pitched',
            paymentStatus: r.payment_status || parsedMeta.paymentStatus || 'unpaid',
            flowType: r.flow_type || parsedMeta.flowType || 'outbound'
          });
        }
      }

      // Real-time Stripe Checkout Session & Charge Auto-Reconciliation
      // If a client completed checkout (e.g. on live demo link), auto-sync their status to 'paid'
      try {
        const unpaidClients = clients.filter(c => c.paymentStatus === 'unpaid');
        if (unpaidClients.length > 0 && cfg.stripeSecretKey) {
          const sessionsRes = await fetch('https://api.stripe.com/v1/checkout/sessions?limit=30', {
            headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
          }).catch(() => null);
          if (sessionsRes && sessionsRes.ok) {
            const sessData = await sessionsRes.json().catch(() => ({}));
            const paidSessions = (sessData.data || []).filter(s => s.payment_status === 'paid' || s.status === 'complete');

            for (const c of unpaidClients) {
              const matchedSession = paidSessions.find(s => {
                const sCust = typeof s.customer === 'string' ? s.customer : '';
                const sMetaCust = s.metadata && (s.metadata.customer_id || s.metadata.cid);
                const sEmail = (s.customer_details && s.customer_details.email) || s.customer_email || (s.metadata && s.metadata.customer_email);
                return (sCust && sCust.toLowerCase() === c.id.toLowerCase()) ||
                       (sMetaCust && sMetaCust.toLowerCase() === c.id.toLowerCase()) ||
                       (!sCust && !sMetaCust && c.email && sEmail && sEmail.toLowerCase() === c.email.toLowerCase());
              });

              if (matchedSession) {
                const sessPhone = (matchedSession.customer_details && matchedSession.customer_details.phone) || '';
                c.paymentStatus = 'paid';
                c.stage = c.flowType === 'outbound' ? 'outbound_paid' : (c.stage === 'checkout_started' ? 'paid' : c.stage);
                c.checkoutSessionId = matchedSession.id;
                if (sessPhone && !c.phone) {
                  c.phone = sessPhone;
                  if (!c.displayPhone) c.displayPhone = sessPhone;
                }

                const healP = new URLSearchParams();
                healP.append('metadata[payment_status]', 'paid');
                healP.append('metadata[stage]', c.stage);
                healP.append('metadata[checkout_session_id]', matchedSession.id);
                if (sessPhone) {
                  healP.append('phone', sessPhone);
                  healP.append('metadata[customer_phone]', sessPhone);
                }
                runInBg(ctx, fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(c.id)}`, {
                  method: 'POST',
                  headers: {
                    'Authorization': `Bearer ${cfg.stripeSecretKey}`,
                    'Content-Type': 'application/x-www-form-urlencoded'
                  },
                  body: healP.toString()
                }));

                await recordActivityAndNotify({
                  type: 'payment_received',
                  title: '💰 Đã nhận thanh toán $599 AUD!',
                  message: `${c.businessName || c.name} vừa hoàn tất thanh toán $599 AUD!`,
                  clientName: c.businessName || c.name,
                  slug: c.demoSlug,
                  dedupeKey: `paid_notified:${matchedSession.id}`,
                  env,
                  ctx
                });
              }
            }
          }
        }
      } catch (_) {}

      const d1ClientsIdx = await getD1ClientsIndex(env);
      const dbBriefs = getD1(env);
      const d1SmsMap = new Map();
      if (dbBriefs) {
        const smsRes = await dbBriefs.prepare(
          'SELECT id, client_id, type, to_phone, body_text, status, reason, timestamp FROM sms_history ORDER BY timestamp DESC LIMIT 500'
        ).all().catch(() => null);
        if (smsRes && Array.isArray(smsRes.results)) {
          for (const sr of smsRes.results) {
            if (!sr || !sr.client_id) continue;
            if (!d1SmsMap.has(sr.client_id)) d1SmsMap.set(sr.client_id, []);
            d1SmsMap.get(sr.client_id).push({
              id: sr.id,
              timestamp: sr.timestamp,
              type: sr.type,
              to: sr.to_phone,
              text: sr.body_text,
              status: sr.status,
              reason: sr.reason
            });
          }
        }
      }

      if (env && env.WYNN_KV) {
        await Promise.all(clients.map(async (c) => {
          const cleanSlugC = slugifyName(c.demoSlug || c.businessName || c.name || '');
          const d1Row = (c.id && d1ClientsIdx.byId.get(c.id)) || (cleanSlugC && d1ClientsIdx.bySlug.get(cleanSlugC.toLowerCase()));

          if ((!c.demoPalette || c.demoPalette === '01') && c.demoSlug) {
            const meta = await env.WYNN_KV.get(`site_meta:${c.demoSlug}`, 'json').catch(() => null);
            if (meta && meta.palette) {
              c.demoPalette = meta.palette;
            }
          }
          if (!d1Row && c.demoSlug) {
            const v = await env.WYNN_KV.get(`demo_views:${c.demoSlug}`, 'json').catch(() => null);
            if (v && v.viewCount) {
              c.demoViewCount = Math.max(c.demoViewCount || 0, Number(v.viewCount));
              if (v.claimClickCount) c.claimClickCount = Math.max(c.claimClickCount || 0, Number(v.claimClickCount));
              if (v.firstViewedAt) c.demoFirstViewedAt = v.firstViewedAt;
              if (v.lastViewedAt) c.demoLastViewedAt = v.lastViewedAt;
              if (v.lastDevice) c.demoViewerDevice = v.lastDevice;
            }
          }
          if (c.id) {
            if (c.revisionStatus && c.revisionStatus !== 'none') {
              const rData = await env.WYNN_KV.get(`revision_data:${c.id}`, 'json').catch(() => null);
              if (rData) c.revisionData = rData;
            }
            const d1Hist = d1SmsMap.get(c.id);
            if (Array.isArray(d1Hist) && d1Hist.length) {
              c.smsHistory = d1Hist.slice(0, 50).reverse();
            } else if (c.lastSmsLog) {
              const kvHist = await env.WYNN_KV.get(`sms_history:${c.id}`, 'json').catch(() => null);
              if (Array.isArray(kvHist) && kvHist.length) {
                c.smsHistory = kvHist;
              } else {
                c.smsHistory = [{
                  id: 'sms_fallback',
                  timestamp: c.submittedAt || new Date().toISOString(),
                  type: 'log',
                  to: c.phone || '',
                  text: c.lastSmsLog,
                  status: c.lastSmsLog.startsWith('OK') ? 'OK' : 'ERR',
                  reason: ''
                }];
              }
            } else {
              c.smsHistory = [];
            }
          }
        }));
      }

      for (const c of clients) {
        const cleanSlugC = slugifyName(c.demoSlug || c.businessName || c.name || '');
        const d1Row = (c.id && d1ClientsIdx.byId.get(c.id)) || (cleanSlugC && d1ClientsIdx.bySlug.get(cleanSlugC.toLowerCase()));
        if (d1Row) {
          c.demoViewCount = Math.max(Number(c.demoViewCount || 0), Number(d1Row.view_count || 0));
          c.claimClickCount = Math.max(Number(c.claimClickCount || 0), Number(d1Row.claim_click_count || 0));
          if (!c.demoLastViewedAt && d1Row.last_viewed_at) c.demoLastViewedAt = d1Row.last_viewed_at;
          if (d1Row.last_clicked_at) c.demoLastClickedAt = d1Row.last_clicked_at;
          if (!c.demoViewerDevice && d1Row.last_viewer_device) c.demoViewerDevice = d1Row.last_viewer_device;
        }
      }

      runInBg(ctx, captureAdminIp(request, env));

      return new Response(
        JSON.stringify({
          ok: true,
          count: clients.length,
          integrations: {
            stripe: Boolean(cfg.stripeSecretKey),
            clicksend: Boolean(cfg.clicksendUsername && cfg.clicksendApiKey),
            resend: Boolean(cfg.resendApiKey),
            resendFromEmail: cfg.resendFromEmail,
            googleDrive: Boolean(cfg.googleDriveWebhookUrl),
            googlePlaces: Boolean(cfg.googlePlacesApiKey),
            gemini: Boolean(cfg.geminiApiKey),
            telegram: Boolean(cfg.telegramBotToken && cfg.telegramChatId),
            cfToken: Boolean(cfg.cfApiToken)
          },
          clients
        }),
        { status: 200, headers: buildAdminHeaders(corsHeaders) }
      );
    }

    // 5b. Direct File Download / Preview Endpoint from Stripe Files API (GET /api/file?id=file_xxx&name=favicon.png&key=...)
    if (url.pathname === '/api/file' && request.method === 'GET') {
      const providedKey = url.searchParams.get('key') || request.headers.get('x-admin-key') || '';
      if (providedKey !== cfg.adminKey) {
        return new Response('Unauthorized', { status: 401 });
      }
      const fileId = (url.searchParams.get('id') || '').trim();
      const fileName = (url.searchParams.get('name') || 'download.bin').trim();
      const inline = url.searchParams.get('inline') === '1';
      if (!fileId || !fileId.startsWith('file_') || !cfg.stripeSecretKey) {
        return new Response('Missing or invalid file ID', { status: 400 });
      }
      const fileRes = await fetch(`https://files.stripe.com/v1/files/${encodeURIComponent(fileId)}/contents`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
      });
      if (!fileRes.ok) {
        return new Response('File not found on Stripe Files API', { status: 404 });
      }
      const contentType = fileRes.headers.get('content-type') || 'application/octet-stream';
      const safeName = fileName.replace(/["\r\n]/g, '_');
      return new Response(fileRes.body, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`
        }
      });
    }

    // 5a. Synced Studio Settings API (GET / POST /api/settings — D1 + KV synced across MacBook & iPhone PWA)
    if (url.pathname === '/api/settings' && (request.method === 'GET' || request.method === 'POST')) {
      if (request.method === 'GET') {
        const auth = verifyAdminAuth(request, env, cfg);
        if (!auth.ok) {
          return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
        }
        const rt = await loadSyncedRuntime(env);
        runInBg(ctx, captureAdminIp(request, env));
        return new Response(JSON.stringify({
          ok: true,
          settings: rt.settings,
          integrations: {
            stripe: Boolean(rt.cfg.stripeSecretKey),
            stripeEnvConfigured: rt.stripeEnvConfigured,
            stripeWebhookSecret: Boolean(rt.cfg.stripeWebhookSecret),
            clicksend: Boolean(rt.cfg.clicksendUsername && rt.cfg.clicksendApiKey),
            twoWayOutbound: Boolean(rt.cfg.clicksendOutboundFrom),
            resend: Boolean(rt.cfg.resendApiKey),
            googlePlaces: Boolean(rt.cfg.googlePlacesApiKey),
            gemini: Boolean(rt.cfg.geminiApiKey),
            telegram: Boolean(rt.cfg.telegramBotToken && rt.cfg.telegramChatId),
            cfToken: Boolean(rt.cfg.cfApiToken),
            gdrive: Boolean(rt.cfg.googleDriveWebhookUrl)
          }
        }), { status: 200, headers: buildAdminHeaders(corsHeaders) });
      }

      const body = await request.json().catch(() => ({}));
      const postAuth = verifyAdminAuth(request, env, cfg, body);
      if (!postAuth.ok) {
        return new Response(JSON.stringify({ error: postAuth.error }), { status: postAuth.status, headers: corsHeaders });
      }
      const incoming = (body.settings && typeof body.settings === 'object') ? body.settings : body;
      const saved = await saveSyncedSettings(env, incoming, { clearEmpty: body.clearEmpty !== false });
      await captureAdminIp(request, env);
      const rt = await loadSyncedRuntime(env);
      return new Response(JSON.stringify({
        ok: true,
        settings: saved,
        integrations: {
          stripe: Boolean(rt.cfg.stripeSecretKey),
          stripeEnvConfigured: rt.stripeEnvConfigured,
          stripeWebhookSecret: Boolean(rt.cfg.stripeWebhookSecret),
          clicksend: Boolean(rt.cfg.clicksendUsername && rt.cfg.clicksendApiKey),
          twoWayOutbound: Boolean(rt.cfg.clicksendOutboundFrom),
          resend: Boolean(rt.cfg.resendApiKey),
          googlePlaces: Boolean(rt.cfg.googlePlacesApiKey),
          gemini: Boolean(rt.cfg.geminiApiKey),
          telegram: Boolean(rt.cfg.telegramBotToken && rt.cfg.telegramChatId),
          cfToken: Boolean(rt.cfg.cfApiToken),
          gdrive: Boolean(rt.cfg.googleDriveWebhookUrl)
        }
      }), { status: 200, headers: buildAdminHeaders(corsHeaders) });
    }

    // 5b. Client Records REST API (GET/POST/PUT/DELETE /api/clients — D1 + Stripe Sync)
    if (url.pathname === '/api/clients') {
      let body = null;
      if (request.method !== 'GET') {
        body = await request.json().catch(() => ({}));
      }
      const auth = verifyAdminAuth(request, env, cfg, body);
      if (!auth.ok) {
        return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
      }

      if (request.method === 'GET') {
        const targetId = (url.searchParams.get('id') || '').trim();
        const targetSlug = slugifyName(url.searchParams.get('slug') || '');
        const d1Idx = await getD1ClientsIndex(env);
        let clients = d1Idx.rows.map((r) => {
          let parsed = {};
          try { parsed = JSON.parse(r.metadata_json || '{}'); } catch (_) {}
          return {
            ...parsed,
            id: r.id,
            email: r.email || parsed.email || '',
            name: r.name || parsed.name || '',
            businessName: r.business_name || parsed.businessName || '',
            phone: r.phone || parsed.phone || '',
            demoSlug: r.demo_slug || parsed.demoSlug || '',
            demoUrl: r.demo_url || parsed.demoUrl || '',
            liveUrl: r.live_url || parsed.liveUrl || '',
            stage: r.stage || parsed.stage || '',
            paymentStatus: r.payment_status || parsed.paymentStatus || 'unpaid',
            flowType: r.flow_type || parsed.flowType || 'inbound',
            demoViewCount: Math.max(Number(r.view_count || 0), Number(parsed.demoViewCount || 0)),
            claimClickCount: Math.max(Number(r.claim_click_count || 0), Number(parsed.claimClickCount || 0)),
            demoLastViewedAt: r.last_viewed_at || parsed.demoLastViewedAt || '',
            demoLastClickedAt: r.last_clicked_at || parsed.demoLastClickedAt || '',
            demoViewerDevice: r.last_viewer_device || parsed.demoViewerDevice || ''
          };
        });
        if (targetId) clients = clients.filter((c) => c.id === targetId);
        if (targetSlug) clients = clients.filter((c) => slugifyName(c.demoSlug || c.businessName) === targetSlug);
        return new Response(JSON.stringify({ ok: true, count: clients.length, clients }), { status: 200, headers: corsHeaders });
      }

      if (request.method === 'POST' || request.method === 'PUT') {
        const clientId = String(body.id || body.customerId || '').trim();
        let clientRecord = null;
        if (cfg.stripeSecretKey) {
          let existingCust = null;
          if (clientId && clientId.startsWith('cus_')) {
            const gRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(clientId)}`, {
              headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
            });
            if (gRes.ok) existingCust = await gRes.json();
          }
          const uParams = new URLSearchParams();
          const bizName = (body.businessName !== undefined ? body.businessName : (existingCust?.metadata?.business_name || body.name || 'Boutique')).trim();
          const slugVal = slugifyName(body.demoSlug || existingCust?.metadata?.demo_slug || bizName) || 'demo';
          if (body.email !== undefined) uParams.append('email', String(body.email).trim());
          if (body.name !== undefined || !existingCust) uParams.append('name', String(body.name || bizName).trim());
          if (body.phone !== undefined) uParams.append('phone', String(body.phone).trim());
          uParams.append('metadata[studio]', 'WynnPages Australia');
          uParams.append('metadata[business_name]', bizName);
          uParams.append('metadata[demo_slug]', slugVal);
          uParams.append('metadata[demo_url]', (body.demoUrl || existingCust?.metadata?.demo_url || `https://${slugVal}.wynnpages.com.au`).trim());
          if (body.flowType) uParams.append('metadata[flow_type]', String(body.flowType));
          if (body.stage) uParams.append('metadata[stage]', String(body.stage));
          if (body.paymentStatus) uParams.append('metadata[payment_status]', String(body.paymentStatus));
          if (body.liveUrl !== undefined) uParams.append('metadata[live_url]', String(body.liveUrl).trim());
          const endpoint = (existingCust && existingCust.id)
            ? `https://api.stripe.com/v1/customers/${encodeURIComponent(existingCust.id)}`
            : 'https://api.stripe.com/v1/customers';
          const sRes = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${cfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uParams.toString()
          });
          if (sRes.ok) {
            clientRecord = formatCustomerRecord(await sRes.json());
            runInBg(ctx, ensureCloudflareSubdomain(clientRecord.demoSlug, env, cfg.cfApiToken));
          }
        }
        if (!clientRecord) {
          const slugVal = slugifyName(body.demoSlug || body.businessName || body.name || clientId || 'demo');
          clientRecord = {
            id: clientId || `local_${slugVal}`,
            email: body.email || '',
            name: body.name || body.businessName || '',
            businessName: body.businessName || body.name || '',
            phone: body.phone || '',
            demoSlug: slugVal,
            demoUrl: body.demoUrl || `https://${slugVal}.wynnpages.com.au`,
            liveUrl: body.liveUrl || '',
            stage: body.stage || 'outbound_pending',
            paymentStatus: body.paymentStatus || 'unpaid',
            flowType: body.flowType || 'outbound',
            created: Date.now()
          };
        }
        await upsertD1Client(env, clientRecord);
        runInBg(ctx, syncClientsKvSnapshot(env));
        return new Response(JSON.stringify({ ok: true, client: clientRecord }), { status: request.method === 'POST' ? 201 : 200, headers: corsHeaders });
      }

      if (request.method === 'DELETE') {
        const delId = String(body.id || url.searchParams.get('id') || '').trim();
        if (!delId) {
          return new Response(JSON.stringify({ error: 'Missing id' }), { status: 400, headers: corsHeaders });
        }
        const db = getD1(env);
        let slugToClean = '';
        if (db) {
          await ensureD1Schema(env);
          const row = await db.prepare('SELECT demo_slug FROM clients WHERE id = ?').bind(delId).first().catch(() => null);
          if (row && row.demo_slug) slugToClean = slugifyName(row.demo_slug);
        }
        if (delId.startsWith('cus_') && cfg.stripeSecretKey) {
          runInBg(ctx, fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(delId)}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${cfg.stripeSecretKey}` }
          }));
        }
        if (env && env.WYNN_KV && slugToClean) {
          runInBg(ctx, Promise.all([
            env.WYNN_KV.delete(`demo_views:${slugToClean}`).catch(() => {}),
            env.WYNN_KV.delete(`demo_notify_lock:${slugToClean}`).catch(() => {}),
            env.WYNN_KV.delete(`site_meta:${slugToClean}`).catch(() => {})
          ]));
        }
        await deleteD1Client(env, delId);
        return new Response(JSON.stringify({ ok: true, deletedId: delId }), { status: 200, headers: corsHeaders });
      }
    }

    // 5b-1. Public Demo Status Endpoint for claim-widget.js (GET /api/demo-status)
    if (url.pathname === '/api/demo-status' && request.method === 'GET') {
      const qCid = (url.searchParams.get('cid') || '').trim();
      const qSlug = slugifyName(url.searchParams.get('slug') || '');
      let clientObj = null;
      const db = getD1(env);
      if (db && (qCid || qSlug)) {
        await ensureD1Schema(env);
        const row = qCid
          ? await db.prepare('SELECT id, email, business_name, demo_slug, stage, payment_status, metadata_json FROM clients WHERE id = ? LIMIT 1').bind(qCid).first().catch(() => null)
          : await db.prepare('SELECT id, email, business_name, demo_slug, stage, payment_status, metadata_json FROM clients WHERE LOWER(demo_slug) = LOWER(?) LIMIT 1').bind(qSlug).first().catch(() => null);
        if (row) {
          let metaObj = {};
          try { metaObj = JSON.parse(row.metadata_json || '{}'); } catch (_) {}
          clientObj = {
            ...metaObj,
            id: row.id,
            email: row.email || metaObj.email || '',
            businessName: row.business_name || metaObj.businessName || '',
            demoSlug: row.demo_slug || metaObj.demoSlug || qSlug,
            stage: row.stage || metaObj.stage || '',
            paymentStatus: row.payment_status || metaObj.paymentStatus || 'unpaid'
          };
        }
      }
      if (!clientObj && cfg.stripeSecretKey && (qCid || qSlug)) {
        clientObj = await findCustomerBySlugOrId(qCid || qSlug, cfg.stripeSecretKey).catch(() => null);
      }
      if (!clientObj || clientObj.deleted) {
        return new Response(JSON.stringify({ ok: true, found: false, isPaid: false }), { status: 200, headers: corsHeaders });
      }
      const isPaid = clientObj.paymentStatus === 'paid' || clientObj.stage === 'outbound_paid' || clientObj.stage === 'launched' || clientObj.stage === 'site_launched';
      const isFlashDeal = !isPaid && clientObj.dealStatus === 'flash_deal' && clientObj.dealExpiresAt && new Date(clientObj.dealExpiresAt).getTime() > Date.now();
      return new Response(JSON.stringify({
        ok: true,
        found: true,
        isPaid,
        isFlashDeal,
        dealExpiresAt: clientObj.dealExpiresAt || '',
        clientId: clientObj.id || qCid,
        email: clientObj.email || '',
        businessName: clientObj.businessName || clientObj.name || '',
        slug: clientObj.demoSlug || qSlug
      }), { status: 200, headers: corsHeaders });
    }

    // 5b-2. Unified Demo View & Stripe Click Tracker (GET/POST /api/track)
    if (url.pathname === '/api/track' && (request.method === 'GET' || request.method === 'POST')) {
      let body = {};
      if (request.method === 'POST') {
        body = await request.json().catch(() => ({}));
      }
      const rawSlug = (body.slug || body.cid || url.searchParams.get('slug') || url.searchParams.get('cid') || '').trim();
      const rawCid = (body.clientId || body.cid || url.searchParams.get('cid') || '').trim();
      const rawType = String(body.eventType || body.type || url.searchParams.get('type') || 'demo_view').trim();
      const eventType = (rawType === 'self_unlock_48h' || rawType === 'unlock_demo')
        ? 'self_unlock_48h'
        : (rawType === 'claim_click' ? 'claim_click' : 'demo_view');
      const cleanSlug = slugifyName(rawSlug);
      if (!cleanSlug && !rawCid) {
        return new Response(JSON.stringify({ error: 'Missing slug or clientId' }), { status: 400, headers: corsHeaders });
      }

      // 1. Strict Bot, Headless & Cloud Security Scanner Filtering
      const uaRaw = request.headers.get('user-agent') || '';
      const ua = uaRaw.toLowerCase();
      const cfInfo = (request && request.cf) || {};
      const cfAsOrg = String(cfInfo.asOrganization || '');
      if (!ua || isCloudScannerRequest(request, uaRaw)) {
        return new Response(JSON.stringify({ ok: true, ignored: 'bot_or_scanner', asOrg: cfAsOrg }), { status: 200, headers: corsHeaders });
      }

      // 2. Strict Admin Exclusion (Cross-subdomain cookie + ?preview=admin + recorded admin IPs) — except for explicit 48h self-unlock action
      const clientIp = getRequestClientIp(request);
      const previewFlag = (body.preview || body.admin || url.searchParams.get('preview') || url.searchParams.get('admin') || '').toString().trim();
      if (
        eventType !== 'self_unlock_48h' && (
          requestHasAdminCookie(request) ||
          previewFlag === 'admin' ||
          previewFlag === '1' ||
          body.isAdmin === true ||
          (clientIp && Array.isArray(cfg.adminIpList) && cfg.adminIpList.includes(clientIp))
        )
      ) {
        return new Response(JSON.stringify({ ok: true, ignored: 'admin' }), { status: 200, headers: corsHeaders });
      }

      // 3. Verify client exists in active DB (D1 or Stripe) and is NOT deleted or locked
      const db = getD1(env);
      let d1Client = null;
      if (db) {
        await ensureD1Schema(env);
        if (rawCid) {
          d1Client = await db.prepare('SELECT id, demo_slug, business_name, name, stage, payment_status, view_count, claim_click_count, metadata_json FROM clients WHERE id = ? LIMIT 1').bind(String(rawCid)).first().catch(() => null);
        }
        if (!d1Client && cleanSlug) {
          d1Client = await db.prepare('SELECT id, demo_slug, business_name, name, stage, payment_status, view_count, claim_click_count, metadata_json FROM clients WHERE LOWER(demo_slug) = LOWER(?) LIMIT 1').bind(cleanSlug).first().catch(() => null);
        }
      }

      let stripeClient = null;
      if (cfg.stripeSecretKey) {
        stripeClient = await findCustomerBySlugOrId(rawCid || cleanSlug, cfg.stripeSecretKey).catch(() => null);
      }

      // If client was deleted from Stripe/DB, return 404 immediately & DO NOT notify Telegram
      let d1DealStatus = '';
      if (d1Client && d1Client.metadata_json) {
        try {
          const parsedD1 = JSON.parse(d1Client.metadata_json);
          d1DealStatus = parsedD1.dealStatus || '';
        } catch (_) {}
      }
      const effectiveClient = stripeClient || (d1Client ? {
        id: d1Client.id,
        demoSlug: d1Client.demo_slug || cleanSlug,
        businessName: d1Client.business_name || d1Client.name || cleanSlug,
        name: d1Client.name || '',
        stage: d1Client.stage || '',
        paymentStatus: d1Client.payment_status || 'unpaid',
        dealStatus: d1DealStatus
      } : null);

      if (
        !effectiveClient ||
        effectiveClient.deleted ||
        effectiveClient.dealStatus === 'purged' ||
        (effectiveClient.dealStatus === 'expired' && eventType !== 'self_unlock_48h')
      ) {
        return new Response(JSON.stringify({ ok: false, error: 'Client not found or demo inactive' }), { status: 404, headers: corsHeaders });
      }

      const resolvedSlug = slugifyName(effectiveClient.demoSlug || cleanSlug);
      const device = body.device || (/iphone|ipad|ipod|android|mobile/.test(ua) ? 'Mobile' : 'Desktop');
      const ipSafe = (clientIp || 'unknown').replace(/[^a-zA-Z0-9._:-]/g, '_');

      // 3b. Handle 1-Click 48-Hour Self-Unlock from Expired Demo Screen
      if (eventType === 'self_unlock_48h') {
        const nowIso = new Date().toISOString();
        const unlockExpiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
        const bizName = effectiveClient.businessName || effectiveClient.name || body.businessName || resolvedSlug;

        let updatedCust = null;
        if (effectiveClient.id && String(effectiveClient.id).startsWith('cus_') && cfg.stripeSecretKey) {
          const uP = new URLSearchParams();
          uP.append('metadata[deal_status]', 'standard');
          uP.append('metadata[deal_expires_at]', unlockExpiresAt);
          uP.append('metadata[step5_locked_at]', '');
          uP.append('metadata[nurture_step]', 'self_unlocked_48h');
          uP.append('metadata[self_unlocked_at]', nowIso);
          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(effectiveClient.id)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${cfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          }).catch(() => null);
          if (patchRes && patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
          }
        }

          let existingD1Meta = {};
          if (d1Client && d1Client.metadata_json) {
            try { existingD1Meta = JSON.parse(d1Client.metadata_json); } catch (_) {}
          }
          const mergedClient = updatedCust || {
            ...existingD1Meta,
            ...effectiveClient,
            dealStatus: 'standard',
            dealExpiresAt: unlockExpiresAt,
            step5LockedAt: '',
            nurtureStep: 'self_unlocked_48h',
            selfUnlockedAt: nowIso
          };
          await upsertD1Client(env, mergedClient);

          if (db) {
            const rowsToUnlock = await db.prepare('SELECT id, metadata_json FROM clients WHERE id = ? OR LOWER(demo_slug) = LOWER(?)')
              .bind(String(effectiveClient.id || rawCid || ''), resolvedSlug).all().catch(() => null);
            const matchRows = (rowsToUnlock && Array.isArray(rowsToUnlock.results)) ? rowsToUnlock.results : [];
            for (const r of matchRows) {
              let metaObj = {};
              try { metaObj = JSON.parse(r.metadata_json || '{}'); } catch (_) {}
              metaObj.dealStatus = 'standard';
              metaObj.dealExpiresAt = unlockExpiresAt;
              metaObj.step5LockedAt = '';
              metaObj.nurtureStep = 'self_unlocked_48h';
              metaObj.selfUnlockedAt = nowIso;
              if (metaObj.metadata && typeof metaObj.metadata === 'object') {
                metaObj.metadata.deal_status = 'standard';
                metaObj.metadata.deal_expires_at = unlockExpiresAt;
                metaObj.metadata.step5_locked_at = '';
                metaObj.metadata.nurture_step = 'self_unlocked_48h';
              }
              await db.prepare('UPDATE clients SET metadata_json = ?, updated_at = ? WHERE id = ?')
                .bind(JSON.stringify(metaObj), nowIso, r.id).run().catch(() => {});
            }
          }

        runInBg(ctx, (async () => {
          try {
            await recordD1TrackingEvent(env, {
              title: '🔓 Khách vừa tự mở khoá xem lại mẫu Web (48 giờ)!',
              message: `${bizName} vừa bấm nút mở khoá để xem lại trang web mẫu thêm 48 giờ (bằng ${deviceVi})! Khách đang rất quan tâm — hãy liên hệ chốt đơn ngay!`,
              clientName: bizName,
              slug: resolvedSlug,
              dedupeKey: `self_unlock_lock:${resolvedSlug}:${ipSafe}`,
              dedupeTtl: 60,
              env,
              ctx
            });
            await syncClientsKvSnapshot(env);
          } catch (_) {}
        })());

        return new Response(JSON.stringify({
          ok: true,
          unlocked: true,
          dealStatus: 'standard',
          dealExpiresAt: unlockExpiresAt,
          slug: resolvedSlug,
          clientId: effectiveClient.id
        }), { status: 200, headers: corsHeaders });
      }

      // 4. Rate-limit demo_view to max 1 count + Telegram alert per unique IP per client every 6 hours (stored in D1 rate_locks — zero KV writes!)
      if (eventType === 'demo_view' && resolvedSlug) {
        const ipLockKey = `demo_view_ip_lock:${resolvedSlug}:${ipSafe}`;
        const acquired = await acquireD1RateLock(env, ipLockKey, 21600);
        if (!acquired) {
          return new Response(JSON.stringify({
            ok: true,
            ignored: 'rate_limited_6h',
            slug: resolvedSlug,
            clientId: effectiveClient.id,
            viewCount: Number((d1Client && d1Client.view_count) || effectiveClient.demoViewCount || 0)
          }), { status: 200, headers: corsHeaders });
        }
      }

      const d1Track = await recordD1TrackingEvent(env, {
        slug: resolvedSlug,
        clientId: effectiveClient.id || rawCid,
        eventType,
        device,
        userAgent: [uaRaw, ipSafe, cfAsOrg].filter(Boolean).join(' | ').slice(0, 240),
        businessName: effectiveClient.businessName || effectiveClient.name || body.businessName || '',
        knownClient: effectiveClient
      });

      if (d1Track.notFound) {
        return new Response(JSON.stringify({ ok: false, error: 'Client not found' }), { status: 404, headers: corsHeaders });
      }

      const trackBgPromise = (async () => {
        try {
          const bizName = effectiveClient.businessName || effectiveClient.name || d1Track.businessName || resolvedSlug;

          // Only mirror to KV demo_views cache if D1 binding is absent
          if (!getD1(env) && env && env.WYNN_KV && resolvedSlug) {
            const viewKey = `demo_views:${resolvedSlug}`;
            const prev = (await env.WYNN_KV.get(viewKey, 'json').catch(() => null)) || {};
            const nowIso = new Date().toISOString();
            const updatedKv = {
              ...prev,
              viewCount: Math.max(Number(prev.viewCount || 0), Number(d1Track.viewCount || 0)),
              claimClickCount: Math.max(Number(prev.claimClickCount || 0), Number(d1Track.claimClickCount || 0)),
              firstViewedAt: prev.firstViewedAt || nowIso,
              lastViewedAt: eventType === 'demo_view' ? nowIso : (prev.lastViewedAt || nowIso),
              lastClickedAt: eventType === 'claim_click' ? nowIso : (prev.lastClickedAt || ''),
              viewerDevice: device
            };
            await env.WYNN_KV.put(viewKey, JSON.stringify(updatedKv)).catch(() => {});
          }

          // Mirror counters into Stripe Customer metadata
          if (effectiveClient && effectiveClient.id && String(effectiveClient.id).startsWith('cus_') && cfg.stripeSecretKey) {
            const uP = new URLSearchParams();
            uP.append('metadata[demo_view_count]', String(d1Track.viewCount || 1));
            uP.append('metadata[claim_click_count]', String(d1Track.claimClickCount || 0));
            uP.append('metadata[demo_last_viewed_at]', d1Track.lastViewedAt || new Date().toISOString());
            uP.append('metadata[demo_viewer_device]', device);
            if (!effectiveClient.demoFirstViewedAt) {
              uP.append('metadata[demo_first_viewed_at]', d1Track.lastViewedAt || new Date().toISOString());
            }
            await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(effectiveClient.id)}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${cfg.stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
              },
              body: uP.toString()
            }).catch(() => {});
          }

          const deviceVi = device === 'Mobile' ? 'Điện thoại' : 'Máy tính';
          if (eventType === 'claim_click') {
            await recordActivityAndNotify({
              type: 'claim_clicked',
              title: '💳 Khách vừa bấm nút Đặt mua website ($599)!',
              message: `${bizName} vừa bấm nút Đặt mua trên trang web mẫu (bằng ${deviceVi})!`,
              clientName: bizName,
              slug: resolvedSlug,
              dedupeKey: `claim_click_lock:${resolvedSlug}:${ipSafe}`,
              dedupeTtl: 120,
              env,
              ctx
            });
          } else {
            await recordActivityAndNotify({
              type: 'demo_viewed',
              title: '👀 Khách đang mở xem mẫu Web!',
              message: `${bizName} vừa mở xem trang web mẫu của tiệm (bằng ${deviceVi})!`,
              clientName: bizName,
              slug: resolvedSlug,
              dedupeKey: `demo_notify_lock:${resolvedSlug}:${ipSafe}`,
              dedupeTtl: 21600,
              env,
              ctx
            });
          }
        } catch (bgErr) {
          console.error('[track bg error]', bgErr);
        }
      })();

      runInBg(ctx, trackBgPromise);
      return new Response(JSON.stringify({
        ok: true,
        eventType,
        slug: resolvedSlug,
        clientId: d1Track.clientId,
        viewCount: d1Track.viewCount,
        claimClickCount: d1Track.claimClickCount,
        lastViewedAt: d1Track.lastViewedAt,
        lastClickedAt: d1Track.lastClickedAt
      }), { status: 200, headers: corsHeaders });
    }

    // 5b-2b. ClickSend 2-Way Inbound SMS Webhook (GET health / POST /api/webhooks/clicksend-inbound)
    if (url.pathname === '/api/webhooks/clicksend-inbound' || url.pathname === '/api/clicksend-inbound') {
      if (request.method === 'GET') {
        return new Response(JSON.stringify({ ok: true, service: 'WynnPages 2-Way SMS Inbound Webhook' }), { status: 200, headers: corsHeaders });
      }
      if (request.method === 'POST') {
        try {
          const ct = (request.headers.get('content-type') || '').toLowerCase();
          let payload = {};
          if (ct.includes('application/json')) {
            payload = await request.json().catch(() => ({}));
          } else if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
            const fd = await request.formData().catch(() => null);
            if (fd) {
              for (const [k, v] of fd.entries()) payload[k] = typeof v === 'string' ? v : '';
            }
          } else {
            const rawTxt = await request.text().catch(() => '');
            try {
              payload = JSON.parse(rawTxt);
            } catch (_) {
              const sp = new URLSearchParams(rawTxt);
              for (const [k, v] of sp.entries()) payload[k] = v;
            }
          }

          const rawFrom = String(payload.from || payload.from_number || payload.sender || payload.originalsenderid || '').trim();
          const rawBody = String(payload.body || payload.message || payload.text || '').trim();
          const rawTo = String(payload.to || payload.to_number || '').trim();
          if (!rawFrom || !rawBody) {
            return new Response(JSON.stringify({ ok: true, ignored: 'missing_from_or_body' }), { status: 200, headers: corsHeaders });
          }

          const rt = await loadSyncedRuntime(env);
          const effectiveCfg = rt.cfg;
          const incomingLast9 = rawFrom.replace(/\D/g, '').slice(-9);
          const nowIso = new Date().toISOString();

          let matchedClient = null;
          const dbIn = getD1(env);
          if (dbIn && incomingLast9.length >= 8) {
            await ensureD1Schema(env);
            const rows = await dbIn.prepare('SELECT id, phone, business_name, name, demo_slug, demo_url, metadata_json FROM clients WHERE phone IS NOT NULL AND phone != "" LIMIT 400').all().catch(() => null);
            if (rows && Array.isArray(rows.results)) {
              const hit = rows.results.find((r) => String(r.phone || '').replace(/\D/g, '').slice(-9) === incomingLast9);
              if (hit && hit.id) {
                let parsedMeta = {};
                try { parsedMeta = hit.metadata_json ? JSON.parse(hit.metadata_json) : {}; } catch (_) {}
                matchedClient = { ...parsedMeta, id: hit.id, phone: hit.phone, businessName: hit.business_name || parsedMeta.businessName || hit.name || '', name: hit.name || parsedMeta.name || '', demoSlug: hit.demo_slug || parsedMeta.demoSlug || '', demoUrl: hit.demo_url || parsedMeta.demoUrl || '' };
              }
            }
          }

          if (!matchedClient && effectiveCfg.stripeSecretKey && incomingLast9.length >= 8) {
            const listR = await fetch('https://api.stripe.com/v1/customers?limit=100', {
              headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
            }).catch(() => null);
            if (listR && listR.ok) {
              const ld = await listR.json().catch(() => null);
              const found = (ld && Array.isArray(ld.data))
                ? ld.data.find((cu) => {
                    const p1 = String(cu.phone || '').replace(/\D/g, '').slice(-9);
                    const p2 = String((cu.metadata && (cu.metadata.customer_phone || cu.metadata.display_phone)) || '').replace(/\D/g, '').slice(-9);
                    return (p1 && p1 === incomingLast9) || (p2 && p2 === incomingLast9);
                  })
                : null;
              if (found) matchedClient = formatCustomerRecord(found);
            }
          }

          const cleanLower = rawBody.toLowerCase().replace(/[!.,]+/g, ' ').trim();
          const isOptOutIntent = /^(n|no|nah|nope|stop|unsubscribe|unsub|cancel|opt\s*out|remove|not interested|no thanks|no thx|pass|leave it|all good thanks|don'?t need|don'?t text|leave me alone|wrong number)\b/i.test(cleanLower) && cleanLower.length <= 70;
          const isYesIntent = !isOptOutIntent
            && !rawBody.includes('?')
            && !/\b(how much|price|cost|who is|who are|call me|what is|which|scam)\b/i.test(cleanLower)
            && /^(y|yes|yep|yeah|yea|yup|ya|ok|okay|sure|keen|send|send it|send through|send over|flick|flick it|link|please|pls|go ahead|go for it|sounds good|love to|would love|have a look|have a squiz|why not|show me|let'?s see|cheers|mate|yeah mate|yes please|sure thing|sure mate|screenshot|👍|👌)\b/i.test(cleanLower)
            && cleanLower.length <= 70;

          const bizLabel = matchedClient ? (matchedClient.businessName || matchedClient.name || rawFrom) : rawFrom;
          const demoUrl = matchedClient
            ? (matchedClient.demoUrl || matchedClient.brandedDemoUrl || (matchedClient.demoSlug ? `https://${matchedClient.demoSlug}.wynnpages.com.au` : 'https://wynnpages.com.au'))
            : '';

          if (matchedClient && matchedClient.id && effectiveCfg.stripeSecretKey) {
            const uP = new URLSearchParams();
            uP.append('metadata[sms_last_reply]', rawBody.slice(0, 450));
            uP.append('metadata[sms_last_reply_at]', nowIso);

            if (isOptOutIntent) {
              uP.append('metadata[sms_reply_status]', 'opt_out');
              uP.append('metadata[sms_opt_out]', 'true');
              uP.append('metadata[nurture_auto_enabled]', 'false');
              uP.append('metadata[sms_unread]', 'false');
            } else if (isYesIntent) {
              uP.append('metadata[sms_reply_status]', 'yes');
              uP.append('metadata[sms_demo_link_sent]', 'true');
              uP.append('metadata[sms_unread]', 'false');
            } else {
              uP.append('metadata[sms_reply_status]', 'replied');
              uP.append('metadata[sms_unread]', 'true');
            }

            const patchR = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(matchedClient.id)}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
              },
              body: uP.toString()
            }).catch(() => null);
            if (patchR && patchR.ok) {
              const updated = formatCustomerRecord(await patchR.json());
              if (updated) {
                matchedClient = updated;
                await upsertD1Client(env, updated);
                runInBg(ctx, syncClientsKvSnapshot(env));
              }
            }

            await recordSmsHistory({
              customerId: matchedClient.id,
              env,
              stripeSecretKey: effectiveCfg.stripeSecretKey,
              type: isOptOutIntent ? 'inbound_opt_out' : (isYesIntent ? 'inbound_yes' : 'inbound_question'),
              to: rawFrom,
              text: `[KHÁCH NHẮN]: ${rawBody}`,
              status: true,
              reason: `Inbound to ${rawTo || effectiveCfg.clicksendOutboundFrom || '2-way'}`
            });
          }

          const handleFollowup = async () => {
            if (isYesIntent && matchedClient && demoUrl) {
              // Natural 8s human reading/typing pause before flicking the demo link
              await new Promise((r) => setTimeout(r, 8000));
              const demoReplySms = buildYesReplyDemoSms({ client: matchedClient, demoUrl });
              const sendRes = await sendClickSendSms({
                to: rawFrom,
                message: demoReplySms,
                cfg: effectiveCfg,
                senderMode: 'outbound'
              });
              if (matchedClient.id) {
                await recordSmsHistory({
                  customerId: matchedClient.id,
                  env,
                  stripeSecretKey: effectiveCfg.stripeSecretKey,
                  type: 'auto_demo_link',
                  to: rawFrom,
                  text: demoReplySms,
                  status: Boolean(sendRes && sendRes.sent),
                  reason: (sendRes && sendRes.reason) || 'Auto-sent on Y reply'
                });
              }
              await notifyTelegramAutomatedComms({
                env,
                ctx: null,
                client: matchedClient,
                triggerType: 'inbound_sms_yes',
                icon: '🔥',
                title: `🔥 [Khách rep YES] ${bizLabel} vừa đồng ý xem Demo!`,
                messageTypeLabel: `Khách nhắn: "${rawBody}" → Đã tự động gửi Link Demo sau 8 giây`,
                views: Number(matchedClient.demoViewCount || 0),
                smsSent: Boolean(sendRes && sendRes.sent),
                smsSkippedReason: sendRes && sendRes.reason,
                smsTo: rawFrom,
                smsText: demoReplySms,
                waitForTelegram: true
              });
            } else if (isOptOutIntent) {
              await recordStudioActivity(env, {
                type: 'sms_opt_out',
                icon: '🛑',
                title: `🛑 [Opt-Out] ${bizLabel} vừa nhắn "${rawBody}"`,
                message: `Khách hàng (${rawFrom}) đã từ chối nhận tin. Hệ thống đã tự động khóa chuỗi Autopilot cho khách này.`,
                clientName: bizLabel,
                slug: (matchedClient && matchedClient.demoSlug) || '',
                waitForTelegram: true
              }, null);
            } else {
              await recordStudioActivity(env, {
                type: 'sms_inbound_reply',
                icon: '💬',
                title: `💬 [TIN NHẮN MỚI TỪ KHÁCH] ${bizLabel} (${rawFrom})`,
                message: `Khách vừa nhắn: "${rawBody}"\n👉 Vào Admin Tab 1 để nhắn trả lời trực tiếp bằng số 2 chiều hoặc gọi chốt nóng ngay!`,
                clientName: bizLabel,
                slug: (matchedClient && matchedClient.demoSlug) || '',
                waitForTelegram: true
              }, null);
            }
          };

          if (ctx && typeof ctx.waitUntil === 'function') {
            ctx.waitUntil(handleFollowup());
          } else {
            await handleFollowup();
          }

          return new Response(JSON.stringify({
            ok: true,
            matchedClientId: matchedClient ? matchedClient.id : null,
            intent: isOptOutIntent ? 'opt_out' : (isYesIntent ? 'yes' : 'human_question')
          }), { status: 200, headers: corsHeaders });
        } catch (err) {
          return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 200, headers: corsHeaders });
        }
      }
    }

    // 5b-3. Stripe Webhook Receiver (POST /api/stripe-webhook or /api/webhook)
    if ((url.pathname === '/api/stripe-webhook' || url.pathname === '/api/webhook') && request.method === 'POST') {
      const rawBody = await request.text();
      const sigHeader = request.headers.get('stripe-signature') || '';
      const event = (() => { try { return JSON.parse(rawBody); } catch (_) { return null; } })();
      if (!event || !event.type) {
        return new Response(JSON.stringify({ error: 'Invalid event payload' }), { status: 400, headers: corsHeaders });
      }

      if (cfg.stripeWebhookSecret) {
        const validSig = await verifyStripeWebhookSig(rawBody, sigHeader, cfg.stripeWebhookSecret);
        // If signature fails (e.g. stale test whsec_ after switching to sk_live_), allow checkout.session.completed / payment_intent.succeeded to proceed only because finalizeStripePaymentAndNotify verifies directly against Stripe API using cfg.stripeSecretKey
        if (!validSig && event.type !== 'checkout.session.completed' && event.type !== 'payment_intent.succeeded') {
          return new Response(JSON.stringify({ error: 'Invalid Stripe webhook signature' }), { status: 400, headers: corsHeaders });
        }
      }

      if (event.type === 'checkout.session.completed' && event.data && event.data.object) {
        const sessionObj = event.data.object;
        runInBg(ctx, finalizeStripePaymentAndNotify({
          sessionId: sessionObj.id,
          sessionObj: null, // Force direct verification from Stripe API via cfg.stripeSecretKey
          origin: url.origin,
          env,
          ctx,
          cfg
        }));
      } else if (event.type === 'payment_intent.succeeded' && event.data && event.data.object) {
        const piObj = event.data.object;
        runInBg(ctx, finalizeStripePaymentAndNotify({
          paymentIntentId: piObj.id,
          paymentIntentObj: null, // Force direct verification from Stripe API via cfg.stripeSecretKey
          origin: url.origin,
          env,
          ctx,
          cfg
        }));
      }

      return new Response(JSON.stringify({ received: true, type: event.type }), { status: 200, headers: corsHeaders });
    }

    // 5b-4. Scheduled SMS Queue Management (GET/POST/DELETE /api/scheduled-sms) & Processor (/api/run-scheduled-sms)
    if (url.pathname === '/api/scheduled-sms') {
      const providedKey = request.headers.get('x-admin-key') || url.searchParams.get('key') || '';
      const db = getD1(env);
      if (request.method === 'GET') {
        if (providedKey !== cfg.adminKey) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
        }
        if (!db) return new Response(JSON.stringify({ ok: true, currentAuTime: formatAuDateTime(new Date()), items: [] }), { status: 200, headers: corsHeaders });
        await ensureD1Schema(env);
        const rowsRes = await db.prepare('SELECT * FROM scheduled_sms ORDER BY scheduled_for_utc ASC LIMIT 100').all().catch(() => null);
        return new Response(JSON.stringify({
          ok: true,
          timezone: AU_TIMEZONE,
          currentAuTime: formatAuDateTime(new Date()),
          items: (rowsRes && rowsRes.results) || []
        }), { status: 200, headers: corsHeaders });
      }

      const body = await request.json().catch(() => ({}));
      if ((body.adminKey || providedKey) !== cfg.adminKey) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
      }
      if (!db) return new Response(JSON.stringify({ error: 'D1 database missing' }), { status: 500, headers: corsHeaders });
      await ensureD1Schema(env);

      if (request.method === 'DELETE') {
        const id = String(body.id || url.searchParams.get('id') || '').trim();
        if (!id) return new Response(JSON.stringify({ error: 'Missing id' }), { status: 400, headers: corsHeaders });
        await db.prepare('DELETE FROM scheduled_sms WHERE id = ?').bind(id).run();
        return new Response(JSON.stringify({ ok: true, deletedId: id }), { status: 200, headers: corsHeaders });
      }

      if (request.method === 'POST') {
        const toPhone = String(body.toPhone || body.phone || '').trim();
        const bodyText = String(body.bodyText || body.message || '').trim();
        const wallInput = String(body.scheduledForAu || body.scheduledAt || '').trim();
        const scheduledForUtc = body.scheduledForUtc
          ? auWallTimeToUtcIso(body.scheduledForUtc)
          : (wallInput ? auWallTimeToUtcIso(wallInput, AU_TIMEZONE) : new Date().toISOString());

        if (!toPhone || !bodyText || !scheduledForUtc) {
          return new Response(JSON.stringify({ error: 'Missing toPhone, bodyText, or valid scheduledForAu time' }), { status: 400, headers: corsHeaders });
        }

        const scheduledForAu = formatAuDateTime(new Date(scheduledForUtc), AU_TIMEZONE);
        const rowId = `sms_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await db.prepare(`
          INSERT INTO scheduled_sms (id, client_id, client_name, to_phone, body_text, scheduled_for_utc, scheduled_for_au, au_timezone, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
        `).bind(
          rowId,
          String(body.clientId || ''),
          String(body.clientName || ''),
          normalizeAuPhone(toPhone) || toPhone,
          toGsmSafeAscii(bodyText),
          scheduledForUtc,
          scheduledForAu,
          AU_TIMEZONE,
          new Date().toISOString()
        ).run();

        return new Response(JSON.stringify({
          ok: true,
          id: rowId,
          toPhone: normalizeAuPhone(toPhone) || toPhone,
          scheduledForUtc,
          scheduledForAu,
          timezone: AU_TIMEZONE,
          status: 'pending'
        }), { status: 201, headers: corsHeaders });
      }
    }

    if (url.pathname === '/api/run-scheduled-sms' && (request.method === 'GET' || request.method === 'POST')) {
      const providedKey = request.headers.get('x-admin-key') || url.searchParams.get('key') || '';
      let bodyKey = '';
      if (request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        bodyKey = body.adminKey || '';
      }
      if ((bodyKey || providedKey) !== cfg.adminKey) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
      }
      const [result, autopilot] = await Promise.all([
        processDueScheduledSms(env, ctx),
        runScheduledAutopilot(env, { force: true, fromPing: true, ctx }).catch((err) => ({ ok: false, error: err.message }))
      ]);
      return new Response(JSON.stringify({
        ...result,
        autopilot,
        updatedClients: (autopilot && Array.isArray(autopilot.updatedClients)) ? autopilot.updatedClients : []
      }), { status: 200, headers: corsHeaders });
    }

    // Google Places Lead Hunter Endpoint (POST /api/admin/lead-hunter)
    if (url.pathname === '/api/admin/lead-hunter' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const auth = verifyAdminAuth(request, env, cfg, body);
        if (!auth.ok) {
          return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
        }

        const action = body.action || 'scan';

        // Helper: classify Australian Landscaping & Outdoor Construction sub-industry
        const classifyLeadIndustry = (rawInd, kw = '', nm = '') => {
          if (rawInd && ['landscaping', 'paving_stone', 'pergola_deck', 'pool_landscape', 'garden_design', 'other_tradie'].includes(rawInd)) {
            return rawInd;
          }
          const text = `${kw} ${nm}`.toLowerCase();
          if (/(pool|poolscape|poolside|coping)/.test(text)) return 'pool_landscape';
          if (/(pergola|deck|decking|gazebo|patio|verandah|alfresco|timber|carpenter)/.test(text)) return 'pergola_deck';
          if (/(paving|paver|retaining|sandstone|stone|masonry|driveway|concrete|earthwork|excavat)/.test(text)) return 'paving_stone';
          if (/(design|architect|courtyard|horticult|garden design|construct)/.test(text)) return 'garden_design';
          if (/(landscap|turf|lawn|garden|outdoor|backyard|fencing|irrigation)/.test(text)) return 'landscaping';
          return 'other_tradie';
        };

        const getLeadIndustryLabel = (ind) => {
          switch (ind) {
            case 'landscaping': return '🌿 Landscaping & Outdoor';
            case 'paving_stone': return '🪨 Paving & Retaining';
            case 'pergola_deck': return '🪵 Pergolas & Decking';
            case 'pool_landscape': return '💧 Pool Landscaping';
            case 'garden_design': return '🌳 Garden Design & Build';
            default: return '🏗️ Outdoor Construction';
          }
        };

        const isValidAuPhone = (rawPhone) => {
          const digits = String(rawPhone || '').replace(/[^\d]/g, '');
          if (!digits || digits.length < 8) return false;
          // AU mobile (04xx / 614xx), AU landline (02/03/07/08 / 612/3/7/8), or 1300/1800
          return /^(?:04|614)\d{8}$/.test(digits) ||
            /^(?:0[2378]|61[2378])\d{8}$/.test(digits) ||
            /^(?:1300|1800)\d{6}$/.test(digits) ||
            /^13\d{4}$/.test(digits);
        };

        const isAuMobilePhone = (rawPhone) => {
          const digits = String(rawPhone || '').replace(/[^\d]/g, '');
          return /^(?:04|614)\d{8}$/.test(digits);
        };

        const computeLeadStats = (leadsArr = []) => {
          const stats = {
            total: leadsArr.length,
            hotNoWeb: 0,
            socialBooking: 0,
            customWeb: 0,
            mobileSmsReady: 0,
            imported: 0,
            unimported: 0
          };
          const industryCounts = {
            all: leadsArr.length,
            landscaping: 0,
            paving_stone: 0,
            pergola_deck: 0,
            pool_landscape: 0,
            garden_design: 0,
            other_tradie: 0
          };

          for (const l of leadsArr) {
            if (l.imported) stats.imported++;
            else stats.unimported++;

            if (l.leadType === 'hot_lead_no_web') stats.hotNoWeb++;
            else if (l.leadType === 'social_booking_only') stats.socialBooking++;
            else stats.customWeb++;

            if (isAuMobilePhone(l.phone)) stats.mobileSmsReady++;

            const ind = l.industry || 'other_tradie';
            if (industryCounts[ind] !== undefined) {
              industryCounts[ind]++;
            } else {
              industryCounts.other_tradie++;
            }
          }
          return { stats, industryCounts };
        };

        const sortLeads = (arr) => {
          return arr.sort((a, b) => {
            // Unimported first
            if (Boolean(a.imported) !== Boolean(b.imported)) {
              return a.imported ? 1 : -1;
            }
            // Higher priority score first (Mobile + No Web > Mobile + Directory > Landline + No Web > Landline + Directory)
            if ((b.priorityScore || 0) !== (a.priorityScore || 0)) {
              return (b.priorityScore || 0) - (a.priorityScore || 0);
            }
            // Higher review count first
            if ((b.userRatingCount || 0) !== (a.userRatingCount || 0)) {
              return (b.userRatingCount || 0) - (a.userRatingCount || 0);
            }
            return (b.rating || 0) - (a.rating || 0);
          });
        };

        // Load existing stored leads from D1 (primary) or KV (fallback)
        let storedLeads = [];
        const dbLh = getD1(env);
        if (dbLh) {
          await ensureD1Schema(env);
          const d1Res = await dbLh.prepare('SELECT data_json, imported FROM lead_hunter_leads ORDER BY updated_at DESC LIMIT 500').all().catch(() => null);
          if (d1Res && Array.isArray(d1Res.results) && d1Res.results.length > 0) {
            storedLeads = d1Res.results.map(r => {
              try {
                const parsed = JSON.parse(r.data_json || '{}');
                if (r.imported) parsed.imported = true;
                return parsed;
              } catch (_) { return null; }
            }).filter(Boolean);
          }
        }
        if (storedLeads.length === 0 && env && env.WYNN_KV) {
          const rawKv = await env.WYNN_KV.get('studio_lead_hunter_db', 'json').catch(() => null);
          if (Array.isArray(rawKv)) {
            storedLeads = rawKv;
            if (dbLh && storedLeads.length > 0) {
              runInBg(ctx, mirrorLeadHunterToD1(env, storedLeads));
            }
          }
        }

        const persistLeads = async (leadsToSave) => {
          const ops = [];
          if (dbLh) {
            ops.push(mirrorLeadHunterToD1(env, leadsToSave));
          }
          if (env && env.WYNN_KV) {
            ops.push(env.WYNN_KV.put('studio_lead_hunter_db', JSON.stringify(leadsToSave)).catch(() => {}));
          }
          if (ops.length) await Promise.all(ops);
        };

        // ACTION 1: LIST STORED LEADS (Immediate cached read)
        if (action === 'list') {
          const sorted = sortLeads([...storedLeads]);
          const { stats, industryCounts } = computeLeadStats(sorted);
          return new Response(
            JSON.stringify({
              ok: true,
              totalLeads: sorted.length,
              leads: sorted,
              stats,
              industryCounts
            }),
            { status: 200, headers: corsHeaders }
          );
        }

        // ACTION 2: MARK IMPORTED
        if (action === 'mark_imported') {
          const targetId = body.placeId || body.id;
          let found = false;
          let updatedLead = null;

          storedLeads = storedLeads.map((l) => {
            if ((l.placeId && l.placeId === targetId) || (l.id && l.id === targetId)) {
              found = true;
              updatedLead = {
                ...l,
                imported: true,
                importedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
              };
              return updatedLead;
            }
            return l;
          });

          if (found) {
            await persistLeads(storedLeads);
          }

          const { stats, industryCounts } = computeLeadStats(storedLeads);
          return new Response(
            JSON.stringify({
              ok: true,
              found,
              lead: updatedLead,
              totalLeads: storedLeads.length,
              stats,
              industryCounts
            }),
            { status: 200, headers: corsHeaders }
          );
        }

        // ACTION 3: DELETE LEAD
        if (action === 'delete_lead') {
          const targetId = body.placeId || body.id;
          const initialLen = storedLeads.length;
          storedLeads = storedLeads.filter((l) => !(l.placeId === targetId || l.id === targetId));

          if (storedLeads.length !== initialLen) {
            await persistLeads(storedLeads);
          }

          const { stats, industryCounts } = computeLeadStats(storedLeads);
          return new Response(
            JSON.stringify({
              ok: true,
              deleted: storedLeads.length !== initialLen,
              totalLeads: storedLeads.length,
              stats,
              industryCounts
            }),
            { status: 200, headers: corsHeaders }
          );
        }

        // ACTION 4: CLEAR LEADS (Per industry or all)
        if (action === 'clear_leads') {
          const indFilter = body.industry || 'all';
          if (indFilter === 'all') {
            storedLeads = [];
          } else {
            storedLeads = storedLeads.filter((l) => (l.industry || 'other') !== indFilter);
          }
          await persistLeads(storedLeads);
          const { stats, industryCounts } = computeLeadStats(storedLeads);
          return new Response(
            JSON.stringify({
              ok: true,
              clearedIndustry: indFilter,
              totalLeads: storedLeads.length,
              stats,
              industryCounts
            }),
            { status: 200, headers: corsHeaders }
          );
        }

        // ACTION 5: SCAN GOOGLE MAPS AND ACCUMULATE (DEFAULT)
        const effectivePlacesKey = (body.googlePlacesApiKey || cfg.googlePlacesApiKey || '').trim();
        if (!effectivePlacesKey) {
          return new Response(
            JSON.stringify({
              ok: false,
              missingKey: true,
              error: 'Chưa cấu hình Google Places API Key. Vui lòng bấm vào "Cài đặt Key ⚙️" và nhập key.'
            }),
            { status: 400, headers: corsHeaders }
          );
        }

        const keyword = (body.keyword || 'Landscaper').trim();
        const location = (body.location || 'Brisbane QLD').trim();
        const rawSelectedIndustry = (body.industry || 'landscaping').trim();
        const minRating = parseFloat(body.minRating) || 0;
        const requirePhone = body.requirePhone !== false && body.requirePhone !== 'false';
        const noCustomWebsiteOnly = body.noCustomWebsiteOnly !== false && body.noCustomWebsiteOnly !== 'false';
        const textQuery = `${keyword} in ${location} Australia`;

        // Smart 5-Cluster Suburb & Craft Fan-Out (bypasses CBD SEO bubble where top 20 already have websites!)
        const locLower = location.toLowerCase();
        const metroSuburbs = {
          brisbane: ['Logan QLD', 'Moreton Bay QLD', 'Redland Bay QLD', 'Caboolture QLD', 'Ipswich QLD'],
          'gold coast': ['Nerang QLD', 'Coomera QLD', 'Burleigh Heads QLD', 'Robina QLD', 'Beenleigh QLD'],
          'sunshine coast': ['Caloundra QLD', 'Nambour QLD', 'Maroochydore QLD', 'Noosaville QLD', 'Beerwah QLD'],
          ipswich: ['Springfield QLD', 'Redbank Plains QLD', 'Ripley QLD', 'Goodna QLD', 'Rosewood QLD'],
          sydney: ['Penrith NSW', 'Campbelltown NSW', 'Blacktown NSW', 'Liverpool NSW', 'Sutherland NSW'],
          melbourne: ['Pakenham VIC', 'Werribee VIC', 'Craigieburn VIC', 'Cranbourne VIC', 'Frankston VIC'],
          perth: ['Joondalup WA', 'Rockingham WA', 'Mandurah WA', 'Armadale WA', 'Midland WA'],
          adelaide: ['Gawler SA', 'Morphett Vale SA', 'Salisbury SA', 'Mount Barker SA', 'Seaford SA']
        };
        let searchQueries = [textQuery];
        const matchedMetro = Object.keys(metroSuburbs).find((m) => locLower.includes(m));
        if (matchedMetro) {
          const subs = metroSuburbs[matchedMetro];
          searchQueries = [
            `${keyword} in ${subs[0]} Australia`,
            `${keyword} in ${subs[1]} Australia`,
            `${keyword} in ${subs[2]} Australia`,
            `${keyword} retaining walls paving in ${subs[3]} Australia`,
            `${keyword} garden turf outdoor in ${subs[4]} Australia`
          ];
        } else {
          searchQueries = [
            `${keyword} in ${location} Australia`,
            `retaining walls and sandstone landscaping in ${location} Australia`,
            `paving and outdoor living landscaping in ${location} Australia`,
            `structural landscaping and excavation in ${location} Australia`,
            `pergola decking outdoor builder in ${location} Australia`
          ];
        }

        // Call Google Places API (New): places.googleapis.com/v1/places:searchText (pageSize: 20 across 5 clusters = up to 100 unique landscapers!)
        const fieldMask = [
          'places.id',
          'places.displayName',
          'places.formattedAddress',
          'places.nationalPhoneNumber',
          'places.internationalPhoneNumber',
          'places.rating',
          'places.userRatingCount',
          'places.websiteUri',
          'places.googleMapsUri',
          'places.regularOpeningHours',
          'places.reviews',
          'places.photos',
          'places.editorialSummary',
          'places.businessStatus',
          'places.types'
        ].join(',');

        let rawPlaces = [];
        const seenRawIds = new Set();
        let firstPageErr = null;
        let firstPageStatus = 200;

        const clusterResults = await Promise.all(searchQueries.map(async (qStr, idx) => {
          const gRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': effectivePlacesKey,
              'X-Goog-FieldMask': fieldMask
            },
            body: JSON.stringify({
              textQuery: qStr,
              pageSize: 20,
              regionCode: 'AU'
            })
          });
          if (gRes.ok) {
            const gData = await gRes.json().catch(() => ({}));
            return { ok: true, places: Array.isArray(gData.places) ? gData.places : [] };
          }
          const errJson = await gRes.json().catch(() => ({}));
          if (idx === 0) {
            firstPageStatus = gRes.status;
            firstPageErr = errJson;
          }
          return { ok: false, places: [] };
        }));

        for (const cr of clusterResults) {
          for (const pl of cr.places) {
            const pid = pl && (pl.id || `${pl.displayName?.text || ''}|${pl.formattedAddress || ''}`);
            if (pid && !seenRawIds.has(pid)) {
              seenRawIds.add(pid);
              rawPlaces.push(pl);
            }
          }
        }

        if (rawPlaces.length === 0 && firstPageErr) {
          const gErr = firstPageErr;
          const errMsg = gErr.error?.message || `Google Places API HTTP ${firstPageStatus}`;

          // Try smart fallback to legacy Places API if Places API (New) is not enabled on project
          let legacySucceeded = false;
          try {
            const legRes = await fetch(
              `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(textQuery)}&key=${encodeURIComponent(effectivePlacesKey)}`
            );
            const legData = await legRes.json().catch(() => ({}));
            if (legRes.ok && legData.status === 'OK' && Array.isArray(legData.results) && legData.results.length > 0) {
              legacySucceeded = true;
              rawPlaces = legData.results.slice(0, 20).map((r) => ({
                id: r.place_id,
                displayName: { text: r.name },
                formattedAddress: r.formatted_address,
                rating: r.rating || 0,
                userRatingCount: r.user_ratings_total || 0,
                websiteUri: '',
                nationalPhoneNumber: '',
                regularOpeningHours: { weekdayDescriptions: [] },
                reviews: []
              }));

              // Enrich up to 20 with Place Details (website, phone, hours, reviews)
              const enrichPromises = rawPlaces.map(async (p) => {
                try {
                  const dRes = await fetch(
                    `https://maps.googleapis.com/maps/api/place/details/json?place_id=${p.id}&fields=name,formatted_phone_number,international_phone_number,website,opening_hours,reviews,business_status&key=${encodeURIComponent(effectivePlacesKey)}`
                  );
                  const dData = await dRes.json().catch(() => ({}));
                  if (dData.result) {
                    p.nationalPhoneNumber = dData.result.formatted_phone_number || dData.result.international_phone_number || '';
                    p.websiteUri = dData.result.website || '';
                    p.businessStatus = dData.result.business_status || '';
                    if (dData.result.opening_hours?.weekday_text) {
                      p.regularOpeningHours.weekdayDescriptions = dData.result.opening_hours.weekday_text;
                    }
                    if (Array.isArray(dData.result.reviews)) {
                      p.reviews = dData.result.reviews.map((rv) => ({
                        authorAttribution: { displayName: rv.author_name },
                        rating: rv.rating,
                        text: { text: rv.text }
                      }));
                    }
                  }
                } catch (_) {}
              });
              await Promise.all(enrichPromises);
            }
          } catch (_) {}

          if (!legacySucceeded) {
            const isPermissionDenied = errMsg.toLowerCase().includes('permission denied');
            let friendlyMsg = errMsg;
            if (isPermissionDenied) {
              friendlyMsg = 'Google từ chối quyền (Permission denied): Vui lòng vào Google Cloud Console BẬT "Places API (New)" và kiểm tra API Key không bị giới hạn (Restrictions: None).';
            }
            return new Response(
              JSON.stringify({
                ok: false,
                error: friendlyMsg,
                isPermissionDenied,
                details: gErr,
                enableUrl: 'https://console.cloud.google.com/apis/library/places.googleapis.com',
                credentialsUrl: 'https://console.cloud.google.com/apis/credentials'
              }),
              { status: 403, headers: corsHeaders }
            );
          }
        }

        // Strict Landscaping Qualification & Social/Tradie-Directory Detection
        // Businesses linking ONLY to Facebook, Instagram, HiPages, Oneflare, YellowPages, TrueLocal, etc. DO NOT have their own website!
        const nonCustomSiteRegex = /(facebook\.com|fb\.com|m\.facebook\.com|instagram\.com|linktr\.ee|hipages\.com\.au|serviceseeking\.com\.au|oneflare\.com\.au|airtasker\.com|truelocal\.com\.au|yellowpages\.com\.au|localsearch\.com\.au|yelp\.com|bark\.com|houzz\.com\.au|houzz\.com|tiktok\.com|linkedin\.com|business\.site|wixsite\.com|google\.com\/maps|g\.page|gumtree\.com\.au|wordofmouth\.com\.au|startlocal\.com\.au|hotfrog\.com\.au|australianplanet\.com)/i;
        // Exclude big-box retail stores, bulk soil/mulch yards, public parks & closed businesses
        const nonContractorRegex = /\b(bunnings|mitre\s*10|stratco|flower\s*power|botanic\s*garden|national\s*park|regional\s*park|council\s*park|cemetery|golf\s*course|landscape\s*suppl|soil\s*suppl|sand\s*(?:&|and)\s*gravel|mulch\s*yard|quarry|hardware\s*store|plant\s*nursery|garden\s*centre|garden\s*center)\b/i;

        let skippedHasWebsite = 0;
        let skippedNoPhone = 0;
        let skippedNonContractor = 0;
        let skippedLowRating = 0;

        const newProcessed = [];
        for (const p of rawPlaces) {
          if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') {
            skippedNonContractor++;
            continue;
          }
          const name = (p.displayName?.text || p.name || '').trim();
          const address = (p.formattedAddress || '').trim();
          const phone = (p.nationalPhoneNumber || p.internationalPhoneNumber || '').trim();
          const rating = typeof p.rating === 'number' ? p.rating : 0;
          const userRatingCount = typeof p.userRatingCount === 'number' ? p.userRatingCount : 0;
          const website = (p.websiteUri || '').trim();

          const smallLawnOnlyRegex = /\b(lawn\s*mow|mowing|mow\s+worries|whipper\s*snip|rubbish\s*removal|tree\s*lopping|stump\s*grind|gutter\s*clean|pressure\s*wash|handyman|slasher|slashing|weed\s*spray)\b/i;
          const highTicketStructuralRegex = /\b(landscap|paving|paver|retaining|pergola|deck|excavat|earthmov|pool|structural|outdoor\s+living|stone|fenc|concret|build|construct)\b/i;
          if (!name || nonContractorRegex.test(name) || (smallLawnOnlyRegex.test(name) && !highTicketStructuralRegex.test(name))) {
            skippedNonContractor++;
            continue;
          }

          // Strict Rule 1: MUST have a valid Australian phone number
          const hasPhone = isValidAuPhone(phone);
          if (requirePhone && !hasPhone) {
            skippedNoPhone++;
            continue;
          }

          // Strict Rule 2: Classify website ownership — reject custom websites when noCustomWebsiteOnly is active
          let leadType = 'custom_web';
          let statusBadge = '⚪ Đã có Web riêng';
          let bookingOrSocialLink = '';
          let instagram = '';
          let facebook = '';
          let email = '';

          if (!website) {
            leadType = 'hot_lead_no_web';
            statusBadge = '🔴 Chưa có Web (Hot Lead)';
          } else if (nonCustomSiteRegex.test(website)) {
            leadType = 'social_booking_only';
            statusBadge = /hipages|oneflare|serviceseeking|truelocal|yellowpages|localsearch|houzz/i.test(website)
              ? '🟡 Chỉ dùng HiPages / Danh bạ (Chưa có Web)'
              : '🟡 Chỉ dùng FB / IG (Chưa có Web)';
            bookingOrSocialLink = website;
            if (/instagram\.com/i.test(website)) instagram = website;
            if (/facebook\.com|fb\.com/i.test(website)) facebook = website;
          } else if (noCustomWebsiteOnly) {
            skippedHasWebsite++;
            continue;
          }

          if (minRating > 0 && rating > 0 && rating < minRating) {
            skippedLowRating++;
            continue;
          }

          const isMobile = isAuMobilePhone(phone);
          // Priority: Mobile + No Web (5) > Mobile + Directory/Social (4) > Landline + No Web (3) > Landline + Directory/Social (2) > Custom Web (1)
          const priorityScore = leadType === 'hot_lead_no_web'
            ? (isMobile ? 5 : 3)
            : (leadType === 'social_booking_only' ? (isMobile ? 4 : 2) : 1);

          // Top 3 Five-Star Reviews
          const rawReviews = Array.isArray(p.reviews) ? p.reviews : [];
          const topReviews = rawReviews
            .filter((r) => (r.rating || 0) >= 4)
            .slice(0, 3)
            .map((r) => ({
              author: r.authorAttribution?.displayName || 'Local Homeowner',
              rating: r.rating || 5,
              text: (r.text?.text || r.text || '').trim().slice(0, 280)
            }));

          const weekdayDescriptions = Array.isArray(p.regularOpeningHours?.weekdayDescriptions)
            ? p.regularOpeningHours.weekdayDescriptions
            : [];

          const rawPhotos = Array.isArray(p.photos) ? p.photos : [];
          const photos = rawPhotos.slice(0, 8).map((ph) => ph.name);

          let parkingInfo = '';
          const editorialSummary = (p.editorialSummary?.text || p.editorialSummary || '').trim();

          // Extract Australian Suburb / State from address
          let suburb = '';
          const auMatch = address.match(/([A-Za-z\s]+),?\s+(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s+(\d{4})/i);
          if (auMatch) {
            suburb = `${auMatch[1].trim()}, ${auMatch[2].toUpperCase()} ${auMatch[3]}`;
          }

          const industry = classifyLeadIndustry(rawSelectedIndustry, keyword, name);
          const industryLabel = getLeadIndustryLabel(industry);
          const googleMapsUri = p.googleMapsUri || (p.id ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(p.id)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name + ' ' + address)}`);

          newProcessed.push({
            id: p.id || ('lead_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)),
            placeId: p.id || '',
            name,
            phone,
            isMobilePhone: isMobile,
            address,
            suburb,
            rating,
            userRatingCount,
            website,
            googleMapsUri,
            leadType,
            statusBadge,
            priorityScore,
            bookingOrSocialLink,
            openingHours: weekdayDescriptions,
            topReviews,
            photos,
            parkingInfo,
            editorialSummary,
            instagram,
            facebook,
            email,
            industry,
            industryLabel,
            imported: false,
            scannedKeyword: keyword,
            scannedLocation: location
          });
        }

        const filteredNew = newProcessed;

        // CUMULATIVE MERGE & DEDUPLICATION WITH KV
        const leadMap = new Map();
        // 1. Seed with existing stored leads
        for (const item of storedLeads) {
          const key = item.placeId || `${(item.name || '').toLowerCase().trim()}||${(item.suburb || item.address || '').toLowerCase().trim()}`;
          leadMap.set(key, item);
        }

        let addedCount = 0;
        let updatedCount = 0;
        const nowIso = new Date().toISOString();

        // 2. Merge newly scanned leads
        for (const shop of filteredNew) {
          const key = shop.placeId || `${(shop.name || '').toLowerCase().trim()}||${(shop.suburb || shop.address || '').toLowerCase().trim()}`;
          if (leadMap.has(key)) {
            const existing = leadMap.get(key);
            // Preserve imported state and original creation timestamp
            leadMap.set(key, {
              ...existing,
              rating: shop.rating || existing.rating,
              userRatingCount: shop.userRatingCount || existing.userRatingCount,
              topReviews: (shop.topReviews && shop.topReviews.length) ? shop.topReviews : existing.topReviews,
              openingHours: (shop.openingHours && shop.openingHours.length) ? shop.openingHours : existing.openingHours,
              phone: shop.phone || existing.phone,
              website: shop.website || existing.website,
              leadType: shop.leadType || existing.leadType,
              statusBadge: shop.statusBadge || existing.statusBadge,
              priorityScore: shop.priorityScore || existing.priorityScore,
              bookingOrSocialLink: shop.bookingOrSocialLink || existing.bookingOrSocialLink,
              photos: (shop.photos && shop.photos.length) ? shop.photos : (existing.photos || []),
              parkingInfo: shop.parkingInfo || existing.parkingInfo || '',
              editorialSummary: shop.editorialSummary || existing.editorialSummary || '',
              instagram: shop.instagram || existing.instagram || '',
              facebook: shop.facebook || existing.facebook || '',
              email: shop.email || existing.email || '',
              industry: existing.industry || shop.industry,
              industryLabel: existing.industryLabel || shop.industryLabel,
              updatedAt: nowIso
            });
            updatedCount++;
          } else {
            leadMap.set(key, {
              ...shop,
              createdAt: nowIso,
              updatedAt: nowIso
            });
            addedCount++;
          }
        }

        const mergedLeads = sortLeads(Array.from(leadMap.values()));

        // Save cumulative database to D1 (primary) or KV (fallback)
        await persistLeads(mergedLeads);

        const { stats, industryCounts } = computeLeadStats(mergedLeads);

        return new Response(
          JSON.stringify({
            ok: true,
            query: { keyword, location, minRating, industry: rawSelectedIndustry, requirePhone, noCustomWebsiteOnly },
            scanSummary: {
              rawFound: rawPlaces.length,
              qualifiedCount: filteredNew.length,
              skippedHasWebsite,
              skippedNoPhone,
              skippedNonContractor,
              skippedLowRating,
              mobileCount: filteredNew.filter((x) => x.isMobilePhone).length
            },
            scannedThisBatch: filteredNew.length,
            addedCount,
            updatedCount,
            totalLeads: mergedLeads.length,
            leads: mergedLeads,
            stats,
            industryCounts
          }),
          { status: 200, headers: corsHeaders }
        );
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 6. Admin Command Center Action Endpoint (POST /api/admin/action)
    if (url.pathname === '/api/admin/action' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const auth = verifyAdminAuth(request, env, cfg, body);
        if (!auth.ok) {
          return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
        }

        if (body.credentials && typeof body.credentials === 'object') {
          await saveSyncedSettings(env, body.credentials);
          Object.assign(runtimeCreds, body.credentials);
        }
        const effectiveCfg = getConfig(env, { ...runtimeCreds, ...(body.credentials || {}) });
        const action = body.action || '';
        let customerId = (body.customerId || '').trim();
        if (customerId && action !== 'delete_client' && effectiveCfg.stripeSecretKey) {
          const migratedCust = await ensureStripeCustomerMigrated(env, customerId, effectiveCfg.stripeSecretKey).catch(() => null);
          if (migratedCust && migratedCust.id) {
            customerId = migratedCust.id;
          }
        }

        // Action 0: Delete Client Record
        if (action === 'save_cf_token') {
          await saveSyncedSettings(env, { cfApiToken: (body.cfToken || '').trim() }, { clearEmpty: true });
          return new Response(JSON.stringify({ ok: true, message: 'Cloudflare API Token updated' }), { status: 200, headers: corsHeaders });
        }

        if (action === 'ensure_payment_domain') {
          const domains = Array.isArray(body.domains) && body.domains.length
            ? body.domains
            : [body.domain || 'wynnpages.com.au', 'www.wynnpages.com.au'];
          const results = {};
          for (const d of domains) {
            results[d] = await ensureStripePaymentMethodDomain(effectiveCfg, d, true);
          }
          let paymentMethodConfig = null;
          if (effectiveCfg.stripeSecretKey) {
            const pmcListRes = await fetch('https://api.stripe.com/v1/payment_method_configurations?limit=5', {
              headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
            }).catch(() => null);
            if (pmcListRes && pmcListRes.ok) {
              const pmcList = await pmcListRes.json().catch(() => ({}));
              const defCfg = Array.isArray(pmcList.data) ? (pmcList.data.find((x) => x.is_default) || pmcList.data[0]) : null;
              if (defCfg && defCfg.id) {
                if (body.configureMethods) {
                  const cfgParams = new URLSearchParams();
                  cfgParams.append('afterpay_clearpay[display_preference][preference]', 'on');
                  cfgParams.append('zip[display_preference][preference]', 'on');
                  cfgParams.append('apple_pay[display_preference][preference]', 'on');
                  cfgParams.append('google_pay[display_preference][preference]', 'on');
                  cfgParams.append('klarna[display_preference][preference]', 'off');
                  cfgParams.append('link[display_preference][preference]', 'off');
                  const upPmc = await fetch(`https://api.stripe.com/v1/payment_method_configurations/${encodeURIComponent(defCfg.id)}`, {
                    method: 'POST',
                    headers: {
                      'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
                      'Content-Type': 'application/x-www-form-urlencoded'
                    },
                    body: cfgParams.toString()
                  }).catch(() => null);
                  if (upPmc) {
                    const upJson = await upPmc.json().catch(() => ({}));
                    paymentMethodConfig = { updated: upPmc.ok, config: upJson };
                  }
                } else {
                  paymentMethodConfig = {
                    id: defCfg.id,
                    afterpay_clearpay: defCfg.afterpay_clearpay,
                    zip: defCfg.zip,
                    klarna: defCfg.klarna,
                    link: defCfg.link,
                    apple_pay: defCfg.apple_pay,
                    google_pay: defCfg.google_pay,
                    card: defCfg.card
                  };
                }
              }
            }
          }
          return new Response(JSON.stringify({ ok: true, results, paymentMethodConfig }), { status: 200, headers: corsHeaders });
        }

        if (action === 'send_sample_invoice') {
          const toEmail = String(body.toEmail || effectiveCfg.adminNotifyEmail || 'dotranquangphuc@gmail.com').trim();
          const sampleBiz = String(body.businessName || 'Lux Nails Bar').trim();
          const sampleAmt = String(body.amountAud || '$599.00 AUD').trim();
          const sampleInv = 'WP-2026SAMPLE';
          const sampleUrl = `${url.origin}/invoice?cid=luxnailbarcosouthbank&inv=${sampleInv}&amt=599`;
          const samplePortalUrl = `${url.origin}/revision?cid=cus_VUU712d9b8f39ecbb5682a46f95f97e2`;
          const sampleHtml = buildTaxInvoiceEmailHtml({
            businessName: sampleBiz,
            customerName: 'Studio Owner',
            customerEmail: toEmail,
            customerPhone: '0478 679 679',
            amountAud: sampleAmt,
            invoiceNumber: sampleInv,
            paidAtAu: formatAuDateTime(new Date(), AU_TIMEZONE),
            invoiceUrl: sampleUrl,
            portalUrl: samplePortalUrl,
            portalLabel: 'Open Your Private Customisation Portal',
            abn: effectiveCfg.abn || '',
            isOutbound: true
          });
          const mailRes = await sendResendEmail({
            to: toEmail,
            subject: `[MẪU TAX INVOICE] Tax Invoice #${sampleInv} & Your Private Customisation Portal — ${sampleBiz}`,
            html: sampleHtml,
            cfg: effectiveCfg
          });
          return new Response(JSON.stringify({ ok: Boolean(mailRes && mailRes.sent), to: toEmail, mailRes, sampleInvoicePage: sampleUrl }), { status: 200, headers: corsHeaders });
        }

        if (action === 'delete_client' && customerId) {
          let slugToClean = (body.slug || '').trim();
          let liveUrlToClean = (body.liveUrl || '').trim();
          let phoneToClean = '';
          const dbDel = getD1(env);
          if (dbDel) {
            await ensureD1Schema(env);
            const d1Row = await dbDel.prepare('SELECT demo_slug, live_url, phone FROM clients WHERE id = ? LIMIT 1').bind(customerId).first().catch(() => null);
            if (d1Row) {
              if (!slugToClean && d1Row.demo_slug) slugToClean = d1Row.demo_slug;
              if (!liveUrlToClean && d1Row.live_url) liveUrlToClean = d1Row.live_url;
              if (d1Row.phone) phoneToClean = d1Row.phone;
            }
          }
          if (!slugToClean || !liveUrlToClean) {
            try {
              const cRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
                headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
              });
              if (cRes.ok) {
                const cData = await cRes.json();
                if (!slugToClean) {
                  slugToClean = cData.metadata?.demo_slug || (cData.metadata?.demo_url ? extractCleanHost(cData.metadata.demo_url) : '');
                }
                if (!liveUrlToClean) {
                  liveUrlToClean = cData.metadata?.live_url || '';
                }
                if (!phoneToClean) {
                  phoneToClean = cData.phone || cData.metadata?.customer_phone || '';
                }
              }
            } catch (_) { }
          }

          // Delete primary customer record in Stripe, then completely purge KV, D1, legacy Stripe, and Worker Domains
          const delRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          const delData = await delRes.json().catch(() => ({}));

          const cleanSlugTombstone = slugifyName(String(slugToClean || '').replace(/\.wynnpages\.com\.au$/i, ''));

          // Record tombstone in KV so legacy Stripe auto-migration never resurrects deleted clients
          if (env && env.WYNN_KV && (cleanSlugTombstone || customerId)) {
            try {
              const existingTomb = await env.WYNN_KV.get('deleted_legacy_slugs', 'json').catch(() => null);
              const tombSet = new Set(Array.isArray(existingTomb) ? existingTomb.map(x => String(x || '').toLowerCase()) : []);
              if (cleanSlugTombstone) tombSet.add(cleanSlugTombstone);
              if (customerId) tombSet.add(String(customerId).toLowerCase());
              await env.WYNN_KV.put('deleted_legacy_slugs', JSON.stringify(Array.from(tombSet)));
            } catch (_) {}
          }

          // Also delete matching customer from legacy env.STRIPE_SECRET_KEY (e.g. sk_test_) if configured separately
          const legacyKeyDel = String((env && env.STRIPE_SECRET_KEY) || '').trim();
          let legacyDeletedIds = [];
          if (legacyKeyDel && isValidStripeSecretKey(legacyKeyDel) && legacyKeyDel !== effectiveCfg.stripeSecretKey) {
            try {
              const legListRes = await fetch('https://api.stripe.com/v1/customers?limit=100', {
                headers: { 'Authorization': `Bearer ${legacyKeyDel}` }
              }).catch(() => null);
              if (legListRes && legListRes.ok) {
                const legJson = await legListRes.json().catch(() => ({}));
                const legItems = Array.isArray(legJson.data) ? legJson.data.filter(x => x && !x.deleted) : [];
                for (const lc of legItems) {
                  const lcSlug = slugifyName((lc.metadata && lc.metadata.demo_slug) || (lc.metadata && lc.metadata.business_name) || lc.name || '');
                  if (lc.id === customerId || (cleanSlugTombstone && lcSlug === cleanSlugTombstone)) {
                    const ld = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(lc.id)}`, {
                      method: 'DELETE',
                      headers: { 'Authorization': `Bearer ${legacyKeyDel}` }
                    }).catch(() => null);
                    if (ld && ld.ok) legacyDeletedIds.push(lc.id);
                  }
                }
              }
            } catch (_) {}
          }

          await Promise.all([
            purgeDemoSiteAssetsFromKv(env, slugToClean, customerId).catch(() => {}),
            deleteD1Client(env, customerId, slugToClean).catch(() => {}),
            cancelPendingScheduledSmsForCustomer(env, customerId, phoneToClean).catch(() => {}),
            slugToClean ? removeCloudflareWorkerDomain(slugToClean, env, effectiveCfg.cfApiToken).catch(() => {}) : Promise.resolve(),
            liveUrlToClean ? removeCloudflareWorkerDomain(liveUrlToClean, env, effectiveCfg.cfApiToken).catch(() => {}) : Promise.resolve(),
            liveUrlToClean ? removeCloudflareWorkerDomain(`www.${liveUrlToClean}`, env, effectiveCfg.cfApiToken).catch(() => {}) : Promise.resolve(),
            (liveUrlToClean && env && env.WYNN_KV) ? env.WYNN_KV.delete(`livedom_${liveUrlToClean}`).catch(() => {}) : Promise.resolve()
          ]);
          runInBg(ctx, syncClientsKvSnapshot(env));

          return new Response(JSON.stringify({ ok: delRes.ok || true, customerId, slugPurged: slugToClean, legacyDeletedIds, deleted: delData }), { status: 200, headers: corsHeaders });
        }

        // Action: Toggle 10-Day Nurture Automation Per Client
        if (action === 'toggle_nurture_auto' && customerId) {
          const enabled = body.enabled !== false && body.enabled !== 'false';
          const uP = new URLSearchParams();
          uP.append('metadata[nurture_auto_enabled]', enabled ? 'true' : 'false');
          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });
          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
            await upsertD1Client(env, updatedCust);
          }
          return new Response(JSON.stringify({ ok: true, nurtureAutoEnabled: enabled, client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action: Activate Flash Deal 50% ($299 AUD / 72h Server Synced)
        if (action === 'activate_flash_deal' && customerId) {
          const hours = parseFloat(body.hours) || 72;
          const now = Date.now();
          const dealExpiresAt = new Date(now + hours * 3600 * 1000).toISOString();
          const dealActivatedAt = new Date(now).toISOString();

          let custToNotify = null;
          const preRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (preRes.ok) custToNotify = formatCustomerRecord(await preRes.json());

          const cleanSlugCheck = slugifyName((custToNotify && (custToNotify.demoSlug || custToNotify.businessName)) || '');
          let realViews = Number((custToNotify && custToNotify.demoViewCount) || 0);
          const dbCheck = getD1(env);
          if (dbCheck) {
            await ensureD1Schema(env);
            const rowV = await dbCheck.prepare('SELECT view_count FROM clients WHERE id = ?').bind(customerId).first().catch(() => null);
            if (rowV && rowV.view_count) realViews = Math.max(realViews, Number(rowV.view_count));
          }
          if (env && env.WYNN_KV && cleanSlugCheck) {
            const kvV = await env.WYNN_KV.get(`demo_views:${cleanSlugCheck}`, 'json').catch(() => null);
            if (kvV && kvV.viewCount) realViews = Math.max(realViews, Number(kvV.viewCount));
          }

          if (realViews === 0 && body.onlyIfViewed === true) {
            let nudgeRes = null;
            let nudgeText = '';
            const biz = (custToNotify && (custToNotify.businessName || custToNotify.name)) || 'Boutique';
            const demoLink = (custToNotify && (custToNotify.demoUrl || custToNotify.brandedDemoUrl)) || (cleanSlugCheck ? `https://${cleanSlugCheck}.wynnpages.com.au` : '');
            const uP0 = new URLSearchParams();
            uP0.append('metadata[nurture_step]', 'day7_nudge_0views');
            if (body.notify && custToNotify && custToNotify.phone && effectiveCfg.clicksendApiKey) {
              nudgeText = buildNurtureStepSms({ stepKey: 'day7_nudge_0views', biz, demoUrl: demoLink, views: 0, client: custToNotify, hasTwoWayNumber: Boolean(effectiveCfg.clicksendOutboundFrom) });
              nudgeRes = await sendClickSendSms({ to: custToNotify.phone, message: nudgeText, cfg: effectiveCfg, senderMode: 'outbound' });
              if (nudgeRes) {
                const nowIso0 = new Date().toISOString();
                const logMsg0 = nudgeRes.sent
                  ? `OK (${nudgeRes.to || custToNotify.phone}) [day7_nudge_0views] @ ${nowIso0}`
                  : `ERR: ${(nudgeRes && nudgeRes.reason) || 'Failed'} [day7_nudge_0views]`;
                uP0.append('metadata[last_sms_log]', logMsg0.slice(0, 480));
                await recordSmsHistory({
                  customerId,
                  env,
                  stripeSecretKey: effectiveCfg.stripeSecretKey,
                  type: 'day7_nudge_0views',
                  to: custToNotify.phone,
                  text: nudgeText,
                  status: nudgeRes.sent,
                  reason: nudgeRes.reason
                });
              }
            }
            const patch0 = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
              },
              body: uP0.toString()
            });
            let updated0 = custToNotify;
            if (patch0.ok) updated0 = formatCustomerRecord(await patch0.json());
            if (updated0) await upsertD1Client(env, updated0);
            if (body.notify && nudgeRes) {
              await notifyTelegramAutomatedComms({
                env,
                ctx,
                client: updated0 || custToNotify,
                triggerType: 'nurture_day7_nudge_0views',
                icon: '👋',
                title: `👋 [Ngày 7 — Khách chưa mở xem] Đã gửi SMS nhắc xem mẫu Web tới ${biz}`,
                messageTypeLabel: 'Tin nhắn nhắc nhẹ ngày thứ 7 (dành cho khách chưa mở xem mẫu Web)',
                views: realViews,
                smsSent: Boolean(nudgeRes && nudgeRes.sent),
                smsSkippedReason: nudgeRes && nudgeRes.reason,
                smsTo: (nudgeRes && nudgeRes.to) || custToNotify.phone,
                smsText: nudgeText,
                waitForTelegram: true
              });
            }
            return new Response(JSON.stringify({
              ok: true,
              skippedDealSms: true,
              reason: 'Client has 0 demo views — skipped 50% Deal SMS and sent gentle preview nudge instead.',
              client: updated0,
              notifyRes: nudgeRes
            }), { status: 200, headers: corsHeaders });
          }

          let notifyRes = null;
          let emailRes = null;
          let dealSmsText = '';
          let dealMailSubject = '';
          let logMsg = '';
          const uP = new URLSearchParams();
          uP.append('metadata[deal_status]', 'flash_deal');
          uP.append('metadata[deal_activated_at]', dealActivatedAt);
          uP.append('metadata[deal_expires_at]', dealExpiresAt);
          uP.append('metadata[nurture_step]', 'day7_deal_active');
          uP.append('metadata[step3_sent_at]', dealActivatedAt);
          uP.append('metadata[fb_due_step]', '');

          const biz = (custToNotify && (custToNotify.businessName || custToNotify.name)) || 'Boutique';
          const demoLink = (custToNotify && (custToNotify.demoUrl || custToNotify.brandedDemoUrl)) || ( custToNotify && custToNotify.demoSlug ? `https://${custToNotify.demoSlug}.wynnpages.com.au` : `https://${customerId}.wynnpages.com.au`);

          if (body.notify && custToNotify && custToNotify.phone && effectiveCfg.clicksendApiKey) {
            dealSmsText = buildNurtureStepSms({ stepKey: 'step3', biz, demoUrl: demoLink, views: Number((custToNotify && custToNotify.views) || 0), client: custToNotify, hasTwoWayNumber: Boolean(effectiveCfg.clicksendOutboundFrom) });
            notifyRes = await sendClickSendSms({ to: custToNotify.phone, message: dealSmsText, cfg: effectiveCfg, senderMode: 'outbound' });
            if (notifyRes) {
              const nowIso = new Date().toISOString();
              logMsg = notifyRes.sent
                ? `OK (${notifyRes.to || custToNotify.phone}) [deal_50_active] @ ${nowIso}`
                : `ERR: ${(notifyRes && notifyRes.reason) || 'Failed'} [deal_50_active]`;
              uP.append('metadata[last_sms_log]', logMsg.slice(0, 480));
              await recordSmsHistory({
                customerId,
                env,
                stripeSecretKey: effectiveCfg.stripeSecretKey,
                type: 'deal_50_active',
                to: custToNotify.phone,
                text: dealSmsText,
                status: notifyRes.sent,
                reason: notifyRes.reason
              });
            }
          }
          if (body.notify && custToNotify && custToNotify.email && effectiveCfg.resendApiKey) {
            const mailPayload = buildNurtureStepEmail({ stepKey: 'step3', client: custToNotify, demoUrl: demoLink });
            if (mailPayload) {
              dealMailSubject = mailPayload.subject || '';
              emailRes = await sendResendEmail({ to: custToNotify.email, subject: mailPayload.subject, html: mailPayload.html, cfg: effectiveCfg }).catch(() => null);
              if (emailRes && emailRes.sent) {
                uP.append('metadata[last_email_log]', `OK (${custToNotify.email}) [deal_50_active] @ ${dealActivatedAt}`.slice(0, 480));
              }
            }
          }

          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });

          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
          }
          if (updatedCust && logMsg) {
            updatedCust.lastSmsLog = logMsg;
          }
          if (updatedCust) {
            await upsertD1Client(env, updatedCust);
          }

          if (body.notify && (notifyRes || emailRes)) {
            await notifyTelegramAutomatedComms({
              env,
              ctx,
              client: updatedCust || custToNotify,
              triggerType: 'nurture_flash_deal_299',
              icon: '🔥',
              title: `🔥 [Ưu đãi giảm 50% còn $299 AUD] Đã gửi tin giảm giá 72 giờ tới ${biz}`,
              messageTypeLabel: 'Tin nhắn ưu đãi giảm 50% còn $299 AUD (có hiệu lực 72 giờ)',
              views: realViews,
              smsSent: Boolean(notifyRes && notifyRes.sent),
              smsSkippedReason: notifyRes && notifyRes.reason,
              smsTo: (notifyRes && notifyRes.to) || (custToNotify && custToNotify.phone) || '',
              smsText: dealSmsText,
              emailSent: Boolean(emailRes && emailRes.sent),
              emailSkippedReason: emailRes && emailRes.reason,
              emailTo: (custToNotify && custToNotify.email) || '',
              emailSubject: dealMailSubject,
              waitForTelegram: true
            });
          }

          return new Response(JSON.stringify({ ok: true, dealStatus: 'flash_deal', dealExpiresAt, client: updatedCust, notifyRes }), { status: 200, headers: corsHeaders });
        }

        // Action: Expire / Archive Demo Hard (HTTP 403 Locked)
        if (action === 'expire_demo' && customerId) {
          const nowIso = new Date().toISOString();
          const uP = new URLSearchParams();
          uP.append('metadata[deal_status]', 'expired');
          uP.append('metadata[deal_expires_at]', nowIso);
          uP.append('metadata[step5_locked_at]', nowIso);
          uP.append('metadata[nurture_step]', 'demo_expired');
          uP.append('metadata[fb_due_step]', '');

          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });

          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
            await upsertD1Client(env, updatedCust);
          }
          return new Response(JSON.stringify({ ok: true, dealStatus: 'expired', client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action: Restore Expired Demo to Standard
        if (action === 'restore_demo' && customerId) {
          const uP = new URLSearchParams();
          uP.append('metadata[deal_status]', 'standard');
          uP.append('metadata[deal_expires_at]', '');
          uP.append('metadata[step5_locked_at]', '');
          uP.append('metadata[nurture_step]', 'restored');

          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });

          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
            await upsertD1Client(env, updatedCust);
          }
          return new Response(JSON.stringify({ ok: true, dealStatus: 'standard', client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action: Purge Demo KV Assets & Permanent Withdraw (Day 10+ Complete Clean)
        if (action === 'purge_demo' && customerId) {
          let slugToClean = (body.slug || '').trim();
          const dbPurge = getD1(env);
          if (!slugToClean && dbPurge) {
            await ensureD1Schema(env);
            const pRow = await dbPurge.prepare('SELECT demo_slug FROM clients WHERE id = ? LIMIT 1').bind(customerId).first().catch(() => null);
            if (pRow && pRow.demo_slug) slugToClean = pRow.demo_slug;
          }
          if (!slugToClean) {
            try {
              const cRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
                headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
              });
              if (cRes.ok) {
                const cData = await cRes.json();
                slugToClean = cData.metadata?.demo_slug || (cData.metadata?.demo_url ? extractCleanHost(cData.metadata.demo_url) : '');
              }
            } catch (_) { }
          }

          const cleanSlug = slugifyName(slugToClean.replace('.wynnpages.com.au', ''));
          const deletedCount = await purgeDemoSiteAssetsFromKv(env, cleanSlug);

          // In background: detach Cloudflare Worker domain if one was created
          if (cleanSlug) {
            const detachJob = removeCloudflareWorkerDomain(cleanSlug, env, effectiveCfg.cfApiToken).catch(() => {});
            if (ctx && typeof ctx.waitUntil === 'function') {
              ctx.waitUntil(detachJob);
            } else {
              await detachJob;
            }
          }

          const nowIso = new Date().toISOString();
          const uP = new URLSearchParams();
          uP.append('metadata[deal_status]', 'purged');
          uP.append('metadata[deal_expires_at]', nowIso);
          uP.append('metadata[nurture_step]', 'demo_purged');
          uP.append('metadata[purged_at]', nowIso);

          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });

          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
          }

          return new Response(JSON.stringify({ ok: true, dealStatus: 'purged', cleanSlug, deletedCount, client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action: Send Nurture SMS (Unified 5-Step Pipeline: Step 1 Pitch, Step 2 Day 3 Check-in, Step 3 Deal 50% 72h, Step 4 Day 9 Final Warning)
        if (action === 'send_nurture_sms' && customerId) {
          let cust = null;
          const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (getRes.ok) cust = await getRes.json();
          const formatted = cust ? formatCustomerRecord(cust) : null;
          if (!formatted || (!formatted.phone && !formatted.email)) {
            return new Response(JSON.stringify({ error: 'Khách hàng này chưa có SĐT hoặc Email để gửi!' }), { status: 400, headers: corsHeaders });
          }

          let templateKey = body.templateKey || 'day3_reminder';
          const biz = formatted.businessName || formatted.name || 'Boutique';
          const demoUrl = formatted.demoUrl || formatted.brandedDemoUrl || (formatted.demoSlug ? `https://${formatted.demoSlug}.wynnpages.com.au` : `https://${formatted.id}.wynnpages.com.au`);

          let realViews = Number(formatted.demoViewCount || 0);
          const cleanSlugN = slugifyName(formatted.demoSlug || biz);
          const dbN = getD1(env);
          if (dbN) {
            await ensureD1Schema(env);
            const rN = await dbN.prepare('SELECT view_count FROM clients WHERE id = ?').bind(customerId).first().catch(() => null);
            if (rN && rN.view_count) realViews = Math.max(realViews, Number(rN.view_count));
          }
          if (env && env.WYNN_KV && cleanSlugN) {
            const kvN = await env.WYNN_KV.get(`demo_views:${cleanSlugN}`, 'json').catch(() => null);
            if (kvN && kvN.viewCount) realViews = Math.max(realViews, Number(kvN.viewCount));
          }

          let smsText = '';
          const has2Way = Boolean(effectiveCfg.clicksendOutboundFrom);
          // Resolve A/B/C Variant for Step 1 (Auto Round-Robin A -> B -> C or explicit selection)
          let chosenAbVariant = String(body.abVariant || '').trim().toUpperCase();
          if (templateKey === 'aussie_pitch' || templateKey === 'pitch' || templateKey === 'step1') {
            if (!['A', 'B', 'C'].includes(chosenAbVariant)) {
              if (formatted.smsAbVariant && ['A', 'B', 'C'].includes(formatted.smsAbVariant.toUpperCase())) {
                chosenAbVariant = formatted.smsAbVariant.toUpperCase();
              } else {
                const variants = ['A', 'B', 'C'];
                let rrIdx = 0;
                if (env && env.WYNN_KV) {
                  const prev = Number(await env.WYNN_KV.get('ab_sms_rr_counter').catch(() => '0') || '0');
                  rrIdx = Number.isFinite(prev) ? (prev % 3) : 0;
                  await env.WYNN_KV.put('ab_sms_rr_counter', String(prev + 1)).catch(() => {});
                }
                chosenAbVariant = variants[rrIdx];
              }
            }
          } else {
            chosenAbVariant = (formatted.smsAbVariant && ['A', 'B', 'C'].includes(formatted.smsAbVariant.toUpperCase()))
              ? formatted.smsAbVariant.toUpperCase()
              : (['A', 'B', 'C'].includes(chosenAbVariant) ? chosenAbVariant : 'A');
          }

          if (body.customMessage && String(body.customMessage).trim()) {
            smsText = String(body.customMessage).trim();
          } else if (templateKey === 'day3_reminder') {
            if (realViews >= 2) templateKey = 'aussie_followup_views';
            smsText = buildNurtureStepSms({ stepKey: templateKey, biz, demoUrl, views: realViews, client: formatted, hasTwoWayNumber: has2Way, abVariant: chosenAbVariant });
          } else if (templateKey === 'day7_deal') {
            if (realViews === 0 && body.onlyIfViewed === true) templateKey = 'day7_nudge_0views';
            smsText = buildNurtureStepSms({ stepKey: templateKey, biz, demoUrl, views: realViews, client: formatted, hasTwoWayNumber: has2Way, abVariant: chosenAbVariant });
          } else {
            smsText = buildNurtureStepSms({ stepKey: templateKey, biz, demoUrl, views: realViews, client: formatted, hasTwoWayNumber: has2Way, abVariant: chosenAbVariant }) || (body.customMessage || '').trim();
          }

          if (!smsText) {
            return new Response(JSON.stringify({ error: 'Nội dung tin nhắn trống.' }), { status: 400, headers: corsHeaders });
          }

          const nowIso = new Date().toISOString();
          let smsRes = { sent: false, reason: 'No phone number' };
          if (formatted.phone) {
            smsRes = await sendClickSendSms({ to: formatted.phone, message: smsText, cfg: effectiveCfg, senderMode: 'outbound' });
          }
          let emailRes = null;
          let sentMailSubject = '';
          if (formatted.email && effectiveCfg.resendApiKey) {
            const mailPayload = buildNurtureStepEmail({ stepKey: templateKey, client: formatted, demoUrl, views: realViews });
            if (mailPayload) {
              sentMailSubject = mailPayload.subject || '';
              emailRes = await sendResendEmail({ to: formatted.email, subject: mailPayload.subject, html: mailPayload.html, cfg: effectiveCfg }).catch(() => null);
            }
          }

          const logMsg = formatted.phone
            ? (smsRes && smsRes.sent ? `OK (${smsRes.to}) [${templateKey}:${chosenAbVariant}] @ ${nowIso}` : `ERR: ${(smsRes && smsRes.reason) || 'Failed'}`)
            : '';

          const uP = new URLSearchParams();
          if (logMsg) uP.append('metadata[last_sms_log]', logMsg.slice(0, 480));
          if (emailRes && emailRes.sent) {
            uP.append('metadata[last_email_log]', `OK (${formatted.email}) [${templateKey}] @ ${nowIso}`.slice(0, 480));
          }
          uP.append('metadata[nurture_step]', templateKey);
          uP.append('metadata[sms_ab_variant]', chosenAbVariant);
          uP.append('metadata[channel_mode]', 'sms');
          uP.append('metadata[fb_due_step]', '');
          if (templateKey === 'aussie_pitch' || templateKey === 'pitch' || templateKey === 'step1') {
            uP.append('metadata[demo_sent_at]', nowIso);
            uP.append('metadata[sequence_started_at]', nowIso);
            uP.append('metadata[step1_sent_at]', nowIso);
            uP.append('metadata[step2_sent_at]', '');
            uP.append('metadata[step3_sent_at]', '');
            uP.append('metadata[step4_sent_at]', '');
            uP.append('metadata[step5_locked_at]', '');
            uP.append('metadata[deal_status]', 'standard');
            uP.append('metadata[deal_activated_at]', '');
            uP.append('metadata[deal_expires_at]', '');
            if (body.turboTestMode !== undefined) {
              uP.append('metadata[turbo_test_mode]', body.turboTestMode ? 'true' : 'false');
            }
            if (!formatted.stage || formatted.stage === 'outbound_pending') {
              uP.append('metadata[stage]', 'outbound_pitched');
            }
            uP.append('metadata[nurture_auto_enabled]', 'true');
          } else if (templateKey === 'day3_reminder' || templateKey === 'aussie_followup_views' || templateKey === 'followup_views') {
            uP.append('metadata[step2_sent_at]', nowIso);
          } else if (templateKey === 'day7_deal' || templateKey === 'aussie_flash_deal_299' || templateKey === 'flash_deal_299') {
            uP.append('metadata[step3_sent_at]', nowIso);
          } else if (templateKey === 'day9_warning') {
            uP.append('metadata[step4_sent_at]', nowIso);
          }
          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });

          if (formatted.phone) {
            await recordSmsHistory({
              customerId,
              env,
              stripeSecretKey: effectiveCfg.stripeSecretKey,
              type: templateKey,
              to: formatted.phone,
              text: smsText,
              status: smsRes && smsRes.sent,
              reason: smsRes && smsRes.reason
            });
          }

          let updatedCust = formatted;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
          }
          if (updatedCust) {
            await upsertD1Client(env, updatedCust);
            runInBg(ctx, syncClientsKvSnapshot(env));
          }

          const stepTitleMap = {
            aussie_pitch: '🚀 [Bước 1 — Chào hàng lần đầu]',
            pitch: '🚀 [Bước 1 — Chào hàng lần đầu]',
            day3_reminder: '💬 [Bước 2 — Hỏi thăm sau 3 ngày]',
            aussie_followup_views: '👀 [Bước 2 — Hỏi thăm khách đã xem mẫu]',
            followup_views: '👀 [Bước 2 — Hỏi thăm khách đã xem mẫu]',
            day7_nudge_0views: '👋 [Ngày 7 — Nhắc nhẹ khách chưa xem]',
            day7_deal: '🔥 [Bước 3 — Ưu đãi giảm 50% còn $299]',
            aussie_flash_deal_299: '🔥 [Bước 3 — Ưu đãi giảm 50% còn $299]',
            flash_deal_299: '🔥 [Bước 3 — Ưu đãi giảm 50% còn $299]',
            day9_warning: '⏳ [Bước 4 — Nhắc 24 giờ cuối]'
          };
          const stepDescMapVi = {
            aussie_pitch: 'Bước 1 — Gửi mẫu Web xem trước lần đầu',
            pitch: 'Bước 1 — Gửi mẫu Web xem trước lần đầu',
            day3_reminder: 'Bước 2 — Hỏi thăm sau 3 ngày',
            aussie_followup_views: 'Bước 2 — Hỏi thăm & hướng dẫn chỉnh sửa (khách đã xem mẫu)',
            followup_views: 'Bước 2 — Hỏi thăm & hướng dẫn chỉnh sửa (khách đã xem mẫu)',
            day7_nudge_0views: 'Ngày 7 — Tin nhắc nhẹ dành cho khách chưa mở xem',
            day7_deal: 'Bước 3 — Ưu đãi giảm 50% còn $299 AUD (hiệu lực 72 giờ)',
            aussie_flash_deal_299: 'Bước 3 — Ưu đãi giảm 50% còn $299 AUD (hiệu lực 72 giờ)',
            flash_deal_299: 'Bước 3 — Ưu đãi giảm 50% còn $299 AUD (hiệu lực 72 giờ)',
            day9_warning: 'Bước 4 — Tin nhắn nhắc lần cuối trước khi đóng trang mẫu'
          };
          const tgStepLabel = stepTitleMap[templateKey] || `📲 [Tin chăm sóc khách hàng]`;
          const tgNotifyRes = await notifyTelegramAutomatedComms({
            env,
            ctx,
            client: updatedCust || formatted,
            triggerType: `nurture_${templateKey}`,
            icon: '📲',
            title: `${tgStepLabel} [Mẫu ${chosenAbVariant}] Đã gửi thông báo tới ${biz}`,
            messageTypeLabel: `${stepDescMapVi[templateKey] || 'Tin nhắn chăm sóc khách hàng'} (A/B Variant ${chosenAbVariant})`,
            views: realViews,
            smsSent: Boolean(smsRes && smsRes.sent),
            smsSkippedReason: smsRes && smsRes.reason,
            smsTo: (smsRes && smsRes.to) || formatted.phone,
            smsText,
            emailSent: Boolean(emailRes && emailRes.sent),
            emailSkippedReason: emailRes && emailRes.reason,
            emailTo: formatted.email,
            emailSubject: sentMailSubject,
            waitForTelegram: true
          });

          return new Response(JSON.stringify({
            ok: Boolean((smsRes && smsRes.sent) || (emailRes && emailRes.sent)),
            abVariant: chosenAbVariant,
            result: smsRes,
            emailResult: emailRes,
            telegramNotified: Boolean(tgNotifyRes && tgNotifyRes.telegramSent),
            client: updatedCust
          }), { status: 200, headers: corsHeaders });
        }

        // Action: Auto-Discover Salon Facebook Page from Google Maps Web Results / Booking Page
        if (action === 'discover_facebook_url' && customerId) {
          let existingCust = null;
          if (effectiveCfg.stripeSecretKey && customerId.startsWith('cus_')) {
            const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
              headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
            }).catch(() => null);
            if (getRes && getRes.ok) existingCust = await getRes.json().catch(() => null);
          }
          const formatted = existingCust ? formatCustomerRecord(existingCust) : {};
          const bizName = body.businessName || formatted.businessName || formatted.name || '';
          const address = body.businessAddress || formatted.businessAddress || '';
          const websiteUrl = body.websiteUrl || formatted.googleWebsiteUri || formatted.vibeLinks || formatted.socialLinks || '';

          const discovered = await discoverSalonFacebookUrl({ bizName, address, websiteUrl });
          let updatedCust = formatted;
          if (discovered.facebookUrl && effectiveCfg.stripeSecretKey && customerId.startsWith('cus_')) {
            const uP = new URLSearchParams();
            uP.append('metadata[facebook_url]', discovered.facebookUrl);
            if (discovered.instagramUrl && !formatted.instagramUrl) {
              uP.append('metadata[instagram_url]', discovered.instagramUrl);
            }
            const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
              },
              body: uP.toString()
            }).catch(() => null);
            if (patchRes && patchRes.ok) {
              updatedCust = formatCustomerRecord(await patchRes.json());
              await upsertD1Client(env, updatedCust);
              runInBg(ctx, syncClientsKvSnapshot(env));
            }
          }
          return new Response(JSON.stringify({
            ok: true,
            found: Boolean(discovered.facebookUrl),
            facebookUrl: discovered.facebookUrl || formatted.facebookUrl || '',
            instagramUrl: discovered.instagramUrl || formatted.instagramUrl || '',
            source: discovered.source,
            googleSearchUrl: discovered.googleSearchUrl,
            client: updatedCust
          }), { status: 200, headers: corsHeaders });
        }

        // Action: Log Facebook Pitch / Assisted Step Sent (Step 1 Day 1, Step 2 Day 3, Step 3 Day 6, Step 4 Day 9)
        if ((action === 'log_fb_pitch' || action === 'log_fb_step') && customerId) {
          const now = new Date().toISOString();
          const fbUrl = cleanFacebookPageUrl(body.facebookUrl || '') || (body.facebookUrl || '').trim();
          const stepKey = (body.stepKey || 'day1').trim();
          let existingMeta = {};
          if (effectiveCfg.stripeSecretKey && customerId.startsWith('cus_')) {
            const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
              headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
            }).catch(() => null);
            if (getRes && getRes.ok) {
              const cJson = await getRes.json().catch(() => null);
              existingMeta = (cJson && cJson.metadata) || {};
            }
          }
          const alreadyHasSms = Boolean(existingMeta.last_sms_log && String(existingMeta.last_sms_log).startsWith('OK')) || body.keepSmsChannel === true;
          const uP = new URLSearchParams();
          // Preserve automated SMS channel if SMS was already sent for this client (Omni-channel SMS + FB Combo!)
          uP.append('metadata[channel_mode]', alreadyHasSms ? 'sms' : 'facebook');
          uP.append('metadata[fb_due_step]', '');
          if (fbUrl) {
            uP.append('metadata[facebook_url]', fbUrl);
          }
          if (stepKey === 'day1' || stepKey === 'step1') {
            uP.append('metadata[fb_pitched_at]', now);
            if (!existingMeta.sequence_started_at) uP.append('metadata[sequence_started_at]', now);
            if (!existingMeta.step1_sent_at) uP.append('metadata[step1_sent_at]', now);
            uP.append('metadata[stage]', 'outbound_pitched');
            if (!existingMeta.nurture_step) uP.append('metadata[nurture_step]', 'aussie_pitch');
            uP.append('metadata[nurture_auto_enabled]', 'true');
          } else if (stepKey === 'day3' || stepKey === 'step2') {
            uP.append('metadata[fb_pitched_at]', existingMeta.fb_pitched_at || now);
            if (!existingMeta.step2_sent_at) uP.append('metadata[step2_sent_at]', now);
            if (!alreadyHasSms) uP.append('metadata[nurture_step]', 'day3_reminder');
          } else if (stepKey === 'day6' || stepKey === 'step3') {
            uP.append('metadata[fb_pitched_at]', existingMeta.fb_pitched_at || now);
            if (!existingMeta.step3_sent_at) uP.append('metadata[step3_sent_at]', now);
            if (!alreadyHasSms) {
              uP.append('metadata[nurture_step]', 'day7_deal_active');
              uP.append('metadata[deal_status]', 'flash_deal');
              uP.append('metadata[deal_activated_at]', now);
              uP.append('metadata[deal_expires_at]', new Date(Date.now() + 72 * 3600 * 1000).toISOString());
            }
          } else if (stepKey === 'day9' || stepKey === 'step4') {
            uP.append('metadata[fb_pitched_at]', existingMeta.fb_pitched_at || now);
            if (!existingMeta.step4_sent_at) uP.append('metadata[step4_sent_at]', now);
            if (!alreadyHasSms) uP.append('metadata[nurture_step]', 'day9_warning');
          } else if (stepKey === 'launched' || stepKey === 'site_launched') {
            uP.append('metadata[stage]', 'launched');
            uP.append('metadata[launched_at]', now);
          }
          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });

          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
            await upsertD1Client(env, updatedCust);
            runInBg(ctx, syncClientsKvSnapshot(env));
          }
          return new Response(JSON.stringify({ ok: true, stepKey, client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action: Toggle 60-Minute Turbo Test Mode Per Client
        if (action === 'toggle_turbo_test' && customerId) {
          const enabled = body.enabled !== false && body.enabled !== 'false';
          const uP = new URLSearchParams();
          uP.append('metadata[turbo_test_mode]', enabled ? 'true' : 'false');
          if (enabled) {
            uP.append('metadata[nurture_auto_enabled]', 'true');
          }
          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });
          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
            await upsertD1Client(env, updatedCust);
            runInBg(ctx, syncClientsKvSnapshot(env));
          }
          return new Response(JSON.stringify({ ok: true, turboTestMode: enabled, client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action: Fast-Forward to Next Pending Step in Turbo Test Mode
        if (action === 'fast_forward_turbo_step' && customerId) {
          let cust = null;
          const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (getRes.ok) cust = await getRes.json();
          const c = cust ? formatCustomerRecord(cust) : null;
          if (!c) {
            return new Response(JSON.stringify({ error: 'Không tìm thấy khách hàng!' }), { status: 404, headers: corsHeaders });
          }

          const isFbMode = c.channelMode === 'facebook' || !c.phone;
          const step1Done = Boolean(c.step1SentAt || c.demoSentAt || c.fbPitchedAt);
          const step2Done = Boolean(c.step2SentAt) || c.nurtureStep === 'day3_reminder' || c.nurtureStep === 'aussie_followup_views' || (isFbMode && c.fbDueStep === 'day3');
          const step3Done = Boolean(c.step3SentAt) || (c.dealStatus === 'flash_deal' && (!isFbMode || c.nurtureStep === 'day7_deal_active' || c.fbDueStep === 'day6')) || c.nurtureStep === 'aussie_flash_deal_299';
          const step4Done = Boolean(c.step4SentAt) || c.nurtureStep === 'day9_warning' || (isFbMode && c.fbDueStep === 'day9');

          let offsetMins = !step1Done ? 0 : (!step2Done ? 15.1 : (!step3Done ? 30.1 : (!step4Done ? 45.1 : 60.1)));
          let targetStep = !step1Done ? 'step1' : (!step2Done ? 'step2' : (!step3Done ? 'step3' : (!step4Done ? 'step4' : 'step5')));

          const shiftedIso = new Date(Date.now() - Math.round(offsetMins * 60 * 1000)).toISOString();
          const prevStepShiftedIso = new Date(Date.now() - Math.round(15.5 * 60 * 1000)).toISOString();
          const uP = new URLSearchParams();
          uP.append('metadata[turbo_test_mode]', 'true');
          uP.append('metadata[nurture_auto_enabled]', 'true');
          uP.append('metadata[sequence_started_at]', shiftedIso);
          if (c.demoSentAt || !c.fbPitchedAt) uP.append('metadata[demo_sent_at]', shiftedIso);
          if (c.fbPitchedAt) uP.append('metadata[fb_pitched_at]', shiftedIso);
          if (targetStep === 'step3' && step2Done) {
            uP.append('metadata[step2_sent_at]', prevStepShiftedIso);
          } else if (targetStep === 'step4' && step3Done) {
            uP.append('metadata[step3_sent_at]', prevStepShiftedIso);
            uP.append('metadata[deal_activated_at]', prevStepShiftedIso);
          } else if (targetStep === 'step5' && step4Done) {
            uP.append('metadata[step4_sent_at]', prevStepShiftedIso);
          }
          if (targetStep === 'step1') {
            uP.append('metadata[step1_sent_at]', shiftedIso);
            uP.append('metadata[stage]', 'outbound_pitched');
            uP.append('metadata[nurture_step]', 'aussie_pitch');
            const biz = c.businessName || c.name || 'Boutique';
            const demoUrl = c.demoUrl || c.brandedDemoUrl || `https://${c.demoSlug || c.id}.wynnpages.com.au`;
            const pitchSms = buildNurtureStepSms({ stepKey: 'step1', biz, demoUrl, client: c, hasTwoWayNumber: Boolean(effectiveCfg.clicksendOutboundFrom) });
            let ffSmsRes = { sent: false, reason: c.phone ? 'Chưa cấu hình ClickSend' : 'Chưa có SĐT' };
            if (!isFbMode && c.phone && effectiveCfg.clicksendApiKey) {
              ffSmsRes = await sendClickSendSms(c.phone, pitchSms, effectiveCfg, { senderMode: 'outbound' });
              await recordSmsHistory({ customerId: c.id, env, stripeSecretKey: effectiveCfg.stripeSecretKey, type: 'aussie_pitch', to: c.phone, text: pitchSms, status: ffSmsRes.sent, reason: ffSmsRes.reason });
            }
            let ffEmailRes = { sent: false, reason: c.email ? 'Chưa cấu hình Resend' : 'Chưa có Email' };
            let ffMailSubject = '';
            if (!isFbMode && c.email && effectiveCfg.resendApiKey) {
              const mailPayload = buildNurtureStepEmail({ stepKey: 'step1', client: c });
              if (mailPayload) {
                ffMailSubject = mailPayload.subject || '';
                const mRes = await sendResendEmail({ to: c.email, subject: mailPayload.subject, html: mailPayload.html, cfg: effectiveCfg }).catch((e) => ({ sent: false, reason: e.message }));
                if (mRes) ffEmailRes = mRes;
              }
            }
            if (!isFbMode && (ffSmsRes.sent || ffEmailRes.sent)) {
              await notifyTelegramAutomatedComms({
                env,
                ctx,
                client: c,
                triggerType: 'turbo_step1_pitch',
                icon: '⚡',
                title: `⚡ [Chạy thử Bước 1] Đã gửi mẫu Web chào hàng tới ${biz}`,
                messageTypeLabel: 'Bước 1 — Gửi mẫu Web xem trước lần đầu (chạy thử nhanh)',
                views: Number(c.demoViewCount || 0),
                smsSent: Boolean(ffSmsRes.sent),
                smsSkippedReason: ffSmsRes.reason,
                smsTo: ffSmsRes.to || c.phone,
                smsText: pitchSms,
                emailSent: Boolean(ffEmailRes.sent),
                emailSkippedReason: ffEmailRes.reason,
                emailTo: c.email,
                emailSubject: ffMailSubject,
                waitForTelegram: true
              });
            }
          }
          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });
          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
            await upsertD1Client(env, updatedCust);
            runInBg(ctx, syncClientsKvSnapshot(env));
          }
          return new Response(JSON.stringify({ ok: true, targetStep, shiftedIso, client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action: Reset 10-Day / 60-Min Closing Sequence Back to Clean Start ($599 AUD)
        if ((action === 'reset_closing_sequence' || action === 'reset_turbo_sequence') && customerId) {
          const uP = new URLSearchParams();
          for (const k of ['deal_activated_at', 'deal_expires_at', 'demo_sent_at', 'fb_pitched_at', 'sequence_started_at', 'step1_sent_at', 'step2_sent_at', 'step3_sent_at', 'step4_sent_at', 'step5_locked_at', 'nurture_step', 'fb_due_step', 'fb_alerted_steps']) {
            uP.append(`metadata[${k}]`, '');
          }
          uP.append('metadata[deal_status]', 'standard');
          uP.append('metadata[stage]', 'outbound_pending');
          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });
          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
            await upsertD1Client(env, updatedCust);
            runInBg(ctx, syncClientsKvSnapshot(env));
          }
          return new Response(JSON.stringify({ ok: true, client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action: Update Subdomain (Cloudflare + KV + Stripe sync)
        if (action === 'update_subdomain' && customerId) {
          const oldSlug = slugifyName(body.oldSlug || '');
          const newSlug = slugifyName(body.newSlug || '');
          if (!newSlug) {
            return new Response(JSON.stringify({ error: 'Subdomain mới không hợp lệ!' }), { status: 400, headers: corsHeaders });
          }

          // 1. If old slug differs, remove from Cloudflare & migrate KV
          if (oldSlug && oldSlug !== newSlug) {
            await removeCloudflareWorkerDomain(oldSlug, env, effectiveCfg.cfApiToken);
            if (env && env.WYNN_KV) {
              await env.WYNN_KV.delete(`sub_${oldSlug}`).catch(() => {});
              await env.WYNN_KV.put(`sub_${newSlug}`, '1').catch(() => {});

              const oldCode = await env.WYNN_KV.get(`demo_code:${oldSlug}`).catch(() => null);
              if (oldCode) {
                await env.WYNN_KV.put(`demo_code:${newSlug}`, oldCode).catch(() => {});
                await env.WYNN_KV.delete(`demo_code:${oldSlug}`).catch(() => {});
              }
              const oldZip = await env.WYNN_KV.get(`demo_zip:${oldSlug}`).catch(() => null);
              if (oldZip) {
                await env.WYNN_KV.put(`demo_zip:${newSlug}`, oldZip).catch(() => {});
                await env.WYNN_KV.delete(`demo_zip:${oldSlug}`).catch(() => {});
              }

              const oldMetaKey = `site_meta:${oldSlug}`;
              const oldMeta = await env.WYNN_KV.get(oldMetaKey, 'json').catch(() => null);
              const filesList = (oldMeta && Array.isArray(oldMeta.filesList) && oldMeta.filesList.length) ? oldMeta.filesList : ['/index.html', '/favicon.svg', '/favicon.png', '/og-share.jpg'];
              for (const p of filesList) {
                const obj = await env.WYNN_KV.getWithMetadata(`site_asset:${oldSlug}:${p}`, 'arrayBuffer').catch(() => null);
                if (obj && obj.value) {
                  await env.WYNN_KV.put(`site_asset:${newSlug}:${p}`, obj.value, { metadata: obj.metadata || {} }).catch(() => {});
                  await env.WYNN_KV.delete(`site_asset:${oldSlug}:${p}`).catch(() => {});
                }
              }
              if (oldMeta) {
                oldMeta.slug = newSlug;
                await env.WYNN_KV.put(`site_meta:${newSlug}`, JSON.stringify(oldMeta)).catch(() => {});
                await env.WYNN_KV.delete(oldMetaKey).catch(() => {});
              }
            }
          }

          // 2. Attach new subdomain in background
          if (ctx && typeof ctx.waitUntil === 'function') {
            ctx.waitUntil(ensureCloudflareSubdomain(newSlug, env, effectiveCfg.cfApiToken).catch(() => {}));
          } else {
            await ensureCloudflareSubdomain(newSlug, env, effectiveCfg.cfApiToken);
          }

          // 3. Update Stripe Customer & D1
          const newDemoUrl = `https://${newSlug}.wynnpages.com.au`;
          const uP = new URLSearchParams();
          uP.append('metadata[demo_slug]', newSlug);
          uP.append('metadata[demo_url]', newDemoUrl);
          const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });
          let updatedCust = null;
          if (patchRes.ok) {
            updatedCust = formatCustomerRecord(await patchRes.json());
            await upsertD1Client(env, updatedCust);
          }
          return new Response(JSON.stringify({ ok: true, success: true, newSlug, newDemoUrl, client: updatedCust }), { status: 200, headers: corsHeaders });
        }

        // Action 0b: Sync Existing Uploaded File to Google Drive
        if (action === 'sync_file_to_drive' && customerId) {
          if (!effectiveCfg.googleDriveWebhookUrl) {
            return new Response(
              JSON.stringify({ error: 'Chưa cấu hình Google Drive Webhook URL! Hãy bấm nút "⚙️ Cấu hình API / Google Drive" ở góc trên để kết nối.' }),
              { status: 400, headers: corsHeaders }
            );
          }
          const fileId = (body.fileId || '').trim();
          const fileName = (body.fileName || 'client-file.bin').trim();
          const fieldType = (body.fieldType || 'menu').trim(); // 'logo' | 'menu' | 'photos'
          const folderName = (body.folderName || 'WynnPages Client').trim();

          const fileRes = await fetch(`https://files.stripe.com/v1/files/${encodeURIComponent(fileId)}/contents`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (!fileRes.ok) {
            return new Response(JSON.stringify({ error: 'Không tải được file gốc từ hệ thống lưu trữ.' }), { status: 404, headers: corsHeaders });
          }
          const mimeType = fileRes.headers.get('content-type') || 'application/octet-stream';
          const arrayBuf = await fileRes.arrayBuffer();
          const base64Data = arrayBufferToBase64(arrayBuf);

          const driveRes = await uploadGoogleDriveFile(
            { name: fileName, dataUrl: `data:${mimeType};base64,${base64Data}` },
            folderName,
            effectiveCfg.googleDriveWebhookUrl
          );
          if (!driveRes || !driveRes.fileUrl) {
            return new Response(JSON.stringify({ error: 'Không thể lưu lên Google Drive. Hãy kiểm tra lại Google Drive Webhook URL.' }), { status: 500, headers: corsHeaders });
          }

          const uParams = new URLSearchParams();
          const metaKey = fieldType === 'logo' ? 'logo_drive_url' : (fieldType === 'photos' ? 'photos_drive_url' : 'menu_drive_url');
          uParams.append(`metadata[${metaKey}]`, driveRes.fileUrl.slice(0, 490));
          if (driveRes.folderUrl) {
            uParams.append('metadata[drive_folder_url]', driveRes.folderUrl.slice(0, 490));
          }
          await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uParams.toString()
          });

          return new Response(JSON.stringify({ ok: true, driveUrl: driveRes.fileUrl, folderUrl: driveRes.folderUrl }), { status: 200, headers: corsHeaders });
        }

        // Action: Check Live DNS & Zone Activation Status (1-Click Smart Check in Admin)
        if (action === 'check_domain_status' && customerId) {
          let cust = null;
          const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (getRes.ok) cust = await getRes.json();
          const formatted = cust ? formatCustomerRecord(cust) : null;
          const rawDomain = (body.liveUrl || (formatted && (formatted.liveUrl || formatted.existingDomain || formatted.desiredDomains)) || '').trim();
          const rootDomain = extractCleanHost(rawDomain);
          if (!rootDomain || !rootDomain.includes('.')) {
            return new Response(JSON.stringify({ error: 'Vui lòng nhập Tên Miền Chính Thức trước khi kiểm tra DNS!' }), { status: 400, headers: corsHeaders });
          }

          const bindRes = await ensureCustomLiveDomainOnCloudflare(rootDomain, env, effectiveCfg.cfApiToken);
          let zoneStatus = (bindRes && bindRes.zoneStatus) || (bindRes && bindRes.reason) || 'pending';
          let assignedNs = (bindRes && bindRes.attached && bindRes.nameservers) ? bindRes.nameservers : ((formatted && formatted.cfNameservers) || '');

          // Trigger immediate activation re-check if zone exists & is still pending
          if (bindRes && bindRes.zoneId && zoneStatus !== 'active') {
            const accessToken = await getValidCloudflareToken(env, false, effectiveCfg.cfApiToken);
            if (accessToken) {
              await fetch(`https://api.cloudflare.com/client/v4/zones/${bindRes.zoneId}/activation_check`, {
                method: 'PUT',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' }
              }).catch(() => {});
              const reRes = await fetch(`https://api.cloudflare.com/client/v4/zones/${bindRes.zoneId}`, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
              }).catch(() => null);
              if (reRes && reRes.ok) {
                const reData = await reRes.json().catch(() => ({}));
                if (reData && reData.result && reData.result.status) {
                  zoneStatus = reData.result.status;
                }
              }
            }
          }

          // Live DNS-over-HTTPS NS lookup to see what nameservers the domain currently points to globally
          let liveNs = [];
          try {
            const dohRes = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(rootDomain)}&type=NS`, {
              headers: { 'Accept': 'application/dns-json' }
            });
            if (dohRes.ok) {
              const dohData = await dohRes.json().catch(() => ({}));
              if (Array.isArray(dohData.Answer)) {
                liveNs = dohData.Answer
                  .filter((a) => a && a.type === 2 && a.data)
                  .map((a) => String(a.data).toLowerCase().replace(/\.$/, ''));
              }
            }
          } catch (_) {}

          const expectedList = assignedNs.split(',').map((s) => s.trim().toLowerCase().replace(/\.$/, '')).filter(Boolean);
          const nsMatched = expectedList.length > 0 && expectedList.every((nsItem) => liveNs.includes(nsItem));
          const isActive = zoneStatus === 'active' || nsMatched;
          const savedStatus = isActive ? 'active' : (bindRes && bindRes.reason === 'zone_pending_registration' ? 'unregistered' : 'pending');

          let updatedCustRecord = formatted;
          if (effectiveCfg.stripeSecretKey) {
            const uP = new URLSearchParams();
            uP.append('metadata[live_url]', rootDomain);
            uP.append('metadata[cf_zone_status]', savedStatus);
            if (assignedNs) uP.append('metadata[cf_nameservers]', assignedNs.slice(0, 490));
            const patchRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
              },
              body: uP.toString()
            });
            if (patchRes.ok) {
              updatedCustRecord = formatCustomerRecord(await patchRes.json());
              await upsertD1Client(env, updatedCustRecord);
            }
          }

          return new Response(JSON.stringify({
            ok: true,
            rootDomain,
            isActive,
            zoneStatus: savedStatus,
            nameservers: assignedNs,
            liveNs,
            client: updatedCustRecord
          }), { status: 200, headers: corsHeaders });
        }

        // Action: Send DNS Configuration Email Manually (Optional for In-House IT Teams)
        if (action === 'send_dns_email' && customerId) {
          let cust = null;
          const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (getRes.ok) cust = await getRes.json();
          const formatted = cust ? formatCustomerRecord(cust) : null;
          if (!formatted || !formatted.email) {
            return new Response(JSON.stringify({ error: 'Khách hàng này chưa có email để gửi hướng dẫn DNS!' }), { status: 400, headers: corsHeaders });
          }
          if (!formatted.liveUrl) {
            return new Response(JSON.stringify({ error: 'Chưa có Tên Miền Chính Thức nào được lưu cho khách này!' }), { status: 400, headers: corsHeaders });
          }
          let nsToSend = formatted.cfNameservers || '';
          if (!nsToSend) {
            const bindRes = await ensureCustomLiveDomainOnCloudflare(formatted.liveUrl, env, effectiveCfg.cfApiToken);
            if (bindRes && bindRes.attached && bindRes.nameservers) {
              nsToSend = bindRes.nameservers;
            }
          }
          if (!nsToSend) {
            return new Response(JSON.stringify({ error: 'Tên miền này chưa được đăng ký trên hệ thống tên miền quốc tế (WHOIS) nên chưa sinh được cặp Nameservers. Hãy đợi khách mua tên miền trên VentraIP trước!' }), { status: 400, headers: corsHeaders });
          }
          const guideUrl = buildDomainGuideUrl({
            origin: url.origin,
            client: formatted,
            tab: 'existing',
            ns: nsToSend
          });
          const firstName = (formatted.name || formatted.businessName || 'there').split(' ')[0];
          const parts = nsToSend.split(',').map(s => s.trim());

          const dnsSubject = `Network Nameservers for ${formatted.liveUrl} — WynnPages Studio`;
          const mailRes = await sendResendEmail({
            to: formatted.email,
            subject: dnsSubject,
            html: buildAtelierEmailHtml({
              preheader: `Network Nameservers for ${formatted.liveUrl}`,
              badge: 'DNS SETUP GUIDE',
              heading: `Connect ${formatted.liveUrl} for ${formatCleanBusinessDisplayName(formatted.businessName || formatted.name || 'your site')}!`,
              bodyHtml: `
                <p>We have provisioned the <strong>WynnPages Studio Australian High-Speed Network</strong> configuration for your official domain: <strong>${formatted.liveUrl}</strong>.</p>
                <p>If your IT team prefers to point DNS manually, please update the <strong>Nameservers</strong> at your domain registrar to:</p>
                <div style="background-color:#fcf9f3;border:1px solid #e5dec9;border-radius:12px;padding:14px 18px;margin:16px 0;font-family:monospace;font-size:13px;line-height:1.8;">
                  <div><strong>Nameserver 1:</strong> <span style="color:#96432b;font-weight:bold;">${parts[0] || ''}</span></div>
                  ${parts[1] ? `<div><strong>Nameserver 2:</strong> <span style="color:#96432b;font-weight:bold;">${parts[1]}</span></div>` : ''}
                </div>
                <p><strong>Prefer zero technical hassle?</strong> Simply invite <strong>hello@wynnpages.com.au</strong> or submit registrar access via our guide page, and our Australian engineers will connect it for you for free.</p>
              `,
              primaryCta: {
                label: 'Open Domain Connection Guide →',
                url: guideUrl
              },
              secondaryCta: {
                label: 'Visit WynnPages Studio',
                url: url.origin
              }
            }),
            cfg: effectiveCfg
          });

          await notifyTelegramAutomatedComms({
            env,
            ctx,
            client: formatted,
            triggerType: 'dns_email_sent',
            icon: '🌐',
            title: `🌐 [Hướng dẫn tên miền] Đã gửi thư hướng dẫn kết nối tên miền tới ${formatted.businessName || formatted.name || formatted.liveUrl}`,
            messageTypeLabel: 'Thư điện tử hướng dẫn kết nối tên miền cho website',
            emailSent: Boolean(mailRes && mailRes.sent),
            emailSkippedReason: mailRes && mailRes.reason,
            emailTo: formatted.email,
            emailSubject: dnsSubject,
            extraNote: `Cặp máy chủ tên miền: ${nsToSend}`,
            waitForTelegram: true
          });

          return new Response(JSON.stringify({ ok: Boolean(mailRes && mailRes.sent), result: mailRes, guideUrl }), { status: 200, headers: corsHeaders });
        }

        // Action A: Create or Update Client + Optionally Trigger Stage Notification
        if (action === 'trigger_stage' || action === 'save_client') {
          let cust = null;
          if (customerId) {
            const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
              method: 'GET',
              headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
            });
            if (getRes.ok) cust = await getRes.json();
          }

          if (action === 'trigger_stage' && body.stage === 'site_launched') {
            const checkFormatted = cust ? formatCustomerRecord(cust) : null;
            const isClientPaid = body.paymentStatus === 'paid' || (checkFormatted && checkFormatted.paymentStatus === 'paid');
            const candidateLiveUrl = (body.liveUrl !== undefined ? body.liveUrl : (checkFormatted && checkFormatted.liveUrl) || '').trim();
            if (!isClientPaid) {
              return new Response(
                JSON.stringify({ error: 'Khách hàng chưa thanh toán $599 nên chưa thể báo lên sóng chính thức!' }),
                { status: 400, headers: corsHeaders }
              );
            }
            if (!candidateLiveUrl || !candidateLiveUrl.includes('.')) {
              return new Response(
                JSON.stringify({ error: 'Vui lòng nhập Tên Miền Chính Thức (Mục 2) trước khi báo lên sóng!' }),
                { status: 400, headers: corsHeaders }
              );
            }
          }

          const uParams = new URLSearchParams();
          const email = (body.email !== undefined ? body.email : (cust && cust.email) || '').trim();
          const name = (body.name !== undefined ? body.name : (cust && cust.name) || '').trim();
          const phone = (body.phone !== undefined ? body.phone : (cust && cust.phone) || '').trim();
          const candidateBizName = (body.businessName !== undefined ? body.businessName : (cust && cust.metadata && cust.metadata.business_name) || name || 'demo').trim();
          const autoSlug = (cust && cust.metadata && cust.metadata.demo_slug) || slugifyName(candidateBizName) || 'demo';
          const demoUrl = ((body.demoUrl && body.demoUrl.trim()) || (cust && cust.metadata && cust.metadata.demo_url) || `https://${autoSlug}.wynnpages.com.au`).trim();
          const stage = body.stage || (cust && cust.metadata && cust.metadata.stage) || 'paid';

          if (email) uParams.append('email', email);
          if (name) uParams.append('name', name);
          if (phone) uParams.append('phone', phone);
          uParams.append('metadata[studio]', 'WynnPages Australia');
          if (name) uParams.append('metadata[customer_name]', name);
          if (phone) uParams.append('metadata[customer_phone]', phone);
          if (email) uParams.append('metadata[customer_email]', email);
          if (body.businessName !== undefined) uParams.append('metadata[business_name]', body.businessName);
          if (body.displayPhone !== undefined) uParams.append('metadata[display_phone]', body.displayPhone);
          if (body.businessAddress !== undefined) uParams.append('metadata[business_address]', body.businessAddress);
          if (body.socialLinks !== undefined) uParams.append('metadata[social_links]', body.socialLinks);
          if (demoUrl) uParams.append('metadata[demo_url]', demoUrl);
          if (!cust || !cust.metadata || !cust.metadata.demo_slug) {
            uParams.append('metadata[demo_slug]', autoSlug);
          }
          if (body.industry !== undefined) {
            uParams.append('metadata[industry]', body.industry);
            if (body.industry) uParams.append('metadata[brief_status]', 'completed');
          }
          if (body.brandColors !== undefined) uParams.append('metadata[brand_colors]', body.brandColors);
          if (body.vibeLinks !== undefined) uParams.append('metadata[vibe_links]', body.vibeLinks);
          if (body.existingDomain !== undefined) uParams.append('metadata[existing_domain]', body.existingDomain);
          if (body.desiredDomains !== undefined) uParams.append('metadata[desired_domains]', body.desiredDomains);
          if (body.liveUrl !== undefined) uParams.append('metadata[live_url]', body.liveUrl.trim());
          if (body.flowType !== undefined) uParams.append('metadata[flow_type]', body.flowType);
          if (body.paymentStatus !== undefined) uParams.append('metadata[payment_status]', body.paymentStatus);
          if (body.googlePlaceId !== undefined) uParams.append('metadata[google_place_id]', String(body.googlePlaceId).slice(0, 100));
          if (body.googleMapsUri !== undefined) uParams.append('metadata[google_maps_uri]', String(body.googleMapsUri).slice(0, 350));
          if (body.suburb !== undefined) uParams.append('metadata[suburb]', String(body.suburb).slice(0, 120));
          if (body.googleRating !== undefined) uParams.append('metadata[google_rating]', String(body.googleRating).slice(0, 20));
          if (body.googleReviewCount !== undefined) uParams.append('metadata[google_review_count]', String(body.googleReviewCount).slice(0, 20));
          if (body.googleLeadType !== undefined) uParams.append('metadata[google_lead_type]', String(body.googleLeadType).slice(0, 50));
          if (body.googleWebsiteUri !== undefined) uParams.append('metadata[google_website_uri]', String(body.googleWebsiteUri).slice(0, 300));
          if (body.openingHours !== undefined) uParams.append('metadata[opening_hours]', String(body.openingHours).slice(0, 480));
          if (body.customerReviews !== undefined) uParams.append('metadata[customer_reviews]', String(body.customerReviews).slice(0, 480));
          if (body.dealStatus !== undefined) uParams.append('metadata[deal_status]', String(body.dealStatus).slice(0, 50));
          if (body.dealActivatedAt !== undefined) uParams.append('metadata[deal_activated_at]', String(body.dealActivatedAt).slice(0, 50));
          if (body.dealExpiresAt !== undefined) uParams.append('metadata[deal_expires_at]', String(body.dealExpiresAt).slice(0, 50));
          if (body.nurtureStep !== undefined) uParams.append('metadata[nurture_step]', String(body.nurtureStep).slice(0, 50));
          if (body.smsAbVariant !== undefined) uParams.append('metadata[sms_ab_variant]', String(body.smsAbVariant).trim().toUpperCase().slice(0, 4));
          if (body.scheduledPitchAfter !== undefined) uParams.append('metadata[scheduled_pitch_after]', String(body.scheduledPitchAfter).trim().slice(0, 50));
          if (body.nurtureAutoEnabled !== undefined) uParams.append('metadata[nurture_auto_enabled]', body.nurtureAutoEnabled === false ? 'false' : 'true');
          let resolvedIgUrl = body.instagramUrl !== undefined ? String(body.instagramUrl).trim() : ((cust && cust.metadata && cust.metadata.instagram_url) || '');
          let resolvedFbUrl = body.facebookUrl !== undefined ? String(body.facebookUrl).trim() : ((cust && cust.metadata && cust.metadata.facebook_url) || '');
          if (!resolvedFbUrl && action === 'save_client' && candidateBizName && candidateBizName !== 'demo') {
            try {
              const disc = await discoverSalonFacebookUrl({
                bizName: candidateBizName,
                address: body.businessAddress || (cust && cust.metadata && cust.metadata.business_address) || '',
                websiteUrl: body.googleWebsiteUri || body.socialLinks || (cust && cust.metadata && cust.metadata.google_website_uri) || ''
              });
              if (disc.facebookUrl) resolvedFbUrl = disc.facebookUrl;
              if (disc.instagramUrl && !resolvedIgUrl) resolvedIgUrl = disc.instagramUrl;
            } catch (_) {}
          }
          if (body.instagramUrl !== undefined || resolvedIgUrl) uParams.append('metadata[instagram_url]', String(resolvedIgUrl).slice(0, 300));
          if (body.facebookUrl !== undefined || resolvedFbUrl) uParams.append('metadata[facebook_url]', String(resolvedFbUrl).slice(0, 300));
          if (body.parkingInfo !== undefined) uParams.append('metadata[parking_info]', String(body.parkingInfo).slice(0, 300));
          if (body.editorialSummary !== undefined) uParams.append('metadata[editorial_summary]', String(body.editorialSummary).slice(0, 480));
          if (body.placesPhotos !== undefined) {
            const phStr = typeof body.placesPhotos === 'string' ? body.placesPhotos : JSON.stringify(body.placesPhotos);
            uParams.append('metadata[places_photos]', phStr.slice(0, 490));
          }
          if (body.demoPalette !== undefined && body.demoPalette !== 'manual') {
            uParams.append('metadata[demo_palette]', String(body.demoPalette).slice(0, 50));
            uParams.append('metadata[demo_source_type]', 'kv');
            uParams.append('metadata[demo_files_count]', '4');
            uParams.append('metadata[demo_uploaded_at]', new Date().toISOString());
          }
          if (!customerId) {
            uParams.append('metadata[demo_view_count]', '0');
            uParams.append('metadata[claim_click_count]', '0');
          }
          const stageMap = {
            payment_confirmed: 'paid',
            brief_completed: 'brief_completed',
            demo_ready: 'demo_sent',
            demo_reminder: 'reminder_sent',
            outbound_pitch: 'outbound_pitched',
            outbound_followup: 'outbound_followup',
            site_launched: 'launched'
          };
          const mappedStage = stageMap[stage] || stage;
          uParams.append('metadata[stage]', mappedStage);

          const nowIso = new Date().toISOString();
          if (action === 'trigger_stage') {
            if (stage === 'demo_ready' || stage === 'outbound_pitch') {
              uParams.append('metadata[demo_sent_at]', nowIso);
            } else if (stage === 'demo_reminder' || stage === 'outbound_followup') {
              const prevCount = Number((cust && cust.metadata && cust.metadata.reminder_count) || 0);
              uParams.append('metadata[reminder_count]', String(prevCount + 1));
            } else if (stage === 'site_launched') {
              uParams.append('metadata[launched_at]', nowIso);
            }
          }

          const saveEndpoint = customerId
            ? `https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`
            : 'https://api.stripe.com/v1/customers';

          const saveRes = await fetch(saveEndpoint, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uParams.toString()
          });
          let updatedCust = await saveRes.json();
          let formatted = formatCustomerRecord(updatedCust);

          let hydrationResult = null;
          const subdomainPromise = ensureCloudflareSubdomain(formatted.demoSlug, env, effectiveCfg.cfApiToken).catch(() => false);
          if (body.demoPalette && body.demoPalette !== 'manual') {
            hydrationResult = await hydrateAndStoreTemplateOnServer({
              env,
              requestUrl: url.toString(),
              client: formatted,
              templateKey: body.demoPalette,
              richLeadData: {
                topReviews: body.topReviews || null,
                openingHoursList: body.openingHoursList || null,
                customerReviews: body.customerReviews || '',
                suburb: body.suburb || '',
                googleMapsUri: body.googleMapsUri || '',
                googlePlaceId: body.googlePlaceId || '',
                googleRating: body.googleRating || '',
                googleReviewCount: body.googleReviewCount || '',
                businessAddress: body.businessAddress || '',
                phone: body.displayPhone || body.phone || '',
                facebookUrl: resolvedFbUrl || '',
                instagramUrl: resolvedIgUrl || '',
                scannedLocation: body.scannedLocation || ''
              },
              googlePlacesApiKey: effectiveCfg.googlePlacesApiKey || (env && env.GOOGLE_PLACES_API_KEY) || ''
            }).catch(() => null);
            formatted.demoSourceType = 'kv';
            formatted.demoPalette = body.demoPalette;
            formatted.demoFilesCount = 4;
            formatted.demoUploadedAt = new Date().toISOString();
          }
          await subdomainPromise;

          const prevLiveUrl = (cust && cust.metadata && cust.metadata.live_url) || '';
          const shouldProvisionLiveDomain =
            Boolean(formatted.liveUrl) &&
            (extractCleanHost(formatted.liveUrl) !== extractCleanHost(prevLiveUrl) || !formatted.cfNameservers);

          let liveDomainBindResult = null;
          if (shouldProvisionLiveDomain) {
            liveDomainBindResult = await ensureCustomLiveDomainOnCloudflare(formatted.liveUrl, env, effectiveCfg.cfApiToken);
            if (liveDomainBindResult) {
              const newStatus = liveDomainBindResult.attached
                ? (liveDomainBindResult.zoneStatus || 'pending')
                : (liveDomainBindResult.reason === 'zone_pending_registration' ? 'unregistered' : 'pending');
              const newNs = liveDomainBindResult.attached ? (liveDomainBindResult.nameservers || '') : '';
              const nsChanged = newNs !== formatted.cfNameservers || newStatus !== formatted.cfZoneStatus;
              if (nsChanged) {
                const nsParams = new URLSearchParams();
                nsParams.append('metadata[cf_nameservers]', newNs.slice(0, 490));
                nsParams.append('metadata[cf_zone_status]', newStatus);
                const nsRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(formatted.id)}`, {
                  method: 'POST',
                  headers: {
                    'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
                    'Content-Type': 'application/x-www-form-urlencoded'
                  },
                  body: nsParams.toString()
                });
                if (nsRes.ok) {
                  updatedCust = await nsRes.json();
                  formatted = formatCustomerRecord(updatedCust);
                }
              }
            }
          }
          let notifyRes = null;
          const shouldAutoLaunchOnSave =
            action === 'save_client' &&
            body.launchSite === true &&
            Boolean(body.liveUrl && String(body.liveUrl).trim().includes('.')) &&
            (formatted.paymentStatus === 'paid' || body.paymentStatus === 'paid');
          const effectiveNotifyStage = action === 'trigger_stage' ? stage : (shouldAutoLaunchOnSave ? 'site_launched' : '');

          if (effectiveNotifyStage) {
            notifyRes = await triggerLifecycleNotification({
              stage: effectiveNotifyStage,
              client: formatted,
              origin: url.origin,
              cfg: effectiveCfg,
              env,
              ctx,
              waitForTelegram: true
            });

            if (effectiveNotifyStage === 'site_launched') {
              const bizLaunch = formatted.businessName || formatted.name || 'Boutique';
              const cleanHost = extractCleanHost(formatted.liveUrl || '') || formatted.liveUrl || '';
              await recordStudioActivity(env, {
                type: 'site_launched',
                icon: '🚀',
                title: `Website chính thức đã lên sóng: ${bizLaunch}`,
                message: `Tên miền chính thức https://${cleanHost} của "${bizLaunch}" đã chính thức hoạt động!`,
                clientName: bizLaunch,
                slug: formatted.demoSlug || ''
              }, ctx);
            }

            const logParams = new URLSearchParams();
            if (shouldAutoLaunchOnSave) {
              logParams.append('metadata[stage]', 'launched');
              logParams.append('metadata[launched_at]', nowIso);
            }
            const smsSummary = notifyRes.smsResult && notifyRes.smsResult.sent
              ? `OK (${notifyRes.smsResult.to}) [${effectiveNotifyStage}] @ ${nowIso}`
              : `ERR: ${(notifyRes.smsResult && notifyRes.smsResult.reason) || 'Skipped'} [${effectiveNotifyStage}]`;
            const emailSummary = notifyRes.emailResult && notifyRes.emailResult.sent
              ? `OK (${notifyRes.emailResult.to}) [${effectiveNotifyStage}] @ ${nowIso}`
              : `ERR: ${(notifyRes.emailResult && notifyRes.emailResult.reason) || 'Skipped'} [${effectiveNotifyStage}]`;
            logParams.append('metadata[last_sms_log]', smsSummary.slice(0, 480));
            logParams.append('metadata[last_email_log]', emailSummary.slice(0, 480));

            const logRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(formatted.id)}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded'
              },
              body: logParams.toString()
            });
            if (logRes.ok) {
              updatedCust = await logRes.json();
              formatted = formatCustomerRecord(updatedCust);
            }

            if (notifyRes && notifyRes.smsResult) {
              await recordSmsHistory({
                customerId: formatted.id,
                env,
                stripeSecretKey: effectiveCfg.stripeSecretKey,
                type: `stage_${effectiveNotifyStage}`,
                to: formatted.phone,
                text: notifyRes.smsText || '',
                status: notifyRes.smsResult.sent,
                reason: notifyRes.smsResult.reason
              });
            }
          }

          await upsertD1Client(env, formatted);
          runInBg(ctx, syncClientsKvSnapshot(env));

          return new Response(JSON.stringify({
            ok: true,
            client: formatted,
            notifyRes,
            liveDomainBindResult,
            hydrationResult: hydrationResult ? {
              slug: hydrationResult.slug,
              demoUrl: hydrationResult.demoUrl,
              hydratedFields: hydrationResult.hydratedFields
            } : null
          }), { status: 200, headers: corsHeaders });
        }

        // Action: 1-Click Re-Hydrate Live Demo Directly From Google Places + Latest Template
        if (action === 'rehydrate_from_google' && customerId) {
          const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (!getRes.ok) {
            return new Response(JSON.stringify({ error: 'Không tìm thấy khách hàng!' }), { status: 404, headers: corsHeaders });
          }
          const cObj = await getRes.json();
          let c = formatCustomerRecord(cObj);
          const googleApiKey = effectiveCfg.googlePlacesApiKey || (env && env.GOOGLE_PLACES_API_KEY) || '';
          let fetchedGoogle = null;
          let matchedPlaceId = c.googlePlaceId || '';

          // If client has no placeId yet, look up via Google Places Text Search using businessName + address
          if (!matchedPlaceId && googleApiKey && (c.businessName || c.name)) {
            try {
              const qStr = `${c.businessName || c.name} ${c.businessAddress || 'Australia'}`.trim();
              const searchRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Goog-Api-Key': googleApiKey,
                  'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress'
                },
                body: JSON.stringify({ textQuery: qStr, languageCode: 'en', regionCode: 'AU', pageSize: 1 })
              });
              if (searchRes.ok) {
                const sData = await searchRes.json().catch(() => null);
                if (sData && Array.isArray(sData.places) && sData.places[0] && sData.places[0].id) {
                  matchedPlaceId = sData.places[0].id;
                }
              }
            } catch (_) {}
          }

          if (matchedPlaceId && googleApiKey) {
            fetchedGoogle = await fetchGooglePlaceDetailsForHydration(matchedPlaceId, googleApiKey);
          }

          // Persist freshly fetched Google details back to Stripe + D1 so CRM stays up to date too
          const syncParams = new URLSearchParams();
          const tplToUse = body.templateKey || c.demoPalette || 'tradie-craft-landscaping';
          syncParams.append('metadata[demo_palette]', tplToUse);
          syncParams.append('metadata[demo_source_type]', 'kv');
          syncParams.append('metadata[demo_files_count]', '4');
          syncParams.append('metadata[demo_uploaded_at]', new Date().toISOString());
          if (matchedPlaceId) syncParams.append('metadata[google_place_id]', matchedPlaceId.slice(0, 100));
          if (fetchedGoogle) {
            if (fetchedGoogle.address && !c.businessAddress) syncParams.append('metadata[business_address]', fetchedGoogle.address.slice(0, 280));
            if (fetchedGoogle.googleMapsUri) syncParams.append('metadata[google_maps_uri]', fetchedGoogle.googleMapsUri.slice(0, 350));
            if (fetchedGoogle.rating) syncParams.append('metadata[google_rating]', String(fetchedGoogle.rating));
            if (fetchedGoogle.reviewCount) syncParams.append('metadata[google_review_count]', String(fetchedGoogle.reviewCount));
            if (fetchedGoogle.openingHoursList && fetchedGoogle.openingHoursList.length) {
              syncParams.append('metadata[opening_hours]', fetchedGoogle.openingHoursList.join(' | ').slice(0, 480));
            }
            if (fetchedGoogle.topReviews && fetchedGoogle.topReviews.length) {
              syncParams.append('metadata[customer_reviews]', fetchedGoogle.topReviews.map((r) => `${r.author} (${r.rating}★): ${r.text}`).join(' || ').slice(0, 480));
            }
          }
          const patchSync = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: syncParams.toString()
          });
          if (patchSync.ok) {
            c = formatCustomerRecord(await patchSync.json());
          }

          const hydrated = await hydrateAndStoreTemplateOnServer({
            env,
            requestUrl: url.toString(),
            client: c,
            templateKey: tplToUse,
            richLeadData: fetchedGoogle ? {
              topReviews: fetchedGoogle.topReviews,
              openingHoursList: fetchedGoogle.openingHoursList,
              businessAddress: fetchedGoogle.address || c.businessAddress,
              googleMapsUri: fetchedGoogle.googleMapsUri || c.googleMapsUri,
              googlePlaceId: matchedPlaceId,
              googleRating: fetchedGoogle.rating || c.googleRating,
              googleReviewCount: fetchedGoogle.reviewCount || c.googleReviewCount,
              phone: c.displayPhone || c.phone || fetchedGoogle.phone
            } : null,
            googlePlacesApiKey: googleApiKey
          });
          if (!hydrated || !hydrated.html) {
            return new Response(JSON.stringify({ error: 'Không thể hydrate template cho khách hàng này.' }), { status: 500, headers: corsHeaders });
          }

          if (ctx && typeof ctx.waitUntil === 'function') {
            ctx.waitUntil(ensureCloudflareSubdomain(c.demoSlug, env, effectiveCfg.cfApiToken));
          } else {
            await ensureCloudflareSubdomain(c.demoSlug, env, effectiveCfg.cfApiToken);
          }
          await upsertD1Client(env, c);
          runInBg(ctx, syncClientsKvSnapshot(env));

          return new Response(JSON.stringify({
            ok: true,
            client: c,
            fetchedFromGoogle: Boolean(fetchedGoogle),
            hydrationResult: {
              slug: hydrated.slug,
              demoUrl: hydrated.demoUrl,
              hydratedFields: hydrated.hydratedFields
            }
          }), { status: 200, headers: corsHeaders });
        }

        // Action: Direct 2-Way SMS Reply from Admin Tab 1 (uses Dedicated AU Mobile for outbound, Brand Name for paid)
        if (action === 'send_direct_sms' && customerId) {
          const msgText = String(body.message || '').trim();
          if (!msgText) {
            return new Response(JSON.stringify({ error: 'Vui lòng nhập nội dung tin nhắn!' }), { status: 400, headers: corsHeaders });
          }
          const getRes = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            headers: { 'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}` }
          });
          if (!getRes.ok) {
            return new Response(JSON.stringify({ error: 'Không tìm thấy khách hàng!' }), { status: 404, headers: corsHeaders });
          }
          let c = formatCustomerRecord(await getRes.json());
          const targetPhone = c.phone || c.displayPhone || '';
          if (!targetPhone) {
            return new Response(JSON.stringify({ error: 'Khách hàng chưa có số điện thoại!' }), { status: 400, headers: corsHeaders });
          }
          const isPaid = c.paymentStatus === 'paid' || c.stage === 'launched' || c.stage === 'site_launched';
          const resolvedMode = body.senderMode || (isPaid ? 'brand' : 'outbound');
          const sendRes = await sendClickSendSms({
            to: targetPhone,
            message: msgText,
            cfg: effectiveCfg,
            senderMode: resolvedMode
          });
          const nowIso = new Date().toISOString();
          await recordSmsHistory({
            customerId,
            env,
            stripeSecretKey: effectiveCfg.stripeSecretKey,
            type: 'direct_reply',
            to: targetPhone,
            text: msgText,
            status: Boolean(sendRes && sendRes.sent),
            reason: (sendRes && sendRes.reason) || (sendRes && sendRes.fromUsed ? `From ${sendRes.fromUsed}` : '')
          });

          const uP = new URLSearchParams();
          uP.append('metadata[sms_unread]', 'false');
          uP.append('metadata[last_sms_log]', `${sendRes && sendRes.sent ? 'OK' : 'ERR'} (${targetPhone}) [direct_reply:${sendRes?.fromUsed || resolvedMode}] @ ${nowIso}`.slice(0, 480));
          const patchR = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });
          if (patchR.ok) {
            c = formatCustomerRecord(await patchR.json());
            await upsertD1Client(env, c);
            runInBg(ctx, syncClientsKvSnapshot(env));
          }
          return new Response(JSON.stringify({ ok: Boolean(sendRes && sendRes.sent), smsResult: sendRes, client: c, error: sendRes && !sendRes.sent ? sendRes.reason : undefined }), { status: 200, headers: corsHeaders });
        }

        if (action === 'mark_sms_read' && customerId) {
          const uP = new URLSearchParams();
          uP.append('metadata[sms_unread]', 'false');
          const patchR = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${effectiveCfg.stripeSecretKey}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: uP.toString()
          });
          let c = null;
          if (patchR.ok) {
            c = formatCustomerRecord(await patchR.json());
            await upsertD1Client(env, c);
            runInBg(ctx, syncClientsKvSnapshot(env));
          }
          return new Response(JSON.stringify({ ok: true, client: c }), { status: 200, headers: corsHeaders });
        }

        return new Response(JSON.stringify({ error: `Unknown admin action: ${action}` }), { status: 400, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders });
      }
    }
    // 6b. Cloud Autopilot 24/7 Settings & Manual Trigger Endpoint (GET / POST /api/admin/autopilot)
    if (url.pathname === '/api/admin/autopilot' && (request.method === 'POST' || request.method === 'GET')) {
      try {
        const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
        const auth = verifyAdminAuth(request, env, cfg, body);
        if (!auth.ok) {
          return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
        }
        const subAction = body.action || 'get_settings';
        const dbApEndpoint = getD1(env);

        if (subAction === 'get_settings') {
          let settings = { enabled: true, autoSms: true, autoDeal: true, autoExpire: true };
          let lastRun = null;
          if (dbApEndpoint) {
            await ensureD1Schema(env);
            const sRow = await dbApEndpoint.prepare('SELECT value FROM settings WHERE key = ?').bind('studio_autopilot_settings').first().catch(() => null);
            const rRow = await dbApEndpoint.prepare('SELECT value FROM settings WHERE key = ?').bind('studio_autopilot_last_run').first().catch(() => null);
            if (sRow && sRow.value) { try { settings = { ...settings, ...JSON.parse(sRow.value) }; } catch (_) {} }
            else if (env && env.WYNN_KV) { settings = (await env.WYNN_KV.get('studio_autopilot_settings', 'json').catch(() => null)) || settings; }
            if (rRow && rRow.value) { try { lastRun = JSON.parse(rRow.value); } catch (_) {} }
            else if (env && env.WYNN_KV) { lastRun = await env.WYNN_KV.get('studio_autopilot_last_run', 'json').catch(() => null); }
          } else if (env && env.WYNN_KV) {
            settings = (await env.WYNN_KV.get('studio_autopilot_settings', 'json').catch(() => null)) || settings;
            lastRun = await env.WYNN_KV.get('studio_autopilot_last_run', 'json').catch(() => null);
          }
          return new Response(JSON.stringify({ ok: true, settings, lastRun }), { status: 200, headers: corsHeaders });
        }

        if (subAction === 'update_settings') {
          const newSettings = {
            enabled: Boolean(body.enabled),
            autoSms: Boolean(body.autoSms),
            autoDeal: Boolean(body.autoDeal),
            autoExpire: Boolean(body.autoExpire)
          };
          if (dbApEndpoint) {
            await ensureD1Schema(env);
            await dbApEndpoint.prepare(
              'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
            ).bind('studio_autopilot_settings', JSON.stringify(newSettings), new Date().toISOString()).run().catch(() => {});
          } else if (env && env.WYNN_KV) {
            await env.WYNN_KV.put('studio_autopilot_settings', JSON.stringify(newSettings)).catch(() => {});
          }
          return new Response(JSON.stringify({ ok: true, settings: newSettings }), { status: 200, headers: corsHeaders });
        }

        if (subAction === 'run_now') {
          const result = await runScheduledAutopilot(env, { force: true, ctx });
          return new Response(JSON.stringify(result), { status: 200, headers: corsHeaders });
        }

        return new Response(JSON.stringify({ error: 'Unknown autopilot action' }), { status: 400, headers: corsHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 7. Default static assets fetch with Cloudflare Edge Caching Headers
    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status >= 300 && assetRes.status < 400) {
        return assetRes;
      }
      const newHeaders = new Headers(assetRes.headers);
      if (
        url.pathname === '/' ||
        url.pathname === '/index.html' ||
        url.pathname.startsWith('/desktop') ||
        url.pathname.startsWith('/mobile') ||
        url.pathname.startsWith('/onboarding') ||
        url.pathname.startsWith('/admin') ||
        url.pathname.startsWith('/checkout') ||
        url.pathname.startsWith('/invoice') ||
        url.pathname.startsWith('/templates') ||
        url.pathname.startsWith('/clients') ||
        url.pathname.startsWith('/preview') ||
        url.pathname.startsWith('/revision') ||
        url.pathname === '/sw.js' ||
        url.pathname === '/manifest.json'
      ) {
        newHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
        newHeaders.set('CDN-Cache-Control', 'no-store');
        newHeaders.set('Cloudflare-CDN-Cache-Control', 'no-store');
      } else if (/\.svg$/i.test(url.pathname)) {
        newHeaders.set('Cache-Control', 'public, max-age=0, must-revalidate');
      } else if (
        url.pathname.startsWith('/assets/') ||
        /\.(css|woff2?|ttf|otf|png|jpg|jpeg|webp|ico)$/i.test(url.pathname)
      ) {
        newHeaders.set('Cache-Control', 'public, max-age=31536000, immutable');
      }
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers: newHeaders
      });
    }
    return fetch(request);
  },
  async scheduled(event, env, ctx) {
    const combinedJob = Promise.allSettled([
      processDueScheduledSms(env, ctx),
      runScheduledAutopilot(env, { force: false, fromPing: true, ctx })
    ]);
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(combinedJob);
    } else {
      await combinedJob;
    }
  }
};