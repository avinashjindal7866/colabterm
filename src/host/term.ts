import pty from 'node-pty';
import xterm from '@xterm/headless';
import serialize from '@xterm/addon-serialize';
import { accessSync, chmodSync, constants, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, delimiter, dirname, isAbsolute, join } from 'node:path';
export const SCROLLBACK = 5000;
/** node-pty's prebuilt spawn-helper sometimes ships without +x; without it every spawn fails. */
function ensureSpawnHelper(): void {
  try {
    const root = dirname(createRequire(import.meta.url).resolve('node-pty/package.json'));
    const pre = join(root, 'prebuilds');
    if (!existsSync(pre)) return;
    for (const d of readdirSync(pre)) {
      const helper = join(pre, d, 'spawn-helper');
      if (existsSync(helper)) chmodSync(helper, 0o755);
    }
  } catch { /* best effort */ }
}
/** Full path of an executable, searching PATH like a shell would; throws if there is none. */
/**
 * Environment for the shared program. For claude: no full-screen (alternate screen) mode and no mouse
 * capture, so its output lands in each person's normal terminal history and everyone scrolls on their own.
 * A value the user set themselves wins.
 */
export function programEnv(cmd: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  if (basename(cmd) !== 'claude') return { ...base };
  return { CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN: '1', CLAUDE_CODE_DISABLE_MOUSE: '1', ...base };
}
export function resolveCommand(cmd: string, pathEnv = process.env.PATH ?? ''): string {
  const ok = (p: string) => { try { accessSync(p, constants.X_OK); return true; } catch { return false; } };
  if (cmd.includes('/')) {
    if (isAbsolute(cmd) ? ok(cmd) : ok(join(process.cwd(), cmd))) return cmd;
  } else {
    for (const dir of pathEnv.split(delimiter)) if (dir && ok(join(dir, cmd))) return join(dir, cmd);
  }
  throw new Error(`command not found: ${cmd}`);
}
/** One program (an AI agent such as `claude`, or any CLI) running in a PTY, plus a headless terminal that mirrors its screen. */
export class TermSession {
  private proc: pty.IPty;
  private mirror: xterm.Terminal;
  private ser: serialize.SerializeAddon;
  private dataCbs: ((d: string) => void)[] = [];
  private exitCbs: ((code: number) => void)[] = [];
  private exited = false;
  size: { cols: number; rows: number };
  constructor(opts: { cmd: string; args: string[]; cwd: string; cols: number; rows: number; env?: 
NodeJS.ProcessEnv }) {
    ensureSpawnHelper();
    this.size = { cols: opts.cols, rows: opts.rows };
    this.mirror = new xterm.Terminal({ cols: opts.cols, rows: opts.rows, scrollback: SCROLLBACK, 
allowProposedApi: true });
    this.ser = new serialize.SerializeAddon();
    this.mirror.loadAddon(this.ser);
    this.proc = pty.spawn(resolveCommand(opts.cmd, (opts.env ?? process.env).PATH), opts.args, {
      name: 'xterm-256color', cols: opts.cols, rows: opts.rows, cwd: opts.cwd,
      env: { ...(opts.env ?? process.env), TERM: 'xterm-256color' } as Record<string, string>,
    });
    this.proc.onData((d) => {
      this.mirror.write(d);
      for (const cb of this.dataCbs) cb(d);
    });
    this.proc.onExit(({ exitCode }) => {
      this.exited = true;
      for (const cb of this.exitCbs) cb(exitCode);
    });
  }
  onData(cb: (d: string) => void): void { this.dataCbs.push(cb); }
  onExit(cb: (code: number) => void): void { this.exitCbs.push(cb); }
  write(data: string): void { if (!this.exited) this.proc.write(data); }
  resize(cols: number, rows: number): void {
    if (this.exited || (cols === this.size.cols && rows === this.size.rows)) return;
    this.size = { cols, rows };
    this.proc.resize(cols, rows);
    this.mirror.resize(cols, rows);
  }
  /**
   * The screen and scrollback as escape sequences that redraw it. Note: the mirror applies
   * writes asynchronously; callers that need "everything so far" use snapshotAsync().
   */
  snapshot(): string { return this.ser.serialize({ scrollback: SCROLLBACK }); }
  /** Waits until every byte received so far is applied to the mirror, then serializes. */
  snapshotAsync(): Promise<string> {
    return new Promise((r) => this.mirror.write('', () => r(this.snapshot())));
  }
  get running(): boolean { return !this.exited; }
  /**
   * Wake the program if it was stopped (Ctrl-Z). There is no shell behind it to run `fg`,
   * so a stopped program would freeze the session for everyone. Signals the whole process group.
   */
  resume(): void {
    if (this.exited) return;
    try { process.kill(-this.proc.pid, 'SIGCONT'); } catch { try { process.kill(this.proc.pid, 'SIGCONT'); } 
catch { /* gone */ } }
  }
  kill(): void {
    if (this.exited) return;
    try { this.proc.kill(); } catch { /* gone */ }
  }
}