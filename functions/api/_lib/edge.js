/**
 * Shared by the attendance Cloudflare Functions:
 * calling Apps Script, remembering the building list, limits, cookies and replies.
 */

export const DEVICE_COOKIE = 'bp_device_token';
const COOKIE_MAX_AGE = 400 * 24 * 3600; // Browsers allow at most 400 days. Renewed on every use.
const SCRIPT_TIMEOUT_MS = 20000;        // Kept below the page's own 25s limit.
const SITES_TTL = 60;
const SITES_FALLBACK_TTL = 6 * 3600;
const CACHE_BASE = 'https://bp-attendance.internal/';

export const MESSAGES = {
  WIFI_BLOCKED: ['Kailangang nakakonekta sa WiFi ng Barangay.', 'You must be connected to the Barangay WiFi.'],
  SERVER: ['May problema sa server ng attendance. Subukan muli.', 'There was a server problem. Please try again.'],
  BAD_REQUEST: ['Hindi wasto ang kahilingan.', 'Invalid request.'],
  TOO_MANY: ['Masyadong maraming subok. Maghintay ng ilang minuto.', 'Too many tries. Please wait a few minutes.']
};

export function fail(code, status, message, extra = {}) {
  return reply({ ok: false, code, messageFil: message[0], messageEn: message[1], ...extra }, status);
}

export function reply(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  });
}

/** Runs a handler and turns any unexpected crash into a normal JSON answer. */
export async function safely(name, handler) {
  try {
    return await handler();
  } catch (err) {
    console.error(name, err?.stack || err);
    return fail('SERVER_PROBLEM', 502, MESSAGES.SERVER);
  }
}

/**
 * Checks and reads a request. The visitor's address comes only from Cloudflare's own
 * header, never from X-Forwarded-For, which anyone can fake.
 */
export async function readRequest({ request, env }) {
  if (!env.APPS_SCRIPT_URL || !env.SHARED_SECRET) {
    console.error('APPS_SCRIPT_URL or SHARED_SECRET is not set in Cloudflare Pages.');
    return { error: fail('SERVER_PROBLEM', 500, MESSAGES.SERVER) };
  }
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) {
    return { error: fail('BAD_REQUEST', 403, MESSAGES.BAD_REQUEST) };
  }
  let body;
  try {
    const text = await request.text();
    body = text.length <= 4000 ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') return { error: fail('BAD_REQUEST', 400, MESSAGES.BAD_REQUEST) };

  const token = getCookie(request.headers.get('Cookie') || '', DEVICE_COOKIE);
  return {
    body,
    clientIp: (request.headers.get('CF-Connecting-IP') || '').trim(),
    asn: request.cf?.asn ? String(request.cf.asn) : '',
    ispOrg: String(request.cf?.asOrganization || '').slice(0, 80),
    deviceToken: /^[0-9a-f]{64}$/.test(token) ? token : ''
  };
}

export async function callScript(env, payload) {
  const res = await fetch(env.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    redirect: 'follow',
    signal: AbortSignal.timeout(SCRIPT_TIMEOUT_MS),
    body: JSON.stringify({ ...payload, sharedSecret: env.SHARED_SECRET })
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Apps Script did not return JSON (HTTP ${res.status})`);
  }
  if (data?.code === 'UNAUTHORIZED') throw new Error('SHARED_SECRET in Cloudflare does not match Apps Script.');
  return data;
}

/**
 * The saved WiFi of each building. A failed or empty answer is never remembered, and the
 * last good list is used if Google is down, so a short outage does not block everyone.
 */
export async function getSites(env, { fresh = false } = {}) {
  if (!fresh) {
    const cached = parse(await cacheGet('sites'));
    if (cached) return cached;
  }
  try {
    const data = await callScript(env, { action: 'getActiveSites' });
    if (data?.ok && data.sites?.length) {
      const bundle = { ipv6PrefixLength: Number(data.ipv6PrefixLength) || 64, sites: data.sites };
      await cachePut('sites', JSON.stringify(bundle), SITES_TTL);
      await cachePut('sites-last-good', JSON.stringify(bundle), SITES_FALLBACK_TTL);
      return bundle;
    }
  } catch (err) {
    console.error('getActiveSites failed:', err?.message || err);
  }
  const fallback = parse(await cacheGet('sites-last-good'));
  if (!fallback) throw new Error('No building list is available.');
  return fallback;
}

/** Counts uses of a key. Returns false once the limit is reached. Per data center. */
export async function underLimit(key, max, windowSec) {
  const count = Number(await cacheGet(`limit/${key}`)) || 0;
  if (count >= max) return false;
  await cachePut(`limit/${key}`, String(count + 1), windowSec);
  return true;
}

function parse(text) {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

async function cacheGet(key) {
  const hit = await caches.default.match(new Request(CACHE_BASE + encodeURIComponent(key)));
  return hit ? hit.text() : null;
}

async function cachePut(key, value, ttl) {
  try {
    await caches.default.put(
      new Request(CACHE_BASE + encodeURIComponent(key)),
      new Response(value, { headers: { 'Cache-Control': `public, max-age=${ttl}` } })
    );
  } catch (err) {
    console.error('Cache write failed:', err?.message || err);
  }
}

function getCookie(header, name) {
  for (const part of header.split(';')) {
    const [key, value = ''] = part.trim().split('=');
    if (key === name) return value;
  }
  return '';
}

/** HttpOnly: page scripts cannot read or copy it, so it stays on the phone it was made for. */
export function deviceCookie(token) {
  return `${DEVICE_COOKIE}=${token}; Path=/api/attendance; Max-Age=${COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Strict`;
}

export function newDeviceToken() {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const STATUS = {
  INVALID_PIN: 401, INVALID_CODE: 401,
  DEVICE_UNREGISTERED: 403, OFFICIAL_INACTIVE: 403, WRONG_BUILDING: 403, NOT_IN_CHARGE: 403,
  MOBILE_NETWORK: 403, DIFFERENT_PROVIDER: 403, NETWORK_REFUSED: 409, PHONE_TAKEN: 409, DEVICE_LIMIT: 409,
  ALREADY_TIMED_IN: 409, NO_OPEN_SHIFT: 409, SHIFT_EXPIRED: 409,
  PIN_LOCKED: 429, TOO_MANY_TRIES: 429, SERVER_BUSY: 503, SERVER_ERROR: 502
};

export function statusFor(result) {
  return result?.ok ? 200 : STATUS[result?.code] || 400;
}

export const text = (value, max = 80) => String(value ?? '').slice(0, max);
