/**
 * Barangay Poblacion Attendance - the officials' page.
 * Loading > (register this phone once) > name > PIN > Time In or Time Out > receipt.
 * The server decides everything. This page only shows what it answers, and uses
 * textContent only, so names can never run as code.
 */
(function () {
  const setBoth = window.BpAttendanceApi.setBoth;
  const LAST_OFFICIAL_KEY = 'bp_last_official_id';
  const INACTIVITY_TIMEOUT_MS = 45000;
  const RETRYABLE_ERROR_CODES = new Set([
    'OFFLINE',
    'TIMEOUT',
    'NETWORK_ERROR',
    'SERVER_PROBLEM',
    'SERVER_BUSY',
    'SERVER_ERROR'
  ]);
  const state = {
    currentScreen: 'loading',
    officials: [],
    selectedOfficial: null,
    pin: '',
    siteName: '',
    submitting: false,
    resetTimer: null,
    inactivityTimer: null,
    pendingSubmit: null,
    // 'personal' or 'backup', as reported by the server.
    // A shared backup phone never remembers who used it last.
    deviceMode: 'personal'
  };

  const els = {
    wifiDot: document.getElementById('wifiDot'),
    siteMeta: document.getElementById('siteMeta'),
    testNotice: document.getElementById('testNotice'),
    screenLoading: document.getElementById('screenLoading'),
    screenBlocked: document.getElementById('screenBlocked'),
    screenInApp: document.getElementById('screenInApp'),
    screenIosInstall: document.getElementById('screenIosInstall'),
    screenRegister: document.getElementById('screenRegister'),
    screenRegistered: document.getElementById('screenRegistered'),
    inChargeLink: document.getElementById('inChargeLink'),
    registerForm: document.getElementById('registerForm'),
    pairCode: document.getElementById('pairCode'),
    registerPin: document.getElementById('registerPin'),
    registerError: document.getElementById('registerError'),
    btnRegister: document.getElementById('btnRegister'),
    registeredName: document.getElementById('registeredName'),
    installTip: document.getElementById('installTip'),
    btnRegisteredDone: document.getElementById('btnRegisteredDone'),
    screenSelectName: document.getElementById('screenSelectName'),
    screenPin: document.getElementById('screenPin'),
    screenAction: document.getElementById('screenAction'),
    screenConfirm: document.getElementById('screenConfirm'),
    blockedTitle: document.getElementById('blockedTitle'),
    blockedMessageFil: document.getElementById('blockedMessageFil'),
    blockedMessageEn: document.getElementById('blockedMessageEn'),
    btnRetryNetwork: document.getElementById('btnRetryNetwork'),
    officialSearch: document.getElementById('officialSearch'),
    officialList: document.getElementById('officialList'),
    selectedOfficialName: document.getElementById('selectedOfficialName'),
    selectedOfficialMeta: document.getElementById('selectedOfficialMeta'),
    btnChangeOfficial: document.getElementById('btnChangeOfficial'),
    pinDisplay: document.getElementById('pinDisplay'),
    pinCountLabel: document.getElementById('pinCountLabel'),
    pinKeypad: document.getElementById('pinKeypad'),
    authError: document.getElementById('authError'),
    btnContinue: document.getElementById('btnContinue'),
    pinHelperText: document.getElementById('pinHelperText'),
    actionOfficialName: document.getElementById('actionOfficialName'),
    actionOfficialMeta: document.getElementById('actionOfficialMeta'),
    staleShiftNotice: document.getElementById('staleShiftNotice'),
    openShiftInfo: document.getElementById('openShiftInfo'),
    openShiftTime: document.getElementById('openShiftTime'),
    openShiftSite: document.getElementById('openShiftSite'),
    actionError: document.getElementById('actionError'),
    btnTimeIn: document.getElementById('btnTimeIn'),
    btnTimeOut: document.getElementById('btnTimeOut'),
    btnBackToAuth: document.getElementById('btnBackToAuth'),
    confirmCheckCircle: document.getElementById('confirmCheckCircle'),
    confirmTitle: document.getElementById('confirmTitle'),
    confirmOfficial: document.getElementById('confirmOfficial'),
    confirmTime: document.getElementById('confirmTime'),
    confirmSite: document.getElementById('confirmSite'),
    confirmHoursRow: document.getElementById('confirmHoursRow'),
    confirmHours: document.getElementById('confirmHours'),
    confirmResetNote: document.getElementById('confirmResetNote'),
    btnDone: document.getElementById('btnDone')
  };

  function formatOfficialHours(hoursDecimal) {
    const totalMins = Math.max(0, Math.round(Number(hoursDecimal || 0) * 60));
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    const hrWord = hrs === 1 ? 'hr' : 'hrs';
    return [hrs + ' oras ' + mins + ' min', hrs + ' ' + hrWord + ' ' + mins + ' min'];
  }

  function formatSiteLabel(timeInSite, timeOutSite) {
    const inSite = String(timeInSite || '').trim();
    const outSite = String(timeOutSite || '').trim();
    if (!outSite || inSite === outSite) return inSite || outSite;
    return inSite + ' \u2192 ' + outSite;
  }

  function setGiantButtonLabel(btn, primaryText, secondaryText) {
    btn.textContent = '';
    const line1 = document.createElement('span');
    line1.className = 'bp-btn-giant-primary';
    line1.textContent = primaryText;
    const line2 = document.createElement('span');
    line2.className = 'bp-btn-giant-secondary';
    line2.textContent = secondaryText;
    btn.appendChild(line1);
    btn.appendChild(line2);
  }

  function getBlockedScreenTitle(code) {
    if (code === 'WIFI_BLOCKED') {
      return ['Kailangan ng Barangay WiFi', 'Barangay WiFi needed'];
    }
    if (code === 'WRONG_BUILDING') return ['Ibang gusali ito', 'Different building'];
    if (code === 'OFFLINE' || code === 'NETWORK_ERROR' || code === 'TIMEOUT') {
      return ['Walang koneksyon', 'No internet'];
    }
    return ['May problema sa server', 'Server problem'];
  }

  function clearInactivityTimer() {
    if (state.inactivityTimer) {
      clearTimeout(state.inactivityTimer);
      state.inactivityTimer = null;
    }
  }

  function resetInactivityTimer() {
    clearInactivityTimer();
    // Only arm the timer when there is something to clear: a PIN being typed,
    // an error on screen, the Time In/Out screen, or a name left on a shared device.
    // (An idle PIN screen on a personal phone with no digits needs no timer.)
    const pinScreenNeedsTimer =
      state.currentScreen === 'pin' &&
      (state.pin.length > 0 || !els.authError.hidden || state.deviceMode === 'backup');
    if (state.currentScreen === 'action' || pinScreenNeedsTimer) {
      state.inactivityTimer = setTimeout(() => {
        // Clear the PIN and any pending action. On a personal phone, keep the
        // selected name and return to the PIN screen; on a shared backup device,
        // go back to the name list so the next person starts fresh.
        resetToStart();
      }, INACTIVITY_TIMEOUT_MS);
    }
  }

  function showScreen(name) {
    state.currentScreen = name;
    els.screenLoading.hidden = name !== 'loading';
    els.screenBlocked.hidden = name !== 'blocked';
    els.screenInApp.hidden = name !== 'inApp';
    els.screenIosInstall.hidden = name !== 'iosInstall';
    els.screenRegister.hidden = name !== 'register';
    els.screenRegistered.hidden = name !== 'registered';
    els.screenSelectName.hidden = name !== 'selectName';
    els.screenPin.hidden = name !== 'pin';
    els.screenAction.hidden = name !== 'action';
    els.screenConfirm.hidden = name !== 'confirm';
    resetInactivityTimer();
  }

  function showBlocked(res) {
    setWifiStatus('blocked', res.code === 'WIFI_BLOCKED' ? 'Walang WiFi' : 'May Problema');
    setBoth(els.blockedTitle, ...getBlockedScreenTitle(res.code));
    els.blockedMessageFil.textContent = res.messageFil || 'May problema sa server. Subukan muli.';
    els.blockedMessageEn.textContent = res.messageEn || 'Server problem. Please try again.';
    els.inChargeLink.hidden = res.code !== 'WIFI_BLOCKED';
    showScreen('blocked');
  }

  function setWifiStatus(status, label) {
    els.wifiDot.classList.remove('is-connected', 'is-blocked');
    if (status === 'connected') els.wifiDot.classList.add('is-connected');
    if (status === 'blocked') els.wifiDot.classList.add('is-blocked');
    els.siteMeta.textContent = label;
  }

  function buildKeypad() {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Del'];
    els.pinKeypad.textContent = '';
    keys.forEach((key) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.key = key;

      if (key === 'Clear') {
        btn.className = 'bp-key bp-key-util';
        btn.setAttribute('aria-label', 'Burahin Lahat / Clear');
        const line1 = document.createElement('span');
        line1.className = 'bp-key-clear-fil';
        line1.textContent = 'Burahin Lahat';
        const line2 = document.createElement('span');
        line2.className = 'bp-key-clear-en';
        line2.textContent = 'Clear';
        btn.appendChild(line1);
        btn.appendChild(line2);
      } else if (key === 'Del') {
        btn.className = 'bp-key bp-key-util';
        btn.setAttribute('aria-label', 'Delete last digit');
        const icon = document.createElement('span');
        icon.className = 'bp-key-del';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = '⌫';
        btn.appendChild(icon);
      } else {
        btn.className = 'bp-key';
        btn.setAttribute('aria-label', 'Digit ' + key);
        btn.textContent = key;
      }

      els.pinKeypad.appendChild(btn);
    });
  }

  function flashKeypadButton(key) {
    const btn = els.pinKeypad.querySelector('button[data-key="' + key + '"]');
    if (!btn) return;
    btn.classList.add('is-pressed');
    window.setTimeout(() => btn.classList.remove('is-pressed'), 140);
  }

  function handleKeyPress(key) {
    flashKeypadButton(key);
    els.authError.hidden = true;
    if (key === 'Clear') {
      state.pin = '';
    } else if (key === 'Del') {
      state.pin = state.pin.slice(0, -1);
    } else if (state.pin.length < 6) {
      state.pin += key;
    }
    renderPin();
    resetInactivityTimer();
  }

  function renderPin() {
    els.pinDisplay.textContent = '';
    for (let i = 0; i < 6; i++) {
      const dot = document.createElement('span');
      dot.className = i < state.pin.length ? 'bp-pin-dot is-filled' : 'bp-pin-dot';
      els.pinDisplay.appendChild(dot);
    }
    els.pinCountLabel.textContent = state.pin.length + ' / 6';
    const ready = Boolean(state.selectedOfficial) && state.pin.length >= 4 && !state.submitting;
    els.btnContinue.disabled = !ready;
    els.pinHelperText.hidden = state.pin.length >= 4;
  }

  function renderOfficialList(filterText) {
    const q = String(filterText || '').trim().toLowerCase();
    els.officialList.textContent = '';

    const filtered = state.officials.filter((o) => {
      if (!q) return true;
      return (
        o.fullName.toLowerCase().includes(q) ||
        o.officialId.toLowerCase().includes(q) ||
        o.position.toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      const li = document.createElement('li');
      li.className = 'bp-list-item';
      setBoth(li, 'Walang tugmang pangalan', 'No match');
      els.officialList.appendChild(li);
      return;
    }

    filtered.forEach((o) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bp-list-item';

      const nameEl = document.createElement('span');
      nameEl.className = 'bp-selected-name';
      nameEl.textContent = o.fullName;

      const metaEl = document.createElement('span');
      metaEl.className = 'bp-meta';
      metaEl.textContent = o.position + ' · ' + o.officialId;

      btn.appendChild(nameEl);
      btn.appendChild(metaEl);
      btn.addEventListener('click', () => selectOfficial(o));
      li.appendChild(btn);
      els.officialList.appendChild(li);
    });
  }

  function selectOfficial(official) {
    state.selectedOfficial = official;
    state.pin = '';
    els.officialSearch.value = '';
    els.authError.hidden = true;
    els.selectedOfficialName.textContent = official.fullName;
    els.selectedOfficialMeta.textContent = official.position + ' · ' + official.officialId;
    els.btnChangeOfficial.hidden = state.officials.length < 2;
    if (state.deviceMode !== 'backup') {
      try {
        localStorage.setItem(LAST_OFFICIAL_KEY, official.officialId);
      } catch {}
    }
    renderPin();
    showScreen('pin');
  }

  function openNamePicker() {
    state.selectedOfficial = null;
    state.pin = '';
    els.officialSearch.value = '';
    els.authError.hidden = true;
    try {
      localStorage.removeItem(LAST_OFFICIAL_KEY);
    } catch {}
    renderOfficialList('');
    showScreen('selectName');
  }

  async function initNetworkAndRoster() {
    showScreen('loading');
    setWifiStatus('loading', 'Checking WiFi…');

    let lastOfficialId = '';
    try {
      lastOfficialId = localStorage.getItem(LAST_OFFICIAL_KEY) || '';
    } catch {}

    const res = await window.BpAttendanceApi.callAttendanceApi({
      action: 'getOfficials',
      lastOfficialId
    });

    if (!res.ok) {
      showBlocked(res);
      return;
    }

    state.siteName = res.siteName || 'Barangay WiFi';
    state.officials = Array.isArray(res.officials) ? res.officials : [];
    setWifiStatus('connected', state.siteName);
    els.testNotice.hidden = !res.testMode;

    if (res.deviceRegistered === false) {
      startRegistration();
      return;
    }
    state.deviceMode = res.deviceMode === 'backup' ? 'backup' : 'personal';

    // A registered personal phone only ever receives its owner's name.
    const remembered = state.deviceMode === 'backup'
      ? null
      : state.officials.length === 1
        ? state.officials[0]
        : state.officials.find((o) => o.officialId === lastOfficialId);
    if (remembered) {
      selectOfficial(remembered);
    } else {
      openNamePicker();
    }
  }

  // ---- Registering this phone ----

  function startRegistration() {
    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const isInstalled = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    els.installTip.hidden = isIos || isInstalled;
    els.registerForm.reset();
    els.registerError.hidden = true;
    if (/FBAN|FBAV|FB_IAB|Messenger|Instagram/.test(ua)) showScreen('inApp');
    else if (isIos && !isInstalled) showScreen('iosInstall');
    else showScreen('register');
  }

  async function phoneLabel() {
    const ua = navigator.userAgent;
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return 'iPad';
    try {
      const info = await navigator.userAgentData.getHighEntropyValues(['model']);
      if (info.model) return info.model;
    } catch {}
    return /Android/.test(ua) ? 'Android phone' : 'Computer';
  }

  async function handleRegister(e) {
    e.preventDefault();
    if (state.submitting) return;
    const pairCode = els.pairCode.value.replace(/[^a-z0-9]/gi, '').toUpperCase();
    const pin = els.registerPin.value.trim();
    if (pairCode.length !== 6 || (pin && !/^\d{4,6}$/.test(pin))) {
      setBoth(els.registerError, 'Ilagay ang 6-character code at ang iyong PIN.', 'Enter the 6-character code and your PIN.');
      els.registerError.hidden = false;
      return;
    }
    state.submitting = true;
    els.registerError.hidden = true;
    els.btnRegister.disabled = true;
    setBoth(els.btnRegister, 'Nirerehistro…', 'Registering…');
    const res = await window.BpAttendanceApi.callAttendanceApi({
      action: 'registerDevice', pairCode, pin, deviceLabel: await phoneLabel()
    });
    state.submitting = false;
    els.btnRegister.disabled = false;
    setBoth(els.btnRegister, 'Irehistro', 'Register');
    if (!res.ok) {
      setBoth(els.registerError, res.messageFil, res.messageEn);
      els.registerError.hidden = false;
      return;
    }
    els.registerForm.reset();
    els.registeredName.textContent = res.deviceMode === 'backup' ? 'Backup phone · ' + res.fullName : res.fullName;
    showScreen('registered');
  }

  async function handleContinue() {
    if (!state.selectedOfficial || state.pin.length < 4 || state.submitting) return;
    state.submitting = true;
    els.authError.hidden = true;
    els.btnContinue.disabled = true;
    setBoth(els.btnContinue, 'Sinusuri…', 'Checking…');

    const res = await window.BpAttendanceApi.callAttendanceApi({
      action: 'getStatus',
      officialId: state.selectedOfficial.officialId,
      pin: state.pin
    });

    state.submitting = false;
    setBoth(els.btnContinue, 'Magpatuloy', 'Continue');
    renderPin();

    if (!res.ok) {
      if (['WIFI_BLOCKED', 'OFFLINE', 'NETWORK_ERROR', 'TIMEOUT', 'SERVER_PROBLEM', 'WRONG_BUILDING'].includes(res.code)) {
        showBlocked(res);
        return;
      }
      if (res.code === 'DEVICE_UNREGISTERED') {
        startRegistration();
        return;
      }
      setBoth(els.authError, res.messageFil, res.messageEn);
      els.authError.hidden = false;
      state.pin = '';
      renderPin();
      resetInactivityTimer();
      return;
    }

    state.pendingSubmit = null;
    state.deviceMode = res.deviceMode === 'backup' ? 'backup' : 'personal';
    if (state.deviceMode === 'backup') {
      try {
        localStorage.removeItem(LAST_OFFICIAL_KEY);
      } catch {}
    }

    els.actionOfficialName.textContent = res.official.fullName;
    els.actionOfficialMeta.textContent =
      res.official.position + ' · ' + res.official.officialId + ' · ' + (res.siteName || state.siteName);
    els.staleShiftNotice.hidden = !res.staleShiftFlagged;
    els.actionError.hidden = true;

    if (res.hasOpenShift && res.openShift) {
      els.openShiftInfo.hidden = false;
      els.openShiftTime.textContent = res.openShift.timeInFormatted;
      els.openShiftSite.textContent = 'sa ' + res.openShift.timeInSite;
      els.btnTimeIn.hidden = true;
      els.btnTimeOut.hidden = false;
    } else {
      els.openShiftInfo.hidden = true;
      els.btnTimeIn.hidden = false;
      els.btnTimeOut.hidden = true;
    }

    showScreen('action');
  }

  async function submitAttendance(actionType) {
    if (state.submitting || !state.selectedOfficial) return;
    state.submitting = true;
    els.actionError.hidden = true;
    const activeBtn = actionType === 'timeIn' ? els.btnTimeIn : els.btnTimeOut;
    activeBtn.disabled = true;
    setGiantButtonLabel(activeBtn, 'Nagsi-save…', 'Saving…');

    // Reuse the same requestId if retrying the same action/official after a network error or timeout
    let requestId;
    if (
      state.pendingSubmit &&
      state.pendingSubmit.actionType === actionType &&
      state.pendingSubmit.officialId === state.selectedOfficial.officialId
    ) {
      requestId = state.pendingSubmit.requestId;
    } else {
      requestId = window.BpAttendanceApi.generateRequestId();
      state.pendingSubmit = {
        actionType,
        officialId: state.selectedOfficial.officialId,
        requestId
      };
    }

    const res = await window.BpAttendanceApi.callAttendanceApi({
      action: actionType,
      officialId: state.selectedOfficial.officialId,
      pin: state.pin,
      requestId
    });

    state.submitting = false;
    activeBtn.disabled = false;
    if (actionType === 'timeIn') {
      setGiantButtonLabel(activeBtn, 'MAG-TIME IN', 'TIME IN');
    } else {
      setGiantButtonLabel(activeBtn, 'MAG-TIME OUT', 'TIME OUT');
    }

    if (!res.ok) {
      if (res.code === 'WIFI_BLOCKED') {
        // Keep pendingSubmit out: nothing reached the server, so the next try is a new one.
        state.pendingSubmit = null;
        state.pin = '';
        showBlocked(res);
        return;
      }
      if (!RETRYABLE_ERROR_CODES.has(res.code)) {
        state.pendingSubmit = null;
      }
      setBoth(els.actionError, res.messageFil, res.messageEn);
      els.actionError.hidden = false;
      resetInactivityTimer();
      return;
    }

    // Clear pending requestId only after success
    state.pendingSubmit = null;

    const isTimeIn = res.action === 'TIME_IN';
    els.confirmCheckCircle.classList.toggle('is-timeout', !isTimeIn);
    if (isTimeIn) setBoth(els.confirmTitle, 'Matagumpay ang Time In!', 'Time In recorded');
    else setBoth(els.confirmTitle, 'Matagumpay ang Time Out!', 'Time Out recorded');
    setBoth(els.confirmOfficial, res.fullName, res.position);
    els.confirmTime.classList.toggle('is-range', !isTimeIn);
    els.confirmTime.textContent = isTimeIn
      ? res.timestampFormatted
      : 'Time In ' + (res.timeInShort || res.timeInFormatted) + '\nTime Out ' + (res.timeOutShort || res.timeOutFormatted);
    els.confirmSite.textContent = isTimeIn
      ? res.siteName
      : formatSiteLabel(res.timeInSite, res.timeOutSite);

    if (!isTimeIn && typeof res.hoursWorked === 'number') {
      els.confirmHoursRow.hidden = false;
      setBoth(els.confirmHours, ...formatOfficialHours(res.hoursWorked));
    } else {
      els.confirmHoursRow.hidden = true;
    }

    let secondsLeft = res.deviceMode === 'backup' ? 6 : 8;
    const updateResetNote = () => {
      setBoth(els.confirmResetNote, 'Babalik sa simula sa loob ng ' + secondsLeft + ' segundo', 'Returning to start in ' + secondsLeft + 's');
    };
    updateResetNote();
    showScreen('confirm');

    if (state.resetTimer) clearInterval(state.resetTimer);
    state.resetTimer = setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        clearInterval(state.resetTimer);
        resetToStart();
      } else {
        updateResetNote();
      }
    }, 1000);
  }

  function resetToStart() {
    if (state.resetTimer) {
      clearInterval(state.resetTimer);
      state.resetTimer = null;
    }
    clearInactivityTimer();
    state.pendingSubmit = null;
    state.pin = '';
    els.authError.hidden = true;
    els.actionError.hidden = true;
    if (state.selectedOfficial && state.deviceMode !== 'backup') {
      renderPin();
      showScreen('pin');
    } else {
      openNamePicker();
    }
  }

  // Reset 45s inactivity timer on any user interaction while on PIN or action screen
  ['pointerdown', 'keydown', 'click'].forEach((evtName) => {
    window.addEventListener(
      evtName,
      () => {
        if (state.currentScreen === 'pin' || state.currentScreen === 'action') {
          resetInactivityTimer();
        }
      },
      { passive: true }
    );
  });

  // Event delegation on keypad container (reliable mouse & touch clicks)
  els.pinKeypad.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-key]');
    if (!btn) return;
    handleKeyPress(btn.dataset.key);
  });

  // Physical keyboard + numpad support while PIN screen is active
  window.addEventListener('keydown', (e) => {
    if (state.currentScreen !== 'pin') return;
    const active = document.activeElement;
    const tag = active && active.tagName ? active.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (active && active.isContentEditable)) {
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      handleKeyPress(e.key);
      return;
    }
    if (/^Numpad[0-9]$/.test(e.code)) {
      e.preventDefault();
      handleKeyPress(e.code.slice(6));
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      handleKeyPress('Del');
      return;
    }
    if (e.key === 'Escape' || e.key === 'Delete') {
      e.preventDefault();
      handleKeyPress('Clear');
      return;
    }
    if (e.key === 'Enter' || e.code === 'NumpadEnter') {
      if (state.selectedOfficial && state.pin.length >= 4 && state.pin.length <= 6 && !state.submitting) {
        e.preventDefault();
        handleContinue();
      }
    }
  });

  buildKeypad();
  els.btnRetryNetwork.addEventListener('click', initNetworkAndRoster);
  els.officialSearch.addEventListener('input', (e) => renderOfficialList(e.target.value));
  els.btnChangeOfficial.addEventListener('click', openNamePicker);
  els.btnContinue.addEventListener('click', handleContinue);
  els.btnTimeIn.addEventListener('click', () => submitAttendance('timeIn'));
  els.btnTimeOut.addEventListener('click', () => submitAttendance('timeOut'));
  els.btnBackToAuth.addEventListener('click', resetToStart);
  els.btnDone.addEventListener('click', resetToStart);
  els.registerForm.addEventListener('submit', handleRegister);
  els.btnRegisteredDone.addEventListener('click', initNetworkAndRoster);

  // One-shot startup load (no polling loop)
  initNetworkAndRoster();
})();
