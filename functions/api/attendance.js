/**
 * POST /api/attendance - Time In, Time Out and phone registration.
 * Lets a request through only when it comes from a building's saved WiFi, then passes it
 * to Apps Script, which checks the phone and PIN and writes the server's own time.
 */
import {
  MESSAGES, callScript, deviceCookie, fail, getSites, newDeviceToken, readRequest, reply, safely, statusFor, text, underLimit
} from './_lib/edge.js';
import { matchSiteForIp } from './_lib/ip-utils.js';

const ACTIONS = new Set(['getOfficials', 'getStatus', 'timeIn', 'timeOut', 'registerDevice']);

export const onRequestPost = (context) => safely('/api/attendance', () => handle(context));

async function handle(context) {
  const { env } = context;
  const req = await readRequest(context);
  if (req.error) return req.error;
  const { body, clientIp, asn, ispOrg, deviceToken } = req;
  const action = String(body.action || '');
  if (!ACTIONS.has(action)) return fail('BAD_REQUEST', 400, MESSAGES.BAD_REQUEST);

  const find = (bundle) => matchSiteForIp(clientIp, bundle.sites, bundle.ipv6PrefixLength);
  let match = find(await getSites(env));

  // The building may have just received a new address: look once more, at most every 30s.
  // Only for phones that carry a registration, so bots cannot use up Google's daily quota.
  if (match.status === 'none' && deviceToken && (await underLimit('fresh-sites', 1, 30))) {
    match = find(await getSites(env, { fresh: true }));
  }

  if (match.status === 'none' || match.status === 'invalid') {
    if (match.identity && deviceToken && (await underLimit(`blocked/${match.identity.networkKey}`, 5, 600))) {
      context.waitUntil(
        callScript(env, {
          action: 'logBlockedAttempt', attemptedAction: action, deviceToken, asn, ispOrg,
          networkKey: match.identity.networkKey, ipFamily: match.identity.ipFamily
        }).catch((err) => console.error('logBlockedAttempt failed:', err?.message || err))
      );
    }
    return fail('WIFI_BLOCKED', 403, MESSAGES.WIFI_BLOCKED);
  }

  // Only known fields are passed on. Everything about the network is set here, not by the page.
  const payload = {
    action,
    deviceToken,
    officialId: text(body.officialId, 20),
    pin: text(body.pin, 6),
    requestId: text(body.requestId, 64),
    matchedSiteId: match.siteId,
    matchedSiteName: match.siteName,
    networkKey: match.identity.networkKey
  };
  let cookieToken = deviceToken;
  if (action === 'registerDevice') {
    cookieToken = newDeviceToken();
    Object.assign(payload, {
      pairCode: text(body.pairCode, 12),
      deviceLabel: text(body.deviceLabel, 40),
      newDeviceToken: cookieToken
    });
  }

  const result = await callScript(env, payload);
  const keepCookie = result?.ok && cookieToken && result.deviceRegistered !== false;
  return reply(result, statusFor(result), keepCookie ? { 'Set-Cookie': deviceCookie(cookieToken) } : {});
}
