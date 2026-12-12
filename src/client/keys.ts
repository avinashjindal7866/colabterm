import type { StateMsg } from '../shared/protocol.js';

export type Action = 'take' | 'leave' | 'who' | 'invite' | 'help' | 'draft' | 'raise' | 'panel';

/**
 * Function-key encodings: xterm/Terminal.app (SS3 and CSI ~), plus the CSI forms terminals send once a
 * program turns on the kitty keyboard protocol (iTerm2, Ghostty, kitty, WezTerm), e.g. F1 = CSI P.
 */
const FN_SEQUENCES: [string, Action][] = (
  [
    ['\x1bOP', 'help'], ['\x1b[11~', 'help'], ['\x1b[P', 'help'], ['\x1b[1P', 'help'],
    ['\x1bOQ', 'take'], ['\x1b[12~', 'take'], ['\x1b[Q', 'take'], ['\x1b[1Q', 'take'],
    ['\x1bOR', 'who'], ['\x1b[13~', 'who'],
    ['\x1bOS', 'leave'], ['\x1b[14~', 'leave'], ['\x1b[S', 'leave'], ['\x1b[1S', 'leave'],
    ['\x1b[15~', 'invite'],
    ['\x1b[17~', 'draft'],
    ['\x1b[18~', 'raise'],
    ['\x1b[19~', 'panel'],
  ] as [string, Action][]
).sort((a, b) => b[0].length - a[0].length);

/** Exported for tests (xterm SS3 / CSI encodings). */
export const F2_DRIVE = '\x1bOQ';
export const F4_LEAVE = '\x1bOS';
export const F5_INVITE = '\x1b[15~';
export const F6_DRAFT = '\x1b[17~';
export const F7_RAISE = '\x1b[18~';
export const F8_PANEL = '\x1b[19~';

/** Short form for places with one line (the title bar); F1 shows the full help panel. */
export const HELP = 'colabterm: F1 help · F2 drive · F3 who · F4 leave · F5 invite · F6 draft · F7 raise hand · F8 session';

function matchFn(chunk: string, i: number): [Action, number] | null {
  for (const [seq, act] of FN_SEQUENCES) if (chunk.startsWith(seq, i)) return [act, seq.length];
  return null;
}

/** Splits raw stdin into keys for the program and colabterm actions (F-keys). Watchers' terminal reports
 * are dropped; their typing goes up and the host decides. */
export class KeyRouter {
  /** Inside an escape sequence a watcher's terminal sent (mouse, focus, arrow key): skip it silently. */
  private esc: 'none' | 'start' | 'csi' | 'ss3' | number = 'none';
  private csiLen = 0;

  feed(chunk: string, isDriver: boolean): { send: string; actions: Action[]; bell: boolean } {
    let send = '';
    const actions: Action[] = [];
    let i = 0;
    while (i < chunk.length) {
      if (this.esc === 'none') {
        const fn = matchFn(chunk, i);
        if (fn) {
          actions.push(fn[0]);
          i += fn[1];
          continue;
        }
      }
      const ch = chunk[i++];
      if (!isDriver && this.skipEscape(ch)) continue;
      if (!isDriver && ch === '\x1b') this.esc = 'start';
      else send += ch;
    }
    return { send, actions, bell: false };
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
  if (s.driverId !== myId) parts.push('F2 drive · F6 draft · F7 raise hand');
  if (s.driverId !== myId && (mySize.cols < s.cols || mySize.rows < s.rows))
    parts.push(`enlarge window to ${s.cols}x${s.rows}`);
  return parts.join(' · ');
}