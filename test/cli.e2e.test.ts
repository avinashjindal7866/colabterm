import { describe, it, expect } from 'vitest';
import { spawn, execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { PassThrough, Writable } from 'node:stream';
import { TerminalClient } from '../src/client/terminal.js';
const BIN = join(import.meta.dirname, '..', 'bin', 'colabterm.js');
const run = promisify(execFile);
const until = async (fn: () => boolean, ms = 10000) => {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 
20)); }
};
class FakeTty extends Writable {
  out = ''; columns = 80; rows = 24;
  _write(c: Buffer, _e: string, cb: () => void) { this.out += c.toString(); cb(); }
}
const fakeStdin = () => Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} });
describe('colabterm version', () => {
  it.each(['--version', '-v'])('prints the package version for %s', async (flag) => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const result = await run(process.execPath, [BIN, flag], { cwd: tmpdir() });
    expect(result.stdout).toBe(`colabterm ${version}\n`);
  });
  it('lists the version flags in help', async () => {
    const result = await run(process.execPath, [BIN, '--help']);
    expect(result.stdout).toContain('--version, -v');
  });
});

describe('colabterm CLI (headless host, cat instead of claude)', () => {
  it('host prints the join line; a teammate drives; who / code / kick work from a second terminal; SIGTERM exits 0', async () => {
    const home = mkdtempSync(join(tmpdir(), 'colabterm-home-'));
    const proj = realpathSync(mkdtempSync(join(tmpdir(), 'colabterm-proj-')));
    const env = { ...process.env, COLABTERM_HOME: home, COLABTERM_CMD: '/bin/cat' };
    const host = spawn(process.execPath, [BIN, 'host', '--headless', '--port', '0', '--name', 'Avinash'], { cwd:
proj, env });
    let out = '';
    host.stdout.on('data', (d) => { out += d; });
    host.stderr.on('data', (d) => { out += d; });
    const exited = new Promise<number | null>((r) => host.on('exit', (c) => r(c)));
    await until(() => /--code (\d{6})/.test(out) && /port (\d+)/.test(out));
    const code = out.match(/--code (\d{6})/)![1];
    const port = out.match(/port (\d+)/)![1];
    expect(out).toMatch(/colabterm join [\d.]+:\d+ --code \d{6} --name/);
    const stdout = new FakeTty();
    const stdin = fakeStdin();
    const rahul = new TerminalClient({ url: `ws://127.0.0.1:${port}/ws`, auth: { joinCode: code, name: 'Rahul' 
}, stdin, stdout });
    const rahulDone = rahul.run();
    await until(() => stdout.out.includes('you are driving'));
    stdin.write('hello from rahul\r');
    await until(() => (stdout.out.match(/hello from rahul/g) ?? []).length >= 2);
    const inv = await run(process.execPath, [BIN, 'invite'], { env });
    expect(inv.stdout).toMatch(new RegExp(`colabterm join \\S+:${port} --code ${code} --name <your name>`));
    const who = await run(process.execPath, [BIN, 'who'], { env });
    expect(who.stdout).toMatch(/Rahul \(driving\)/);
    const c1 = await run(process.execPath, [BIN, 'code', '--new'], { env });
    expect(c1.stdout).toMatch(/Join code: \d{6}/);
    expect(c1.stdout).not.toContain(code);
    await run(process.execPath, [BIN, 'kick', 'Rahul'], { env });
    expect(await rahulDone).toMatch(/removed/);
    host.kill('SIGTERM');
    expect(await exited).toBe(0);
  }, 40000);
  it('host (not headless) exits with the reason when the program dies before the owner presses Enter', async () => {
    const pty = await import('node-pty');
    const home = mkdtempSync(join(tmpdir(), 'colabterm-home-'));
    const env = { ...process.env, COLABTERM_HOME: home, COLABTERM_CMD: '/usr/bin/false' } as Record<string, 
string>;
    // A real terminal, so the host takes the "Press Enter to start" path. Nobody presses Enter.
    const host = pty.spawn(process.execPath, [BIN, 'host', '--port', '0'], { cols: 100, rows: 30, env });
    let out = '';
    host.onData((d) => { out += d; });
    const code = await new Promise<number>((r) => host.onExit((e) => r(e.exitCode)));
    expect(out).toMatch(/Press Enter to start/);
    expect(out).toMatch(/exited \(code 1\)/);
    expect(code).toBe(0);
  }, 15000);
  it('Ctrl-C at "Press Enter to start" stops the host', async () => {
    const pty = await import('node-pty');
    const home = mkdtempSync(join(tmpdir(), 'colabterm-home-'));
    const env = { ...process.env, COLABTERM_HOME: home, COLABTERM_CMD: '/bin/cat' } as Record<string, string>;
    const host = pty.spawn(process.execPath, [BIN, 'host', '--port', '0'], { cols: 100, rows: 30, env });
    let out = '';
    host.onData((d) => { out += d; });
    const exited = new Promise<number>((r) => host.onExit((e) => r(e.exitCode)));
    await until(() => out.includes('Press Enter to start'));
    host.write('\x03');
    expect(await exited).toBe(0);
  }, 15000);
  it('host fails fast with a clear message when the program is missing', async () => {
    const home = mkdtempSync(join(tmpdir(), 'colabterm-home-'));
    const r = await run(process.execPath, [BIN, 'host', '--headless', '--port', '0'], { env: { ...process.env, 
COLABTERM_HOME: home, COLABTERM_CMD: 'no-such-claude-binary' } }).catch((e) => e);
    expect(r.code).toBe(1);
    expect(String(r.stderr)).toMatch(/command not found: no-such-claude-binary/);
  });
});