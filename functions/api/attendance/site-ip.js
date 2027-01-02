/**
 * POST /api/attendance/site-ip - the Building In-Charge page.
 * Works from any network, because it exists for when a building's saved WiFi is out of date.
 * It is safe to leave open: saving needs the in-charge's own registered phone and PIN.
 */
import { MESSAGES, callScript, fail, getSites, readRequest, reply, safely, statusFor, text, underLimit } from '../_lib/edge.js';
import { classifyIp, getNetworkIdentity } from '../_lib/ip-utils.js';

const ACTIONS = new Set(['detect', 'siteIpLogin', 'siteIpUpdate']);

export const onRequestPost = (context) => safely('/api/attendance/site-ip', () => handle(context));

async function handle(context) {
  const { env } = context;
  const req = await readRequest(context);
  if (req.error) return req.error;
  const { body, clientIp, asn, ispOrg, deviceToken } = req;
  const action = String(body.action || '');
  const network = getNetworkIdentity(clientIp);
  if (!ACTIONS.has(action) || !network) return fail('BAD_REQUEST', 400, MESSAGES.BAD_REQUEST);

  // Shows visitors their own address only. Never reaches Google.
  if (action === 'detect') {
    return reply({ ok: true, networkKey: network.networkKey, ipFamily: network.ipFamily, isp: ispOrg, hasPhone: Boolean(deviceToken) });
  }

  if (!deviceToken) {
    return fail('DEVICE_UNREGISTERED', 403, ['Hindi nakarehistro ang teleponong ito.', 'This phone is not registered.']);
  }
  if (!(await underLimit(`site-ip/${network.networkKey}`, 15, 600))) return fail('TOO_MANY_TRIES', 429, MESSAGES.TOO_MANY);

  const payload = { action, deviceToken, pin: text(body.pin, 6), networkKey: network.networkKey, asn, ispOrg };
  if (action === 'siteIpUpdate') {
    // The page also looks up its other address type. Accepted only if it really is the other type.
    const other = classifyIp(body.otherIp) ? getNetworkIdentity(body.otherIp) : null;
    payload.siteId = text(body.siteId, 20);
    payload.requestId = text(body.requestId, 64);
    payload.otherNetworkKey = other && other.ipFamily !== network.ipFamily ? other.networkKey : '';
  }
  const result = await callScript(env, payload);
  if (result?.ok && action === 'siteIpUpdate') await getSites(env, { fresh: true });
  return reply(result, statusFor(result));
}
