/** Run with: npm test. Tests the real Cloudflare Functions and Attendance.gs together. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGoogle } from './mock-google.mjs';
import { onRequestPost as attendance } from '../functions/api/attendance.js';
import { onRequestPost as siteIp } from '../functions/api/attendance/site-ip.js';
import { getNetworkIdentity } from '../functions/api/_lib/ip-utils.js';

const WIFI = { DB: '120.29.74.18', CS: '49.145.88.210', TD: '161.49.7.11' };
const DB_V6 = '2001:4450:812a:4f00';
const PLDT = { asn: 9299, asOrganization: 'PLDT' };
const GLOBE_MOBILE = { asn: 132199, asOrganization: 'Globe Telecom Inc.' };

/** A fresh Sheet, a fresh Cloudflare, three officials and three buildings. */
function world() {
  const g = createGoogle({ file: new URL('../google-apps-script/attendance/Attendance.gs', import.meta.url) });
  g.gs.setupAttendance();
  const store = new Map();
  globalThis.caches = { default: {
    match: async (r) => { const h = store.get(r.url); return h && h.until > g.now().getTime() ? new Response(h.v) : undefined; },
    put: async (r, res) => { store.set(r.url, { v: await res.text(), until: g.now().getTime() + Number(/max-age=(\d+)/.exec(res.headers.get('Cache-Control'))[1]) * 1000 }); }
  } };
  const w = { ...g, scriptCalls: [], google: 'up', background: [] };
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://script.test/exec');
    if (w.google === 'down') return new Response('<html>Google error</html>', { status: 500 });
    w.scriptCalls.push(JSON.parse(init.body).action);
    return new Response(g.gs.doPost({ postData: { contents: init.body } }));
  };
  const env = { APPS_SCRIPT_URL: 'https://script.test/exec', SHARED_SECRET: g.props.SHARED_SECRET };

  w.phone = () => {
    let cookie = '';
    const send = (handler, path) => async (body, { ip = WIFI.DB, cf = PLDT, headers = {} } = {}) => {
      const request = new Request('https://site.test' + path, {
        method: 'POST', body: JSON.stringify(body),
        headers: { ...(ip ? { 'CF-Connecting-IP': ip } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }
      });
      Object.defineProperty(request, 'cf', { value: cf });
      const res = await handler({ request, env, waitUntil: (p) => w.background.push(p) });
      const set = res.headers.get('Set-Cookie');
      if (set) { assert.match(set, /HttpOnly; Secure; SameSite=Strict/); cookie = set.split(';')[0]; }
      await Promise.all(w.background);
      return { status: res.status, ...(await res.json()) };
    };
    return { call: send(attendance, '/api/attendance'), siteIp: send(siteIp, '/api/attendance/site-ip'), get cookie() { return cookie; }, set cookie(v) { cookie = v; } };
  };
  w.ok = (name, args) => { const r = w.admin(name, args); assert.ok(r.ok, r.message); return r.data; };
  w.site = (id) => w.ok('load').sites.find((s) => s.siteId === id);
  w.juan = w.ok('saveOfficial', { fullName: 'Dela Cruz, Juan M.', position: 'Barangay Tanod', homeSiteId: 'ROVING', pin: '2847' }).officialId;
  w.maria = w.ok('saveOfficial', { fullName: 'Reyes, Maria L.', position: 'Secretary', homeSiteId: 'SITE-CS', pin: '593162' }).officialId;
  w.pedro = w.ok('saveOfficial', { fullName: 'Santos, Pedro R.', position: 'Kagawad', homeSiteId: 'SITE-DB', pin: '7419' }).officialId;
  w.ok('saveSite', { siteId: 'SITE-DB', ipv4: WIFI.DB, ipv6Prefix: DB_V6 + '::/64', inCharge: [w.pedro] });
  w.ok('saveSite', { siteId: 'SITE-CS', ipv4: WIFI.CS });
  w.ok('saveSite', { siteId: 'SITE-TD', ipv4: WIFI.TD });
  w.register = async (officialId, pin) => {
    const phone = w.phone();
    const { code } = w.ok('pairCode', { officialId });
    const r = await phone.call({ action: 'registerDevice', pairCode: code, pin, deviceLabel: 'Test phone' });
    assert.ok(r.ok, JSON.stringify(r));
    return phone;
  };
  w.rows = () => w.ok('findShifts', { from: '2000-01-01', to: '2100-01-01' });
  w.audit = () => w.sheets.AuditLog.cells.slice(1);
  return w;
}
const local = (d) => new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 16);

test('setup is safe to run twice and makes its own secrets', () => {
  const w = world();
  const secret = w.props.SHARED_SECRET;
  assert.equal(secret.length, 64);
  w.gs.setupAttendance();
  assert.equal(w.props.SHARED_SECRET, secret);
  assert.equal(w.triggers.length, 4);
  assert.equal(w.ok('load').officials.length, 3);
  assert.equal(w.ok('load').testMode, false, 'official mode by default');
});

test('only a building WiFi gets in, and strangers never reach Google', async () => {
  const w = world();
  const p = w.phone();
  assert.ok((await p.call({ action: 'getOfficials' })).ok);
  assert.equal((await p.call({ action: 'getOfficials' }, { ip: DB_V6 + ':abcd::9' })).siteName, 'Daang Bukid');
  assert.equal((await p.call({ action: 'getOfficials' }, { ip: WIFI.TD })).siteName, 'Tabing Dagat');
  const before = w.scriptCalls.length;
  assert.equal((await p.call({ action: 'getOfficials' }, { ip: '112.198.44.91' })).code, 'WIFI_BLOCKED');
  assert.equal((await p.call({ action: 'getOfficials' }, { ip: '2001:4450:812a:4f01::9' })).code, 'WIFI_BLOCKED');
  assert.equal((await p.call({ action: 'getOfficials' }, { ip: '', headers: { 'X-Forwarded-For': WIFI.DB } })).code, 'WIFI_BLOCKED');
  assert.equal((await p.call({ action: 'getOfficials' }, { headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal(w.scriptCalls.length, before);
  assert.equal(w.post({ action: 'getOfficials' }).code, 'UNAUTHORIZED');
  assert.equal((await p.call({ action: 'getActiveSites' })).status, 400, 'internal actions are not reachable');
});

test('an unregistered phone gets no names and cannot Time In', async () => {
  const w = world();
  const p = w.phone();
  const r = await p.call({ action: 'getOfficials' });
  assert.equal(r.deviceRegistered, false);
  assert.deepEqual(r.officials, []);
  assert.equal((await p.call({ action: 'timeIn', officialId: w.juan, pin: '2847' })).code, 'DEVICE_UNREGISTERED');
  for (let i = 0; i < 6; i++) await p.call({ action: 'getStatus', officialId: w.juan, pin: '0001' });
  assert.equal(w.ok('load').officials.find((o) => o.officialId === w.juan).locked, false, 'a stranger cannot lock an account');
});

test('phone registration: one use, expiry, PIN, two-phone limit, removal', async () => {
  const w = world();
  const p = w.phone();
  const { code } = w.ok('pairCode', { officialId: w.juan });
  assert.match(code, /^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  assert.equal((await p.call({ action: 'registerDevice', pairCode: code, pin: '9999' })).code, 'INVALID_PIN');
  assert.equal(p.cookie, '');
  const r = await p.call({ action: 'registerDevice', pairCode: code.toLowerCase(), pin: '2847', deviceLabel: '=HACK()' });
  assert.ok(r.ok);
  assert.ok(!JSON.stringify(r).includes(p.cookie.split('=')[1]), 'the token is never shown to the page');
  assert.deepEqual((await p.call({ action: 'getOfficials' })).officials.map((o) => o.officialId), [w.juan]);
  assert.equal((await w.phone().call({ action: 'registerDevice', pairCode: code, pin: '2847' })).code, 'INVALID_CODE', 'used code');

  const old = w.ok('pairCode', { officialId: w.juan }).code;
  w.travel(0.2);
  assert.equal((await w.phone().call({ action: 'registerDevice', pairCode: old, pin: '2847' })).code, 'INVALID_CODE', 'expired code');
  await w.register(w.juan, '2847');
  assert.match(w.admin('pairCode', { officialId: w.juan }).message, /already has 2 phones/);

  const mariaCode = w.ok('pairCode', { officialId: w.maria }).code;
  assert.equal((await p.call({ action: 'registerDevice', pairCode: mariaCode, pin: '593162' })).code, 'PHONE_TAKEN');

  w.ok('removePhone', { officialId: w.juan, slot: 1 });
  assert.equal((await p.call({ action: 'getOfficials' })).deviceRegistered, false);
  assert.ok(!JSON.stringify(w.audit()).includes('2847'), 'PINs are never logged');
});

test('guessing registration codes is limited', async () => {
  const w = world();
  const p = w.phone();
  let r;
  for (let i = 0; i < 11; i++) r = await p.call({ action: 'registerDevice', pairCode: 'AAAAA' + (i % 8 + 2), pin: '2847' });
  assert.equal(r.code, 'TOO_MANY_TRIES');
});

test('Time In, retry, double Time In, Time Out at another building', async () => {
  const w = world();
  const p = await w.register(w.maria, '593162');
  const me = { officialId: w.maria, pin: '593162' };
  assert.equal((await p.call({ action: 'getStatus', ...me })).hasOpenShift, false);
  assert.ok((await p.call({ action: 'timeIn', ...me, requestId: 'a' })).ok);
  assert.ok((await p.call({ action: 'timeIn', ...me, requestId: 'a' })).ok, 'a retry gets the same answer');
  assert.equal((await p.call({ action: 'timeIn', ...me, requestId: 'b' })).code, 'ALREADY_TIMED_IN');
  assert.equal((await p.call({ action: 'getStatus', ...me })).openShift.timeInSite, 'Daang Bukid');
  w.travel(8.5);
  const out = await p.call({ action: 'timeOut', ...me, requestId: 'c' }, { ip: WIFI.CS });
  assert.equal(out.hoursWorked, 8.5);
  assert.equal(w.rows().length, 1);
  assert.equal(w.rows()[0].flags, 'Different Site, Cross-Site Out');
  assert.equal((await p.call({ action: 'timeOut', ...me, requestId: 'd' })).code, 'NO_OPEN_SHIFT');
  assert.equal(w.isLocked(), false);
  assert.deepEqual(w.errors, []);
});

test('buddy punching: a co-worker\'s PIN does not work on my phone', async () => {
  const w = world();
  const p = await w.register(w.juan, '2847');
  assert.equal((await p.call({ action: 'timeIn', officialId: w.maria, pin: '593162' })).code, 'DEVICE_UNREGISTERED');
});

test('long and forgotten shifts', async () => {
  const w = world();
  const p = await w.register(w.juan, '2847');
  const me = { officialId: w.juan, pin: '2847' };
  await p.call({ action: 'timeIn', ...me });
  w.travel(14.5);
  await p.call({ action: 'timeOut', ...me });
  assert.equal(w.rows()[0].flags, 'Long Shift');

  await p.call({ action: 'timeIn', ...me });
  w.travel(17);
  const s = await p.call({ action: 'getStatus', ...me });
  assert.equal(s.staleShiftFlagged, true);
  assert.equal(s.hasOpenShift, false);
  assert.equal(w.rows()[0].status, 'Missing Time Out');
  assert.equal(w.rows()[0].timeOut, '', 'a Time Out is never invented');

  await p.call({ action: 'timeIn', ...me });
  w.travel(17);
  w.gs.flagMissingTimeOuts();
  assert.equal(w.rows()[0].status, 'Missing Time Out');
  assert.ok((await p.call({ action: 'timeIn', ...me })).ok);
});

test('PIN lock: 5 tries, then 10, 30 and 60 minutes, and reset by the admin', async () => {
  const w = world();
  const p = await w.register(w.juan, '2847');
  const wrong = () => p.call({ action: 'getStatus', officialId: w.juan, pin: '0001' });
  for (const minutes of [10, 30, 60]) {
    let r;
    for (let i = 0; i < 5; i++) r = await wrong();
    assert.equal(r.code, 'PIN_LOCKED');
    assert.equal(r.minutesLeft, minutes);
    assert.equal((await p.call({ action: 'getStatus', officialId: w.juan, pin: '2847' })).code, 'PIN_LOCKED');
    w.travel(minutes / 60 + 0.01);
  }
  for (let i = 0; i < 5; i++) await wrong();
  w.ok('setPin', { officialId: w.juan, pin: '8362' });
  assert.ok((await p.call({ action: 'getStatus', officialId: w.juan, pin: '8362' })).ok);
  assert.equal((await p.call({ action: 'getStatus', officialId: w.juan, pin: '2847' })).code, 'INVALID_PIN');
  for (const bad of ['0000', '1234', '4321', '1212', '1122', '112233', '123123', '2026', '123', 'abcd', '1234567']) {
    assert.equal(w.admin('setPin', { officialId: w.juan, pin: bad }).ok, false, bad);
  }
});

test('deactivated officials are blocked at once', async () => {
  const w = world();
  const p = await w.register(w.juan, '2847');
  w.ok('saveOfficial', { officialId: w.juan, fullName: 'Dela Cruz, Juan M.', position: 'Tanod', homeSiteId: 'ROVING', active: false });
  assert.equal((await p.call({ action: 'timeIn', officialId: w.juan, pin: '2847' })).code, 'OFFICIAL_INACTIVE');
});

test('backup phone: any official, one building only', async () => {
  const w = world();
  const p = w.phone();
  const { code } = w.ok('pairCode', { siteId: 'SITE-DB' });
  assert.equal((await p.call({ action: 'registerDevice', pairCode: code, pin: '' }, { ip: WIFI.CS })).code, 'WRONG_BUILDING');
  assert.equal((await p.call({ action: 'registerDevice', pairCode: code, pin: '' })).deviceMode, 'backup');
  const list = await p.call({ action: 'getOfficials' });
  assert.equal(list.officials.length, 3);
  assert.ok(!/hash|salt/i.test(JSON.stringify(list)));
  assert.ok((await p.call({ action: 'timeIn', officialId: w.juan, pin: '2847' })).ok);
  assert.equal(w.rows()[0].flags, 'Backup Device');
  assert.equal((await p.call({ action: 'getOfficials' }, { ip: WIFI.CS })).code, 'WRONG_BUILDING');
  assert.equal((await p.call({ action: 'timeOut', officialId: w.juan, pin: '2847' }, { ip: WIFI.CS })).code, 'DEVICE_UNREGISTERED');
});

test('Building In-Charge saves a new address, and it works right away', async () => {
  const w = world();
  const boss = await w.register(w.pedro, '7419');
  const juan = await w.register(w.juan, '2847');
  const ip = '120.29.99.99';
  assert.equal((await juan.call({ action: 'getOfficials' }, { ip })).code, 'WIFI_BLOCKED');
  assert.equal((await boss.siteIp({ action: 'detect' }, { ip })).networkKey, ip);
  const seen = await boss.siteIp({ action: 'siteIpLogin', pin: '7419' }, { ip });
  assert.deepEqual(seen.sites.map((s) => [s.siteName, s.matches]), [['Daang Bukid', false]], 'only their own building');
  const saved = await boss.siteIp({ action: 'siteIpUpdate', pin: '7419', siteId: 'SITE-DB', otherIp: '2001:4450:9999:1::55' }, { ip });
  assert.equal(saved.ipv4, ip);
  assert.equal(saved.ipv6Prefix, '2001:4450:9999:1::/64', 'both address types are saved');
  assert.ok((await juan.call({ action: 'getOfficials' }, { ip })).ok);
  assert.equal((await juan.call({ action: 'getOfficials' })).code, 'WIFI_BLOCKED', 'the old address stops working');
  assert.ok(w.audit().some((r) => r[4] === 'IP_UPDATE' && r[3] === 'Santos, Pedro R.'));
});

test('Building In-Charge page refuses the wrong person, building and network', async () => {
  const w = world();
  const boss = await w.register(w.pedro, '7419');
  const juan = await w.register(w.juan, '2847');
  const ip = '120.29.99.99';
  const update = (o, net) => boss.siteIp({ action: 'siteIpUpdate', pin: '7419', siteId: 'SITE-DB', ...o }, { ip, ...net });
  assert.equal((await w.phone().siteIp({ action: 'siteIpLogin', pin: '7419' }, { ip })).code, 'DEVICE_UNREGISTERED');
  assert.equal((await juan.siteIp({ action: 'siteIpLogin', pin: '2847' }, { ip })).code, 'NOT_IN_CHARGE');
  assert.equal((await update({ pin: '0001' })).code, 'INVALID_PIN');
  assert.equal((await update({ siteId: 'SITE-CS' })).code, 'NOT_IN_CHARGE');
  assert.equal((await update({}, { cf: GLOBE_MOBILE })).code, 'MOBILE_NETWORK');
  assert.equal((await update({}, { ip: WIFI.CS })).code, 'NETWORK_REFUSED', 'already another building');
  assert.ok((await update({})).ok);
  assert.equal((await update({}, { ip: '161.49.1.1', cf: { asn: 17639, asOrganization: 'Converge' } })).code, 'DIFFERENT_PROVIDER');
  assert.equal(w.site('SITE-DB').ipv4, ip);
});

test('two blocked phones on one network can be saved by the admin, one cannot', async () => {
  const w = world();
  const a = await w.register(w.juan, '2847');
  const b = await w.register(w.maria, '593162');
  const ip = '49.145.1.1';
  for (let i = 0; i < 8; i++) await a.call({ action: 'getOfficials' }, { ip });
  assert.equal(w.sheets.BlockedAttempts.getLastRow() - 1, 5, 'at most 5 records per network in 10 minutes');
  assert.equal(w.ok('load').blocked[0].canAssign, false);
  assert.equal(w.admin('assignNetwork', { networkKey: ip, siteId: 'SITE-CS' }).ok, false);
  w.travel(0.2);
  await b.call({ action: 'getOfficials' }, { ip });
  assert.equal(w.ok('load').blocked[0].canAssign, true);
  w.ok('assignNetwork', { networkKey: ip, siteId: 'SITE-CS' });
  assert.equal(w.ok('load').blocked.length, 0);
  w.travel(0.02);
  assert.equal((await b.call({ action: 'getOfficials' }, { ip })).siteName, 'Campo Santo');

  const fake = w.phone();
  fake.cookie = 'bp_device_token=' + 'a'.repeat(64);
  const rows = w.sheets.BlockedAttempts.getLastRow();
  await fake.call({ action: 'getOfficials' }, { ip: '1.2.3.4' });
  assert.equal(w.sheets.BlockedAttempts.getLastRow(), rows, 'unknown phones are not recorded');
  w.travel(61 * 24);
  w.gs.pruneOldBlockedAttempts();
  assert.equal(w.sheets.BlockedAttempts.getLastRow(), 1);
});

test('building addresses are checked before saving', () => {
  const w = world();
  for (const ipv4 of ['192.168.1.5', '10.0.0.1', '100.64.1.1', '300.1.1.1', 'abc']) {
    assert.equal(w.admin('saveSite', { siteId: 'SITE-DB', ipv4 }).ok, false, ipv4);
  }
  for (const ipv6Prefix of ['fe80::1', '2001:4450::1::2', '2001:4450:1:2:3:4:5:6:7', '2001::/8']) {
    assert.equal(w.admin('saveSite', { siteId: 'SITE-DB', ipv6Prefix }).ok, false, ipv6Prefix);
  }
  assert.match(w.admin('saveSite', { siteId: 'SITE-DB', ipv4: WIFI.CS }).message, /already saved for Campo Santo/);
  // Apps Script and Cloudflare must write the same address the same way.
  for (const ip of ['2001:4450:812a:4f00:1:2:3:4', '2001:4450::1', '2001:4450:0:5::9', '2405:8d40:4000:0:abcd::1', '2001:0db8:00a0:0000::']) {
    assert.equal(w.gs.normalizeIPv6Prefix_(ip, 64), getNetworkIdentity(ip).networkKey, ip);
  }
});

test('Google outage: clear message, and the saved buildings still work after', async () => {
  const w = world();
  const p = await w.register(w.juan, '2847');
  w.google = 'down';
  w.travel(1);
  const r = await p.call({ action: 'getOfficials' });
  assert.equal(r.status, 502);
  assert.equal(r.code, 'SERVER_PROBLEM');
  assert.equal((await p.call({ action: 'getOfficials' }, { ip: '1.1.1.1' })).code, 'WIFI_BLOCKED');
  w.google = 'up';
  assert.ok((await p.call({ action: 'getOfficials' })).ok);
});

test('corrections need a reason, valid times and leave a trail', async () => {
  const w = world();
  const p = await w.register(w.juan, '2847');
  await p.call({ action: 'timeIn', officialId: w.juan, pin: '2847' });
  w.travel(17);
  w.gs.flagMissingTimeOuts();
  const s = w.rows()[0];
  const start = new Date(s.timeIn + ':00+08:00');
  const at = (h) => local(new Date(start.getTime() + h * 3600000));
  const fix = (o) => w.admin('saveShift', { mode: 'correct', logId: s.logId, timeIn: s.timeIn, timeOut: at(8), timeInSite: 'Daang Bukid', timeOutSite: 'Daang Bukid', reason: 'Checked with logbook', ...o });
  assert.match(fix({ reason: ' ' }).message, /reason/);
  assert.match(fix({ timeOut: '' }).message, /Time Out is required/);
  assert.match(fix({ timeOut: at(-1) }).message, /after Time In/);
  assert.match(fix({ timeOut: at(40) }).message, /future/);
  assert.match(fix({ timeInSite: 'Nowhere' }).message, /building/);
  assert.ok(fix({}).ok);
  const after = w.rows()[0];
  assert.equal(after.status, 'Corrected');
  assert.ok(Math.abs(after.hours - 8) < 0.02);
  const log = w.audit().at(-1);
  assert.equal(log[4], 'SHIFT_CORRECT');
  assert.match(log[8], /no time out/);
  assert.equal(log[10], 'Checked with logbook');

  const add = (from, to, o) => w.admin('saveShift', { mode: 'add', officialId: w.juan, timeIn: at(from), timeOut: at(to), timeInSite: 'Campo Santo', timeOutSite: 'Campo Santo', reason: '=No internet that day', ...o });
  assert.match(add(4, 9).message, /overlaps/);
  assert.match(add(-30, -3).message, /24 hours/);
  assert.ok(add(-20, -12).ok);
  assert.equal(w.rows().length, 2);
  assert.ok(w.rows().some((r) => r.flags === 'Manual Entry' && r.remarks === '=No internet that day'));
  assert.ok(w.admin('saveShift', { mode: 'void', logId: s.logId, reason: 'Duplicate entry' }).ok);
  assert.ok(add(4, 9).ok, 'a voided shift no longer overlaps');
});

test('correcting an open shift closes it properly', async () => {
  const w = world();
  const p = await w.register(w.juan, '2847');
  const me = { officialId: w.juan, pin: '2847' };
  await p.call({ action: 'timeIn', ...me });
  w.travel(5);
  const s = w.rows()[0];
  assert.ok(w.admin('saveShift', { mode: 'correct', logId: s.logId, timeIn: s.timeIn, timeOut: local(new Date(w.now().getTime() - 3600000)), timeInSite: s.timeInSite, timeOutSite: s.timeInSite, reason: 'Phone died' }).ok);
  assert.equal((await p.call({ action: 'getStatus', ...me })).hasOpenShift, false);
  assert.ok((await p.call({ action: 'timeIn', ...me })).ok);
});

test('monthly report: dates, night duty, missing, voided, building filter', () => {
  const w = world();
  w.travel((new Date('2027-03-01T00:00:00+08:00') - Date.now()) / 3600000);
  const add = (officialId, timeIn, timeOut, site = 'Daang Bukid') => w.ok('saveShift', { mode: 'add', officialId, timeIn, timeOut, timeInSite: site, timeOutSite: site, reason: 'From logbook' });
  add(w.juan, '2027-01-31T20:00', '2027-02-01T06:00');
  add(w.juan, '2027-02-03T08:00', '2027-02-03T12:00');
  add(w.juan, '2027-02-03T13:00', '2027-02-03T17:30', 'Campo Santo');
  add(w.juan, '2027-02-28T22:00', '2027-02-28T23:30');
  const get = (o) => w.ok('monthly', { month: '2027-02', ...o }).people.find((p) => p.officialId === w.juan);
  const feb = get();
  assert.equal(feb.daysPresent, 2, 'two shifts in one day are one day');
  assert.equal(feb.totalHours, 10);
  assert.deepEqual(feb.bySite, { 'Daang Bukid': 2, 'Campo Santo': 1 });
  const jan = w.ok('monthly', { month: '2027-01' });
  const night = jan.people.find((p) => p.officialId === w.juan).shifts[0];
  assert.deepEqual([night.day, night.nextDay, night.hours], [31, true, 10], 'night duty counts on the day it started');
  assert.equal(jan.daysInMonth, 31);
  assert.equal(w.ok('monthly', { month: '2028-02' }).daysInMonth, 29);
  assert.equal(get({ siteName: 'Campo Santo' }).totalHours, 4.5);
  assert.equal(w.ok('saveSummary', { month: '2027-02' }).rows, 3);
  assert.equal(w.sheets.Reports.get(2, 4), 'Days Present');
});

test('typing in the Sheet by hand is logged, without showing PIN data', () => {
  const w = world();
  const range = w.sheets.Officials.getRange(2, 8);
  w.gs.onEdit({ range, oldValue: 'abc', value: 'def' });
  assert.deepEqual(w.audit().at(-1).slice(4, 10), ['CELL_EDIT', 'Officials', 'Officials!H2', 'PinHash', '(hidden)', '(hidden)']);
  w.gs.logStructureChange({ changeType: 'REMOVE_ROW' });
  assert.equal(w.audit().at(-1)[4], 'REMOVE_ROW');
  w.gs.backupAttendanceData();
  assert.equal(w.backups.length, 1);
});

test('test mode skips only the phone check', async () => {
  const w = world();
  const s = w.sheets.Settings;
  for (let r = 2; r <= s.getLastRow(); r++) if (s.get(r, 1) === 'EnforceDeviceBinding') s.put(r, 2, false);
  const p = w.phone();
  const r = await p.call({ action: 'getOfficials' });
  assert.equal(r.testMode, true);
  assert.equal(r.officials.length, 3);
  assert.equal(p.cookie, '');
  assert.equal((await p.call({ action: 'timeIn', officialId: w.juan, pin: '0001' })).code, 'INVALID_PIN');
  assert.ok((await p.call({ action: 'timeIn', officialId: w.juan, pin: '2847' })).ok);
});
