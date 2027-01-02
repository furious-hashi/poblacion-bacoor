/**
 * Dual-family IPv4 exact & IPv6 CIDR prefix utilities for Cloudflare Pages Functions.
 * Pure JS, zero dependencies, handles compressed (::) and IPv4-mapped IPv6 forms.
 */

export function classifyIp(rawIp) {
  const ip = String(rawIp || '').trim();
  if (!ip) return null;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
    const octets = ip.split('.').map(Number);
    if (octets.every((n) => n >= 0 && n <= 255)) {
      return { family: 'IPv4', normalized: octets.join('.') };
    }
    return null;
  }
  if (ip.includes(':')) {
    const groups = parseIPv6Groups(ip);
    if (groups) {
      return { family: 'IPv6', groups };
    }
  }
  return null;
}

export function parseIPv6Groups(rawIp) {
  const cleaned = String(rawIp || '').trim().split('/')[0].split('%')[0].toLowerCase();
  if (!cleaned) return null;

  const doubleColonParts = cleaned.split('::');
  if (doubleColonParts.length > 2) return null;

  const expandHalf = (part) => {
    if (!part) return [];
    const tokens = part.split(':');
    const out = [];
    for (const token of tokens) {
      if (token.includes('.')) {
        const octets = token.split('.').map(Number);
        if (octets.length !== 4 || octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) {
          return null;
        }
        out.push((octets[0] << 8) | octets[1]);
        out.push((octets[2] << 8) | octets[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(parseInt(token, 16));
      }
    }
    return out;
  };

  const left = expandHalf(doubleColonParts[0]);
  const right = doubleColonParts.length === 2 ? expandHalf(doubleColonParts[1]) : [];
  if (!left || !right) return null;

  if (doubleColonParts.length === 1) {
    return left.length === 8 ? left : null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array(missing).fill(0), ...right];
}

export function compressIPv6Groups(groups) {
  const hex = groups.map((g) => g.toString(16));
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < 8; i++) {
    if (groups[i] === 0) {
      if (curStart === -1) curStart = i;
      curLen++;
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  if (bestLen < 2) return hex.join(':');
  const before = hex.slice(0, bestStart).join(':');
  const after = hex.slice(bestStart + bestLen).join(':');
  return `${before}::${after}`;
}

function maskIPv6Groups(groups, prefixLen) {
  const masked = new Array(8).fill(0);
  let remaining = prefixLen;
  for (let i = 0; i < 8; i++) {
    if (remaining >= 16) {
      masked[i] = groups[i];
      remaining -= 16;
    } else if (remaining > 0) {
      const mask = (0xffff << (16 - remaining)) & 0xffff;
      masked[i] = groups[i] & mask;
      remaining = 0;
    } else {
      masked[i] = 0;
    }
  }
  return masked;
}

export function normalizeIPv6Prefix(rawIpOrCidr, defaultPrefixLength = 64) {
  const str = String(rawIpOrCidr || '').trim();
  if (!str) return null;

  let prefixLen = Number(defaultPrefixLength || 64);
  if (str.includes('/')) {
    const parsedLen = Number(str.split('/')[1]);
    if (!Number.isInteger(parsedLen) || parsedLen < 16 || parsedLen > 128) return null;
    prefixLen = parsedLen;
  }

  const groups = parseIPv6Groups(str);
  if (!groups) return null;

  const masked = maskIPv6Groups(groups, prefixLen);
  return `${compressIPv6Groups(masked)}/${prefixLen}`;
}

/**
 * Checks whether a client IPv6 address (parsed 8x16-bit groups) falls inside a stored CIDR prefix.
 * Respects the stored CIDR's own prefix length (e.g., /56, /64, /48), falling back to defaultPrefixLength
 * only when the stored entry omits a /prefix suffix.
 */
export function isIPv6InCidr(clientGroups, storedCidr, defaultPrefixLength = 64) {
  const str = String(storedCidr || '').trim();
  if (!str || !clientGroups || clientGroups.length !== 8) return false;

  let prefixLen = Number(defaultPrefixLength || 64);
  if (str.includes('/')) {
    const parsedLen = Number(str.split('/')[1]);
    if (!Number.isInteger(parsedLen) || parsedLen < 16 || parsedLen > 128) return false;
    prefixLen = parsedLen;
  }

  const storedGroups = parseIPv6Groups(str);
  if (!storedGroups) return false;

  const clientMasked = maskIPv6Groups(clientGroups, prefixLen);
  const storedMasked = maskIPv6Groups(storedGroups, prefixLen);
  for (let i = 0; i < 8; i++) {
    if (clientMasked[i] !== storedMasked[i]) return false;
  }
  return true;
}

export function getNetworkIdentity(rawIp, ipv6PrefixLength = 64) {
  const parsed = classifyIp(rawIp);
  if (!parsed) return null;

  if (parsed.family === 'IPv4') {
    return {
      ipFamily: 'IPv4',
      rawIp: parsed.normalized,
      networkKey: parsed.normalized
    };
  }

  const prefix = normalizeIPv6Prefix(rawIp, ipv6PrefixLength);
  if (!prefix) return null;
  return {
    ipFamily: 'IPv6',
    rawIp: String(rawIp).trim(),
    networkKey: prefix,
    groups: parsed.groups
  };
}

/**
 * Finds which building a visitor is in: IPv4 must be identical, IPv6 must fall
 * inside the building's saved prefix (every phone on one router shares it).
 */
export function matchSiteForIp(rawIp, sites, ipv6PrefixLength = 64) {
  const identity = getNetworkIdentity(rawIp, ipv6PrefixLength);
  if (!identity) return { status: 'invalid', identity: null };

  const matches = (sites || []).filter((site) =>
    identity.ipFamily === 'IPv4'
      ? Boolean(site.ipv4) && site.ipv4 === identity.networkKey
      : isIPv6InCidr(identity.groups, site.ipv6Prefix, ipv6PrefixLength)
  );
  if (matches.length === 0) return { status: 'none', identity };
  if (matches.length === 1) {
    return { status: 'single', identity, siteId: matches[0].siteId, siteName: matches[0].siteName };
  }
  return { status: 'shared', identity, siteId: 'SITE-SHARED', siteName: 'Shared Network (cannot determine)' };
}
