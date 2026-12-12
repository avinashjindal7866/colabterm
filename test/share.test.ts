import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/host/store.js';
import { TermSession } from '../src/host/term.js';
import { ShareHub } from '../src/host/share.js';
import type { ClientMsg, ServerMsg, StateMsg } from '../src/shared/protocol.js';
class FakeConn {
  msgs: ServerMsg[] = [];
  closed = false;
  handlers!: { onMessage(m: ClientMsg): void; onClose(): void };
  constructor(public ip = '10.0.0.2') {}
  send(m: ServerMsg) { this.msgs.push(m); }
  close() { if (!this.closed) { this.closed = true; this.handlers?.onClose(); } }
  in(m: ClientMsg) { this.handlers.onMessage(m); }
  welcome() { return this.msgs.find((m): m is Extract<ServerMsg, { type: 'welcome' }> => m.type === 'welcome'); 
}
  errors() { return this.msgs.filter((m) => m.type === 'error').map((m) => (m as { code: string }).code); }
  infos() { return this.msgs.filter((m) => m.type === 'info').map((m) => (m as { text: string 
}).text).join('\n'); }
  state() { return this.msgs.filter((m): m is StateMsg => m.type === 'state').at(-1); }
  /** Everything this client would have drawn: snapshot first, then output. */
  screen() { return this.msgs.filter((m) => m.type === 'snapshot' || m.type === 'output').map((m) => (m as { 
data: string }).data).join(''); }
}
const until = async (fn: () => boolean, ms = 5000) => {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 
10)); }
};
let store: Store, term: TermSession, hub: ShareHub;
beforeEach(() => {
  store = new Store(join(mkdtempSync(join(tmpdir(), 'colabterm-')), 'g.db'));
  term = new TermSession({ cmd: '/bin/cat', args: [], cwd: process.cwd(), cols: 80, rows: 24 });
  hub = new ShareHub({ store, sessionId: store.createSession('/proj').id, term, ownerName: 'Avinash', 
takeoverIdleMs: 300 });
});
afterEach(async () => { await hub.shutdown('test over'); term.kill(); });
function connect(ip?: string) { const c = new FakeConn(ip); c.handlers = hub.connect(c); return c; }
const hello = (x: Partial<Extract<ClientMsg, { type: 'hello' }>>) => ({ type: 'hello', protocolVersion: 3, cols:
80, rows: 24, ...x }) as ClientMsg;
const owner = (size = { cols: 80, rows: 24 }) => { const c = connect('127.0.0.1'); c.in(hello({ token: 
hub.ownerToken, ...size })); return c; };
const join_ = (name: string, size = { cols: 80, rows: 24 }) => { const c = connect(); c.in(hello({ joinCode: 
hub.joinCode, name, ...size })); return c; };
const type = (c: FakeConn, data: string) => c.in({ type: 'input', data });
describe('ShareHub', () => {
  it('owner joins by token and drives first; teammate joins by code and watches', async () => {
    const o = owner();
    const r = join_('Rahul');
    expect(o.welcome()).toMatchObject({ role: 'owner', joinCode: hub.joinCode });
    expect(r.welcome()?.joinCode).toBeUndefined();
    await until(() => r.state()?.online.length === 2);
    expect(r.state()).toMatchObject({ driverName: 'Avinash', online: ['Avinash', 'Rahul'] });
  });
  it('while the driver is typing, a watcher’s keys are held back and they are told who is typing', async () => {
    const o = owner();
    const r = join_('Rahul');
    await until(() => r.msgs.some((m) => m.type === 'snapshot'));
    type(o, 'from-avinash\r');
    type(r, 'from-rahul\r');
    await until(() => r.screen().includes('from-avinash'));
    await new Promise((res) => setTimeout(res, 100));
    expect(o.screen()).not.toContain('from-rahul');
    expect(r.errors()).toContain('not_driver');
    expect(r.state()?.driverName).toBe('Avinash');
  });
  it('a watcher who just starts typing while the driver is quiet becomes the driver, and the keys go through', 
async () => {
    const o = owner();
    const r = join_('Rahul', { cols: 100, rows: 30 });
    type(o, 'from-avinash\r');
    await new Promise((res) => setTimeout(res, 350)); // driver quiet for longer than takeoverIdleMs
    type(r, 'from-rahul\r');
    await until(() => o.screen().includes('from-rahul'));
    expect(o.state()?.driverName).toBe('Rahul');
    expect(term.size).toEqual({ cols: 100, rows: 30 });
  });
  it('a viewer’s typing never takes over', async () => {
    const o = owner();
    const r = join_('Rahul');
    o.in({ type: 'cmd', name: 'role', args: ['Rahul', 'viewer'] });
    await new Promise((res) => setTimeout(res, 350));
    type(r, 'from-viewer\r');
    await new Promise((res) => setTimeout(res, 150));
    expect(o.screen()).not.toContain('from-viewer');
    expect(o.state()?.driverName).toBe('Avinash');
  });
  it('take hands the wheel over, and the program size follows the driver', async () => {
    const o = owner({ cols: 120, rows: 40 });
    const r = join_('Rahul', { cols: 90, rows: 30 });
    await until(() => !!r.state());
    expect(term.size).toEqual({ cols: 120, rows: 40 });
    r.in({ type: 'take' });
    expect(o.state()).toMatchObject({ driverName: 'Rahul', cols: 90, rows: 30 });
    expect(term.size).toEqual({ cols: 90, rows: 30 });
    type(o, 'from-avinash\r');
    type(r, 'from-rahul\r');
    await until(() => o.screen().includes('from-rahul'));
    expect(o.screen()).not.toContain('from-avinash');
    r.in({ type: 'resize', cols: 100, rows: 35 });
    expect(term.size).toEqual({ cols: 100, rows: 35 });
    o.in({ type: 'resize', cols: 50, rows: 20 });
    expect(term.size).toEqual({ cols: 100, rows: 35 });
  });
  it('a late joiner gets the earlier screen, then live output, with nothing doubled', async () => {
    const o = owner();
    type(o, 'early-line\r');
    await until(() => o.screen().includes('early-line'));
    const r = join_('Rahul');
    type(o, 'late-line\r');
    // The echo and cat's own copy arrive separately: wait for both, then give a duplicate time to show.
    await until(() => r.screen().split('late-line').length - 1 >= 2);
    await new Promise((res) => setTimeout(res, 150));
    const scr = r.screen();
    expect(scr).toContain('early-line');
    expect(r.msgs.findIndex((m) => m.type === 'snapshot')).toBeLessThan(r.msgs.findIndex((m) => m.type === 
'output'));
    // cat echoes the typed line and prints it again: exactly 2 copies of late-line, not 4
    expect(scr.split('late-line').length - 1).toBe(2);
  });
  it('when the driver leaves, the wheel goes to someone still online (owner first)', async () => {
    const o = owner();
    const r = join_('Rahul');
    const n = join_('Neha');
    await until(() => !!n.state());
    r.in({ type: 'take' });
    r.close();
    expect(n.state()?.driverName).toBe('Avinash');
    o.close();
    expect(n.state()).toMatchObject({ driverName: 'Neha', online: ['Neha'] });
  });
  it('viewers cannot drive; owner-only commands are refused to others', async () => {
    const o = owner();
    const r = join_('Rahul');
    r.in({ type: 'cmd', name: 'kick', args: ['Avinash'] });
    expect(r.errors()).toEqual(['forbidden']);
    o.in({ type: 'cmd', name: 'role', args: ['Rahul', 'viewer'] });
    r.in({ type: 'take' });
    expect(r.errors()).toEqual(['forbidden', 'forbidden']);
  });
  it('kick closes the person, rotates the code, and old token + old code fail', () => {
    const o = owner();
    const r = join_('Rahul');
    const token = r.welcome()!.token;
    const old = hub.joinCode;
    o.in({ type: 'cmd', name: 'kick', args: ['Rahul'] });
    expect(r.closed).toBe(true);
    expect(hub.joinCode).not.toBe(old);
    expect(o.infos()).toContain(hub.joinCode);
    const a = connect(); a.in(hello({ token }));
    expect(a.errors()).toEqual(['bad_token']);
    const b = connect(); b.in(hello({ joinCode: old, name: 'Rahul2' }));
    expect(b.errors()).toEqual(['bad_code']);
  });
  it('wrong code 5 times blocks the address; duplicate names are refused; wrong protocol is refused', () => {
    for (let i = 0; i < 5; i++) { const c = connect('9.9.9.9'); c.in(hello({ joinCode: 'nope', name: 'x' + i 
})); }
    const c = connect('9.9.9.9'); c.in(hello({ joinCode: hub.joinCode, name: 'late' }));
    expect(c.errors()).toEqual(['blocked']);
    join_('Rahul');
    expect(join_('rahul').errors()).toEqual(['name_taken']);
    const v = connect(); v.in({ type: 'hello', protocolVersion: 1, cols: 80, rows: 24 } as never);
    expect(v.errors()).toEqual(['protocol_mismatch']);
  });
  it('a control connection runs owner commands without appearing online or getting the screen', async () => {
    const o = owner();
    join_('Rahul');
    const ctl = connect('127.0.0.1');
    ctl.in(hello({ token: hub.ownerToken, control: true }));
    ctl.in({ type: 'cmd', name: 'who', args: [] });
    expect(ctl.infos()).toMatch(/Avinash.*driving/);
    expect(ctl.infos()).toContain('Rahul');
    expect(ctl.msgs.some((m) => m.type === 'snapshot')).toBe(false);
    expect(o.state()?.online).toEqual(['Avinash', 'Rahul']);
    const bad = connect(); bad.in(hello({ joinCode: hub.joinCode, name: 'Neha', control: true }));
    expect(bad.errors()).toEqual(['forbidden']);
  });
  it('when the program exits, everyone gets end and is disconnected', async () => {
    const o = owner();
    const r = join_('Rahul');
    let ended = '';
    hub.onEnd((reason) => { ended = reason; });
    term.kill();
    await until(() => !!ended);
    expect(o.msgs.at(-1)?.type).toBe('end');
    expect(r.closed && o.closed).toBe(true);
  });
  it('after the program ended, a new connection is told so and closed (no hang)', async () => {
    let ended = '';
    hub.onEnd((reason) => { ended = reason; });
    term.kill();
    await until(() => !!ended);
    const late = owner();
    expect(late.msgs.map((m) => m.type)).toEqual(['end']);
    expect(late.closed).toBe(true);
  });
  it('never sends the join code or tokens to non-owners', async () => {
    owner();
    const r = join_('Rahul');
    await until(() => !!r.state());
    const all = JSON.stringify(r.msgs.filter((m) => m.type !== 'welcome'));
    expect(all).not.toContain(hub.joinCode);
    expect(all).not.toContain(hub.ownerToken);
  });
  it('who shows the join code to the owner only', () => {
    const o = owner();
    const r = join_('Rahul');
    o.in({ type: 'cmd', name: 'who', args: [] });
    r.in({ type: 'cmd', name: 'who', args: [] });
    expect(o.infos()).toContain(`code ${hub.joinCode}`);
    expect(r.infos()).not.toContain(hub.joinCode);
  });
  it('invite gives the owner the ready-to-paste join command for each LAN address; others are refused', () => {
    hub.setJoinAddrs(['192.168.0.108:4545']);
    const o = owner();
    const r = join_('Rahul');
    o.in({ type: 'cmd', name: 'invite', args: [] });
    r.in({ type: 'cmd', name: 'invite', args: [] });
    const inv = o.msgs.find((m) => m.type === 'invite') as { text: string } | undefined;
    expect(inv?.text).toBe(`colabterm join 192.168.0.108:4545 --code ${hub.joinCode} --name <your name>`);
    expect(r.msgs.some((m) => m.type === 'invite')).toBe(false);
    expect(r.errors()).toContain('forbidden');
  });
  it('Ctrl-Z cannot freeze the shared program: colabterm resumes it and tells everyone', async () => {
    const o = owner();
    const r = join_('Rahul');
    type(o, '\x1a');                       // suspends cat, like Ctrl-Z suspends claude
    await until(() => r.infos().includes('Ctrl-Z'));
    expect(o.infos()).toContain('Ctrl-Z');
    type(o, 'alive\r');
    // the terminal echoes the line once; only a running cat prints it a second time
    await until(() => o.screen().split('alive').length - 1 >= 2, 3000);
  });
  it('for claude, Ctrl-Z is switched off: it never reaches the program, and the typist is told why', async () =>
{
    const t2 = new TermSession({ cmd: '/bin/cat', args: [], cwd: process.cwd(), cols: 80, rows: 24 });
    const h2 = new ShareHub({ store, sessionId: store.createSession('/p2').id, term: t2, ownerName: 'Avinash', 
programName: 'claude' });
    const c = new FakeConn('127.0.0.1'); c.handlers = h2.connect(c);
    c.in(hello({ token: h2.ownerToken }));
    let got = '';
    t2.onData((d) => { got += d; });
    c.in({ type: 'input', data: 'a\x1ab\r' });
    await until(() => got.includes('ab'));
    expect(got).not.toContain('^Z');
    expect(c.infos()).toMatch(/Ctrl-Z is off/);
    await h2.shutdown('done'); t2.kill();
  });
  it('any teammate gets catch-up, timeline and co-authors as panels; replay stays owner-only', async () => {
    owner();
    const r = join_('Rahul');
    await until(() => r.msgs.some((m) => m.type === 'snapshot'));
    const panels = () => r.msgs.filter((m): m is Extract<ServerMsg, { type: 'panel' }> => m.type === 'panel');
    for (const name of ['catchup', 'timeline', 'coauthors']) r.in({ type: 'cmd', name, args: [] });
    expect(panels().map((m) => m.kind)).toEqual(['catchup', 'timeline', 'coauthors']);
    expect(panels()[0].text).toMatch(/Avinash is driving · online: Avinash, Rahul/);
    r.in({ type: 'cmd', name: 'replay', args: [] });
    expect(r.errors()).toEqual(['forbidden']);
  });
  it('refresh sends that client a fresh snapshot of the screen as it is now', async () => {
    const o = owner();
    await until(() => o.msgs.some((m) => m.type === 'snapshot'));
    type(o, 'after-panel\r');
    await until(() => o.screen().includes('after-panel'));
    const n = o.msgs.length;
    o.in({ type: 'refresh' });
    await until(() => o.msgs.slice(n).some((m) => m.type === 'snapshot' && m.data.includes('after-panel')));
  });
});
