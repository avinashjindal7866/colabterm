import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/host/store.js';
let store: Store;
beforeEach(() => {
  store = new Store(join(mkdtempSync(join(tmpdir(), 'colabterm-')), 'g.db'));
});
describe('Store', () => {
  it('finds participants by token hash and name; revoke hides token', () => {
    const s = store.createSession('/a');
    const p = store.addParticipant(s.id, 'Rahul', 'contributor', 'hash1');
    expect(store.participantByToken(s.id, 'hash1')?.id).toBe(p.id);
    expect(store.participantByName(s.id, 'rahul')?.id).toBe(p.id);
    store.setRole(p.id, 'viewer');
    expect(store.participantByToken(s.id, 'hash1')?.role).toBe('viewer');
    store.revoke(p.id);
    expect(store.participantByToken(s.id, 'hash1')).toBeNull();
  });
  it('stores claude session id and status; lists sessions', () => {
    const s = store.createSession('/a');
    store.setClaudeSessionId(s.id, 'claude-123');
    store.setStatus(s.id, 'closed');
    expect(store.getSession(s.id)).toMatchObject({ claudeSessionId: 'claude-123', status: 'closed', cwd: '/a' 
});
    expect(store.listSessions().map((x) => x.id)).toContain(s.id);
  });
  it('replaces a token hash (owner gets a fresh token on host restart)', () => {
    const s = store.createSession('/a');
    const p = store.addParticipant(s.id, 'A', 'owner', 'old');
    store.setTokenHash(p.id, 'new');
    expect(store.participantByToken(s.id, 'old')).toBeNull();
    expect(store.participantByToken(s.id, 'new')?.id).toBe(p.id);
  });
});