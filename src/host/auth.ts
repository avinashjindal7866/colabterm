import { createHash, randomBytes, randomInt } from 'node:crypto';
export const MAX_STRIKES = 5;
export const newJoinCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const newToken = (): string => randomBytes(32).toString('hex');
export const hashToken = (t: string): string => createHash('sha256').update(t).digest('hex');
/** Counts wrong join codes per IP; an IP is blocked for the session after MAX_STRIKES. */
export class Strikes {
  private counts = new Map<string, number>();
  fail(ip: string): void { this.counts.set(ip, (this.counts.get(ip) ?? 0) + 1); }
  blocked(ip: string): boolean { return (this.counts.get(ip) ?? 0) >= MAX_STRIKES; }
}