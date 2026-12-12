import { hashToken, newJoinCode, newToken, Strikes } from './auth.js';
import { AttributionLog } from './attribution.js';
import { looksLikeApprovalPrompt } from './approval.js';
import { allowClientIp } from './office.js';
import { ReplayBuffer } from './replay.js';
import type { ParticipantRow, Store } from './store.js';
import type { TermSession } from './term.js';
import { PROTOCOL_VERSION, type ClientMsg, type PanelKind, type Role, type ServerMsg } from '../shared/protocol.js';
/** Commands any teammate may run (from the F8 panel); the rest are owner-only. Replay stays owner-only. */
const EVERYONE_CMDS = new Set(['who', 'catchup', 'timeline', 'coauthors']);
export interface Conn { send(msg: ServerMsg): void; close(): void; ip: string }
export interface ConnHandlers { onMessage(m: ClientMsg): void; onClose(): void }
interface Live {
  conn: Conn;
  pid: string | null;
  name: string;
  cols: number;
  rows: number;
  control: boolean;
  /** False until this client's snapshot is sent; output meanwhile waits in `pending`. */
  ready: boolean;
  pending: string[];
}
/** One shared terminal: who is connected, who drives, and what everyone sees. */
export class ShareHub {
  readonly sessionId: string;
  ownerToken: string;
  joinCode = newJoinCode();
  private store: Store;
  private term: TermSession;
  private strikes = new Strikes();
  private lives = new Set<Live>();
  private driver: Live | null = null;
  private ended = false;
  private endReason: string | null = null;
  private endCbs: ((reason: string) => void)[] = [];
  private joinAddrs: string[] = [];
  private programName = 'the program';
  /** A watcher who types takes over once the driver has been quiet this long. */
  private takeoverIdleMs: number;
  private lastDriverInput = 0;
  private readonly attribution = new AttributionLog();
  private readonly replay = new ReplayBuffer();
  private readonly lanOnly: boolean;
  private readonly promptQueue: { live: Live; text: string; name: string }[] = [];
  private raised = new Map<string, string>();
  private lastPromptBy: string | null = null;
  private approvalActive = false;
  constructor(opts: {
    store: Store;
    sessionId: string;
    term: TermSession;
    ownerName: string;
    programName?: string;
    takeoverIdleMs?: number;
    lanOnly?: boolean;
  }) {
    this.takeoverIdleMs = opts.takeoverIdleMs ?? 2000;
    this.lanOnly = opts.lanOnly ?? false;
    this.store = opts.store;
    this.sessionId = opts.sessionId;
    this.term = opts.term;
    this.store.setStatus(this.sessionId, 'open');
    this.ownerToken = newToken();
    const existing = this.store.ownerOf(this.sessionId);
    if (existing) this.store.setTokenHash(existing.id, hashToken(this.ownerToken));
    else this.store.addParticipant(this.sessionId, opts.ownerName, 'owner', hashToken(this.ownerToken));
    this.term.onData((data) => {
      this.replay.append(data);
      this.scanApproval(data);
      for (const l of this.lives) {
        if (!l.pid || l.control) continue;
        if (l.ready) l.conn.send({ type: 'output', data });
        else l.pending.push(data);
      }
    });
    const prog = opts.programName ?? 'the program';
    this.programName = prog;
    this.term.onExit((code) => void this.shutdown(`${prog} exited${code ? ` (code ${code})` : ''}`));
  }
  onEnd(cb: (reason: string) => void): void { this.endCbs.push(cb); }
  /** host:port addresses teammates can reach; used by the owner's invite command. */
  setJoinAddrs(addrs: string[]): void { this.joinAddrs = addrs; }
  connect(conn: Conn): ConnHandlers {
    if (!allowClientIp(conn.ip, this.lanOnly)) {
      conn.send({ type: 'error', code: 'forbidden', message: 'LAN-only mode: this address is not on a private network.' });
      conn.close();
      return { onMessage: () => {}, onClose: () => {} };
    }
    const live: Live = { conn, pid: null, name: '', cols: 80, rows: 24, control: false, ready: false, pending: [] };
    this.lives.add(live);
    return { onMessage: (m) => this.onMessage(live, m), onClose: () => this.onClose(live) };
  }
  // ---------- inbound ----------
  private onMessage(live: Live, m: ClientMsg): void {
    if (this.ended) {
      // The session is over: say so instead of leaving the client waiting forever.
      live.conn.send({ type: 'end', reason: this.endReason ?? 'the session has ended' });
      live.conn.close();
      return;
    }
    if (!live.pid) {
      if (m.type !== 'hello') return this.fail(live, 'hello_required', 'Send hello first.', false);
      return this.onHello(live, m);
    }
    const me = this.store.participant(live.pid);
    if (!me || me.revoked) return this.fail(live, 'kicked', 'You were removed from this session.');
    switch (m.type) {
      case 'hello':
        return;
      case 'input': {
        // Only the driver's own connection types into the program; the host decides, never the client.
        if (live.control) return;
        if (this.driver !== live) {
          if (!live.ready) return; // has not seen the screen yet
          if (me.role === 'viewer') return this.fail(live, 'not_driver', 'You are a viewer: you can watch, not type.', false);
          // Just start typing: you take over once the driver has been quiet for a moment, so two people never mix keys.
          if (this.driver && Date.now() - this.lastDriverInput < this.takeoverIdleMs) {
            return this.fail(live, 'not_driver', `${this.driver.name} is typing. Wait a moment, or press F2.`, false);
          }
          this.setDriver(live);
        }
        let data = m.data;
        if (data.includes('\x1a')) {
          if (this.programName === 'claude') {
            // Ctrl-Z would suspend claude, and nobody can `fg` it back in a shared session.
            data = data.replaceAll('\x1a', '');
            live.conn.send({ type: 'info', text: 'Ctrl-Z is off in a shared session (nobody could fg claude back). Undo typing: Ctrl-_' });
          } else this.undoSuspend(live.name);
        }
        this.lastDriverInput = Date.now();
        if (data.includes('\r') || data.includes('\n')) this.notePrompt(live.name, data);
        if (data) this.term.write(data);
        void this.scheduleQueueFlush();
        return;
      }
      case 'resize':
        live.cols = m.cols;
        live.rows = m.rows;
        if (this.driver === live) { this.term.resize(m.cols, m.rows); this.broadcastState(); }
        return;
      case 'take':
        if (live.control) return;
        if (me.role === 'viewer') return this.fail(live, 'forbidden', 'Viewers cannot drive.', false);
        this.setDriver(live);
        this.clearRaised(live.pid!);
        return;
      case 'queue':
        if (live.control) return;
        if (me.role === 'viewer') return this.fail(live, 'forbidden', 'Viewers cannot queue prompts.', false);
        this.promptQueue.push({ live, text: m.text, name: live.name });
        live.conn.send({ type: 'info', text: `Queued (${this.promptQueue.length} in line). Runs when the driver goes idle.` });
        this.maybeFlushQueue();
        return;
      case 'raise':
        if (live.control) return;
        if (me.role === 'viewer') return this.fail(live, 'forbidden', 'Viewers cannot raise hand.', false);
        if (m.up) this.raised.set(live.pid!, live.name);
        else this.raised.delete(live.pid!);
        this.broadcastState();
        return;
      case 'refresh':
        if (live.control) return;
        return this.sendSnapshot(live);
      case 'cmd':
        return this.onCmd(live, me, m.name, m.args);
    }
  }
  private onHello(live: Live, m: Extract<ClientMsg, { type: 'hello' }>): void {
    if (m.protocolVersion !== PROTOCOL_VERSION) return this.fail(live, 'protocol_mismatch', `Host speaks protocol ${PROTOCOL_VERSION}; update colabterm.`);
    if (this.strikes.blocked(live.conn.ip)) return this.fail(live, 'blocked', 'Too many wrong codes from this address.');
    if (m.sessionId && m.sessionId !== this.sessionId) return this.fail(live, 'wrong_session', 'This host runs a different session.');
    let me: ParticipantRow | null;
    let token: string;
    if (m.token) {
      me = this.store.participantByToken(this.sessionId, hashToken(m.token));
      if (!me) return this.fail(live, 'bad_token', 'Unknown or revoked login. Join again with a code.');
      token = m.token;
    } else {
      if (!m.joinCode || m.joinCode !== this.joinCode) {
        this.strikes.fail(live.conn.ip);
        return this.fail(live, 'bad_code', 'Wrong join code.');
      }
      if (m.control) return this.fail(live, 'forbidden', 'Owner commands need the owner login.');
      if (!m.name) return this.fail(live, 'name_required', 'Pass --name.');
      if (this.store.participantByName(this.sessionId, m.name)) return this.fail(live, 'name_taken', `The name ${m.name} is taken.`);
      token = newToken();
      me = this.store.addParticipant(this.sessionId, m.name, 'contributor', hashToken(token));
    }
    if (m.control && me.role !== 'owner') return this.fail(live, 'forbidden', 'Owner commands need the owner login.');
    const session = this.store.getSession(this.sessionId)!;
    live.conn.send({
      type: 'welcome', sessionId: this.sessionId, participantId: me.id, token, name: me.name, role: me.role, 
cwd: session.cwd,
      ...(me.role === 'owner' ? { joinCode: this.joinCode } : {}),
    });
    live.pid = me.id;
    live.name = me.name;
    live.cols = m.cols;
    live.rows = m.rows;
    live.control = !!m.control;
    if (live.control) return;
    this.sendSnapshot(live);
    // The first person to arrive drives; everyone after watches until they take over (F2).
    if (!this.driver && me.role !== 'viewer') this.setDriver(live);
    else this.broadcastState();
  }
  /**
   * Snapshot of everything received so far, then whatever arrived meanwhile, then live.
   * snapshotAsync queues its marker now, so output after this point is in `pending`, not in the snapshot.
   */
  private sendSnapshot(live: Live): void {
    live.ready = false;
    void this.term.snapshotAsync().then((data) => {
      if (!this.lives.has(live)) return;
      live.conn.send({ type: 'snapshot', data });
      for (const d of live.pending) live.conn.send({ type: 'output', data: d });
      live.pending = [];
      live.ready = true;
    });
  }
  private onCmd(live: Live, me: ParticipantRow, name: string, args: string[]): void {
    const info = (text: string) => live.conn.send({ type: 'info', text });
    // Owner CLI commands (control connections) print text; a teammate's F8 panel shows it full-screen.
    const panel = (kind: PanelKind, text: string) => (live.control ? info(text) : live.conn.send({ type: 'panel', kind, text }));
    const isOwner = me.role === 'owner';
    if (!EVERYONE_CMDS.has(name) && !isOwner) return this.fail(live, 'forbidden', `${name} is for the owner.`, false);
    switch (name) {
      case 'who': {
        const names = this.onlineNames().map((n) => (this.driver?.name === n ? `${n} (driving)` : n));
        return info(`Online: ${names.join(', ') || 'nobody'}${isOwner ? ` · code ${this.joinCode}` : ''}`);
      }
      case 'invite': {
        const addrs = this.joinAddrs.length ? this.joinAddrs : ['<host-ip>'];
        const text = addrs.map((a) => `colabterm join ${a} --code ${this.joinCode} --name <your name>`).join('\n');
        return live.conn.send({ type: 'invite', text });
      }
      case 'code':
        if (args[0] === 'new') this.joinCode = newJoinCode();
        return info(`Join code: ${this.joinCode}`);
      case 'kick': {
        const target = this.store.participantByName(this.sessionId, args[0] ?? '');
        if (!target) return info(`No one called ${args[0] ?? '?'}.`);
        if (target.id === me.id) return info('You cannot kick yourself.');
        this.store.revoke(target.id);
        this.joinCode = newJoinCode();
        for (const l of [...this.lives]) if (l.pid === target.id) this.fail(l, 'kicked', 'You were removed from this session.');
        return this.infoOwners(`${target.name} removed. New join code: ${this.joinCode}`);
      }
      case 'role': {
        const target = this.store.participantByName(this.sessionId, args[0] ?? '');
        const role = args[1] as Role;
        if (!target || (role !== 'viewer' && role !== 'contributor')) return info('Usage: role <name> viewer|contributor');
        if (target.role === 'owner') return info('Cannot change the owner.');
        this.store.setRole(target.id, role);
        if (role === 'viewer' && this.driver?.pid === target.id) this.pickNewDriver();
        return info(`${target.name} is now ${role}.`);
      }
      case 'timeline':
        return panel('timeline', this.attribution.formatTimeline(25));
      case 'coauthors':
        return panel('coauthors', this.attribution.coAuthorTrailers());
      case 'catchup': {
        const driving = this.driver ? `${this.driver.name} is driving` : 'Nobody is driving';
        const head = `${driving} · online: ${this.onlineNames().join(', ') || 'nobody'}`;
        const recent = this.attribution.formatTimeline(8);
        const screen = this.replay.excerpt(2500).trim();
        const tail = screen ? `\n\n--- recent screen ---\n${screen.slice(-2000)}` : '';
        return panel('catchup', `${head}\n\nRecent prompts:\n${recent}${tail}`);
      }
      case 'replay': {
        const ex = this.replay.excerpt(8000);
        return panel('replay', ex ? `Last ~10 min (truncated):\n${ex.slice(-7500)}` : 'Replay buffer is empty.');
      }
      default:
        return info(`Unknown command ${name}. Try: who, invite, code [new], kick, role, timeline, coauthors, catchup, replay`);
    }
  }
  private onClose(live: Live): void {
    this.lives.delete(live);
    if (live.pid) this.raised.delete(live.pid);
    if (this.ended || !live.pid || live.control) return;
    if (this.driver === live) this.pickNewDriver();
    else this.broadcastState();
  }
  // ---------- driver ----------
  private setDriver(live: Live): void {
    this.driver = live;
    if (live.pid) this.clearRaised(live.pid);
    this.term.resize(live.cols, live.rows);
    this.broadcastState();
  }
  private clearRaised(pid: string): void {
    this.raised.delete(pid);
    this.broadcastState();
  }
  private notePrompt(name: string, data: string): void {
    const parts = data.split(/\r?\n/);
    const line = parts[parts.length - 2] ?? parts[0] ?? '';
    const trimmed = line.trim();
    if (trimmed) {
      this.attribution.record(name, trimmed);
      this.lastPromptBy = name;
    }
  }
  private queueFlushTimer: NodeJS.Timeout | null = null;
  private scheduleQueueFlush(): void {
    if (this.queueFlushTimer) return;
    this.queueFlushTimer = setTimeout(() => {
      this.queueFlushTimer = null;
      this.maybeFlushQueue();
    }, this.takeoverIdleMs + 50);
    this.queueFlushTimer.unref?.();
  }
  private maybeFlushQueue(): void {
    if (!this.promptQueue.length || this.ended) return;
    if (this.driver && Date.now() - this.lastDriverInput < this.takeoverIdleMs) return;
    const item = this.promptQueue.shift()!;
    if (!this.lives.has(item.live) || !item.live.pid) return;
    const me = this.store.participant(item.live.pid);
    if (!me || me.revoked || me.role === 'viewer') {
      this.maybeFlushQueue();
      return;
    }
    this.setDriver(item.live);
    this.lastDriverInput = Date.now();
    this.attribution.record(item.name, item.text);
    this.lastPromptBy = item.name;
    this.term.write(item.text);
    for (const l of this.lives) {
      if (l.pid && !l.control) l.conn.send({ type: 'info', text: `Queued prompt from ${item.name} is running.` });
    }
  }
  private scanApproval(data: string): void {
    const waiting = looksLikeApprovalPrompt(data);
    if (waiting && !this.approvalActive) {
      this.approvalActive = true;
      const who = this.lastPromptBy;
      const text = who
        ? `${this.programName} may be waiting for approval (prompt from ${who}). Check the screen.`
        : `${this.programName} may be waiting for approval. Check the screen.`;
      const msg: ServerMsg = { type: 'alert', kind: 'approval', text, promptBy: who };
      for (const l of this.lives) if (l.pid && !l.control) l.conn.send(msg);
    } else if (!waiting) {
      this.approvalActive = false;
    }
  }
  /** The wheel goes to the owner if online, else to whoever joined first (viewers never drive). */
  private pickNewDriver(): void {
    const candidates = [...this.lives].filter((l) => l.pid && !l.control && this.store.participant(l.pid)?.role 
!== 'viewer');
    const next = candidates.find((l) => this.store.participant(l.pid!)?.role === 'owner') ?? candidates[0] ?? 
null;
    if (next) this.setDriver(next);
    else { this.driver = null; this.broadcastState(); }
  }
  // ---------- outbound ----------
  private onlineNames(): string[] {
    const names: string[] = [];
    for (const l of this.lives) if (l.pid && !l.control && !names.includes(l.name)) names.push(l.name);
    return names;
  }
  private broadcastState(): void {
    const msg: ServerMsg = {
      type: 'state',
      driverId: this.driver?.pid ?? null,
      driverName: this.driver?.name ?? null,
      online: this.onlineNames(),
      raised: [...this.raised.values()],
      cols: this.term.size.cols,
      rows: this.term.size.rows,
    };
    for (const l of this.lives) if (l.pid && !l.control) l.conn.send(msg);
  }
  /** Ctrl-Z stops the program, and nobody can `fg` it here: wake it shortly after, and say why. */
  private undoSuspend(who: string): void {
    setTimeout(() => {
      if (this.ended) return;
      this.term.resume();
      for (const l of this.lives) if (l.pid && !l.control) l.conn.send({ type: 'info', text: `${who} pressed Ctrl-Z — resumed ${this.programName} (no fg in a shared session)` });
    }, 300).unref?.();
  }
  private infoOwners(text: string): void {
    for (const l of this.lives) if (l.pid && this.store.participant(l.pid)?.role === 'owner') l.conn.send({ 
type: 'info', text });
  }
  private fail(live: Live, code: string, message: string, close = true): void {
    live.conn.send({ type: 'error', code, message });
    if (close) live.conn.close();
  }
  async shutdown(reason: string): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.endReason = reason;
    for (const l of [...this.lives]) {
      if (l.pid) l.conn.send({ type: 'end', reason });
      l.conn.close();
    }
    this.store.setStatus(this.sessionId, 'closed');
    this.term.kill();
    for (const cb of this.endCbs) cb(reason);
  }
}