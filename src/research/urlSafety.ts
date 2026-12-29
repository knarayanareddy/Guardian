import net from "node:net";
import dns from "node:dns/promises";

export interface UrlSafetyDecision {
  ok: boolean;
  reason?: string;
}

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".lan",
];

function parseIPv4(ip: string): number[] | null {
  if (net.isIP(ip) !== 4) return null;
  const parts = ip.split(".").map((x) => Number(x));
  if (parts.length !== 4) return null;
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts;
}

function parseIPv6Bytes(ip: string): number[] | null {
  let addr = ip.toLowerCase().split("%")[0];

  if (addr.includes(".")) {
    const idx = addr.lastIndexOf(":");
    if (idx < 0) return null;
    const v4 = parseIPv4(addr.slice(idx + 1));
    if (!v4) return null;
    addr =
      addr.slice(0, idx + 1) +
      ((v4[0] << 8) | v4[1]).toString(16) +
      ":" +
      ((v4[2] << 8) | v4[3]).toString(16);
  }

  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 0) return null;
  const hextets = halves.length === 2
    ? [...head, ...Array.from({ length: missing }, () => "0"), ...tail]
    : head;
  if (hextets.length !== 8) return null;
  if (hextets.some((h) => !/^[0-9a-f]{1,4}$/.test(h))) return null;

  const bytes: number[] = [];
  for (const h of hextets) {
    const n = parseInt(h, 16);
    bytes.push((n >> 8) & 0xff, n & 0xff);
  }
  return bytes;
}

function isPrivateIPv4(parts: number[]): boolean {
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved + broadcast
  return false;
}

/**
 * True for addresses that must never be reachable by the browsing tool:
 * loopback, private, link-local, metadata, CGNAT, documentation, multicast,
 * reserved and IPv4-mapped/NAT64/6to4/Teredo IPv6 forms.
 */
export function isPrivateAddress(address: string): boolean {
  const ip = address.trim().replace(/^\[|\]$/g, "");
  const kind = net.isIP(ip);
  if (kind === 4) {
    const parts = parseIPv4(ip);
    return parts ? isPrivateIPv4(parts) : true;
  }
  if (kind === 6) {
    const b = parseIPv6Bytes(ip);
    if (!b) return true;
    // ::/128 and ::1/128
    if (b.slice(0, 15).every((x) => x === 0) && (b[15] === 0 || b[15] === 1)) return true;
    // ::ffff:0:0/96 IPv4-mapped
    if (b.slice(0, 10).every((x) => x === 0) && b[10] === 0xff && b[11] === 0xff) return true;
    // 64:ff9b::/96 NAT64
    if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) return true;
    // fc00::/7 unique local
    if ((b[0] & 0xfe) === 0xfc) return true;
    // fe80::/10 link-local
    if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true;
    // ff00::/8 multicast
    if (b[0] === 0xff) return true;
    // 2001:db8::/32 documentation
    if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true;
    // 2002::/16 6to4 and 2001::/32 Teredo can embed private IPv4
    if (b[0] === 0x20 && b[1] === 0x02) return true;
    if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x00 && b[3] === 0x00) return true;
    // Only global unicast 2000::/3 is allowed after the checks above.
    if ((b[0] & 0xe0) !== 0x20) return true;
    return false;
  }
  return true;
}

function normalizeHost(rawHost: string): string {
  let host = rawHost.trim().toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  if (host.endsWith(".")) host = host.slice(0, -1);
  return host;
}

function checkHostSyntax(rawHost: string): UrlSafetyDecision {
  const host = normalizeHost(rawHost);
  if (!host) return { ok: false, reason: "Missing hostname" };

  if (
    host === "localhost" ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    return { ok: false, reason: `Blocked local host: ${host}` };
  }

  const kind = net.isIP(host);
  if (kind === 0) {
    // Reject single-label hostnames (intranet names, metadata aliases, etc.).
    if (!host.includes(".")) {
      return { ok: false, reason: `Blocked single-label host: ${host}` };
    }
    return { ok: true };
  }

  if (isPrivateAddress(host)) {
    return { ok: false, reason: `Blocked private or reserved address: ${host}` };
  }
  return { ok: true };
}

/**
 * Synchronous URL check: scheme, credentials, local hostnames and literal
 * private/reserved IP addresses. Hostnames are additionally resolved and
 * checked by isSafeHttpUrlWithDns() before fetching.
 */
export function isSafeHttpUrl(raw: string): UrlSafetyDecision {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: "Invalid URL" };
  }

  if (u.protocol !== "http:" && u.protocol !== "https:") {
    return { ok: false, reason: `Blocked scheme: ${u.protocol}` };
  }

  if (u.username || u.password) {
    return { ok: false, reason: "Blocked URL with embedded credentials" };
  }

  return checkHostSyntax(u.hostname || "");
}

export type HostResolver = (
  host: string,
) => Promise<Array<{ address: string; family?: number }>>;

/**
 * Full SSRF check: synchronous syntax checks plus DNS resolution. Every
 * resolved address must be public; any private/reserved answer fails closed.
 */
export async function isSafeHttpUrlWithDns(
  raw: string,
  resolveHost: HostResolver = (host) => dns.lookup(host, { all: true, verbatim: true }),
): Promise<UrlSafetyDecision> {
  const base = isSafeHttpUrl(raw);
  if (!base.ok) return base;

  const u = new URL(raw);
  const host = normalizeHost(u.hostname || "");
  if (net.isIP(host) !== 0) return base;

  let addresses: Array<{ address: string }>;
  try {
    addresses = await resolveHost(host);
  } catch {
    return { ok: false, reason: `DNS resolution failed: ${host}` };
  }
  if (!addresses || addresses.length === 0) {
    return { ok: false, reason: `DNS resolution returned no addresses: ${host}` };
  }
  for (const entry of addresses) {
    if (isPrivateAddress(entry.address)) {
      return { ok: false, reason: `Blocked host resolves to private address: ${entry.address}` };
    }
  }
  return { ok: true };
}
