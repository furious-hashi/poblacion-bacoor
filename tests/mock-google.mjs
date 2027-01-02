/**
 * A small stand-in for Google Sheets and Apps Script, so the real Attendance.gs can be
 * tested on any computer with Node. Like the real thing, it turns number-like text into
 * numbers unless the column is formatted as plain text.
 */
import vm from 'node:vm';
import fs from 'node:fs';
import crypto from 'node:crypto';

class Sheet {
  constructor(name) { this.name = name; this.cells = []; this.formats = {}; this.protections = []; }
  getName() { return this.name; }
  getMaxRows() { return 1000; }
  getLastRow() {
    let i = this.cells.length;
    while (i && !(this.cells[i - 1] || []).some((v) => v !== '' && v !== undefined)) i--;
    return i;
  }
  put(r, c, v) {
    if (v === undefined || v === null) v = '';
    if (typeof v === 'number' && Number.isNaN(v)) throw new Error(`NaN written to ${this.name} R${r}C${c}`);
    if (typeof v === 'string') {
      if (v.startsWith("'")) v = v.slice(1);
      else if (v.startsWith('=')) throw new Error(`Formula injected into ${this.name}: ${v}`);
      else if (this.formats[c] !== '@' && v.trim() !== '' && !Number.isNaN(Number(v))) v = Number(v);
    }
    while (this.cells.length < r) this.cells.push([]);
    this.cells[r - 1][c - 1] = v;
  }
  get(r, c) { return this.cells[r - 1]?.[c - 1] ?? ''; }
  appendRow(row) { const r = this.getLastRow() + 1; row.forEach((v, i) => this.put(r, i + 1, v)); }
  deleteRow(r) { this.cells.splice(r - 1, 1); }
  clear() { this.cells = []; }
  setFrozenRows() {}
  getProtections() { return this.protections; }
  protect() { const p = { setDescription: () => p, setWarningOnly: () => p }; this.protections.push(p); return p; }
  getRange(r, c, rows = 1, cols = 1) {
    if (typeof r === 'string') { c = r.charCodeAt(0) - 64; r = 2; rows = 999; }
    const sheet = this;
    const range = {
      getRow: () => r, getColumn: () => c, getNumRows: () => rows, getNumColumns: () => cols, getSheet: () => sheet,
      getA1Notation: () => String.fromCharCode(64 + c) + r,
      getValue: () => sheet.get(r, c),
      getValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => sheet.get(r + i, c + j))),
      setValue(v) { sheet.put(r, c, v); return range; },
      setValues(values) {
        if (values.length !== rows || values.some((x) => x.length !== cols)) throw new Error(`Size mismatch in ${sheet.name}`);
        values.forEach((row, i) => row.forEach((v, j) => sheet.put(r + i, c + j, v)));
        return range;
      },
      setNumberFormat(f) { for (let j = 0; j < cols; j++) sheet.formats[c + j] = f; return range; },
      setFontWeight: () => range,
      createTextFinder: (text) => ({
        matchEntireCell() { return this; },
        findNext() {
          for (let i = 0; i < rows; i++) if (String(sheet.get(r + i, c)).toLowerCase() === text.toLowerCase()) return sheet.getRange(r + i, c);
          return null;
        }
      })
    };
    return range;
  }
}

export function createGoogle({ file }) {
  const sheets = {};
  const props = {};
  const cache = new Map();
  const triggers = [];
  const backups = [];
  let offset = 0;
  let locked = false;

  // Lets a test move the clock without waiting.
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(Date.now() + offset); }
    static now() { return Date.now() + offset; }
  }
  const spreadsheet = {
    getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = new Sheet(n)),
    setSpreadsheetTimeZone(tz) { if (tz !== 'Asia/Manila') throw new Error('Wrong time zone'); }, getId: () => 'SHEET'
  };
  const bytes = (buf) => [...new Int8Array(buf)];
  const formatDate = (d, tz, pattern) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(d).map((x) => [x.type, x.value]));
    const month = (style) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: style }).format(d);
    const h = Number(p.hour);
    return pattern.replace(/yyyy|MMMM|MMM|MM|dd|d|HH|h|mm|ss|a/g, (t) => ({
      yyyy: p.year, MMMM: month('long'), MMM: month('short'), MM: p.month, dd: p.day, d: String(Number(p.day)),
      HH: p.hour, h: String(h % 12 || 12), mm: p.minute, ss: p.second, a: h < 12 ? 'AM' : 'PM'
    })[t]);
  };
  const triggerBuilder = (handler) => {
    const b = { create: () => { const t = { getHandlerFunction: () => handler }; triggers.push(t); return t; } };
    for (const m of ['timeBased', 'everyHours', 'onWeekDay', 'atHour', 'onMonthDay', 'forSpreadsheet', 'onChange']) b[m] = () => b;
    return b;
  };
  const folder = { getId: () => 'FOLDER', isTrashed: () => false };

  const context = vm.createContext({
    Date: FakeDate,
    console: { log() {}, error(...a) { context.__errors.push(a.map(String).join(' ')); } },
    __errors: [],
    SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, flush() {}, ProtectionType: { SHEET: 'SHEET' } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => { let mine = false; return { tryLock() { if (locked) return false; locked = mine = true; return true; }, releaseLock() { if (mine) locked = mine = false; } }; } },
    CacheService: { getScriptCache: () => ({
      get: (k) => { const hit = cache.get(k); return hit && hit.until > FakeDate.now() ? hit.v : null; },
      put: (k, v, s) => cache.set(k, { v, until: FakeDate.now() + s * 1000 }), remove: (k) => cache.delete(k)
    }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'ict@example.com' }), getActiveUser: () => ({ getEmail: () => '' }) },
    Utilities: {
      Charset: { UTF_8: 1 }, getUuid: () => crypto.randomUUID(), formatDate,
      computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest())
    },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: (s) => ({ setMimeType: () => s }) },
    ScriptApp: { WeekDay: { MONDAY: 1 }, newTrigger: triggerBuilder, getProjectTriggers: () => [...triggers], deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1) },
    DriveApp: { createFolder: () => folder, getFolderById: () => folder, getFileById: () => ({ makeCopy: (n) => backups.push(n) }) }
  });
  vm.runInContext(fs.readFileSync(file, 'utf8'), context);

  return {
    gs: context, sheets, props, triggers, backups,
    errors: context.__errors,
    isLocked: () => locked,
    travel: (hours) => { offset += hours * 3600000; },
    now: () => new FakeDate(),
    post: (body) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body) } })),
    admin: (name, args) => JSON.parse(JSON.stringify(context.adminCall(name, args)))
  };
}
