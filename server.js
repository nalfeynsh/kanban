/**
 * Production-сервер для Layero Runtime (node_web).
 *
 * Зачем: браузеры из РФ не всегда могут достучаться до *.supabase.co
 * (Cloudflare), поэтому все запросы к Supabase идут через наш домен,
 * а сервер уже сам проксирует их в Supabase.
 *
 *   /auth/*      → Supabase Auth
 *   /rest/*      → PostgREST
 *   /storage/*   → Storage
 *   /realtime/*  → Realtime (WebSocket)
 *   остальное    → статика из dist/
 */
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import httpProxy from 'http-proxy';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const UPSTREAM = (process.env.SUPABASE_UPSTREAM || 'https://theybeeteusxwxboczhe.supabase.co').replace(/\/+$/, '');
const UPSTREAM_HOST = new URL(UPSTREAM).host;
const PORT = Number(process.env.PORT) || 3000;
const SELF_ORIGIN = `http://127.0.0.1:${PORT}`;
const ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_kKouck2JRHJt04F0cMHk8g_alzlnidd';
const SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const PUBLIC_APP_URL = String(process.env.PUBLIC_APP_URL || 'https://kanban.layero.app').replace(/\/+$/, '');
const LIVEKIT_URL = String(process.env.LIVEKIT_URL || '').trim().replace(/\/+$/, '');
const LIVEKIT_API_KEY = String(process.env.LIVEKIT_API_KEY || '').trim();
const LIVEKIT_API_SECRET = String(process.env.LIVEKIT_API_SECRET || '').trim();
const LIVEKIT_CONFIGURED = Boolean(LIVEKIT_URL && LIVEKIT_API_KEY && LIVEKIT_API_SECRET);
const VK_ACCESS_TOKEN = String(process.env.VK_ACCESS_TOKEN || '').trim();
const VK_GROUP_ID = String(process.env.VK_GROUP_ID || '').trim();
const VK_CONFIGURED = Boolean(VK_ACCESS_TOKEN);
const VK_CLIENT_ID = String(process.env.VK_CLIENT_ID || '54900725').trim();
const VK_SERVICE_TOKEN = String(
  process.env.VK_SERVICE_TOKEN || process.env.VK_CLIENT_SECRET || '',
).trim();
const VK_REDIRECT_URI = String(
  process.env.VK_REDIRECT_URI || 'https://kanban.layero.app/vk-auth',
).trim();
const VK_OAUTH_CONFIGURED = Boolean(VK_CLIENT_ID && VK_SERVICE_TOKEN && VK_REDIRECT_URI);
const JITSI_DOMAIN = String(
  process.env.JITSI_DOMAIN || process.env.VITE_JITSI_DOMAIN || 'meet.jit.si',
)
  .replace(/^https?:\/\//, '')
  .replace(/\/+$/, '');

const PROXY_PATH = /^\/(auth|rest|storage|realtime)(\/|$)/;

/** Последний ответ Яндекса на запрос userinfo — только статус и текст ошибки */
let lastYandex = { status: null, at: null, error: null };
/** Последний обмен кода на токен — без самих токенов */
let lastYandexToken = { status: null, at: null, error: null };
/** Последняя ошибка OAuth, которую прислал браузер после возврата */
let lastClientOauth = { at: null, code: null, description: null, href: null };

function readJsonBody(req, limit = 4096) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        req.destroy();
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

/** Прокси обмена кода Яндекс-токена: нужен, чтобы видеть ошибку обмена */
async function proxyYandexToken(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' });
    res.end();
    return;
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);

  const headers = {
    'Content-Type': req.headers['content-type'] || 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  };
  if (req.headers.authorization) headers.Authorization = req.headers.authorization;

  try {
    const upstream = await fetch('https://oauth.yandex.ru/token', { method: 'POST', headers, body });
    const text = await upstream.text();

    lastYandexToken = {
      status: upstream.status,
      at: new Date().toISOString(),
      error: upstream.ok ? null : text.slice(0, 300),
    };

    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(text),
    });
    res.end(text);
  } catch (error) {
    console.error(`[yandex-token] ${error?.message || error}`);
    sendJson(res, 502, { error: 'yandex_unreachable' });
  }
}

/**
 * Яндекс принимает токен только как `Authorization: OAuth <token>`,
 * а Supabase (oauth2-клиент) шлёт `Bearer`. Этот эндпоинт принимает
 * Bearer от Supabase, меняет схему на OAuth и проксирует ответ Яндекса.
 */
async function proxyYandexUserinfo(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' });
    res.end();
    return;
  }

  const token = String(req.headers.authorization || '')
    .replace(/^Bearer\s+/i, '')
    .trim();

  if (!token) {
    sendJson(res, 401, { error: 'missing_token' });
    return;
  }

  try {
    const upstream = await fetch('https://login.yandex.ru/info?format=json', {
      headers: { Authorization: `OAuth ${token}`, Accept: 'application/json' },
    });
    const raw = await upstream.text();

    let body = raw;
    let idType = null;

    if (upstream.ok) {
      try {
        const data = JSON.parse(raw);
        idType = typeof data.id;
        // GoTrue ждёт provider_id строкой; Яндекс может вернуть число.
        if (data.id !== undefined) data.id = String(data.id);
        if (data.default_email !== undefined) data.default_email = String(data.default_email);
        body = JSON.stringify(data);
      } catch {
        // не JSON — отдадим как есть
      }
    }

    lastYandex = {
      status: upstream.status,
      at: new Date().toISOString(),
      idType,
      error: upstream.ok ? null : raw.slice(0, 300),
    };

    res.writeHead(upstream.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
  } catch (error) {
    console.error(`[yandex-userinfo] ${error?.message || error}`);
    sendJson(res, 502, { error: 'yandex_unreachable' });
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.pdf': 'application/pdf',
};

const proxy = httpProxy.createProxyServer({
  target: UPSTREAM,
  changeOrigin: true,
  secure: true,
  ws: true,
  xfwd: true,
  proxyTimeout: 60_000,
  timeout: 60_000,
});

proxy.on('error', (error, req, res) => {
  const message = error?.code || error?.message || 'proxy_error';
  console.error(`[proxy] ${req?.method} ${req?.url}: ${message}`);
  if (res && typeof res.writeHead === 'function' && !res.headersSent) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'supabase_unreachable', message }));
  } else if (res && typeof res.end === 'function') {
    res.end();
  }
});

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/** Вызов PostgREST RPC от имени anon; доступ проверяет сам API-токен внутри функции. */
async function callRpc(name, params) {
  const response = await fetch(`${UPSTREAM}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params || {}),
  });

  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && (data.message || data.error)) ||
      text ||
      `RPC ${name} failed`;
    const error = new Error(String(message));
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }

  return data;
}

function apiToken(req) {
  const header = String(req.headers.authorization || '');
  return header.replace(/^Bearer\s+/i, '').trim() || String(req.headers['x-api-key'] || '').trim();
}

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

/** LiveKit access token (HS256) без внешнего SDK: только серверный секрет. */
function signLiveKitToken({ identity, name, room }) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: LIVEKIT_API_KEY,
      sub: identity,
      name,
      iat: now,
      nbf: now - 5,
      exp: now + 2 * 60 * 60,
      video: {
        roomJoin: true,
        room,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      },
    }),
  );
  const signature = createHmac('sha256', LIVEKIT_API_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

/**
 * Проверяет access token Supabase и доступ к встрече через RLS.
 * Секреты LiveKit никогда не уходят в браузер.
 */
async function fetchWithRetry(url, options = {}, attempts = 3, timeoutMs = 4000) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

/**
 * Токен встречи проверяется через собственный прокси приложения — он уже
 * используется браузером и стабильно работает из локальной сети. Прямой
 * запрос к Supabase остаётся запасным путём.
 */
async function fetchSupabase(path, options = {}) {
  try {
    return await fetchWithRetry(`${SELF_ORIGIN}${path}`, options, 2, 4000);
  } catch {
    return fetchWithRetry(`${UPSTREAM}${path}`, options, 2, 4000);
  }
}

async function resolveMeetingAccess(userToken, roomToken) {
  const userResponse = await fetchSupabase('/auth/v1/user', {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${userToken}` },
  });
  if (!userResponse.ok) {
    return { status: 401, error: 'invalid_session' };
  }
  const user = await userResponse.json().catch(() => null);
  if (!user?.id) return { status: 401, error: 'invalid_session' };

  const meetingResponse = await fetchSupabase(
    `/rest/v1/meetings?room_token=eq.${encodeURIComponent(roomToken)}&select=id,room_token,title,status,organizer_id,host_id`,
    {
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${userToken}`,
        Accept: 'application/json',
      },
    },
  );
  if (!meetingResponse.ok) {
    return { status: 403, error: 'meeting_forbidden' };
  }
  const meetings = await meetingResponse.json().catch(() => []);
  const meeting = Array.isArray(meetings) ? meetings[0] : null;
  if (!meeting) return { status: 403, error: 'meeting_forbidden' };
  if (meeting.status === 'cancelled') return { status: 409, error: 'meeting_cancelled' };

  const metadata = user.user_metadata || {};
  const name =
    String(metadata.full_name || metadata.name || user.email || 'Сотрудник').trim().slice(0, 80) ||
    'Сотрудник';

  return { status: 200, user, meeting, name };
}

async function handleVksStatus(req, res) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }
  sendJson(res, 200, {
    jitsiDomain: JITSI_DOMAIN,
    livekit: {
      configured: LIVEKIT_CONFIGURED,
      url: LIVEKIT_CONFIGURED ? LIVEKIT_URL : null,
    },
    vk: {
      configured: VK_CONFIGURED,
      oauth: VK_OAUTH_CONFIGURED,
    },
    recording: 'local-tab-beta',
  });
}

/** Обмен authorization code на user access token (client_secret только на сервере). */
async function handleVkOAuthToken(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }
  if (!VK_OAUTH_CONFIGURED) {
    sendJson(res, 503, {
      error: 'vk_oauth_not_configured',
      message: 'Задайте VK_CLIENT_ID, VK_CLIENT_SECRET и VK_REDIRECT_URI на сервере.',
    });
    return;
  }

  const body = await readJsonBody(req, 16 * 1024);
  const code = String(body?.code || '').trim();
  const codeVerifier = String(body?.code_verifier || '').trim();
  const deviceId = String(body?.device_id || '').trim();
  const state = String(body?.state || '').trim();
  const redirectUri = String(body?.redirect_uri || VK_REDIRECT_URI).trim();
  if (!code || !codeVerifier || !deviceId || code.length > 2048 || codeVerifier.length < 43) {
    sendJson(res, 400, { error: 'invalid_code_request' });
    return;
  }

  try {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
      client_id: VK_CLIENT_ID,
      device_id: deviceId,
      state,
      service_token: VK_SERVICE_TOKEN,
    });
    const response = await fetch('https://id.vk.ru/oauth2/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.error || !payload?.access_token) {
      console.error(`[vk-oauth] ${payload?.error_description || payload?.error || 'no access token'}`);
      sendJson(res, 502, {
        error: 'vk_oauth_failed',
        message: payload?.error_description || payload?.error || 'VK ID не выдал access token',
      });
      return;
    }
    sendJson(res, 200, {
      access_token: payload.access_token,
      refresh_token: payload.refresh_token || null,
      expires_in: payload.expires_in,
      user_id: payload.user_id,
    });
  } catch (error) {
    console.error(`[vk-oauth] ${error?.message || error}`);
    sendJson(res, 502, { error: 'vk_unreachable' });
  }
}

async function resolveSupabaseUser(userToken) {
  const response = await fetch(`${UPSTREAM}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${userToken}` },
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user?.id ? user : null;
}

/** Создаёт VK Звонок через calls.start. Токен VK остаётся только на сервере. */
async function handleVkCall(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }
  if (!VK_CONFIGURED) {
    sendJson(res, 503, {
      error: 'vk_not_configured',
      message: 'Задайте VK_ACCESS_TOKEN на сервере, чтобы создавать VK Звонки.',
    });
    return;
  }

  const userToken = apiToken(req);
  if (!userToken) {
    sendJson(res, 401, { error: 'missing_token' });
    return;
  }

  try {
    const user = await resolveSupabaseUser(userToken);
    if (!user) {
      sendJson(res, 401, { error: 'invalid_session' });
      return;
    }

    const params = new URLSearchParams({
      access_token: VK_ACCESS_TOKEN,
      v: '5.199',
    });
    if (VK_GROUP_ID) params.set('group_id', VK_GROUP_ID);

    const response = await fetch('https://api.vk.com/method/calls.start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.error || !payload?.response?.join_link) {
      const message = payload?.error?.error_msg || 'VK не вернул ссылку на звонок';
      console.error(`[vk-call] ${message}`);
      sendJson(res, 502, { error: 'vk_call_failed', message });
      return;
    }

    sendJson(res, 200, {
      join_url: payload.response.join_link,
      call_id: payload.response.call_id,
    });
  } catch (error) {
    console.error(`[vk-call] ${error?.message || error}`);
    sendJson(res, 502, { error: 'vk_unreachable' });
  }
}

async function handleAdminPasswordReset(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }
  if (!SERVICE_ROLE_KEY) {
    sendJson(res, 503, {
      error: 'service_key_missing',
      message: 'Задайте SUPABASE_SERVICE_ROLE_KEY на сервере Layero.',
    });
    return;
  }

  const authorization = String(req.headers.authorization || '');
  const userToken = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!userToken) {
    sendJson(res, 401, { error: 'unauthorized' });
    return;
  }

  try {
    const userResponse = await fetchSupabase('/auth/v1/user', {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${userToken}` },
    });
    const caller = await userResponse.json().catch(() => null);
    if (!userResponse.ok || !caller?.id) {
      sendJson(res, 401, { error: 'invalid_session' });
      return;
    }

    const profileResponse = await fetchSupabase(
      `/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=role`,
      {
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${userToken}`,
          Accept: 'application/json',
        },
      },
    );
    const profiles = await profileResponse.json().catch(() => []);
    if (!profileResponse.ok || profiles?.[0]?.role !== 'admin') {
      sendJson(res, 403, { error: 'admin_required', message: 'Сброс пароля доступен только администратору.' });
      return;
    }

    const body = await readJsonBody(req);
    const targetId = String(body?.user_id || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(targetId)) {
      sendJson(res, 400, { error: 'invalid_user' });
      return;
    }

    const targetResponse = await fetchSupabase(`/auth/v1/admin/users/${encodeURIComponent(targetId)}`, {
      headers: {
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        Accept: 'application/json',
      },
    });
    const target = await targetResponse.json().catch(() => null);
    if (!targetResponse.ok || !target?.email) {
      sendJson(res, 404, { error: 'user_not_found', message: 'Пользователь не найден.' });
      return;
    }

    const linkResponse = await fetchSupabase('/auth/v1/admin/generate_link', {
      method: 'POST',
      headers: {
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'recovery',
        email: target.email,
        redirect_to: `${PUBLIC_APP_URL}/reset-password`,
      }),
    });
    const linkPayload = await linkResponse.json().catch(() => null);
    if (!linkResponse.ok || !linkPayload?.action_link) {
      sendJson(res, 502, {
        error: 'generate_link_failed',
        message: linkPayload?.msg || linkPayload?.message || 'Не удалось создать ссылку сброса.',
      });
      return;
    }

    sendJson(res, 200, {
      link: linkPayload.action_link,
      email: target.email,
      expires_at: linkPayload.expires_at || null,
    });
  } catch (error) {
    console.error(`[admin-password-reset] ${error?.message || error}`);
    sendJson(res, 502, { error: 'reset_failed' });
  }
}

async function handleLiveKitToken(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }
  if (!LIVEKIT_CONFIGURED) {
    sendJson(res, 503, {
      error: 'livekit_not_configured',
      message: 'Задайте LIVEKIT_URL, LIVEKIT_API_KEY и LIVEKIT_API_SECRET на сервере.',
    });
    return;
  }

  const body = await readJsonBody(req, 8 * 1024);
  const roomToken = String(body?.room_token || '').trim();
  if (!/^[A-Za-z0-9-]{8,128}$/.test(roomToken)) {
    sendJson(res, 400, { error: 'invalid_room_token' });
    return;
  }

  const userToken = apiToken(req);
  if (!userToken) {
    sendJson(res, 401, { error: 'missing_token' });
    return;
  }

  try {
    const access = await resolveMeetingAccess(userToken, roomToken);
    if (access.status !== 200) {
      sendJson(res, access.status, { error: access.error });
      return;
    }

    const room = `kanban-${access.meeting.room_token}`;
    const token = signLiveKitToken({
      identity: access.user.id,
      name: access.name,
      room,
    });
    sendJson(res, 200, {
      url: LIVEKIT_URL,
      room,
      token,
      identity: access.user.id,
      can_moderate: Boolean(
        access.meeting.organizer_id === access.user.id || access.meeting.host_id === access.user.id,
      ),
    });
  } catch (error) {
    console.error(`[livekit-token] ${error?.message || error}`);
    sendJson(res, 502, { error: 'livekit_token_failed' });
  }
}

function apiErrorStatus(error) {
  const message = String(error?.message || '');
  if (/invalid_token/i.test(message)) return 401;
  if (/forbidden/i.test(message)) return 403;
  if (/not_found/i.test(message)) return 404;
  if (/external_id_required|invalid_source|token_name_required|invalid input/i.test(message)) return 400;
  return error?.status && error.status < 500 ? error.status : 500;
}

const SPELLCHECK_CACHE = new Map();
const SPELLCHECK_CACHE_MS = 10 * 60 * 1000;

const CALENDAR_CACHE = new Map();

async function handleRfCalendar(req, res, url) {
  const year = Number(url.searchParams.get('year')) || new Date().getFullYear();
  if (year < 2020 || year > 2035) {
    sendJson(res, 400, { error: 'invalid_year' });
    return;
  }
  const cached = CALENDAR_CACHE.get(year);
  if (cached && Date.now() - cached.at < 24 * 60 * 60 * 1000) {
    sendJson(res, 200, cached.data);
    return;
  }
  try {
    const response = await fetch(`https://isdayoff.ru/api/getdata?year=${year}&pre=1`, {
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      sendJson(res, 502, { error: 'calendar_upstream' });
      return;
    }
    const raw = (await response.text()).trim();
    const holidays = [];
    const shortDays = {};
    const start = new Date(Date.UTC(year, 0, 1));
    for (let index = 0; index < raw.length; index += 1) {
      const date = new Date(start.getTime() + index * 86400000);
      const iso = date.toISOString().slice(0, 10);
      if (raw[index] === '1') holidays.push(iso);
      if (raw[index] === '2') shortDays[iso] = 7;
    }
    const data = { year, holidays, shortDays, source: 'isdayoff.ru', workdays: [1, 2, 3, 4, 5] };
    CALENDAR_CACHE.set(year, { at: Date.now(), data });
    sendJson(res, 200, data);
  } catch (error) {
    console.error(`[calendar] ${error?.message || error}`);
    sendJson(res, 502, { error: 'calendar_unavailable' });
  }
}

async function handleSpellcheck(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    });
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  const body = await readJsonBody(req, 64 * 1024);
  const text = String(body?.text || '').trim().slice(0, 12000);
  if (!text) {
    sendJson(res, 200, { matches: [] });
    return;
  }

  const cached = SPELLCHECK_CACHE.get(text);
  if (cached && Date.now() - cached.at < SPELLCHECK_CACHE_MS) {
    sendJson(res, 200, { matches: cached.matches, cached: true });
    return;
  }

  try {
    const params = new URLSearchParams({
      text,
      language: body?.language === 'en-US' ? 'en-US' : 'ru-RU',
      enabledOnly: 'false',
    });
    const response = await fetch('https://api.languagetool.org/v2/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      sendJson(res, 502, { error: 'spellcheck_upstream', status: response.status, matches: [] });
      return;
    }
    const result = await response.json();
    const matches = (result.matches || []).slice(0, 80).map((match) => ({
      offset: match.offset,
      length: match.length,
      message: match.message || match.shortMessage || 'Возможная ошибка',
      shortMessage: match.shortMessage || '',
      replacements: [...new Set((match.replacements || []).map((item) => String(item.value || '').trim()).filter(Boolean))].slice(0, 30),
      ruleId: match.rule?.id || '',
      issueType: match.rule?.issueType || '',
    }));
    SPELLCHECK_CACHE.set(text, { at: Date.now(), matches });
    if (SPELLCHECK_CACHE.size > 200) {
      const oldest = [...SPELLCHECK_CACHE.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (oldest) SPELLCHECK_CACHE.delete(oldest[0]);
    }
    sendJson(res, 200, { matches });
  } catch (error) {
    console.error(`[spellcheck] ${error?.message || error}`);
    sendJson(res, 502, { error: 'spellcheck_unavailable', matches: [] });
  }
}

async function handleApi(req, res, url) {  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '86400',
    });
    res.end();
    return;
  }

  if (url.pathname === '/api/v1/health') {
    sendJson(res, 200, { ok: true, api: 'v1', time: new Date().toISOString() });
    return;
  }

  const token = apiToken(req);
  if (!token) {
    sendJson(res, 401, { error: 'missing_token', message: 'Передайте Authorization: Bearer <token>.' });
    return;
  }

  try {
    if (req.method === 'GET' && url.pathname === '/api/v1/columns') {
      const data = await callRpc('api_v1_columns', { p_token: token });
      sendJson(res, 200, { data });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/tasks') {
      const since = url.searchParams.get('since');
      const limit = Number(url.searchParams.get('limit')) || 200;
      if (since && Number.isNaN(Date.parse(since))) {
        sendJson(res, 400, { error: 'invalid_since', message: 'since должен быть ISO-8601.' });
        return;
      }
      const data = await callRpc('api_v1_tasks', {
        p_token: token,
        p_since: since || null,
        p_limit: limit,
      });
      sendJson(res, 200, { data });
      return;
    }

    const taskMatch = url.pathname.match(/^\/api\/v1\/tasks\/([0-9a-fA-F-]{36})$/);
    if (req.method === 'GET' && taskMatch) {
      const data = await callRpc('api_v1_task', { p_token: token, p_id: taskMatch[1] });
      sendJson(res, 200, { data });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/tasks') {
      const body = await readJsonBody(req, 512 * 1024);
      if (!body) {
        sendJson(res, 400, { error: 'invalid_json' });
        return;
      }
      const externalId = body.external_id;
      const source = body.source || body.external_source || 'igor';
      const payload = { ...body };
      delete payload.external_id;
      delete payload.source;
      delete payload.external_source;
      if (!externalId) {
        sendJson(res, 400, { error: 'external_id_required' });
        return;
      }
      const data = await callRpc('api_v1_upsert_task', {
        p_token: token,
        p_source: source,
        p_external_id: String(externalId),
        p_payload: payload,
      });
      sendJson(res, 200, { data: data?.task, created: data?.created, skipped: data?.skipped });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/v1/tasks/archive') {
      const body = await readJsonBody(req, 16 * 1024);
      if (!body?.external_id) {
        sendJson(res, 400, { error: 'external_id_required' });
        return;
      }
      const data = await callRpc('api_v1_archive_task', {
        p_token: token,
        p_source: body.source || 'igor',
        p_external_id: String(body.external_id),
      });
      sendJson(res, 200, { data });
      return;
    }

    sendJson(res, 404, { error: 'not_found', message: 'Неизвестный метод API.' });
  } catch (error) {
    console.error(`[api] ${req.method} ${url.pathname}: ${error?.message || error}`);
    sendJson(res, apiErrorStatus(error), {
      error: 'api_error',
      message: error?.message || 'Ошибка API',
    });
  }
}

function resolveStatic(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const safe = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const filePath = join(ROOT, safe);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + sep)) return null;
  return filePath;
}

function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];
  let filePath = resolveStatic(urlPath);

  if (!filePath) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let stat = null;
  try {
    stat = statSync(filePath);
  } catch {
    // файла нет — ниже отдадим index.html (SPA-fallback)
  }

  if (!stat || stat.isDirectory()) {
    // У отсутствующих ассетов не должно быть SPA-fallback: иначе браузер
    // получит HTML вместо JS и сломается с непонятной ошибкой.
    if (urlPath.startsWith('/assets/')) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    filePath = join(ROOT, 'index.html');
    try {
      stat = statSync(filePath);
    } catch {
      res.writeHead(500);
      res.end('dist/index.html not found — build did not run');
      return;
    }
  }

  const ext = extname(filePath).toLowerCase();
  const immutable = filePath.includes(`${sep}assets${sep}`) || /-[A-Za-z0-9_]{8}\./.test(filePath);
  const cacheControl = immutable ? 'public, max-age=31536000, immutable' : 'no-cache';

  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

function icsStamp(value) {
  return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function icsEscape(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function icsFold(line) {
  return (String(line).match(/.{1,70}/g) || ['']).join('\r\n ');
}

async function serveCalendarFeed(req, res, token) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' });
    res.end();
    return;
  }

  let events;
  try {
    events = (await callRpc('calendar_feed', { p_token: token })) || [];
  } catch (error) {
    console.error(`[calendar] ${token.slice(0, 8)}…: ${error?.message || error}`);
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Calendar feed is temporarily unavailable');
    return;
  }

  const origin = `https://${req.headers.host || 'kanban.layero.app'}`;
  const stamp = icsStamp(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Moy Kanban//Meeting Feed//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Мой Канбан — встречи',
    'REFRESH-INTERVAL;VALUE=DURATION:PT15M',
    'X-PUBLISHED-TTL:PT15M',
  ];

  events.forEach((event) => {
    const joinUrl = `${origin}/meet/${event.room_token}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@kanban.layero.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsStamp(event.start_at)}`,
      `DTEND:${icsStamp(event.end_at)}`,
      `SUMMARY:${icsEscape(event.title)}`,
      `DESCRIPTION:${icsEscape([event.description, `Подключиться: ${joinUrl}`].filter(Boolean).join('\n'))}`,
      `LOCATION:${icsEscape(joinUrl)}`,
      `URL:${joinUrl}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'SEQUENCE:0',
      'END:VEVENT',
    );
  });

  lines.push('END:VCALENDAR');
  const body = `${lines.map(icsFold).join('\r\n')}\r\n`;
  res.writeHead(200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'inline; filename="kanban-meetings.ics"',
    'Cache-Control': 'public, max-age=300',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/calendar/rf') {
    handleRfCalendar(req, res, new URL(req.url || '/', 'http://localhost'));
    return;
  }

  if (urlPath === '/api/spellcheck') {
    handleSpellcheck(req, res);
    return;
  }

  if (urlPath === '/api/v1' || urlPath.startsWith('/api/v1/')) {
    handleApi(req, res, new URL(req.url || '/', 'http://localhost'));
    return;
  }

  if (urlPath === '/health') {
    sendJson(res, 200, {
      ok: true,
      upstream: UPSTREAM_HOST,
      root: ROOT,
      uptime: Math.round(process.uptime()),
      vks: {
        livekit: LIVEKIT_CONFIGURED,
        vk: VK_CONFIGURED,
        jitsi: JITSI_DOMAIN,
      },
    });
    return;
  }

  if (urlPath === '/api/vks/status') {
    handleVksStatus(req, res);
    return;
  }

  if (urlPath === '/api/admin/password-reset') {
    handleAdminPasswordReset(req, res);
    return;
  }

  if (urlPath === '/api/meetings/livekit-token') {
    handleLiveKitToken(req, res);
    return;
  }

  if (urlPath === '/api/meetings/vk-call') {
    handleVkCall(req, res);
    return;
  }

  if (urlPath === '/api/vk/token') {
    handleVkOAuthToken(req, res);
    return;
  }

  const calendarFeedMatch = urlPath.match(/^\/calendar\/([a-f0-9]{48})\.ics$/);
  if (calendarFeedMatch) {
    serveCalendarFeed(req, res, calendarFeedMatch[1]);
    return;
  }

  if (urlPath === '/yandex-userinfo') {
    proxyYandexUserinfo(req, res);
    return;
  }

  if (urlPath === '/yandex-last') {
    sendJson(res, 200, lastYandex);
    return;
  }

  if (urlPath === '/yandex-token') {
    proxyYandexToken(req, res);
    return;
  }

  if (urlPath === '/yandex-token-last') {
    sendJson(res, 200, lastYandexToken);
    return;
  }

  if (urlPath === '/client-oauth-error' && req.method === 'POST') {
    readJsonBody(req).then((payload) => {
      if (payload) {
        lastClientOauth = {
          at: new Date().toISOString(),
          code: String(payload.code || '').slice(0, 200),
          description: String(payload.description || '').slice(0, 1000),
          href: String(payload.href || '').slice(0, 1000),
        };
      }
      sendJson(res, 200, { ok: true });
    });
    return;
  }

  if (urlPath === '/client-oauth-last') {
    sendJson(res, 200, lastClientOauth);
    return;
  }

  if (PROXY_PATH.test(urlPath)) {
    req.headers.host = UPSTREAM_HOST;
    proxy.web(req, res, { target: UPSTREAM });
    return;
  }

  serveStatic(req, res);
});

server.on('upgrade', (req, socket, head) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (!PROXY_PATH.test(urlPath)) {
    socket.destroy();
    return;
  }
  req.headers.host = UPSTREAM_HOST;
  proxy.ws(req, socket, head, { target: UPSTREAM });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`kanban runtime on :${PORT}, upstream ${UPSTREAM_HOST}, dist ${ROOT}`);
});

function shutdown(signal) {
  console.log(`[shutdown] ${signal}`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
