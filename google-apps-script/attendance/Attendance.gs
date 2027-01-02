/**
 * Barangay Poblacion, City of Bacoor - Attendance backend (Google Apps Script)
 *
 * Paste this whole file into Code.gs of a NEW, PRIVATE Google Sheet owned by the
 * barangay account, add AdminPanel.html beside it, then run setupAttendance once.
 * Full steps: google-apps-script/attendance/SETUP.md
 *
 * Rules this file relies on:
 * - Never use the website's content Sheet: parts of that one are published to the web.
 * - Never add a doGet() function. The admin* functions trust that only people who can
 *   edit the Sheet can reach them, and a doGet page would open them to the public.
 * - Never change APP_PEPPER. Every PIN and registered phone would stop working.
 */

var TIMEZONE = 'Asia/Manila';
var DATE_TIME_FORMAT = 'yyyy-mm-dd hh:mm:ss';

var SHEETS = {
  OFFICIALS: 'Officials',
  SITES: 'Sites',
  ATTENDANCE: 'Attendance',
  BLOCKED: 'BlockedAttempts',
  AUDIT: 'AuditLog',
  SETTINGS: 'Settings',
  REPORTS: 'Reports'
};

var OFFICIAL_HEADERS = [
  'OfficialID', 'FullName', 'Position', 'Committee', 'HomeSiteID', 'Active',
  'PinSalt', 'PinHash', 'FailedPinCount', 'LockedUntil', 'OpenLogID',
  'Device1Hash', 'Device1Label', 'Device2Hash', 'Device2Label',
  'PairCodeHash', 'PairCodeExpiresAt', 'UpdatedAt'
];
var SITE_HEADERS = [
  'SiteID', 'SiteName', 'IPv4', 'IPv6Prefix', 'RecordedASN', 'RecordedISP', 'Active',
  'InChargeOfficialIDs', 'BackupDeviceHash', 'BackupDeviceLabel',
  'BackupPairCodeHash', 'BackupPairExpiresAt', 'LastUpdated', 'UpdatedBy'
];
var ATTENDANCE_HEADERS = [
  'LogID', 'Date', 'OfficialID', 'FullName', 'Position', 'TimeIn', 'TimeOut',
  'TimeInSite', 'TimeOutSite', 'HoursWorked', 'Status', 'Flags', 'Remarks',
  'DeviceLabel', 'LastModifiedAt', 'LastModifiedBy'
];
var BLOCKED_HEADERS = [
  'AttemptID', 'Timestamp', 'NetworkKey', 'IPFamily', 'ASN', 'ISPOrg', 'IsMobileCarrier',
  'DeviceKey', 'OfficialID', 'OfficialHomeSite', 'ActionAttempted', 'Resolved', 'ResolvedNote'
];
var AUDIT_HEADERS = [
  'AuditID', 'Timestamp', 'ActorRole', 'ActorLabel', 'ActionType', 'TargetType',
  'TargetID', 'FieldChanged', 'OldValue', 'NewValue', 'Reason'
];

/** Turns ['A','B'] into {A: 1, B: 2}, so columns are always looked up by name. */
function columnMap_(headers) {
  var map = {};
  headers.forEach(function (name, i) { map[name] = i + 1; });
  return map;
}
var OFF = columnMap_(OFFICIAL_HEADERS);
var SITE = columnMap_(SITE_HEADERS);
var ATT = columnMap_(ATTENDANCE_HEADERS);
var BLK = columnMap_(BLOCKED_HEADERS);

var DEFAULT_SITES = [
  ['SITE-DB', 'Daang Bukid'],
  ['SITE-CS', 'Campo Santo'],
  ['SITE-TD', 'Tabing Dagat']
];

var DEFAULT_SETTINGS = [
  ['EnforceDeviceBinding', true, 'Boolean', 'TRUE = officials can only use their own registered phone. FALSE = test mode only.'],
  ['MissingTimeOutHours', 16, 'Number', 'Hours before an open shift is marked Missing Time Out'],
  ['LongShiftHours', 14, 'Number', 'Shifts longer than this get the Long Shift flag'],
  ['EnableDifferentSiteFlag', true, 'Boolean', 'Flag a Time In at a building other than the official\'s home building'],
  ['MaxFailedPinAttempts', 5, 'Number', 'Wrong PINs before a temporary lock'],
  ['PinLockoutMinutes', 10, 'Number', 'First lock length in minutes (then 30, then 60)'],
  ['PairCodeMinutes', 10, 'Number', 'How long a phone registration code works'],
  ['IPv6PrefixLength', 64, 'Number', 'How much of an IPv6 address identifies a building'],
  ['BlockedMobileASNs', '132199,10139,139831', 'CSV', 'Mobile data networks that can never be saved as a building: Globe, Smart, DITO'],
  ['BlockedAlertMinDevices', 2, 'Number', 'Different registered phones that must be blocked before a network is suggested as a building'],
  ['BlockedLogRetentionDays', 60, 'Number', 'Days before blocked-connection records are deleted']
];

/* ===========================================================================
   1. SETUP
   =========================================================================== */

/** Run once from the Apps Script editor. Safe to run again: it never erases data. */
function setupAttendance() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TIMEZONE);
  var now = new Date();

  var officials = ensureSheet_(ss, SHEETS.OFFICIALS, OFFICIAL_HEADERS);
  setColumnFormats_(officials, OFF, {
    '@': ['OfficialID', 'PinSalt', 'PinHash', 'OpenLogID', 'Device1Hash', 'Device2Hash', 'PairCodeHash'],
    'yyyy-mm-dd hh:mm:ss': ['LockedUntil', 'PairCodeExpiresAt', 'UpdatedAt']
  });

  var sites = ensureSheet_(ss, SHEETS.SITES, SITE_HEADERS);
  setColumnFormats_(sites, SITE, {
    '@': ['IPv4', 'IPv6Prefix', 'InChargeOfficialIDs', 'BackupDeviceHash', 'BackupPairCodeHash'],
    'yyyy-mm-dd hh:mm:ss': ['BackupPairExpiresAt', 'LastUpdated']
  });
  if (sites.getLastRow() < 2) {
    writeRows_(sites, 2, DEFAULT_SITES.map(function (s) {
      return [s[0], s[1], '', '', '', '', true, '', '', '', '', '', now, 'Setup'];
    }));
  }

  var attendance = ensureSheet_(ss, SHEETS.ATTENDANCE, ATTENDANCE_HEADERS);
  setColumnFormats_(attendance, ATT, {
    '@': ['LogID', 'OfficialID'],
    'yyyy-mm-dd': ['Date'],
    'yyyy-mm-dd hh:mm:ss': ['TimeIn', 'TimeOut', 'LastModifiedAt'],
    '0.00': ['HoursWorked']
  });

  var blocked = ensureSheet_(ss, SHEETS.BLOCKED, BLOCKED_HEADERS);
  setColumnFormats_(blocked, BLK, { '@': ['NetworkKey', 'DeviceKey', 'OfficialID'], 'yyyy-mm-dd hh:mm:ss': ['Timestamp'] });

  var audit = ensureSheet_(ss, SHEETS.AUDIT, AUDIT_HEADERS);
  audit.getRange('B2:B').setNumberFormat(DATE_TIME_FORMAT);

  var settings = ensureSheet_(ss, SHEETS.SETTINGS, ['Key', 'Value', 'Type', 'Description']);
  var have = {};
  if (settings.getLastRow() >= 2) {
    settings.getRange(2, 1, settings.getLastRow() - 1, 1).getValues().forEach(function (r) { have[r[0]] = true; });
  }
  var missing = DEFAULT_SETTINGS.filter(function (r) { return !have[r[0]]; });
  if (missing.length) writeRows_(settings, settings.getLastRow() + 1, missing);

  ensureSheet_(ss, SHEETS.REPORTS, ['Monthly summaries appear here. Use Attendance > Open Admin Panel > Reports.']);

  // A pop-up warning before anyone types over records by hand. onEdit() also logs it.
  [SHEETS.OFFICIALS, SHEETS.SITES, SHEETS.ATTENDANCE, SHEETS.AUDIT].forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
      sheet.protect().setDescription('Use the Admin Panel instead of typing here').setWarningOnly(true);
    }
  });

  var props = PropertiesService.getScriptProperties();
  ['SHARED_SECRET', 'APP_PEPPER'].forEach(function (key) {
    if (!props.getProperty(key)) props.setProperty(key, randomHex_());
  });

  installTriggers_();
  SpreadsheetApp.flush();
  console.log('Setup finished. SHARED_SECRET is in Project Settings > Script Properties.');
}

function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function setColumnFormats_(sheet, cols, formats) {
  Object.keys(formats).forEach(function (format) {
    formats[format].forEach(function (name) {
      sheet.getRange(2, cols[name], sheet.getMaxRows() - 1, 1).setNumberFormat(format);
    });
  });
}

function writeRows_(sheet, startRow, rows) {
  sheet.getRange(startRow, 1, rows.length, rows[0].length).setValues(rows);
}

function installTriggers_() {
  var handlers = ['flagMissingTimeOuts', 'pruneOldBlockedAttempts', 'backupAttendanceData', 'logStructureChange'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (handlers.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('flagMissingTimeOuts').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('pruneOldBlockedAttempts').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(2).create();
  ScriptApp.newTrigger('backupAttendanceData').timeBased().onMonthDay(1).atHour(1).create();
  ScriptApp.newTrigger('logStructureChange').forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet()).onChange().create();
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Attendance')
    .addItem('Open Admin Panel', 'openAdminPanel')
    .addItem('Back Up Now', 'menuBackup')
    .addToUi();
}

function openAdminPanel() {
  var html = HtmlService.createHtmlOutputFromFile('AdminPanel').setWidth(1040).setHeight(660);
  SpreadsheetApp.getUi().showModalDialog(html, 'Barangay Poblacion Attendance');
}

function menuBackup() {
  SpreadsheetApp.getUi().alert('Saved "' + backupAttendanceData() + '" in the Drive folder "Barangay Poblacion Attendance Backups".');
}

/* ===========================================================================
   2. WEB APP (called only by the website's Cloudflare Function)
   =========================================================================== */

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var secret = PropertiesService.getScriptProperties().getProperty('SHARED_SECRET');
    if (!secret || !constantTimeEqual_(String(payload.sharedSecret || ''), secret)) {
      return json_(fail_('UNAUTHORIZED', 'Walang pahintulot.', 'Not allowed.'));
    }
    var handlers = {
      getActiveSites: getActiveSites_,
      getOfficials: getOfficials_,
      getStatus: getStatus_,
      timeIn: timeIn_,
      timeOut: timeOut_,
      registerDevice: registerDevice_,
      logBlockedAttempt: logBlockedAttempt_,
      siteIpLogin: siteIpLogin_,
      siteIpUpdate: siteIpUpdate_
    };
    var action = String(payload.action || '');
    if (!Object.prototype.hasOwnProperty.call(handlers, action)) {
      return json_(fail_('UNKNOWN_ACTION', 'Hindi kilalang aksyon.', 'Unknown action.'));
    }
    return json_(handlers[action](payload));
  } catch (err) {
    console.error('doPost error:', err && err.stack ? err.stack : err);
    return json_(fail_('SERVER_ERROR', 'Nagkaroon ng problema sa server. Subukan muli.', 'Server error. Please try again.'));
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code, fil, en, extra) {
  var out = { ok: false, code: code, messageFil: fil, messageEn: en };
  Object.keys(extra || {}).forEach(function (k) { out[k] = extra[k]; });
  return out;
}

function busy_() {
  return fail_('SERVER_BUSY', 'Abala ang sistema. Pakiulit pagkalipas ng ilang segundo.', 'System is busy. Please try again in a few seconds.');
}

function getActiveSites_() {
  return {
    ok: true,
    ipv6PrefixLength: readSettings_().IPv6PrefixLength || 64,
    sites: readSites_().filter(function (s) { return s.active; }).map(function (s) {
      return { siteId: s.siteId, siteName: s.siteName, ipv4: s.ipv4, ipv6Prefix: s.ipv6Prefix };
    })
  };
}

/**
 * First call from a phone. A registered personal phone gets only its owner's name,
 * a building's backup phone gets the full list, and an unknown phone gets no names.
 */
function getOfficials_(payload) {
  var settings = readSettings_();
  var out = {
    ok: true,
    siteName: String(payload.matchedSiteName || ''),
    testMode: !settings.EnforceDeviceBinding,
    deviceRegistered: true,
    deviceMode: 'personal',
    officials: []
  };
  var active = readOfficials_().filter(function (o) { return o.active; });

  if (settings.EnforceDeviceBinding) {
    var owner = findDeviceOwner_(payload.deviceToken);
    if (!owner) {
      out.deviceRegistered = false;
      return out;
    }
    if (owner.mode === 'backup') {
      if (owner.siteId !== String(payload.matchedSiteId || '')) return wrongBuilding_(owner.siteName);
      out.deviceMode = 'backup';
    } else {
      active = active.filter(function (o) { return o.officialId === owner.officialId; });
    }
  }
  out.officials = active
    .map(function (o) { return { officialId: o.officialId, fullName: o.fullName, position: o.position }; })
    .sort(function (a, b) { return a.fullName.localeCompare(b.fullName); });
  return out;
}

function wrongBuilding_(siteName) {
  return fail_('WRONG_BUILDING',
    'Ang teleponong ito ay para lamang sa ' + siteName + '.',
    'This phone can only be used at ' + siteName + '.');
}

function getStatus_(payload) {
  var settings = readSettings_();
  var now = new Date();
  var auth = verifyOfficial_(payload, settings, now);
  if (!auth.ok) return auth;

  var attSheet = sheet_(SHEETS.ATTENDANCE);
  var shift = findOpenShift_(attSheet, auth);
  var stale = false;

  if (!shift && auth.openLogId) {
    clearOpenLog_(auth.rowIndex);
  } else if (shift && hoursBetween_(shift.timeIn, now) >= settings.MissingTimeOutHours) {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) return busy_();
    try {
      markMissingTimeOut_(attSheet, shift.rowIndex, auth.rowIndex, now, settings.MissingTimeOutHours, 'System (at next PIN entry)');
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
    stale = true;
    shift = null;
  }

  return {
    ok: true,
    official: { officialId: auth.officialId, fullName: auth.fullName, position: auth.position },
    deviceMode: auth.deviceMode,
    siteName: String(payload.matchedSiteName || ''),
    hasOpenShift: !!shift,
    openShift: shift ? { timeInFormatted: formatFull_(shift.timeIn), timeInSite: shift.timeInSite } : null,
    staleShiftFlagged: stale
  };
}

/** Runs fn under the lock, and returns the first answer again if the same tap is retried. */
function onceUnderLock_(payload, fn) {
  var requestId = String(payload.requestId || '').slice(0, 64);
  var cacheKey = requestId ? 'req:' + requestId : '';
  var cache = CacheService.getScriptCache();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return busy_();
  try {
    var earlier = cacheKey && cache.get(cacheKey);
    if (earlier) return JSON.parse(earlier);
    var result = fn();
    SpreadsheetApp.flush();
    if (result.ok && cacheKey) cache.put(cacheKey, JSON.stringify(result), 300);
    return result;
  } finally {
    lock.releaseLock();
  }
}

function timeIn_(payload) {
  return onceUnderLock_(payload, function () {
    var settings = readSettings_();
    var now = new Date();
    var auth = verifyOfficial_(payload, settings, now);
    if (!auth.ok) return auth;

    var attSheet = sheet_(SHEETS.ATTENDANCE);
    var shift = findOpenShift_(attSheet, auth);
    if (shift) {
      if (hoursBetween_(shift.timeIn, now) < settings.MissingTimeOutHours) {
        return fail_('ALREADY_TIMED_IN',
          'Naka-Time In ka na mula ' + formatFull_(shift.timeIn) + '.',
          'You are already timed in since ' + formatFull_(shift.timeIn) + '.');
      }
      markMissingTimeOut_(attSheet, shift.rowIndex, auth.rowIndex, now, settings.MissingTimeOutHours, 'System (at next Time In)');
    }

    var siteId = String(payload.matchedSiteId || '');
    var siteName = String(payload.matchedSiteName || '');
    var flags = [];
    if (settings.EnableDifferentSiteFlag && auth.homeSiteId && auth.homeSiteId !== 'ROVING' &&
        siteId !== 'SITE-SHARED' && siteId !== auth.homeSiteId) {
      flags.push('Different Site');
    }
    if (auth.deviceMode === 'backup') flags.push('Backup Device');

    var logId = newLogId_(now, auth.officialId);
    writeRows_(attSheet, attSheet.getLastRow() + 1, [[
      logId, manilaMidnight_(now), auth.officialId, auth.fullName, auth.position,
      now, '', siteName, '', '', 'Open', flags.join(', '), '', auth.deviceLabel, now, 'Self'
    ]]);
    sheet_(SHEETS.OFFICIALS).getRange(auth.rowIndex, OFF.OpenLogID).setValue(logId);

    return {
      ok: true, action: 'TIME_IN', fullName: auth.fullName, position: auth.position,
      timestampFormatted: formatFull_(now), siteName: siteName, deviceMode: auth.deviceMode
    };
  });
}

function timeOut_(payload) {
  return onceUnderLock_(payload, function () {
    var settings = readSettings_();
    var now = new Date();
    var auth = verifyOfficial_(payload, settings, now);
    if (!auth.ok) return auth;

    var attSheet = sheet_(SHEETS.ATTENDANCE);
    var shift = findOpenShift_(attSheet, auth);
    if (!shift) {
      if (auth.openLogId) clearOpenLog_(auth.rowIndex);
      return fail_('NO_OPEN_SHIFT', 'Walang bukas na Time In. Mag-Time In muna.', 'No open shift found. Please Time In first.');
    }
    var rawHours = hoursBetween_(shift.timeIn, now);
    if (rawHours >= settings.MissingTimeOutHours) {
      markMissingTimeOut_(attSheet, shift.rowIndex, auth.rowIndex, now, settings.MissingTimeOutHours, 'System (at late Time Out)');
      return fail_('SHIFT_EXPIRED',
        'Hindi ka naka-Time Out sa nakaraang shift. Ipaalam sa Barangay Secretary para maitama.',
        'You did not Time Out on your last shift. Please inform the Barangay Secretary to correct it.');
    }

    var hours = roundHours_(rawHours);
    var site = String(payload.matchedSiteName || '');
    var flags = splitCsv_(shift.flags);
    if (shift.timeInSite !== site) addFlag_(flags, 'Cross-Site Out');
    if (auth.deviceMode === 'backup') addFlag_(flags, 'Backup Device');
    if (hours > settings.LongShiftHours) addFlag_(flags, 'Long Shift');

    updateCells_(attSheet, shift.rowIndex, ATT, {
      TimeOut: now, TimeOutSite: site, HoursWorked: hours, Status: 'Complete',
      Flags: flags.join(', '), LastModifiedAt: now, LastModifiedBy: 'Self'
    });
    clearOpenLog_(auth.rowIndex);

    var sameDay = ymd_(shift.timeIn) === ymd_(now);
    var fmt = sameDay ? 'h:mm a' : 'MMM d, h:mm a';
    return {
      ok: true, action: 'TIME_OUT', fullName: auth.fullName, position: auth.position,
      timeInShort: format_(shift.timeIn, fmt), timeOutShort: format_(now, fmt),
      timeInSite: shift.timeInSite, timeOutSite: site, hoursWorked: hours, deviceMode: auth.deviceMode
    };
  });
}

/* ===========================================================================
   3. PIN, PHONE AND LOCKOUT CHECKS
   =========================================================================== */

/**
 * Checks the official, their phone and their PIN.
 * options.skipDevice is used only while registering a phone, where the one-time code
 * replaces the phone check.
 */
function verifyOfficial_(payload, settings, now, options) {
  var officialId = String(payload.officialId || '').trim();
  var pin = String(payload.pin || '').trim();
  if (!officialId || !pin) {
    return fail_('MISSING_CREDENTIALS', 'Piliin ang pangalan at ilagay ang iyong PIN.', 'Please select your name and enter your PIN.');
  }
  var sheet = sheet_(SHEETS.OFFICIALS);
  var official = findOfficial_(officialId);
  if (!official) return fail_('OFFICIAL_NOT_FOUND', 'Hindi makita ang opisyal sa listahan.', 'Official not found.');
  if (!official.active) {
    return fail_('OFFICIAL_INACTIVE', 'Hindi aktibo ang account na ito. Makipag-ugnayan sa ICT Admin.', 'This account is inactive. Please contact the ICT Admin.');
  }

  // The phone is checked before the PIN, so nobody can lock a co-worker's account from another phone.
  var deviceMode = 'personal';
  var deviceLabel = 'Test mode (phone not checked)';
  if (settings.EnforceDeviceBinding && !(options && options.skipDevice)) {
    var owner = findDeviceOwner_(payload.deviceToken);
    if (owner && owner.mode === 'personal' && owner.officialId === officialId) {
      deviceLabel = owner.deviceLabel;
    } else if (owner && owner.mode === 'backup' && owner.siteId === String(payload.matchedSiteId || '')) {
      deviceMode = 'backup';
      deviceLabel = owner.deviceLabel;
    } else {
      return fail_('DEVICE_UNREGISTERED', 'Hindi nakarehistro ang teleponong ito para sa iyong pangalan.', 'This phone is not registered for your account.');
    }
  }

  var failed = official.failedPinCount;
  if (official.lockedUntil) {
    if (official.lockedUntil.getTime() > now.getTime()) {
      var minsLeft = Math.ceil((official.lockedUntil.getTime() - now.getTime()) / 60000);
      return fail_('PIN_LOCKED',
        'Pansamantalang naka-lock ang iyong PIN. Subukan muli pagkalipas ng ' + minsLeft + ' minuto.',
        'Your PIN is temporarily locked. Try again in ' + minsLeft + ' minute(s).', { minutesLeft: minsLeft });
    }
    failed = 0;
  }

  var cache = CacheService.getScriptCache();
  var tierKey = 'locktier:' + officialId;
  if (!official.pinHash || !constantTimeEqual_(hmac_(official.pinSalt + ':' + pin), official.pinHash)) {
    failed += 1;
    if (failed >= settings.MaxFailedPinAttempts) {
      var tier = Number(cache.get(tierKey) || 0) + 1;
      cache.put(tierKey, String(tier), 21600);
      var minutes = tier === 1 ? settings.PinLockoutMinutes : tier === 2 ? 30 : 60;
      updateCells_(sheet, official.rowIndex, OFF, { FailedPinCount: failed, LockedUntil: new Date(now.getTime() + minutes * 60000) });
      return fail_('PIN_LOCKED',
        'Masyadong maraming maling PIN. Naka-lock ng ' + minutes + ' minuto.',
        'Too many wrong PIN attempts. Locked for ' + minutes + ' minutes.', { minutesLeft: minutes });
    }
    updateCells_(sheet, official.rowIndex, OFF, { FailedPinCount: failed, LockedUntil: '' });
    var left = settings.MaxFailedPinAttempts - failed;
    return fail_('INVALID_PIN', 'Maling PIN. May natitira ka pang ' + left + ' subok.', 'Incorrect PIN. ' + left + ' attempt(s) remaining.', { remainingAttempts: left });
  }

  if (official.failedPinCount || official.lockedUntil) {
    updateCells_(sheet, official.rowIndex, OFF, { FailedPinCount: 0, LockedUntil: '' });
  }
  cache.remove(tierKey);

  return {
    ok: true, rowIndex: official.rowIndex, officialId: official.officialId, fullName: official.fullName,
    position: official.position, homeSiteId: official.homeSiteId, openLogId: official.openLogId,
    deviceMode: deviceMode, deviceLabel: deviceLabel
  };
}

/** Finds which active official or building a phone's secret token belongs to. */
function findDeviceOwner_(token) {
  if (!token) return null;
  var hash = hmac_('device:' + token);
  var officials = readOfficials_();
  for (var i = 0; i < officials.length; i++) {
    var o = officials[i];
    if (!o.active) continue;
    for (var slot = 1; slot <= 2; slot++) {
      if (o['device' + slot + 'Hash'] && constantTimeEqual_(hash, o['device' + slot + 'Hash'])) {
        return {
          mode: 'personal', officialId: o.officialId, homeSiteId: o.homeSiteId, slot: slot,
          deviceLabel: o['device' + slot + 'Label'] || 'Personal phone', key: 'D-' + hash.slice(0, 12)
        };
      }
    }
  }
  var sites = readSites_();
  for (var j = 0; j < sites.length; j++) {
    if (sites[j].active && sites[j].backupDeviceHash && constantTimeEqual_(hash, sites[j].backupDeviceHash)) {
      return {
        mode: 'backup', siteId: sites[j].siteId, siteName: sites[j].siteName,
        deviceLabel: 'Backup phone - ' + sites[j].siteName, key: 'D-' + hash.slice(0, 12)
      };
    }
  }
  return null;
}

/**
 * Registers this phone using a one-time code from the Admin Panel.
 * The website makes the new token and keeps it in a cookie page scripts cannot read.
 */
function registerDevice_(payload) {
  var cache = CacheService.getScriptCache();
  var failKey = 'pairfail:' + String(payload.networkKey || 'unknown');
  if (Number(cache.get(failKey) || 0) >= 10) {
    return fail_('TOO_MANY_TRIES', 'Masyadong maraming maling code. Subukan muli pagkalipas ng 10 minuto.', 'Too many wrong codes. Try again in 10 minutes.');
  }
  var newToken = String(payload.newDeviceToken || '');
  if (!/^[0-9a-f]{64}$/.test(newToken)) throw new Error('registerDevice called without a valid token');

  return onceUnderLock_({}, function () {
    var now = new Date();
    var code = String(payload.pairCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var codeHash = code ? hmac_('pair:' + code) : '';
    var label = safeText_(String(payload.deviceLabel || 'Phone').slice(0, 40)) + ' (' + ymd_(now) + ')';
    var newHash = hmac_('device:' + newToken);
    var current = findDeviceOwner_(payload.deviceToken);

    var official = readOfficials_().filter(function (o) {
      return codeHash && o.pairCodeHash && constantTimeEqual_(o.pairCodeHash, codeHash) && o.pairCodeExpiresAt && o.pairCodeExpiresAt > now;
    })[0];
    if (official) {
      if (current && (current.mode === 'backup' || current.officialId !== official.officialId)) return phoneTaken_();
      var auth = verifyOfficial_({ officialId: official.officialId, pin: payload.pin }, readSettings_(), now, { skipDevice: true });
      if (!auth.ok) return auth;

      var slot = current ? current.slot : !official.device1Hash ? 1 : !official.device2Hash ? 2 : 0;
      if (!slot) return fail_('DEVICE_LIMIT', 'May 2 telepono ka nang nakarehistro. Ipatanggal muna ang isa sa ICT Admin.', 'You already have 2 registered phones. Ask the ICT Admin to remove one first.');
      var change = { PairCodeHash: '', PairCodeExpiresAt: '', UpdatedAt: now };
      change['Device' + slot + 'Hash'] = newHash;
      change['Device' + slot + 'Label'] = label;
      updateCells_(sheet_(SHEETS.OFFICIALS), official.rowIndex, OFF, change);
      audit_('Official', official.fullName, 'DEVICE_REGISTER', 'Official', official.officialId, 'Phone ' + slot, '', label, '');
      return { ok: true, deviceMode: 'personal', fullName: official.fullName };
    }

    var site = readSites_().filter(function (s) {
      return codeHash && s.active && s.backupPairCodeHash && constantTimeEqual_(s.backupPairCodeHash, codeHash) && s.backupPairExpiresAt && s.backupPairExpiresAt > now;
    })[0];
    if (site) {
      if (current && (current.mode === 'personal' || current.siteId !== site.siteId)) return phoneTaken_();
      if (site.siteId !== String(payload.matchedSiteId || '')) return wrongBuilding_(site.siteName);
      updateCells_(sheet_(SHEETS.SITES), site.rowIndex, SITE, {
        BackupDeviceHash: newHash, BackupDeviceLabel: label, BackupPairCodeHash: '', BackupPairExpiresAt: ''
      });
      audit_('Official', 'Backup phone setup', 'DEVICE_REGISTER', 'Site', site.siteId, 'Backup phone', site.backupDeviceLabel, label, '');
      return { ok: true, deviceMode: 'backup', fullName: site.siteName };
    }

    cache.put(failKey, String(Number(cache.get(failKey) || 0) + 1), 600);
    return fail_('INVALID_CODE', 'Mali o expired na ang code. Humingi ng bago sa ICT Admin.', 'The code is wrong or has expired. Ask the ICT Admin for a new one.');
  });
}

function phoneTaken_() {
  return fail_('PHONE_TAKEN',
    'Nakarehistro na ang teleponong ito sa iba. Ipatanggal muna ito sa ICT Admin.',
    'This phone is already registered to someone else. Ask the ICT Admin to remove it first.');
}

/* ===========================================================================
   4. BUILDING WIFI (Building In-Charge page)
   =========================================================================== */

/** The in-charge is an official using their own registered phone and PIN. No shared password. */
function verifyInCharge_(payload, settings, now) {
  var owner = findDeviceOwner_(payload.deviceToken);
  if (!owner || owner.mode !== 'personal') {
    return fail_('DEVICE_UNREGISTERED', 'Hindi nakarehistro ang teleponong ito.', 'This phone is not registered.');
  }
  var auth = verifyOfficial_({ officialId: owner.officialId, pin: payload.pin, deviceToken: payload.deviceToken }, settings, now);
  if (!auth.ok) return auth;
  auth.sites = readSites_().filter(function (s) { return s.active && s.inCharge.indexOf(auth.officialId) !== -1; });
  if (!auth.sites.length) {
    return fail_('NOT_IN_CHARGE', 'Hindi ka nakatalagang Building In-Charge. Makipag-ugnayan sa ICT Admin.', 'You are not assigned as a Building In-Charge. Please contact the ICT Admin.');
  }
  return auth;
}

function siteIpLogin_(payload) {
  var auth = verifyInCharge_(payload, readSettings_(), new Date());
  if (!auth.ok) return auth;
  return {
    ok: true,
    fullName: auth.fullName,
    sites: auth.sites.map(function (s) {
      return {
        siteId: s.siteId, siteName: s.siteName, ipv4: s.ipv4, ipv6Prefix: s.ipv6Prefix,
        matches: !!payload.networkKey && (s.ipv4 === payload.networkKey || s.ipv6Prefix === payload.networkKey)
      };
    })
  };
}

function siteIpUpdate_(payload) {
  return onceUnderLock_(payload, function () {
    var settings = readSettings_();
    var now = new Date();
    var auth = verifyInCharge_(payload, settings, now);
    if (!auth.ok) return auth;
    var site = auth.sites.filter(function (s) { return s.siteId === String(payload.siteId || ''); })[0];
    if (!site) return fail_('NOT_IN_CHARGE', 'Hindi ikaw ang In-Charge ng gusaling ito.', 'You are not in charge of this building.');

    var asn = String(payload.asn || '');
    if (asn && splitCsv_(settings.BlockedMobileASNs).indexOf(asn) !== -1) {
      return fail_('MOBILE_NETWORK', 'Mobile data ang gamit mo. Kumonekta muna sa WiFi ng Barangay.', 'You are on mobile data. Connect to the Barangay WiFi first.');
    }
    if (asn && site.recordedAsn && site.recordedAsn !== asn) {
      return fail_('DIFFERENT_PROVIDER',
        'Ibang internet provider ito (' + payload.ispOrg + '). Kung nagpalit talaga ng internet ang gusali, ang ICT Admin ang dapat mag-update.',
        'This is a different internet provider (' + payload.ispOrg + '). If the building really changed providers, the ICT Admin must update it.');
    }

    var keys = [payload.networkKey, payload.otherNetworkKey].filter(Boolean).map(String);
    var saved = saveSiteNetworks_(site, keys, 'Building In-Charge', auth.fullName, now, { asn: asn, isp: String(payload.ispOrg || '') });
    if (!saved.ok) return fail_('NETWORK_REFUSED', saved.message, saved.message);
    return { ok: true, siteName: site.siteName, ipv4: saved.ipv4, ipv6Prefix: saved.ipv6Prefix };
  });
}

/** Shared by the in-charge page and the Admin Panel. One IPv4 and one IPv6 per building. */
function saveSiteNetworks_(site, keys, role, actor, now, provider) {
  var next = { ipv4: site.ipv4, ipv6Prefix: site.ipv6Prefix };
  for (var i = 0; i < keys.length; i++) {
    var v6 = keys[i].indexOf(':') !== -1;
    var value = v6 ? normalizeIPv6Prefix_(keys[i], readSettings_().IPv6PrefixLength) : (isPublicIPv4_(keys[i]) ? keys[i].trim() : null);
    if (!value) return { ok: false, message: '"' + keys[i] + '" is not a valid public internet address.' };
    var clash = readSites_().filter(function (s) {
      return s.siteId !== site.siteId && s.active && (s.ipv4 === value || s.ipv6Prefix === value);
    })[0];
    if (clash) return { ok: false, message: 'This WiFi is already saved for ' + clash.siteName + '.' };
    next[v6 ? 'ipv6Prefix' : 'ipv4'] = value;
  }
  var change = { IPv4: next.ipv4, IPv6Prefix: next.ipv6Prefix, LastUpdated: now, UpdatedBy: safeText_(actor) };
  if (provider && provider.asn) {
    change.RecordedASN = provider.asn;
    change.RecordedISP = safeText_(provider.isp);
  }
  updateCells_(sheet_(SHEETS.SITES), site.rowIndex, SITE, change);
  audit_(role, actor, 'IP_UPDATE', 'Site', site.siteId, 'IPv4, IPv6Prefix',
    [(site.previous || site).ipv4, (site.previous || site).ipv6Prefix].join(' | '), [next.ipv4, next.ipv6Prefix].join(' | '), '');
  resolveBlocked_([next.ipv4, next.ipv6Prefix], site.siteName);
  return { ok: true, ipv4: next.ipv4, ipv6Prefix: next.ipv6Prefix };
}

/** Records a blocked phone, but only if it is a registered one. Strangers are not recorded. */
function logBlockedAttempt_(payload) {
  var owner = findDeviceOwner_(payload.deviceToken);
  if (!owner) return { ok: true, recorded: false };
  var asn = String(payload.asn || '');
  var home = owner.mode === 'backup' ? owner.siteName : siteNameById_(owner.homeSiteId);
  sheet_(SHEETS.BLOCKED).appendRow([
    'BLK-' + shortId_(), new Date(), String(payload.networkKey || ''), String(payload.ipFamily || ''),
    asn ? Number(asn) : '', safeText_(payload.ispOrg),
    splitCsv_(readSettings_().BlockedMobileASNs).indexOf(asn) !== -1,
    owner.key, owner.officialId || '', home, String(payload.attemptedAction || ''), false, ''
  ]);
  return { ok: true, recorded: true };
}

function resolveBlocked_(networkKeys, siteName) {
  var sheet = sheet_(SHEETS.BLOCKED);
  if (sheet.getLastRow() < 2) return;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, BLOCKED_HEADERS.length).getValues().forEach(function (r, i) {
    if (r[BLK.Resolved - 1] !== true && networkKeys.indexOf(String(r[BLK.NetworkKey - 1])) !== -1) {
      updateCells_(sheet, i + 2, BLK, { Resolved: true, ResolvedNote: 'Saved as ' + siteName });
    }
  });
}

/* ===========================================================================
   5. ADMIN PANEL (AdminPanel.html calls these; only Sheet editors can)
   =========================================================================== */

function adminCall(name, args) {
  var actions = {
    load: adminLoad_, saveOfficial: adminSaveOfficial_, setPin: adminSetPin_, pairCode: adminPairCode_,
    removePhone: adminRemovePhone_, saveSite: adminSaveSite_, assignNetwork: adminAssignNetwork_,
    findShifts: adminFindShifts_, saveShift: adminSaveShift_, monthly: adminMonthly_, saveSummary: adminSaveSummary_
  };
  var readOnly = { load: true, findShifts: true, monthly: true };
  if (!Object.prototype.hasOwnProperty.call(actions, name)) return { ok: false, message: 'Unknown action.' };
  var lock = null;
  try {
    if (!readOnly[name]) {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) throw userError_('The system is busy. Please try again in a few seconds.');
    }
    var data = actions[name](args || {});
    SpreadsheetApp.flush();
    return { ok: true, data: data };
  } catch (err) {
    if (err && err.isUserError) return { ok: false, message: err.message };
    console.error('adminCall ' + name + ':', err && err.stack ? err.stack : err);
    return { ok: false, message: 'Something went wrong: ' + (err && err.message ? err.message : err) };
  } finally {
    if (lock) lock.releaseLock();
  }
}

function userError_(message) {
  var err = new Error(message);
  err.isUserError = true;
  return err;
}

function adminName_() {
  return Session.getEffectiveUser().getEmail() || 'Sheet editor';
}

function adminAudit_(type, targetType, targetId, field, oldValue, newValue, reason) {
  audit_('ICT Admin', adminName_(), type, targetType, targetId, field, oldValue, newValue, reason);
}

function requireOfficial_(id) {
  var o = findOfficial_(id);
  if (!o) throw userError_('That official was not found. Close and reopen the panel.');
  return o;
}

function requireSite_(id) {
  var s = readSites_().filter(function (x) { return x.siteId === id; })[0];
  if (!s) throw userError_('That building was not found. Close and reopen the panel.');
  return s;
}

function adminLoad_() {
  var now = new Date();
  var settings = readSettings_();
  return {
    today: ymd_(now),
    testMode: !settings.EnforceDeviceBinding,
    officials: readOfficials_().map(function (o) {
      return {
        officialId: o.officialId, fullName: o.fullName, position: o.position, committee: o.committee,
        homeSiteId: o.homeSiteId, active: o.active, onDuty: !!o.openLogId,
        locked: !!(o.lockedUntil && o.lockedUntil > now),
        phones: [o.device1Hash ? o.device1Label : '', o.device2Hash ? o.device2Label : '']
      };
    }).sort(function (a, b) { return a.fullName.localeCompare(b.fullName); }),
    sites: readSites_().map(function (s) {
      return {
        siteId: s.siteId, siteName: s.siteName, ipv4: s.ipv4, ipv6Prefix: s.ipv6Prefix, isp: s.recordedIsp,
        active: s.active, inCharge: s.inCharge, backupPhone: s.backupDeviceHash ? s.backupDeviceLabel : '',
        lastUpdated: s.lastUpdated ? formatFull_(s.lastUpdated) : '', updatedBy: s.updatedBy
      };
    }),
    blocked: recentBlocked_(settings, now)
  };
}

/** Networks that blocked registered phones in the last 24 hours, grouped. */
function recentBlocked_(settings, now) {
  var sheet = sheet_(SHEETS.BLOCKED);
  if (sheet.getLastRow() < 2) return [];
  var groups = {};
  sheet.getRange(2, 1, sheet.getLastRow() - 1, BLOCKED_HEADERS.length).getValues().forEach(function (r) {
    var when = toDate_(r[BLK.Timestamp - 1]);
    if (!when || now - when > 86400000 || r[BLK.Resolved - 1] === true) return;
    var key = String(r[BLK.NetworkKey - 1]);
    var g = groups[key] || (groups[key] = { networkKey: key, isp: String(r[BLK.ISPOrg - 1]), mobile: r[BLK.IsMobileCarrier - 1] === true, devices: {}, homes: {}, last: when });
    g.devices[r[BLK.DeviceKey - 1]] = true;
    g.homes[r[BLK.OfficialHomeSite - 1]] = true;
    if (when > g.last) g.last = when;
  });
  return Object.keys(groups).map(function (k) {
    var g = groups[k];
    var phones = Object.keys(g.devices).length;
    return {
      networkKey: k, isp: g.isp, mobile: g.mobile, phones: phones, homes: Object.keys(g.homes).filter(Boolean),
      last: formatFull_(g.last), canAssign: !g.mobile && phones >= settings.BlockedAlertMinDevices
    };
  }).sort(function (a, b) { return b.phones - a.phones; });
}

function adminSaveOfficial_(a) {
  var fullName = String(a.fullName || '').trim().slice(0, 100);
  var homeSiteId = String(a.homeSiteId || '');
  if (!fullName) throw userError_('Full name is required.');
  if (homeSiteId !== 'ROVING') requireSite_(homeSiteId);
  var now = new Date();
  var sheet = sheet_(SHEETS.OFFICIALS);
  var values = {
    FullName: safeText_(fullName), Position: safeText_(String(a.position || '').trim().slice(0, 60)),
    Committee: safeText_(String(a.committee || '').trim().slice(0, 80)), HomeSiteID: homeSiteId, UpdatedAt: now
  };

  if (a.officialId) {
    var old = requireOfficial_(a.officialId);
    values.Active = a.active !== false;
    updateCells_(sheet, old.rowIndex, OFF, values);
    adminAudit_('OFFICIAL_EDIT', 'Official', old.officialId, 'Profile',
      [old.fullName, old.position, old.committee, old.homeSiteId, old.active].join(' / '),
      [fullName, a.position, a.committee, homeSiteId, values.Active].join(' / '), '');
    return { officialId: old.officialId };
  }

  requireGoodPin_(a.pin);
  var highest = readOfficials_().reduce(function (max, o) {
    var m = /^OFF-(\d+)$/.exec(o.officialId);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  var id = 'OFF-' + ('000' + (highest + 1)).slice(-Math.max(3, String(highest + 1).length));
  var salt = randomHex_().slice(0, 32);
  var row = OFFICIAL_HEADERS.map(function () { return ''; });
  Object.keys(values).forEach(function (k) { row[OFF[k] - 1] = values[k]; });
  row[OFF.OfficialID - 1] = id;
  row[OFF.Active - 1] = true;
  row[OFF.PinSalt - 1] = salt;
  row[OFF.PinHash - 1] = hmac_(salt + ':' + a.pin);
  row[OFF.FailedPinCount - 1] = 0;
  writeRows_(sheet, sheet.getLastRow() + 1, [row]);
  adminAudit_('OFFICIAL_ADD', 'Official', id, 'Profile', '', [fullName, a.position, homeSiteId].join(' / '), '');
  return { officialId: id };
}

function requireGoodPin_(pin) {
  var problem = pinProblem_(pin);
  if (problem) throw userError_(problem);
}

function adminSetPin_(a) {
  requireGoodPin_(a.pin);
  var o = requireOfficial_(a.officialId);
  var salt = randomHex_().slice(0, 32);
  updateCells_(sheet_(SHEETS.OFFICIALS), o.rowIndex, OFF, {
    PinSalt: salt, PinHash: hmac_(salt + ':' + a.pin), FailedPinCount: 0, LockedUntil: '', UpdatedAt: new Date()
  });
  CacheService.getScriptCache().remove('locktier:' + o.officialId);
  adminAudit_('PIN_RESET', 'Official', o.officialId, 'PIN', '(hidden)', '(hidden)', '');
  return {};
}

function adminPairCode_(a) {
  var minutes = readSettings_().PairCodeMinutes;
  var expires = new Date(Date.now() + minutes * 60000);
  var code = randomCode_(6);
  var hash = hmac_('pair:' + code);
  if (a.siteId) {
    var s = requireSite_(a.siteId);
    updateCells_(sheet_(SHEETS.SITES), s.rowIndex, SITE, { BackupPairCodeHash: hash, BackupPairExpiresAt: expires });
    adminAudit_('PAIR_CODE', 'Site', s.siteId, 'Backup phone code', '', 'Issued', '');
  } else {
    var o = requireOfficial_(a.officialId);
    if (!o.active) throw userError_('Activate this official first.');
    if (o.device1Hash && o.device2Hash) throw userError_(o.fullName + ' already has 2 phones. Remove one first.');
    updateCells_(sheet_(SHEETS.OFFICIALS), o.rowIndex, OFF, { PairCodeHash: hash, PairCodeExpiresAt: expires });
    adminAudit_('PAIR_CODE', 'Official', o.officialId, 'Phone code', '', 'Issued', '');
  }
  return { code: code.slice(0, 3) + '-' + code.slice(3), minutes: minutes };
}

function adminRemovePhone_(a) {
  if (a.siteId) {
    var s = requireSite_(a.siteId);
    updateCells_(sheet_(SHEETS.SITES), s.rowIndex, SITE, { BackupDeviceHash: '', BackupDeviceLabel: '' });
    adminAudit_('DEVICE_REMOVE', 'Site', s.siteId, 'Backup phone', s.backupDeviceLabel, '', '');
    return {};
  }
  var slot = Number(a.slot) === 2 ? 2 : 1;
  var o = requireOfficial_(a.officialId);
  var change = { UpdatedAt: new Date() };
  change['Device' + slot + 'Hash'] = '';
  change['Device' + slot + 'Label'] = '';
  updateCells_(sheet_(SHEETS.OFFICIALS), o.rowIndex, OFF, change);
  adminAudit_('DEVICE_REMOVE', 'Official', o.officialId, 'Phone ' + slot, o['device' + slot + 'Label'], '', '');
  return {};
}

function adminSaveSite_(a) {
  var s = requireSite_(a.siteId);
  var now = new Date();
  var ids = (a.inCharge || []).filter(Boolean);
  ids.forEach(requireOfficial_);

  var ipv4 = String(a.ipv4 || '').trim();
  var ipv6 = String(a.ipv6Prefix || '').trim();
  if (ipv4 !== s.ipv4 || ipv6 !== s.ipv6Prefix) {
    // Typed by hand, so the provider is unknown. The next in-charge update records it again.
    var cleared = { previous: s, siteId: s.siteId, siteName: s.siteName, rowIndex: s.rowIndex, ipv4: ipv4 ? s.ipv4 : '', ipv6Prefix: ipv6 ? s.ipv6Prefix : '' };
    var saved = saveSiteNetworks_(cleared, [ipv4, ipv6].filter(Boolean), 'ICT Admin', adminName_(), now);
    if (!saved.ok) throw userError_(saved.message);
    updateCells_(sheet_(SHEETS.SITES), s.rowIndex, SITE, { RecordedASN: '', RecordedISP: '' });
  }
  if (ids.join() !== s.inCharge.join() || (a.active !== false) !== s.active) {
    updateCells_(sheet_(SHEETS.SITES), s.rowIndex, SITE, { InChargeOfficialIDs: ids.join(','), Active: a.active !== false });
    adminAudit_('SITE_EDIT', 'Site', s.siteId, 'In-Charge, Active', s.inCharge.join(',') + ' / ' + s.active, ids.join(',') + ' / ' + (a.active !== false), '');
  }
  return {};
}

function adminAssignNetwork_(a) {
  var s = requireSite_(a.siteId);
  var net = recentBlocked_(readSettings_(), new Date()).filter(function (b) { return b.networkKey === a.networkKey; })[0];
  if (!net || !net.canAssign) throw userError_('This network can no longer be assigned. Refresh and check again.');
  var saved = saveSiteNetworks_(s, [a.networkKey], 'ICT Admin', adminName_(), new Date());
  if (!saved.ok) throw userError_(saved.message);
  updateCells_(sheet_(SHEETS.SITES), s.rowIndex, SITE, { RecordedASN: '', RecordedISP: safeText_(net.isp) });
  return {};
}

function adminFindShifts_(a) {
  return readShifts_().filter(function (s) {
    return s.day >= a.from && s.day <= a.to && (!a.officialId || s.officialId === a.officialId);
  }).reverse().slice(0, 300).map(function (s) {
    return {
      logId: s.logId, officialId: s.officialId, fullName: s.fullName, position: s.position,
      timeIn: inputTime_(s.timeIn), timeOut: inputTime_(s.timeOut), timeInText: format_(s.timeIn, 'MMM d, h:mm a'),
      timeOutText: s.timeOut ? format_(s.timeOut, 'MMM d, h:mm a') : '', timeInSite: s.timeInSite, timeOutSite: s.timeOutSite,
      hours: s.hours, status: s.status, flags: s.flags, remarks: s.remarks
    };
  });
}

/**
 * mode 'correct' changes a shift, 'add' records one that was only in the logbook,
 * 'void' keeps the row but leaves it out of every report. A reason is always required.
 */
function adminSaveShift_(a) {
  var reason = String(a.reason || '').trim().slice(0, 300);
  if (reason.length < 5) throw userError_('Please write the reason for this change.');
  var now = new Date();
  var settings = readSettings_();
  var sheet = sheet_(SHEETS.ATTENDANCE);
  var all = readShifts_();
  var old = a.mode === 'add' ? null : all.filter(function (s) { return s.logId === a.logId; })[0];
  if (a.mode !== 'add' && !old) throw userError_('That shift was not found. Search again.');
  var official = findOfficial_(old ? old.officialId : a.officialId);
  if (!official) throw userError_('Please choose an official.');
  var isOpenNow = !!old && official.openLogId === old.logId;

  if (a.mode === 'void') {
    updateCells_(sheet, old.rowIndex, ATT, {
      HoursWorked: '', Status: 'Voided', Remarks: safeText_(reason), LastModifiedAt: now, LastModifiedBy: adminName_()
    });
    if (isOpenNow) clearOpenLog_(official.rowIndex);
    adminAudit_('SHIFT_VOID', 'Attendance', old.logId, 'Status', old.status + ' ' + describeShift_(old), 'Voided', reason);
    return {};
  }

  var timeIn = keepSeconds_(a.timeIn, old && old.timeIn);
  var timeOut = keepSeconds_(a.timeOut, old && old.timeOut);
  if (!timeIn) throw userError_('Time In is required.');
  if (!timeOut && !(isOpenNow && old.status === 'Open')) throw userError_('Time Out is required.');
  if (timeIn > now || (timeOut && timeOut > now)) throw userError_('Times cannot be in the future.');
  if (timeOut && timeOut <= timeIn) throw userError_('Time Out must be after Time In. For night duty, check the Time Out date.');
  if (timeOut && hoursBetween_(timeIn, timeOut) > 24) throw userError_('A shift cannot be longer than 24 hours. Check the dates.');
  var siteNames = readSites_().map(function (s) { return s.siteName; });
  [a.timeInSite, timeOut ? a.timeOutSite : a.timeInSite].forEach(function (name) {
    if (siteNames.indexOf(name) === -1 && !(old && (name === old.timeInSite || name === old.timeOutSite))) throw userError_('Please choose the building.');
  });
  var end = timeOut || now;
  var clash = all.filter(function (s) {
    if (s.officialId !== official.officialId || s.status === 'Voided' || (old && s.logId === old.logId)) return false;
    var sEnd = s.timeOut || (s.status === 'Open' ? now : s.timeIn);
    return timeIn < sEnd && end > s.timeIn;
  })[0];
  if (clash) throw userError_('This overlaps another shift: ' + describeShift_(clash) + '. Correct or void that one first.');

  var hours = timeOut ? roundHours_(hoursBetween_(timeIn, timeOut)) : '';
  var flags = splitCsv_(old ? old.flags : 'Manual Entry').filter(function (f) { return f !== 'Long Shift' && f !== 'Cross-Site Out'; });
  if (timeOut && a.timeInSite !== a.timeOutSite) addFlag_(flags, 'Cross-Site Out');
  if (hours > settings.LongShiftHours) addFlag_(flags, 'Long Shift');
  var values = {
    Date: manilaMidnight_(timeIn), TimeIn: timeIn, TimeOut: timeOut || '', TimeInSite: a.timeInSite,
    TimeOutSite: timeOut ? a.timeOutSite : '', HoursWorked: hours, Status: timeOut ? 'Corrected' : 'Open',
    Flags: flags.join(', '), Remarks: safeText_(reason), LastModifiedAt: now, LastModifiedBy: adminName_()
  };
  var text = describeShift_({ timeIn: timeIn, timeOut: timeOut, timeInSite: a.timeInSite, timeOutSite: a.timeOutSite });

  if (old) {
    updateCells_(sheet, old.rowIndex, ATT, values);
    if (isOpenNow && timeOut) clearOpenLog_(official.rowIndex);
    adminAudit_('SHIFT_CORRECT', 'Attendance', old.logId, 'Shift', old.status + ' ' + describeShift_(old), text, reason);
    return {};
  }
  values.LogID = newLogId_(timeIn, official.officialId);
  values.OfficialID = official.officialId;
  values.FullName = safeText_(official.fullName);
  values.Position = safeText_(official.position);
  values.DeviceLabel = 'Entered by admin';
  writeRows_(sheet, sheet.getLastRow() + 1, [ATTENDANCE_HEADERS.map(function (h) { return values[h]; })]);
  adminAudit_('SHIFT_ADD', 'Attendance', values.LogID, 'Shift', '', text, reason);
  return {};
}

function describeShift_(s) {
  return format_(s.timeIn, 'MMM d h:mm a') + ' to ' + (s.timeOut ? format_(s.timeOut, 'MMM d h:mm a') : '(no time out)') +
    ' at ' + s.timeInSite + (s.timeOutSite && s.timeOutSite !== s.timeInSite ? ' > ' + s.timeOutSite : '');
}

/* ===========================================================================
   6. REPORTS
   A shift counts on the day it started. Days Present counts dates, not shifts.
   =========================================================================== */

function adminMonthly_(a) {
  var month = String(a.month || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw userError_('Please choose a month.');
  var people = {};
  readOfficials_().forEach(function (o) {
    if (o.active) people[o.officialId] = newPerson_(o);
  });
  readShifts_().forEach(function (s) {
    if (s.day.slice(0, 7) !== month || s.status === 'Voided') return;
    if (a.siteName && s.timeInSite !== a.siteName) return;
    var p = people[s.officialId] || (people[s.officialId] = newPerson_(s));
    p.shifts.push({
      day: Number(s.day.slice(8)), timeIn: format_(s.timeIn, 'h:mm a'), timeOut: s.timeOut ? format_(s.timeOut, 'h:mm a') : '',
      nextDay: !!s.timeOut && ymd_(s.timeOut) !== s.day, hours: s.hours, status: s.status, site: s.timeInSite, sort: s.timeIn.getTime()
    });
  });
  var list = Object.keys(people).map(function (id) {
    var p = people[id];
    p.shifts.sort(function (x, y) { return x.sort - y.sort; });
    var days = {};
    p.shifts.forEach(function (s) {
      days[s.day] = true;
      p.totalHours += Number(s.hours) || 0;
      if (s.status === 'Missing Time Out') p.missing += 1;
      if (s.status === 'Corrected') p.corrected += 1;
      p.bySite[s.site] = (p.bySite[s.site] || 0) + 1;
      delete s.sort;
    });
    p.daysPresent = Object.keys(days).length;
    p.totalHours = Math.round(p.totalHours * 100) / 100;
    return p;
  }).filter(function (p) {
    return (!a.officialId || p.officialId === a.officialId) && (!a.siteName || p.shifts.length);
  }).sort(function (x, y) { return x.fullName.localeCompare(y.fullName); });

  var first = new Date(month + '-01T00:00:00+08:00');
  var parts = month.split('-').map(Number);
  return {
    month: month, monthLabel: format_(first, 'MMMM yyyy'), daysInMonth: new Date(Date.UTC(parts[0], parts[1], 0)).getUTCDate(),
    siteName: a.siteName || '', siteNames: readSites_().map(function (s) { return s.siteName; }),
    generated: formatFull_(new Date()), people: list
  };
}

function newPerson_(o) {
  return { officialId: o.officialId, fullName: o.fullName, position: o.position, shifts: [], daysPresent: 0, totalHours: 0, missing: 0, corrected: 0, bySite: {} };
}

/** Writes the monthly summary into the Reports tab, for the Treasurer to copy or export. */
function adminSaveSummary_(a) {
  var r = adminMonthly_({ month: a.month, siteName: a.siteName });
  var rows = [['Attendance Summary: ' + r.monthLabel + (r.siteName ? ' (' + r.siteName + ')' : '')].concat(['', '', '', '', '', '']).concat(r.siteNames.map(function () { return ''; }))];
  rows.push(['Official ID', 'Name', 'Position', 'Days Present', 'Total Hours', 'Missing Time Outs', 'Corrected'].concat(r.siteNames));
  r.people.forEach(function (p) {
    rows.push([p.officialId, safeText_(p.fullName), safeText_(p.position), p.daysPresent, p.totalHours, p.missing, p.corrected]
      .concat(r.siteNames.map(function (n) { return p.bySite[n] || 0; })));
  });
  var sheet = sheet_(SHEETS.REPORTS);
  sheet.clear();
  writeRows_(sheet, 1, rows);
  sheet.getRange(1, 1, 2, rows[0].length).setFontWeight('bold');
  return { rows: r.people.length };
}

/* ===========================================================================
   7. AUTOMATIC TASKS AND EDIT LOG
   =========================================================================== */

function flagMissingTimeOuts() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return;
  try {
    var settings = readSettings_();
    var now = new Date();
    var attSheet = sheet_(SHEETS.ATTENDANCE);
    readOfficials_().forEach(function (o) {
      if (!o.openLogId) return;
      var shift = findOpenShift_(attSheet, o);
      if (!shift) {
        clearOpenLog_(o.rowIndex);
      } else if (hoursBetween_(shift.timeIn, now) >= settings.MissingTimeOutHours) {
        markMissingTimeOut_(attSheet, shift.rowIndex, o.rowIndex, now, settings.MissingTimeOutHours, 'System (hourly check)');
      }
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function pruneOldBlockedAttempts() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return;
  try {
    var cutoff = Date.now() - readSettings_().BlockedLogRetentionDays * 86400000;
    var sheet = sheet_(SHEETS.BLOCKED);
    if (sheet.getLastRow() < 2) return;
    var stamps = sheet.getRange(2, BLK.Timestamp, sheet.getLastRow() - 1, 1).getValues();
    for (var i = stamps.length - 1; i >= 0; i--) {
      var when = toDate_(stamps[i][0]);
      if (when && when.getTime() < cutoff) sheet.deleteRow(i + 2);
    }
  } finally {
    lock.releaseLock();
  }
}

/** Copies the whole Sheet to a private Drive folder. Old copies are never deleted. */
function backupAttendanceData() {
  var props = PropertiesService.getScriptProperties();
  var folder = null;
  try {
    var id = props.getProperty('BACKUP_FOLDER_ID');
    folder = id ? DriveApp.getFolderById(id) : null;
    if (folder && folder.isTrashed()) folder = null;
  } catch (err) {
    folder = null;
  }
  if (!folder) {
    folder = DriveApp.createFolder('Barangay Poblacion Attendance Backups');
    props.setProperty('BACKUP_FOLDER_ID', folder.getId());
  }
  var name = 'Attendance Backup ' + format_(new Date(), 'yyyy-MM-dd HHmm');
  DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).makeCopy(name, folder);
  audit_('System', 'Backup', 'BACKUP', 'Spreadsheet', name, '', '', '', '');
  return name;
}

/** Google calls this when a person types in a cell. Changes made by this script do not trigger it. */
function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  var name = sheet.getName();
  if ([SHEETS.OFFICIALS, SHEETS.SITES, SHEETS.ATTENDANCE, SHEETS.AUDIT, SHEETS.SETTINGS].indexOf(name) === -1) return;
  var header = String(sheet.getRange(1, e.range.getColumn()).getValue());
  var secret = /Hash|Salt/.test(header);
  var single = e.range.getNumRows() === 1 && e.range.getNumColumns() === 1;
  var show = function (v) { return secret ? '(hidden)' : v === undefined || v === null ? '' : String(v); };
  audit_('Manual Edit', Session.getActiveUser().getEmail() || 'Sheet editor', 'CELL_EDIT', name,
    name + '!' + e.range.getA1Notation(), header, single ? show(e.oldValue) : '(several cells)', single ? show(e.value) : '(several cells)', '');
}

function logStructureChange(e) {
  if (!e || ['REMOVE_ROW', 'REMOVE_COLUMN', 'REMOVE_GRID', 'INSERT_ROW'].indexOf(String(e.changeType)) === -1) return;
  audit_('Manual Edit', (e.user && e.user.getEmail && e.user.getEmail()) || 'Sheet editor', String(e.changeType), 'Spreadsheet', '', '', '', '', '');
}

/* ===========================================================================
   8. HELPERS
   =========================================================================== */

function sheet_(name) {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
}

function readSettings_() {
  var out = {};
  DEFAULT_SETTINGS.forEach(function (r) { out[r[0]] = r[1]; });
  var sheet = sheet_(SHEETS.SETTINGS);
  if (sheet.getLastRow() < 2) return out;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().forEach(function (r) {
    var key = String(r[0]).trim();
    if (!(key in out)) return;
    if (typeof out[key] === 'number') {
      // A blank or mistyped number keeps the safe default instead of becoming 0.
      if (Number(r[1]) > 0) out[key] = Number(r[1]);
    } else if (typeof out[key] === 'boolean') {
      out[key] = String(r[1]).toUpperCase() === 'TRUE' ? true : String(r[1]).toUpperCase() === 'FALSE' ? false : out[key];
    } else {
      out[key] = String(r[1]);
    }
  });
  return out;
}

function readTable_(name, headers) {
  var sheet = sheet_(name);
  if (sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues();
}

function readOfficials_() {
  return readTable_(SHEETS.OFFICIALS, OFFICIAL_HEADERS).map(function (r, i) {
    var v = function (name) { return r[OFF[name] - 1]; };
    return {
      rowIndex: i + 2, officialId: String(v('OfficialID')).trim(), fullName: String(v('FullName')), position: String(v('Position')),
      committee: String(v('Committee')), homeSiteId: String(v('HomeSiteID')), active: v('Active') === true,
      pinSalt: String(v('PinSalt')), pinHash: String(v('PinHash')), failedPinCount: Number(v('FailedPinCount')) || 0,
      lockedUntil: toDate_(v('LockedUntil')), openLogId: String(v('OpenLogID')).trim(),
      device1Hash: String(v('Device1Hash')), device1Label: String(v('Device1Label')),
      device2Hash: String(v('Device2Hash')), device2Label: String(v('Device2Label')),
      pairCodeHash: String(v('PairCodeHash')), pairCodeExpiresAt: toDate_(v('PairCodeExpiresAt'))
    };
  }).filter(function (o) { return o.officialId; });
}

function findOfficial_(id) {
  return readOfficials_().filter(function (o) { return o.officialId === String(id || '').trim(); })[0] || null;
}

function readSites_() {
  return readTable_(SHEETS.SITES, SITE_HEADERS).map(function (r, i) {
    var v = function (name) { return r[SITE[name] - 1]; };
    return {
      rowIndex: i + 2, siteId: String(v('SiteID')).trim(), siteName: String(v('SiteName')).trim(),
      ipv4: String(v('IPv4')).trim(), ipv6Prefix: String(v('IPv6Prefix')).trim(),
      recordedAsn: String(v('RecordedASN')).trim(), recordedIsp: String(v('RecordedISP')), active: v('Active') === true,
      inCharge: splitCsv_(v('InChargeOfficialIDs')), backupDeviceHash: String(v('BackupDeviceHash')),
      backupDeviceLabel: String(v('BackupDeviceLabel')), backupPairCodeHash: String(v('BackupPairCodeHash')),
      backupPairExpiresAt: toDate_(v('BackupPairExpiresAt')), lastUpdated: toDate_(v('LastUpdated')), updatedBy: String(v('UpdatedBy'))
    };
  }).filter(function (s) { return s.siteId; });
}

function siteNameById_(id) {
  if (id === 'ROVING') return 'Roving';
  var s = readSites_().filter(function (x) { return x.siteId === id; })[0];
  return s ? s.siteName : '';
}

function shiftFromRow_(r, rowIndex) {
  var v = function (name) { return r[ATT[name] - 1]; };
  var timeIn = toDate_(v('TimeIn'));
  return {
    rowIndex: rowIndex, logId: String(v('LogID')), officialId: String(v('OfficialID')).trim(), fullName: String(v('FullName')),
    position: String(v('Position')), timeIn: timeIn, timeOut: toDate_(v('TimeOut')), timeInSite: String(v('TimeInSite')),
    timeOutSite: String(v('TimeOutSite')), hours: v('HoursWorked') === '' ? '' : Number(v('HoursWorked')), status: String(v('Status')),
    flags: String(v('Flags')), remarks: String(v('Remarks')), day: timeIn ? ymd_(timeIn) : ''
  };
}

function readShifts_() {
  return readTable_(SHEETS.ATTENDANCE, ATTENDANCE_HEADERS)
    .map(function (r, i) { return shiftFromRow_(r, i + 2); })
    .filter(function (s) { return s.logId && s.timeIn; });
}

/** The official's current open shift, or null. Also checks that the row really is theirs. */
function findOpenShift_(attSheet, official) {
  if (!official.openLogId || attSheet.getLastRow() < 2) return null;
  var cell = attSheet.getRange(2, ATT.LogID, attSheet.getLastRow() - 1, 1)
    .createTextFinder(official.openLogId).matchEntireCell(true).findNext();
  if (!cell) return null;
  var rowIndex = cell.getRow();
  var shift = shiftFromRow_(attSheet.getRange(rowIndex, 1, 1, ATTENDANCE_HEADERS.length).getValues()[0], rowIndex);
  return shift.officialId === official.officialId && shift.status === 'Open' && shift.timeIn ? shift : null;
}

function clearOpenLog_(officialRow) {
  sheet_(SHEETS.OFFICIALS).getRange(officialRow, OFF.OpenLogID).setValue('');
}

function markMissingTimeOut_(attSheet, attRow, officialRow, now, hours, actor) {
  updateCells_(attSheet, attRow, ATT, {
    Status: 'Missing Time Out', Remarks: 'No Time Out after ' + hours + ' hours', LastModifiedAt: now, LastModifiedBy: actor
  });
  clearOpenLog_(officialRow);
}

function updateCells_(sheet, row, cols, values) {
  Object.keys(values).forEach(function (name) { sheet.getRange(row, cols[name]).setValue(values[name]); });
}

function audit_(role, actor, type, targetType, targetId, field, oldValue, newValue, reason) {
  sheet_(SHEETS.AUDIT).appendRow(['AUD-' + shortId_(), new Date(), role, actor, type, targetType, targetId, field, oldValue, newValue, reason].map(function (v) {
    return typeof v === 'string' ? safeText_(v) : v;
  }));
}

/** Stops typed text such as "=IMPORTXML(...)" from running as a formula. */
function safeText_(value) {
  var s = String(value === undefined || value === null ? '' : value);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function pinProblem_(pin) {
  var s = String(pin || '');
  if (!/^\d{4,6}$/.test(s)) return 'The PIN must be 4 to 6 digits.';
  var up = true, down = true;
  for (var i = 1; i < s.length; i++) {
    if (Number(s[i]) !== Number(s[i - 1]) + 1) up = false;
    if (Number(s[i]) !== Number(s[i - 1]) - 1) down = false;
  }
  var easy = /^(\d)\1+$/.test(s) || up || down || /^(\d\d)\1+$/.test(s) || /^(\d\d\d)\1$/.test(s) ||
    /^(\d)\1(\d)\2((\d)\4)?$/.test(s) || /^(19|20)\d\d$/.test(s) || ['2580', '0852', '1357', '2468', '1004'].indexOf(s) !== -1;
  return easy ? 'That PIN is too easy to guess. Avoid repeats, sequences like 1234, and years.' : '';
}

function hmac_(text) {
  var pepper = PropertiesService.getScriptProperties().getProperty('APP_PEPPER');
  if (!pepper) throw new Error('APP_PEPPER is missing. Run setupAttendance.');
  return Utilities.computeHmacSha256Signature(text, pepper, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function constantTimeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function randomHex_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function shortId_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 16).toUpperCase();
}

function newLogId_(when, officialId) {
  return 'LOG-' + format_(when, 'yyyyMMdd') + '-' + officialId + '-' + shortId_().slice(0, 12);
}

/** Letters and digits that are hard to mix up (no 0/O, 1/I/L). */
function randomCode_(length) {
  var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var hex = randomHex_();
  var out = '';
  for (var i = 0; i < length; i++) out += alphabet.charAt(parseInt(hex.substr(i * 6, 4), 16) % alphabet.length);
  return out;
}

function isPublicIPv4_(value) {
  var s = String(value).trim();
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(s)) return false;
  var o = s.split('.').map(Number);
  if (o.some(function (n) { return n > 255; })) return false;
  return !(o[0] === 0 || o[0] === 10 || o[0] === 127 || o[0] >= 224 || (o[0] === 172 && o[1] >= 16 && o[1] <= 31) ||
    (o[0] === 192 && o[1] === 168) || (o[0] === 169 && o[1] === 254) || (o[0] === 100 && o[1] >= 64 && o[1] <= 127));
}

/** Accepts a full IPv6 address or a prefix. Returns e.g. "2001:4450:812a:4f00::/64", or null. */
function normalizeIPv6Prefix_(value, defaultLength) {
  var m = /^([0-9a-f:]+)(?:\/(\d{1,3}))?$/i.exec(String(value).trim());
  if (!m) return null;
  var length = Number(m[2] || defaultLength || 64);
  if (length < 48 || length > 64) return null;
  var halves = m[1].toLowerCase().split('::');
  if (halves.length > 2) return null;
  var left = halves[0] ? halves[0].split(':') : [];
  var right = halves[1] ? halves[1].split(':') : [];
  var gap = 8 - left.length - right.length;
  if (halves.length === 1 ? gap !== 0 : gap < 1) return null;
  var groups = left.concat(halves.length === 2 ? new Array(gap + 1).join('0,').split(',').slice(0, gap) : [], right);
  if (groups.some(function (g) { return !/^[0-9a-f]{1,4}$/.test(g); })) return null;
  var nums = groups.map(function (g) { return parseInt(g, 16); });
  if (nums[0] < 0x2000 || nums[0] > 0x3fff) return null; // public IPv6 starts with 2 or 3
  if (length < 64) nums[3] = nums[3] & (0xffff << (64 - length));
  var kept = nums.slice(0, 4);
  while (kept.length && kept[kept.length - 1] === 0) kept.pop();
  return kept.map(function (n) { return n.toString(16); }).join(':') + '::/' + length;
}

function splitCsv_(value) {
  return String(value || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

function addFlag_(flags, flag) {
  if (flags.indexOf(flag) === -1) flags.push(flag);
}

function toDate_(value) {
  if (Object.prototype.toString.call(value) !== '[object Date]' || isNaN(value.getTime())) return null;
  return value;
}

function hoursBetween_(a, b) {
  return (b.getTime() - a.getTime()) / 3600000;
}

function roundHours_(h) {
  return Math.max(0, Math.round(h * 100) / 100);
}

function format_(date, pattern) {
  return Utilities.formatDate(date, TIMEZONE, pattern);
}

function formatFull_(date) {
  return format_(date, 'MMM d, yyyy') + ' \u00b7 ' + format_(date, 'h:mm a');
}

function ymd_(date) {
  return format_(date, 'yyyy-MM-dd');
}

function manilaMidnight_(date) {
  return new Date(ymd_(date) + 'T00:00:00+08:00');
}

function inputTime_(date) {
  return date ? format_(date, 'yyyy-MM-dd') + 'T' + format_(date, 'HH:mm') : '';
}

/** Reads "2027-01-05T08:00" as Manila time. If the minute was not changed, keeps the original seconds. */
function keepSeconds_(text, original) {
  var s = String(text || '');
  if (!s) return null;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s)) throw userError_('Please check the date and time.');
  if (original && inputTime_(original) === s) return original;
  return new Date(s + ':00+08:00');
}
