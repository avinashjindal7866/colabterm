import WebSocket from 'ws';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { parseServerMsg, PROTOCOL_VERSION, type ClientMsg, type ServerMsg, type StateMsg } from 
'../shared/protocol.js';
import { HELP, KeyRouter, titleFor } from './keys.js';
import { DraftEditor } from './draft.js';
export type Auth = { joinCode: string; name: string } | { token: string };
export interface Me { sessionId: string; participantId: string; name: string; role: string; cwd: string; token: 
string; joinCode?: string }
type Stdin = NodeJS.ReadableStream & { isTTY?: boolean; setRawMode?(raw: boolean): unknown };
type Stdout = NodeJS.WritableStream & { columns?: number; rows?: number } & EventEmitter;
const FATAL = new Set(['protocol_mismatch', 'bad_code', 'bad_token', 'blocked', 'name_taken', 'name_required', 
'kicked', 'wrong_session', 'forbidden']);
/**
 * Turn off input modes a program may have turned on: bracketed paste, focus reports, mouse,
 * application cursor/keypad, kitty keyboard. A snapshot only turns modes ON, so we start each
 * snapshot from clean modes, and leave the user's shell clean when we exit.
 */
const MODES_OFF = '\x1b[?2004l\x1b[?1004l\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?1l\x1b>\x1b[<u';
const CLEAR = MODES_OFF + '\x1b[H\x1b[2J\x1b[3J';
const setTitle = (t: string) => `\x1b]0;${t}\x07`;
/** Copy text to the macOS clipboard. False when there is no pbcopy (then we show the text instead). */
const pbcopy = (text: string): boolean => {
  try { return spawnSync('pbcopy', { input: text }).status === 0; } catch { return false; }
};
/**
 * One person's terminal attached to a shared session: raw keys up, the program's screen down.
 * colabterm never draws on the screen itself; it only uses the terminal title and the bell.
 */
export class TerminalClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private auth: Auth;
  private sessionId?: string;
  private me: Me | null = null;
  private state: StateMsg | null = null;
  private keys = new KeyRouter();
  private draft = new DraftEditor();
  private backoff: number;
  private timer: NodeJS.Timeout | null = null;
  private titleTimer: NodeJS.Timeout | null = null;
  private finished = false;
  private finish!: (reason: string) => void;
  private stdin: Stdin;
  private stdout: Stdout;
  constructor(private opts: { url: string; auth: Auth; sessionId?: string; stdin?: Stdin; stdout?: Stdout; 
minBackoffMs?: number; maxBackoffMs?: number; copy?: (text: string) => boolean }) {
    super();
    this.auth = opts.auth;
    this.sessionId = opts.sessionId;
    this.stdin = opts.stdin ?? process.stdin;
    this.stdout = (opts.stdout ?? process.stdout) as Stdout;
    this.backoff = opts.minBackoffMs ?? 1000;
  }
  get token(): string | undefined { return this.me?.token; }
  /** Resolves with the reason the session ended for this terminal. */
  run(): Promise<string> {
    const done = new Promise<string>((r) => { this.finish = r; });
    if (this.stdin.isTTY) this.stdin.setRawMode?.(true);
    this.stdin.resume();
    this.stdin.on('data', this.onKeys);
    this.stdout.on('resize', this.onResize);
    this.title('colabterm · connecting…');
    this.open();
    return done;
  }
  stop(reason = 'stopped'): void { this.end(reason); }
  private size() { return { cols: this.stdout.columns ?? 80, rows: this.stdout.rows ?? 24 }; }
  private send(m: ClientMsg): void { if (this.ws?.readyState === WebSocket.OPEN) 
this.ws.send(JSON.stringify(m)); }
  private write(s: string): void { this.stdout.write(s); }
  private title(t: string): void { this.write(setTitle(t)); }
  private flash(text: string): void {
    // A message shown in the title for a few seconds, then the normal title comes back.
    this.title(text);
    if (this.titleTimer) clearTimeout(this.titleTimer);
    this.titleTimer = setTimeout(() => this.refreshTitle(), 4000);
    this.titleTimer.unref?.();
  }
  private refreshTitle(): void {
    if (this.finished || !this.state || !this.me) return;
    this.title(titleFor(this.state, this.me.participantId, this.size(), this.me.sessionId));
  }
  private open(): void {
    if (this.finished) return;
    const ws = new WebSocket(this.opts.url);
    this.ws = ws;
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: this.sessionId, 
...this.auth, ...this.size() }));
    });
    ws.on('message', (d) => { const m = parseServerMsg(d.toString()); if (m) this.onMsg(m); });
    ws.on('error', () => { /* close follows */ });
    ws.on('close', () => {
      if (this.ws !== ws || this.finished) return;
      this.title(`colabterm · reconnecting… (host unreachable)`);
      this.timer = setTimeout(() => this.open(), this.backoff);
      this.backoff = Math.min(this.backoff * 2, this.opts.maxBackoffMs ?? 30_000);
    });
  }
  private onMsg(m: ServerMsg): void {
    switch (m.type) {
      case 'welcome': {
        const { type: _t, ...me } = m;
        this.me = me;
        this.auth = { token: m.token };
        this.sessionId = m.sessionId;
        this.backoff = this.opts.minBackoffMs ?? 1000;
        this.emit('welcome', me);
        return;
      }
      case 'snapshot':
        this.write(CLEAR + m.data);
        return;
      case 'output':
        this.write(m.data);
        return;
      case 'state':
        this.state = m;
        this.refreshTitle();
        return;
      case 'info':
        this.flash(`colabterm · ${m.text}`);
        return;
      case 'error':
        if (FATAL.has(m.code)) this.end(m.message);
        else {
          if (m.code === 'not_driver') this.write('\x07');
          this.flash(`colabterm · ${m.message}`);
        }
        return;
      case 'end':
        this.end(m.reason);
        return;
      case 'invite':
        if ((this.opts.copy ?? pbcopy)(m.text)) this.flash('colabterm · join command copied — paste it to your team');
        else this.flash(`colabterm · ${m.text.split('\n')[0]}`);
        return;
      case 'alert':
        this.write('\x07');
        this.flash(`colabterm · ${m.text}`);
        return;
    }
  }
  private onKeys = (buf: Buffer | string): void => {
    const chunk = buf.toString();
    if (this.draft.active) {
      for (const ch of chunk) {
        const r = this.draft.key(ch);
        if (this.draft.active) this.title(`colabterm · ${this.draft.titlePrefix()}`);
        if (r.kind === 'submit') {
          this.send({ type: 'queue', text: r.text + '\r' });
          this.flash('colabterm · prompt queued — runs when the driver goes idle');
          this.refreshTitle();
        } else if (r.kind === 'cancel') {
          this.flash('colabterm · draft cancelled');
          this.refreshTitle();
        }
      }
      return;
    }
    const isDriver = !!this.me && this.state?.driverId === this.me.participantId;
    const { send, actions, bell } = this.keys.feed(chunk, isDriver);
    if (send) this.send({ type: 'input', data: send });
    if (bell) this.write('\x07');
    for (const a of actions) {
      if (a === 'take') this.send({ type: 'take' });
      if (a === 'who') this.send({ type: 'cmd', name: 'who', args: [] });
      if (a === 'invite') this.send({ type: 'cmd', name: 'invite', args: [] });
      if (a === 'catchup') this.send({ type: 'cmd', name: 'catchup', args: [] });
      if (a === 'draft') {
        if (this.me?.role === 'viewer') this.flash('colabterm · viewers cannot queue prompts');
        else {
          this.draft.enter();
          this.title(`colabterm · ${this.draft.titlePrefix()}`);
        }
      }
      if (a === 'raise') {
        if (this.me?.role === 'viewer') this.flash('colabterm · viewers cannot raise hand');
        else this.send({ type: 'raise', up: true });
      }
      if (a === 'help') this.flash(HELP);
      if (a === 'leave') this.end('You left the session.');
    }
  };
  private onResize = (): void => {
    this.send({ type: 'resize', ...this.size() });
    this.refreshTitle();
  };
  private end(reason: string): void {
    if (this.finished) return;
    this.finished = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.titleTimer) clearTimeout(this.titleTimer);
    this.stdin.off('data', this.onKeys);
    this.stdout.off('resize', this.onResize);
    if (this.stdin.isTTY) this.stdin.setRawMode?.(false);
    this.stdin.pause();
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.title('');
    // Leave claude's last screen visible; reset colours and show the cursor before our message.
    this.write(MODES_OFF + '\x1b[?1049l\x1b[0m\x1b[?25h\r\n');
    this.finish(reason);
  }
}