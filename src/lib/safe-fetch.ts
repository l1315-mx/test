import dns from 'dns/promises';
import net from 'net';

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 4_000_000; // 4 MB
const DEFAULT_MAX_REDIRECTS = 5;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export interface SafeFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
}

export interface SafeFetchTextResult {
  ok: boolean;
  status: number;
  url: string;
  text: string;
  contentType: string;
}

function stripIpv6Brackets(host: string): string {
  const trimmed = host.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b, c] = nums;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const withoutZone = ip.split('%')[0].toLowerCase();

  // Loopback & unspecified
  if (withoutZone === '::1' || withoutZone === '::' || /^0*(?::0*)*:0*1$/.test(withoutZone)) {
    return true;
  }

  // IPv4-mapped IPv6 dotted form: ::ffff:127.0.0.1
  const v4MappedDotted = withoutZone.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4MappedDotted) {
    return isBlockedIpv4(v4MappedDotted[1]);
  }

  // IPv4-mapped IPv6 hex form: ::ffff:7f00:0001
  const v4MappedHex = withoutZone.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (v4MappedHex) {
    const hi = parseInt(v4MappedHex[1], 16);
    const lo = parseInt(v4MappedHex[2], 16);
    const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isBlockedIpv4(v4);
  }

  // Expand first hextet for prefix checks
  const firstPart = withoutZone.split(':')[0] || '0';
  const firstHextet = parseInt(firstPart, 16);
  if (!Number.isNaN(firstHextet)) {
    // fc00::/7 (Unique Local Addresses: fc00..fdff)
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (Link-local: fe80..febf)
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    // ff00::/8 (Multicast)
    if ((firstHextet & 0xff00) === 0xff00) return true;
    // fec0::/10 (Deprecated site-local)
    if ((firstHextet & 0xffc0) === 0xfec0) return true;
  }

  // NAT64 well-known prefix 64:ff9b::/96
  if (withoutZone.startsWith('64:ff9b:')) return true;

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const clean = stripIpv6Brackets(ip);
  const family = net.isIP(clean);
  if (family === 4) return isBlockedIpv4(clean);
  if (family === 6) return isBlockedIpv6(clean);
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const clean = stripIpv6Brackets(hostname).toLowerCase().replace(/\.+$/, '');
  if (!clean) return true;

  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean === 'metadata' ||
    clean === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipFamily = net.isIP(clean);
  if (ipFamily !== 0) {
    return isBlockedIp(clean);
  }

  // Block alternate integer/hex/octal IPv4 literals (e.g. 2130706433, 0x7f000001)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(clean)) {
    return true;
  }

  return false;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('Blocked URL host.');
  }

  const host = stripIpv6Brackets(parsed.hostname).replace(/\.+$/, '');
  if (net.isIP(host) === 0) {
    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(host, { all: true, verbatim: true });
    } catch {
      throw new Error('Could not resolve hostname.');
    }
    if (!records || records.length === 0) {
      throw new Error('Hostname did not resolve.');
    }
    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        throw new Error('Resolved IP address is not allowed.');
      }
    }
  }

  return parsed;
}

async function readResponseTextBounded(res: Response, maxBytes: number): Promise<string> {
  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => {});
      throw new Error('Response body exceeds maximum allowed size.');
    }
  }

  if (!res.body) {
    return '';
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error('Response body exceeds maximum allowed size.');
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

/**
 * SSRF-hardened fetch that validates DNS resolution on every redirect hop,
 * keeps the AbortController active through streaming body reads, and enforces a strict byte cap.
 */
export async function safeFetchText(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<SafeFetchTextResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = (await assertSafePublicUrl(rawUrl)).toString();

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const res = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: 'manual',
        headers: options.headers,
      });

      if (REDIRECT_STATUSES.has(res.status)) {
        const location = res.headers.get('location');
        await res.body?.cancel().catch(() => {});
        if (!location || hop === maxRedirects) {
          throw new Error('Too many redirects.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = (await assertSafePublicUrl(nextUrl)).toString();
        continue;
      }

      const text = await readResponseTextBounded(res, maxBytes);
      return {
        ok: res.ok,
        status: res.status,
        url: currentUrl,
        text,
        contentType: res.headers.get('content-type') || '',
      };
    }

    throw new Error('Too many redirects.');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Safely resolves redirect chains (e.g. vm.tiktok.com, redd.it) without downloading the final page body.
 */
export async function safeResolveRedirectUrl(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = (await assertSafePublicUrl(rawUrl)).toString();

    for (let hop = 0; hop < maxRedirects; hop += 1) {
      const res = await fetch(currentUrl, {
        method: 'GET',
        signal: controller.signal,
        redirect: 'manual',
        headers: options.headers,
      });
      await res.body?.cancel().catch(() => {});

      if (REDIRECT_STATUSES.has(res.status)) {
        const location = res.headers.get('location');
        if (!location) break;
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = (await assertSafePublicUrl(nextUrl)).toString();
        continue;
      }
      break;
    }

    return currentUrl;
  } finally {
    clearTimeout(timer);
  }
}
