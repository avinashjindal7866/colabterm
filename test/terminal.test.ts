import { describe, it, expect, afterEach } from 'vitest';
import { PassThrough, Writable } from 'node:stream';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/host/store.js';
import { TermSession } from '../src/host/term.js';
import { ShareHub } from '../src/host/share.js';
import { startServer } from '../src/host/server.js';
import { TerminalClient } from '../src/client/terminal.js';
const until = async (fn: () => boolean, ms = 6000) => {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 
15)); }
};
let cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const c of cleanup.reverse()) await c(); cleanup = []; });
class FakeTty extends Writable {
  out = '';
  columns: number; rows: number;
  constructor(cols = 80, rows = 24) { super(); this.columns = cols; this.rows = rows; }
  _write(c: Buffer, _e: string, cb: () => void) { this.out += c.toString(); cb(); }
  titles() { return [...this.out.matchAll(/\x1b\]0;([^\x07]*)\x07/g)].map((m) => m[1]); }
  setSize(cols: number, rows: number) { this.columns = cols; this.rows = rows; this.emit('resize'); }
}
function fakeStdin() {
  const s = new PassThrough() as PassThrough & { isTTY: boolean; setRawMode(b: boolean): void; raw: boolean };
  s.isTTY = true; s.raw = false; s.setRawMode = (b) => { s.raw = b; };
  return s;
}
async function host(port = 0) {
  const store = new Store(join(mkdtempSync(join(tmpdir(), 'colabterm-')), 'g.db'));
  const term = new TermSession({ cmd: '/bin/cat', args: [], cwd: process.cwd(), cols: 80, rows: 24 });
  const hub = new ShareHub({ store, sessionId: store.createSession('/p').id, term, ownerName: 'Avinash', 
programName: 'cat' });
  const srv = await startServer({ hub, port, host: '127.0.0.1' });
  const stop = async () => { await hub.shutdown('test'); await srv.close(); };
  cleanup.push(stop);
  return { hub, srv, stop, store };
}
function client(url: string, auth: ConstructorParameters<typeof TerminalClient>[0]['auth'], size = { cols: 80, 
rows: 24 }, notify?: (title: string, body: string) => void) {
  const stdin = fakeStdin(); const stdout = new FakeTty(size.cols, size.rows);
  const c = new TerminalClient({ url, auth, stdin, stdout, minBackoffMs: 50, notify: notify ?? (() => {}), copy: () => true });
  const done = c.run();
  cleanup.push(() => c.stop());
  return { c, stdin, stdout, done };
}
describe('TerminalClient', () => {
  it('owner drives, teammate watches; take-over with F2; title tracks the driver; raw mode on then off', async () => {
    const { hub, srv } = await host();
    const url = `ws://127.0.0.1:${srv.port}/ws`;
    const a = client(url, { token: hub.ownerToken });
    await until(() => a.stdout.titles().some((t) => t.includes('you are driving')));
    expect(a.stdin.raw).toBe(true);
    const b = client(url, { joinCode: hub.joinCode, name: 'Rahul' });
    await until(() => b.stdout.titles().some((t) => t.includes('watching Avinash')));
    a.stdin.write('typed-by-avinash\r');
    await until(() => b.stdout.out.includes('typed-by-avinash'));
    b.stdin.write('ignored');
    await until(() => b.stdout.out.includes('\x07'));
    b.stdin.write('\x1bOQ');
    await until(() => a.stdout.titles().at(-1)!.includes('watching Rahul'));
    b.stdin.write('typed-by-rahul\r');
    await until(() => a.stdout.out.includes('typed-by-rahul'));
    expect(a.stdout.out).not.toContain('ignored');
    b.stdin.write('\x1bOS');
    const reason = await b.done;
    expect(reason).toMatch(/left/);
    expect(b.stdin.raw).toBe(false);
    expect(b.stdout.titles().at(-1)).toBe('');
    // Modes the program turned on (paste, focus, mouse, keypad) are turned off for the user's shell.
    const tail = b.stdout.out.slice(b.stdout.out.lastIndexOf('\x1b[?25h') - 200);
    for (const m of ['\x1b[?2004l', '\x1b[?1004l', '\x1b[?1000l', '\x1b[?1006l', '\x1b[?1l', '\x1b[?1049l']) 
expect(tail).toContain(m);
    // Every snapshot starts from clean modes (a reconnect must not keep stale ones).
    const firstSnap = b.stdout.out.indexOf('\x1b[H\x1b[2J\x1b[3J');
    expect(b.stdout.out.slice(Math.max(0, firstSnap - 120), firstSnap)).toContain('\x1b[?2004l');
  });
  it('owner presses F5: the join command is copied to the clipboard and the title says so', async () => {
    const { hub, srv } = await host();
    hub.setJoinAddrs(['192.168.0.108:4545']);
    const stdin = fakeStdin(); const stdout = new FakeTty();
    let copied = '';
    const c = new TerminalClient({ url: `ws://127.0.0.1:${srv.port}/ws`, auth: { token: hub.ownerToken }, stdin,
stdout, copy: (t) => { copied = t; return true; } });
    void c.run(); cleanup.push(() => c.stop());
    await until(() => stdout.titles().some((t) => t.includes('you are driving')));
    stdin.write('\x1b[15~');
    await until(() => !!copied);
    expect(copied).toBe(`colabterm join 192.168.0.108:4545 --code ${hub.joinCode} --name <your name>`);
    await until(() => stdout.titles().some((t) => t.includes('copied')));
  });
  it('a window resize while driving resizes the program', async () => {
    const { hub, srv } = await host();
    const a = client(`ws://127.0.0.1:${srv.port}/ws`, { token: hub.ownerToken });
    await until(() => a.stdout.titles().some((t) => t.includes('you are driving')));
    a.stdout.setSize(132, 43);
    await until(() => hub['term'].size.cols === 132);
    expect(hub['term'].size).toEqual({ cols: 132, rows: 43 });
  });
  it('reconnects after the host restarts on the same port and redraws from a snapshot', async () => {
    const h1 = await host();
    const port = h1.srv.port;
    const b = client(`ws://127.0.0.1:${port}/ws`, { joinCode: h1.hub.joinCode, name: 'Rahul' });
    await until(() => b.stdout.titles().some((t) => t.includes('driving')));
    // same store => Rahul's token stays valid in the new hub of the same session
    const token = b.c.token!;
    expect(token).toBeTruthy();
    await h1.srv.close();
    await until(() => b.stdout.titles().at(-1)!.includes('reconnecting'));
    const srv2 = await startServer({ hub: h1.hub, port, host: '127.0.0.1' });
    cleanup.push(() => srv2.close());
    const before = (b.stdout.out.match(/\x1b\[2J/g) ?? []).length;
    await until(() => (b.stdout.out.match(/\x1b\[2J/g) ?? []).length > before);
  });
  it('when the program exits, the client ends with the reason and restores the terminal', async () => {
    const { hub, srv } = await host();
    const a = client(`ws://127.0.0.1:${srv.port}/ws`, { token: hub.ownerToken });
    await until(() => a.stdout.titles().some((t) => t.includes('driving')));
    hub['term'].kill();
    expect(await a.done).toMatch(/cat exited/);
    expect(a.stdin.raw).toBe(false);
  });
  it('a wrong code ends at once with a clear message', async () => {
    const { srv } = await host();
    const b = client(`ws://127.0.0.1:${srv.port}/ws`, { joinCode: '000000', name: 'X' });
    expect(await b.done).toMatch(/Wrong join code/);
  });
  it('F6 opens a draft screen; Enter queues the prompt, closes it and redraws the shared screen', async () => {
    const { hub, srv } = await host();
    const url = `ws://127.0.0.1:${srv.port}/ws`;
    const a = client(url, { token: hub.ownerToken });
    await until(() => a.stdout.titles().some((t) => t.includes('you are driving')));
    const b = client(url, { joinCode: hub.joinCode, name: 'Rahul' });
    await until(() => b.stdout.titles().some((t) => t.includes('watching Avinash')));
    b.stdin.write('\x1b[17~');
    await until(() => b.stdout.out.includes('Draft prompt') && b.stdout.out.includes('Avinash is driving'));
    expect(b.stdout.out).toContain('\x1b[?1049h');
    b.stdin.write('queued-from-rahul');
    await until(() => b.stdout.out.includes('queued-from-rahul'));
    const clears = (b.stdout.out.match(/\x1b\[3J/g) ?? []).length;
    b.stdin.write('\r');
    await until(() => a.stdout.out.includes('queued-from-rahul'));
    await until(() => (b.stdout.out.match(/\x1b\[3J/g) ?? []).length > clears); // fresh snapshot after closing
    expect(b.stdout.out).toContain('\x1b[?1049l');
  });
  it('F7 raises a hand: the driver gets a bell, a title message and a desktop notification', async () => {
    const { hub, srv } = await host();
    const url = `ws://127.0.0.1:${srv.port}/ws`;
    const notes: string[] = [];
    const a = client(url, { token: hub.ownerToken }, undefined, (_t, body) => notes.push(body));
    await until(() => a.stdout.titles().some((t) => t.includes('you are driving')));
    const b = client(url, { joinCode: hub.joinCode, name: 'Rahul' });
    await until(() => b.stdout.titles().some((t) => t.includes('watching Avinash')));
    b.stdin.write('\x1b[18~');
    await until(() => notes.length === 1);
    expect(notes[0]).toMatch(/Rahul raised a hand/);
    expect(a.stdout.titles().some((t) => t.includes('✋ Rahul raised a hand'))).toBe(true);
    expect(b.stdout.titles().some((t) => t.includes('hand raised — Avinash was notified'))).toBe(true);
  });
  it('F8 opens the session panel on catch-up; Tab moves to the timeline; Esc closes it', async () => {
    const { hub, srv } = await host();
    const url = `ws://127.0.0.1:${srv.port}/ws`;
    const a = client(url, { token: hub.ownerToken });
    await until(() => a.stdout.titles().some((t) => t.includes('you are driving')));
    a.stdin.write('hello-team\r');
    const b = client(url, { joinCode: hub.joinCode, name: 'Rahul' });
    await until(() => b.stdout.titles().some((t) => t.includes('watching Avinash')));
    b.stdin.write('\x1b[19~');
    await until(() => b.stdout.out.includes('Recent prompts'));
    expect(b.stdout.out).not.toContain('Replay'); // owner-only tab
    b.stdin.write('\t');
    await until(() => /Avinash: "hello-team"/.test(b.stdout.out));
    b.stdin.write('\x1b');
    await until(() => b.stdout.out.includes('\x1b[?1049l'));
  });
});
