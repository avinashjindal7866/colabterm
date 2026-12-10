import { describe, it, expect, afterEach } from 'vitest';
import { TermSession, programEnv } from '../src/host/term.js';
const until = async (fn: () => boolean, ms = 5000) => {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 
20)); }
};
let sessions: TermSession[] = [];
afterEach(() => { for (const s of sessions) s.kill(); sessions = []; });
const make = (cmd: string, args: string[] = []) => {
  const s = new TermSession({ cmd, args, cwd: process.cwd(), cols: 80, rows: 24 });
  sessions.push(s);
  return s;
};
describe('programEnv', () => {
  it('starts claude without full-screen mode and mouse capture, so everyone can scroll their own terminal', () => {
    const env = programEnv('claude', { PATH: '/bin' });
    expect(env.CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN).toBe('1');
    expect(env.CLAUDE_CODE_DISABLE_MOUSE).toBe('1');
    expect(env.PATH).toBe('/bin');
  });
  it('keeps a value the user set themselves, and leaves other programs alone', () => {
    expect(programEnv('/opt/homebrew/bin/claude', { CLAUDE_CODE_DISABLE_MOUSE: '0' 
}).CLAUDE_CODE_DISABLE_MOUSE).toBe('0');
    expect(programEnv('/bin/cat', {}).CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN).toBeUndefined();
  });
});
describe('TermSession', () => {
  it('runs a program in a real PTY and streams its output', async () => {
    const s = make('/bin/cat');
    let out = '';
    s.onData((d) => { out += d; });
    s.write('hello pty\r');
    await until(() => out.includes('hello pty'));
  });
  it('keeps a screen mirror: a snapshot holds earlier output', async () => {
    const s = make('/bin/cat');
    let out = '';
    s.onData((d) => { out += d; });
    s.write('line-one\r');
    await until(() => (out.match(/line-one/g) ?? []).length >= 2);
    await new Promise((r) => setTimeout(r, 50));
    expect(s.snapshot()).toContain('line-one');
  });
  it('resize changes the size the program sees', async () => {
    const s = make('/bin/sh');
    let out = '';
    s.onData((d) => { out += d; });
    s.resize(101, 33);
    expect(s.size).toEqual({ cols: 101, rows: 33 });
    s.write('stty size\r');
    await until(() => out.includes('33 101'));
  });
  it('reports exit', async () => {
    const s = make('/bin/sh', ['-c', 'exit 3']);
    const code = await new Promise<number>((r) => s.onExit(r));
    expect(code).toBe(3);
  });
  it('a missing program is an error, not a hang', () => {
    expect(() => make('/definitely/not/here')).toThrow();
  });
});