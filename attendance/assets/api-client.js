/**
 * Barangay Poblacion Attendance - talks to the website's own Cloudflare Functions.
 * Always resolves to an object, never throws.
 */
(function (global) {
  const API_ENDPOINT = '/api/attendance';
  const TIMEOUT_MS = 25000;

  function generateRequestId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'req-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  async function callAttendanceApi(payload, endpoint = API_ENDPOINT) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        ok: false,
        code: 'OFFLINE',
        messageFil: 'Walang koneksyon sa internet. Kumonekta sa WiFi ng Barangay at subukan muli.',
        messageEn: 'No internet connection. Please connect to Barangay WiFi and try again.'
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      let data;
      try {
        data = await res.json();
      } catch {
        return {
          ok: false,
          code: 'SERVER_PROBLEM',
          messageFil: 'May problema sa server ng attendance. Subukan muli.',
          messageEn: 'There was a server problem. Please try again.'
        };
      }
      return data;
    } catch (err) {
      const isTimeout = err && err.name === 'AbortError';
      return {
        ok: false,
        code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        messageFil: isTimeout
          ? 'Mabagal ang koneksyon. Subukan muli.'
          : 'Walang koneksyon sa internet. Subukan muli.',
        messageEn: isTimeout
          ? 'Connection timed out. Please try again.'
          : 'No internet connection. Please try again.'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Shows Filipino first, with English smaller below it. Text only, never HTML. */
  function setBoth(node, fil, en) {
    node.textContent = fil || en || '';
    if (en && en !== fil) {
      const small = document.createElement('span');
      small.className = 'bp-en';
      small.textContent = en;
      node.append(' ', small);
    }
  }

  global.BpAttendanceApi = {
    setBoth,
    callAttendanceApi,
    generateRequestId
  };
})(window);
