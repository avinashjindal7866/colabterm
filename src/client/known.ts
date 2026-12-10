import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
export interface KnownSession { sessionId: string; url: string; token: string; name: string }
export const colabtermHome = (): string => process.env.COLABTERM_HOME ?? join(homedir(), '.colabterm');
export function loadKnown(home = colabtermHome()): KnownSession[] {
  const p = join(home, 'known.json');
  if (!existsSync(p)) return [];
  try { return JSON.parse(readFileSync(p, 'utf8')) as KnownSession[]; } catch { return []; }
}
/** Upsert by session + name (host and a teammate may share one laptop). Holds tokens: owner-readable only. */
export function saveKnown(k: KnownSession, home = colabtermHome()): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const list = loadKnown(home).filter((x) => !(x.sessionId === k.sessionId && x.name === k.name));
  list.unshift(k);
  const p = join(home, 'known.json');
  writeFileSync(p, JSON.stringify(list, null, 2), { mode: 0o600 });
  chmodSync(p, 0o600);
}