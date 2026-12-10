import type { StateMsg } from '../shared/protocol.js';

/** Legacy telnet escape (still recognized). */
export const PREFIX = '\x1d';

export type Action = 'take' | 'leave' | 'who' | 'invite' | 'help' | 'draft' | 'raise' | 'catchup';

const LETTERS: Record<string, Action> = {
  d: 'take',
  q: 'leave',
  w: 'who',
  i: 'invite',
  p: 'draft',
  r: 'raise',
  c: 'catchup',
};

/** Common terminal encodings for function keys (xterm / iTerm / Windows Terminal). */
const FN_SEQUENCES: [string, Action][] = [
  ['\x1b[11~', 'help'],
  ['\x1bOP', 'help'],
  ['\x1b[12~', 'take'],
  ['\x1bOQ', 'take'],
  ['\x1b[13~', 'who'],
  ['\x1bOR', 'who'],
  ['\x1b[14~', 'leave'],
  ['\x1bOS', 'leave'],
  ['\x1b[15~', 'invite'],
  ['\x1b[17~', 'invite'],
].sort((a, b) => b[0].length - a[0].length) as [string, Action][];

/** Exported for tests (F2 = drive in xterm SS3 mode). */
export const F2_DRIVE = '\x1bOQ';
export const F4_LEAVE = '\x1bOS';
export const F5_INVITE = '\x1b[15~';

export const HELP =
  'colabterm: F2 drive · F3 who · F4 leave · F5 invite (host) · F1 help · Ctrl-] p draft queue · r raise hand · c catch-up';

function consumeFunctionKeys(chunk: string): { rest: string; actions: Action[] } {
  const actions: Action[] = [];
  let i = 0;
  while (i < chunk.length) {
    let matched: Action | null = null;
    let len = 0;
    for (const [seq, act] of FN_SEQUENCES) {
      if (chunk.startsWith(seq, i)) {
        matched = act;
        len = seq.length;
        break;
      }
    }
    if (!matched) break;
    actions.push(matched);
    i += len;
  }
  return { rest: chunk.slice(i), actions };
}

/** Splits raw stdin into keys for the program and colabterm actions. Watchers' terminal reports are dropped;
 * their typing goes up and the host decides. */
export class KeyRouter {
  private armed = false;
  /** Inside an escape sequence a watcher's terminal sent (mouse, focus, arrow key): skip it silently. */
  private esc: 'none' | 'start' | 'csi' | 'ss3' | number = 'none';
  private csiLen = 0;

  feed(chunk: string, isDriver: boolean): { send: string; actions: Action[]; bell: boolean } {
    const fn = consumeFunctionKeys(chunk);
    let send = '';
    let dropped = false;
    const actions: Action[] = [...fn.actions];
    for (const ch of fn.rest) {
      if (!isDriver && this.skipEscape(ch)) continue;
      if (this.armed) {
        this.armed = false;
        if (ch === PREFIX) {
          send += PREFIX;
          continue;
        }
        actions.push(LETTERS[ch.toLowerCase()] ?? 'help');
        continue;
      }
      if (ch === PREFIX) {
        this.armed = true;
        continue;
      }
      if (!isDriver && ch === '\x1b') this.esc = 'start';
      else send += ch;
    }
    return { send, actions, bell: dropped };
  }

  /** True when ch belongs to a terminal report or special key; those are not "typing", so no bell. */
  private skipEscape(ch: string): boolean {
    const e = this.esc;
    if (e === 'none') return false;
    if (typeof e === 'number') {
      this.esc = e > 1 ? e - 1 : 'none';
      return true;
    }
    if (e === 'start') {
      this.esc = ch === '[' ? 'csi' : ch === 'O' ? 'ss3' : 'none';
      this.csiLen = 0;
      return true;
    }
    if (e === 'ss3') {
      this.esc = 'none';
      return true;
    }
    const c = ch.charCodeAt(0);
    if (ch === 'M' && this.csiLen === 0) {
      this.esc = 3;
      return true;
    }
    this.csiLen++;
    if (c >= 0x40 && c <= 0x7e) this.esc = 'none';
    return true;
  }
}

/** The terminal title: the only place colabterm draws, so claude's screen stays untouched. */
export function titleFor(
  s: Omit<StateMsg, 'type'>,
  myId: string,
  mySize: { cols: number; rows: number },
  sessionId: string,
): string {
  const parts = [`colabterm ${sessionId}`];
  if (!s.driverId) parts.push('nobody is driving');
  else if (s.driverId === myId) parts.push('you are driving');
  else parts.push(`watching ${s.driverName}`);
  parts.push(`${s.online.length} online`);
  const raised = s.raised ?? [];
  if (raised.length && s.driverId === myId) parts.push(`${raised.join(', ')} want to type`);
  else if (raised.length && s.driverId !== myId) parts.push(`raised: ${raised.join(', ')}`);
  if (s.driverId !== myId) parts.push('F2 to drive · Ctrl-] p draft');
  if (s.driverId !== myId && (mySize.cols < s.cols || mySize.rows < s.rows))
    parts.push(`enlarge window to ${s.cols}x${s.rows}`);
  return parts.join(' · ');
}