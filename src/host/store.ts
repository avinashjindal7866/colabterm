import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Role } from '../shared/protocol.js';
export interface SessionRow { id: string; cwd: string; claudeSessionId: string | null; createdAt: number; 
status: string }
export interface ParticipantRow { id: string; sessionId: string; name: string; role: Role; revoked: boolean }
type Row = Record<string, unknown>;
const toSession = (r: Row): SessionRow => ({
  id: r.id as string, cwd: r.cwd as string, claudeSessionId: (r.claude_session_id as string) ?? null,
  createdAt: r.created_at as number, status: r.status as string,
});
const toParticipant = (r: Row): ParticipantRow => ({
  id: r.id as string, sessionId: r.session_id as string, name: r.name as string,
  role: r.role as Role, revoked: !!r.revoked,
});
export class Store {
  private db: DatabaseSync;
  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    this.db.exec(` PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, cwd TEXT NOT NULL, claude_session_id TEXT, created_at INTEGER NOT NULL, status TEXT NOT NULL); CREATE TABLE IF NOT EXISTS participants (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, token_hash TEXT NOT NULL, joined_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0); `);
  }
  close(): void { this.db.close(); }
  createSession(cwd: string): SessionRow {
    const id = randomUUID().slice(0, 8);
    this.db.prepare('INSERT INTO sessions (id, cwd, created_at, status) VALUES (?, ?, ?, ?)').run(id, cwd, 
Date.now(), 'open');
    return this.getSession(id)!;
  }
  getSession(id: string): SessionRow | null {
    const r = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as Row | undefined;
    return r ? toSession(r) : null;
  }
  listSessions(): SessionRow[] {
    return (this.db.prepare('SELECT * FROM sessions ORDER BY created_at DESC').all() as Row[]).map(toSession);
  }
  setClaudeSessionId(id: string, claudeId: string): void {
    this.db.prepare('UPDATE sessions SET claude_session_id = ? WHERE id = ?').run(claudeId, id);
  }
  setStatus(id: string, status: string): void {
    this.db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(status, id);
  }
  addParticipant(sessionId: string, name: string, role: Role, tokenHash: string): ParticipantRow {
    const id = randomUUID();
    this.db.prepare('INSERT INTO participants (id, session_id, name, role, token_hash, joined_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, sessionId, name, role, tokenHash, Date.now());
    return this.participant(id)!;
  }
  participant(id: string): ParticipantRow | null {
    const r = this.db.prepare('SELECT * FROM participants WHERE id = ?').get(id) as Row | undefined;
    return r ? toParticipant(r) : null;
  }
  participantByToken(sessionId: string, tokenHash: string): ParticipantRow | null {
    const r = this.db.prepare('SELECT * FROM participants WHERE session_id = ? AND token_hash = ? AND revoked = 0')
      .get(sessionId, tokenHash) as Row | undefined;
    return r ? toParticipant(r) : null;
  }
  participantByName(sessionId: string, name: string): ParticipantRow | null {
    const r = this.db.prepare('SELECT * FROM participants WHERE session_id = ? AND lower(name) = lower(?) AND revoked = 0')
      .get(sessionId, name) as Row | undefined;
    return r ? toParticipant(r) : null;
  }
  setRole(pid: string, role: Role): void { this.db.prepare('UPDATE participants SET role = ? WHERE id = ?').run(role, pid); }
  setTokenHash(pid: string, tokenHash: string): void {
    this.db.prepare('UPDATE participants SET token_hash = ? WHERE id = ?').run(tokenHash, pid);
  }
  ownerOf(sessionId: string): ParticipantRow | null {
    const r = this.db.prepare("SELECT * FROM participants WHERE session_id = ? AND role = 'owner' AND revoked = 0 ORDER BY joined_at LIMIT 1")
      .get(sessionId) as Row | undefined;
    return r ? toParticipant(r) : null;
  }
  revoke(pid: string): void { this.db.prepare('UPDATE participants SET revoked = 1 WHERE id = ?').run(pid); }
}