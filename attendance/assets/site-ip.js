/**
 * Building In-Charge page: saves a building's new WiFi address after a router restart.
 */
(function () {
  const ENDPOINT = '/api/attendance/site-ip';
  const api = window.BpAttendanceApi;
  const $ = (id) => document.getElementById(id);
  let pin = '';
  let otherIp = '';
  let busy = false;

  function showMessage(fil, en) {
    $('success').hidden = true;
    $('message').hidden = !fil;
    api.setBoth($('message'), fil, en);
  }

  /** A connection shows the server only one address type, so the other is looked up separately. */
  async function lookUpOther(family) {
    const url = family === 'IPv4' ? 'https://api.ipify.org?format=json' : 'https://api6.ipify.org?format=json';
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
      const ip = String((await res.json()).ip || '');
      const looksRight = family === 'IPv4' ? /^[\d.]{7,15}$/.test(ip) : /^[0-9a-f:]{3,45}$/i.test(ip) && ip.includes(':');
      return looksRight ? ip : '';
    } catch {
      return '';
    }
  }

  async function detect() {
    const res = await api.callAttendanceApi({ action: 'detect' }, ENDPOINT);
    if (!res.ok) {
      ['nowIsp', 'nowIpv4', 'nowIpv6'].forEach((id) => { $(id).textContent = '—'; });
      showMessage(res.messageFil, res.messageEn);
      return;
    }
    const isV4 = res.ipFamily === 'IPv4';
    $('nowIsp').textContent = res.isp || 'Hindi alam';
    $(isV4 ? 'nowIpv4' : 'nowIpv6').textContent = res.networkKey;
    $('noPhone').hidden = res.hasPhone;
    $('pinForm').hidden = !res.hasPhone;
    otherIp = await lookUpOther(isV4 ? 'IPv6' : 'IPv4');
    $(isV4 ? 'nowIpv6' : 'nowIpv4').textContent = otherIp || 'Wala';
  }

  function siteCard(site) {
    const card = document.createElement('div');
    card.className = 'bp-site-card';
    const title = document.createElement('h2');
    title.className = 'bp-title';
    title.textContent = site.siteName;
    const list = document.createElement('dl');
    [['Naka-save na IPv4', site.ipv4], ['Naka-save na IPv6', site.ipv6Prefix]].forEach(([label, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value || 'Wala';
      list.append(dt, dd);
    });
    card.append(title, list);
    if (site.matches) {
      const ok = document.createElement('p');
      ok.className = 'bp-ok';
      api.setBoth(ok, 'Tugma na ang WiFi na ito.', 'This WiFi already matches.');
      card.append(ok);
      // Nothing left to save, unless this WiFi's second address type is still missing.
      if (!otherIp || (site.ipv4 && site.ipv6Prefix)) return card;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bp-btn bp-btn-primary';
    api.setBoth(btn, 'I-save ang WiFi na ito', 'Save this WiFi for ' + site.siteName);
    // The second tap confirms, so one accidental tap changes nothing.
    btn.addEventListener('click', () => {
      if (btn.dataset.armed) {
        save(site, btn);
        return;
      }
      btn.dataset.armed = '1';
      btn.className = 'bp-btn bp-btn-timeout';
      api.setBoth(btn, 'Nasa ' + site.siteName + ' ka ba? Pindutin ulit', 'Tap again to confirm');
    });
    card.append(btn);
    return card;
  }

  async function login() {
    const res = await api.callAttendanceApi({ action: 'siteIpLogin', pin }, ENDPOINT);
    if (!res.ok) {
      pin = '';
      showMessage(res.messageFil, res.messageEn);
      return false;
    }
    $('pinForm').hidden = true;
    $('sites').replaceChildren(...res.sites.map(siteCard));
    $('sites').hidden = false;
    return true;
  }

  async function save(site, btn) {
    if (busy) return;
    busy = true;
    btn.disabled = true;
    api.setBoth(btn, 'Nagsi-save…', 'Saving…');
    showMessage('');
    const res = await api.callAttendanceApi(
      { action: 'siteIpUpdate', pin, siteId: site.siteId, otherIp, requestId: api.generateRequestId() }, ENDPOINT
    );
    if (res.ok) {
      await login();
      api.setBoth($('success'), 'Na-save ang WiFi ng ' + res.siteName + '. Puwede nang mag-Time In.', 'Saved. Officials can Time In now.');
      $('success').hidden = false;
    } else {
      showMessage(res.messageFil, res.messageEn);
      btn.replaceWith(siteCard(site).lastChild);
    }
    busy = false;
  }

  $('pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    pin = $('pin').value.trim();
    $('pin').value = '';
    if (busy) return;
    if (!/^\d{4,6}$/.test(pin)) {
      showMessage('Ilagay ang iyong PIN.', 'Enter your PIN.');
      return;
    }
    busy = true;
    $('btnPin').disabled = true;
    showMessage('');
    await login();
    $('btnPin').disabled = false;
    busy = false;
  });

  detect();
})();
