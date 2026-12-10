import { describe, it, expect } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadKnown, saveKnown } from '../src/client/known.js';
describe('known sessions', () => {
  it('a teammate joining on the host laptop does not overwrite the host’s own login', () => {
    const home = mkdtempSync(join(tmpdir(), 'colabterm-known-'));
    saveKnown({ sessionId: 's1', url: 'ws://127.0.0.1:4545/ws', token: 'owner-t', name: 'Avinash' }, home);
    saveKnown({ sessionId: 's1', url: 'ws://192.168.0.108:4545/ws', token: 'rohit-t', name: 'rohit' }, home);
    const list = loadKnown(home);
    expect(list.map((k) => k.name).sort()).toEqual(['Avinash', 'rohit']);
    // saving the same person again replaces only their entry
    saveKnown({ sessionId: 's1', url: 'ws://10.0.0.9:4545/ws', token: 'rohit-t', name: 'rohit' }, home);
    expect(loadKnown(home).filter((k) => k.name === 'rohit').map((k) => 
k.url)).toEqual(['ws://10.0.0.9:4545/ws']);
  });
});