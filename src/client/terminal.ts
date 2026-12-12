import WebSocket from 'ws';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { parseServerMsg, PROTOCOL_VERSION, type ClientMsg, type ServerMsg, type StateMsg } from 
'../shared/protocol.js';
import { KeyRouter, titleFor } from './keys.js';
import { DraftEditor, HELP_LINES, bodyHeight, renderPanel, wrap } from './panel.js';
import { desktopNotify } from './notify.js';
import type { PanelKind } from '../shared/protocol.js';
export type Auth = { joinCode: string; name: string } | { token: string };
export interface Me { sessionId: string; participantId: string; name: string; role: string; cwd: string; token: 
string; joinCode?: string }
type Stdin = NodeJS.ReadableStream & { isTTY?: boolean; setRawMode?(raw: boolean): unknown };
type Panel =
  | { kind: 'draft'; editor: DraftEditor }
  | { kind: 'help'; scroll: number }
  | { kind: 'session'; tab: PanelKind; texts: Partial<Record<PanelKind, string>>; scroll: number };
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
  /** A full-screen panel drawn over the shared screen on this terminal only; null = showing the session. */
  private panel: Panel | null = null;
  private backoff: number;
  private timer: NodeJS.Timeout | null = null;
  private titleTimer: NodeJS.Timeout | null = null;
  private finished = false;
  private finish!: (reason: string) => void;
  private stdin: Stdin;
  private stdout: Stdout;
  constructor(private opts: { url: string; auth: Auth; sessionId?: string; stdin?: Stdin; stdout?: Stdout; 
minBackoffMs?: number; maxBackoffMs?: number; copy?: (text: string) => boolean;
    notify?: (title: string, body: string) => void }) {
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
        if (!this.panel) this.write(CLEAR + m.data); // with a panel open, a fresh snapshot comes on close
        return;
      case 'output':
        if (!this.panel) this.write(m.data);
        return;
      case 'state': {
        const before = new Set(this.state?.raised ?? []);
        this.state = m;
        this.refreshTitle();
        this.noticeRaisedHands(before);
        if (this.panel?.kind === 'draft') this.drawPanel();
        return;
      }
      case 'panel':
        if (this.panel?.kind === 'session') {
          this.panel.texts[m.kind] = m.text;
          this.drawPanel();
        }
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
    if (this.panel) return this.panelKeys(chunk);
    const isDriver = !!this.me && this.state?.driverId === this.me.participantId;
    const { send, actions } = this.keys.feed(chunk, isDriver);
    if (send) this.send({ type: 'input', data: send });
    for (const a of actions) {
      if (a === 'take') this.send({ type: 'take' });
      if (a === 'who') this.send({ type: 'cmd', name: 'who', args: [] });
      if (a === 'invite') this.send({ type: 'cmd', name: 'invite', args: [] });
      if (a === 'draft') {
        if (this.me?.role === 'viewer') this.flash('colabterm · viewers cannot queue prompts');
        else this.openPanel({ kind: 'draft', editor: new DraftEditor() });
      }
      if (a === 'raise') this.toggleHand();
      if (a === 'panel') this.openSession('catchup');
      if (a === 'help') this.openPanel({ kind: 'help', scroll: 0 });
      if (a === 'leave') this.end('You left the session.');
    }
  };
  private isMe(name: string): boolean { return name === this.me?.name; }
  private toggleHand(): void {
    if (this.me?.role === 'viewer') return this.flash('colabterm · viewers cannot raise hand');
    const up = !(this.state?.raised ?? []).some((n) => this.isMe(n));
    this.send({ type: 'raise', up });
    const driver = this.state?.driverName;
    this.flash(up ? `colabterm · ✋ hand raised${driver ? ` — ${driver} was notified` : ''} · F7 to lower` : 'colabterm · hand lowered');
  }
  /** The driver and the owner hear about a newly raised hand: bell, title, desktop notification. */
  private noticeRaisedHands(before: Set<string>): void {
    if (!this.me || !this.state) return;
    const iDrive = this.state.driverId === this.me.participantId;
    if (!iDrive && this.me.role !== 'owner') return;
    const fresh = (this.state.raised ?? []).filter((n) => !before.has(n) && !this.isMe(n));
    if (!fresh.length) return;
    const who = fresh.join(', ');
    const text = `${who} raised a hand and ${fresh.length > 1 ? 'want' : 'wants'} to type`;
    this.write('\x07');
    this.flash(`colabterm · ✋ ${text}`);
    (this.opts.notify ?? desktopNotify)('colabterm ✋', iDrive ? `${text}. Pause typing to let them in.` : text);
  }
  private sessionTabs(): PanelKind[] {
    return this.me?.role === 'owner' ? ['catchup', 'timeline', 'coauthors', 'replay'] : ['catchup', 'timeline', 'coauthors'];
  }
  private openSession(tab: PanelKind): void {
    this.openPanel({ kind: 'session', tab, texts: {}, scroll: 0 });
    this.send({ type: 'cmd', name: tab, args: [] });
  }
  private openPanel(p: Panel): void {
    if (!this.panel) this.write('\x1b[?1049h' + MODES_OFF); // alternate screen: the shared screen stays untouched underneath
    this.panel = p;
    this.drawPanel();
  }
  private closePanel(): void {
    if (!this.panel) return;
    this.panel = null;
    this.write('\x1b[0m\x1b[?25h\x1b[?1049l');
    this.send({ type: 'refresh' }); // the host redraws the screen as it is now
    this.refreshTitle();
  }
  private panelLines(p: Panel): string[] {
    const width = this.size().cols - 4;
    if (p.kind === 'help') return HELP_LINES;
    if (p.kind === 'session') return wrap(p.texts[p.tab] ?? 'Loading…', width);
    return [];
  }
  private drawPanel(): void {
    const p = this.panel;
    if (!p || this.finished) return;
    const size = this.size();
    if (p.kind === 'draft') {
      const s = this.state;
      const iDrive = !!s && !!this.me && s.driverId === this.me.participantId;
      const status = !s?.driverId ? 'Nobody is driving: your prompt runs right away.'
        : iDrive ? 'You are driving: your prompt runs as soon as you stop typing.'
        : `${s.driverName} is driving. Your prompt runs when they pause.`;
      return this.write(p.editor.render(size, status, ''));
    }
    if (p.kind === 'help') {
      return this.write(renderPanel({ title: 'Help', lines: this.panelLines(p), scroll: p.scroll, footer: 'Esc close', size }));
    }
    const labels: Record<PanelKind, string> = { catchup: 'Catch-up', timeline: 'Timeline', coauthors: 'Co-authors', replay: 'Replay' };
    const tabs = this.sessionTabs().map((t) => ({ label: labels[t], active: t === p.tab }));
    const copy = p.tab === 'coauthors' ? ' · c copy' : '';
    this.write(renderPanel({ title: 'Session', tabs, lines: this.panelLines(p), scroll: p.scroll, footer: `←/→ or Tab switch · ↑/↓ scroll${copy} · Esc close`, size }));
  }
  private panelKeys(chunk: string): void {
    const p = this.panel!;
    if (p.kind === 'draft') {
      const r = p.editor.feed(chunk);
      if (r.kind === 'stay') return this.drawPanel();
      this.closePanel();
      if (r.kind === 'submit') this.send({ type: 'queue', text: r.text + '\r' });
      else this.flash('colabterm · draft cancelled');
      return;
    }
    // Help and session panels: navigation keys only.
    const key = chunk.replace(/^\x1b\[1;\d/, '\x1b[');
    if (key === '\x1b' || key === 'q' || key === '\x03' || key === '\x1b[27u' || /^\x1b(\[1[19]~|OP|\[P)$/.test(key)) return this.closePanel();
    const lines = this.panelLines(p).length;
    const page = bodyHeight(this.size(), p.kind === 'session');
    const maxScroll = Math.max(0, lines - page);
    const scrollBy = (n: number) => { p.scroll = Math.min(maxScroll, Math.max(0, p.scroll + n)); this.drawPanel(); };
    if (key === '\x1b[A' || key === '\x1bOA' || key === 'k') return scrollBy(-1);
    if (key === '\x1b[B' || key === '\x1bOB' || key === 'j') return scrollBy(1);
    if (key === '\x1b[5~' || key === 'b') return scrollBy(-page);
    if (key === '\x1b[6~' || key === ' ') return scrollBy(page);
    if (p.kind !== 'session') return;
    const tabs = this.sessionTabs();
    const move = key === '\x1b[C' || key === '\x1bOC' || key === '\t' || key === 'l' ? 1 : key === '\x1b[D' || key === '\x1bOD' || key === '\x1b[Z' || key === 'h' ? -1 : 0;
    if (move) {
      const tab = tabs[(tabs.indexOf(p.tab) + move + tabs.length) % tabs.length];
      p.tab = tab;
      p.scroll = 0;
      this.drawPanel();
      this.send({ type: 'cmd', name: tab, args: [] });
      return;
    }
    if (key === 'c' && p.tab === 'coauthors' && p.texts.coauthors) {
      (this.opts.copy ?? pbcopy)(p.texts.coauthors);
      this.flash('colabterm · co-author lines copied');
    }
  }
  private onResize = (): void => {
    this.send({ type: 'resize', ...this.size() });
    this.refreshTitle();
    this.drawPanel();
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