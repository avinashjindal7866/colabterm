import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { Store } from '../src/host/store.js';
import { TermSession } from '../src/host/term.js';
import { ShareHub } from '../src/host/share.js';
import { startServer } from '../src/host/server.js';
import type { ServerMsg } from '../src/shared/protocol.js';
let cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const c of cleanup.reverse()) await c(); cleanup = []; });
const until = async (fn: () => boolean) => {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > 5000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 
10)); }
};
async function setup() {
  const store = new Store(join(mkdtempSync(join(tmpdir(), 'colabterm-')), 'g.db'));
  const term = new TermSession({ cmd: '/bin/cat', args: [], cwd: process.cwd(), cols: 80, rows: 24 });
  const hub = new ShareHub({ store, sessionId: store.createSession('/p').id, term, ownerName: 'Avinash' });
  const srv = await startServer({ hub, port: 0, host: '127.0.0.1' });
  cleanup.push(async () => { await hub.shutdown('test'); await srv.close(); });
  return { hub, srv };
}
function client(port: number) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const msgs: ServerMsg[] = [];
  ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
  cleanup.push(() => ws.close());
  return { ws, msgs, open: new Promise((r) => ws.once('open', r)), send: (m: unknown) => 
ws.send(JSON.stringify(m)) };
}
const screen = (msgs: ServerMsg[]) => msgs.map((m) => (m.type === 'output' || m.type === 'snapshot' ? m.data : 
'')).join('');
describe('server', () => {
  it('serves /health with protocol 2', async () => {
    const { srv } = await setup();
    expect(await (await fetch(`http://127.0.0.1:${srv.port}/health`)).json()).toEqual({ ok: true, 
protocolVersion: 2 });
  });
  it('driver types over a real socket; the watcher sees it', async () => {
    const { hub, srv } = await setup();
    const a = client(srv.port); const b = client(srv.port);
    await a.open; await b.open;
    a.send({ type: 'hello', protocolVersion: 2, token: hub.ownerToken, cols: 80, rows: 24 });
    b.send({ type: 'hello', protocolVersion: 2, joinCode: hub.joinCode, name: 'Rahul', cols: 80, rows: 24 });
    await until(() => b.msgs.some((m) => m.type === 'snapshot'));
    a.send({ type: 'input', data: 'over-the-wire\r' });
    await until(() => screen(b.msgs).includes('over-the-wire'));
  });
  it('answers garbage with bad_message and keeps the socket open', async () => {
    const { srv } = await setup();
    const a = client(srv.port);
    await a.open;
    a.ws.send('not json');
    await until(() => a.msgs.length > 0);
    expect(a.msgs[0]).toMatchObject({ type: 'error', code: 'bad_message' });
    expect(a.ws.readyState).toBe(WebSocket.OPEN);
  });
});