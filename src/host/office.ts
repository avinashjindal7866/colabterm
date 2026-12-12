/** RFC1918 + link-local — typical home/office Wi‑Fi and Ethernet. */
export function isPrivateLanIp(ip: string): boolean {
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') return true;
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  const p = v4.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return false;
  if (p[0] === 10) return true;
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
  if (p[0] === 192 && p[1] === 168) return true;
  if (p[0] === 169 && p[1] === 254) return true;
  return false;
}

/** When lan-only mode is on, refuse clients that are not on a private/LAN address. */
export function allowClientIp(ip: string, lanOnly: boolean): boolean {
  if (!lanOnly) return true;
  return isPrivateLanIp(ip);
}