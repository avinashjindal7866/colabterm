/**
 * Full-screen panels a teammate opens over the shared screen (F1 help, F6 draft, F8 session).
 * They draw on the alternate screen of this person's terminal only; closing one asks the host
 * for a fresh snapshot, so the agent's screen comes back exactly as it is.
 */
export interface Size { cols: number; rows: number }

const INV = '\x1b[7m';
const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';
const at = (row: number, col = 1) => `\x1b[${row};${col}H`;

/** Hard-wraps text to width; keeps blank lines. */
export function wrap(text: string, width: number): string[] {
  const w = Math.max(10, width);
  const out: string[] = [];
  // Recorded screen text can hold \r and stray control bytes: drop them so they cannot move the cursor.
  const clean = text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, '');
  for (const line of clean.split('\n')) {
    if (!line) { out.push(''); continue; }
    for (let i = 0; i < line.length; i += w) out.push(line.slice(i, i + w));
  }
  return out;
}

const bar = (text: string, cols: number) => `${INV}${` ${text}`.slice(0, cols).padEnd(cols)}${RESET}`;

/** Header, optional tabs, body lines from `scroll`, footer. Returns the whole screen as escapes. */
export function renderPanel(p: {
  title: string;
  tabs?: { label: string; active: boolean }[];
  lines: string[];
  scroll: number;
  footer: string;
  size: Size;
}): string {
  const { cols, rows } = p.size;
  let s = `\x1b[?25l${RESET}\x1b[H\x1b[2J${at(1)}${bar(`colabterm · ${p.title}`, cols)}`;
  let row = 3;
  if (p.tabs) {
    const tabs = p.tabs.map((t) => (t.active ? `${INV}${BOLD} ${t.label} ${RESET}` : `${DIM} ${t.label} ${RESET}`)).join(' ');
    s += `${at(row, 3)}${tabs}`;
    row += 2;
  }
  const height = Math.max(1, rows - row - 1);
  for (const line of p.lines.slice(p.scroll, p.scroll + height)) s += `${at(row++, 3)}${line}`;
  const more = p.lines.length > p.scroll + height ? ' · ↓ more' : '';
  s += `${at(rows)}${bar(`${p.footer}${more}`, cols)}`;
  return s;
}

/** Most rows of body a panel shows at this size (for scroll limits). */
export const bodyHeight = (size: Size, tabs: boolean) => Math.max(1, size.rows - (tabs ? 5 : 3) - 1);

export const HELP_LINES = [
  `${BOLD}Keys inside a session${RESET}`,
  '',
  '  F1   this help',
  '  F2   drive now (take the keyboard)',
  '  F3   who is online',
  '  F4   leave (the host leaving ends the session)',
  '  F5   copy the join command (host)',
  '  F6   draft a prompt; it runs when the driver pauses',
  '  F7   raise hand; the driver and host get notified',
  '  F8   session: catch-up, timeline, co-authors, replay',
  '',
  'Just typing also works: once the driver has been quiet ~2s, you take over.',
  'On laptops, F-keys may need Fn (Fn+F6).',
];

/** Private one-line prompt with a cursor. Enter queues it, Esc cancels. */
export class DraftEditor {
  text = '';
  cursor = 0;

  /** Feeds raw keys; stops at the first submit/cancel. Pastes and arrow keys are understood. */
  feed(chunk: string): { kind: 'stay' } | { kind: 'submit'; text: string } | { kind: 'cancel' } {
    let i = 0;
    while (i < chunk.length) {
      const ch = chunk[i];
      if (ch === '\x1b') {
        const m = /^\x1b(?:\[([0-9;]*)([~A-Za-z])|O([A-Za-z]))/.exec(chunk.slice(i));
        if (!m) return { kind: 'cancel' }; // a lone Esc
        i += m[0].length;
        const r = this.escape(m[1] ?? '', m[2] ?? m[3]);
        if (r) return r;
        continue;
      }
      i++;
      if (ch === '\r' || ch === '\n') return this.submit();
      if (ch === '\x03') return { kind: 'cancel' };
      if (ch === '\x7f' || ch === '\b') this.backspace();
      else if (ch === '\x01') this.cursor = 0;
      else if (ch === '\x05') this.cursor = this.text.length;
      else if (ch === '\x15') { this.text = this.text.slice(this.cursor); this.cursor = 0; }
      else if (ch === '\x17') this.deleteWord();
      else if (ch >= ' ') this.insert(ch);
    }
    return { kind: 'stay' };
  }

  private escape(params: string, final: string) {
    // kitty keyboard protocol: Esc, Enter, Backspace arrive as CSI <code> u.
    if (final === 'u') {
      const code = Number(params.split(';')[0]);
      if (code === 27) return { kind: 'cancel' } as const;
      if (code === 13) return this.submit();
      if (code === 127) this.backspace();
      return null;
    }
    if (final === 'D') this.cursor = Math.max(0, this.cursor - 1);
    else if (final === 'C') this.cursor = Math.min(this.text.length, this.cursor + 1);
    else if (final === 'H' || (final === '~' && (params === '1' || params === '7'))) this.cursor = 0;
    else if (final === 'F' || (final === '~' && (params === '4' || params === '8'))) this.cursor = this.text.length;
    else if (final === '~' && params === '3') this.text = this.text.slice(0, this.cursor) + this.text.slice(this.cursor + 1);
    // Bracketed-paste markers (200~ / 201~) and other keys are ignored; pasted text arrives as plain characters.
    return null;
  }

  private submit() {
    const t = this.text.trim();
    return t ? ({ kind: 'submit', text: t } as const) : ({ kind: 'cancel' } as const);
  }
  private insert(ch: string) {
    this.text = this.text.slice(0, this.cursor) + ch + this.text.slice(this.cursor);
    this.cursor += ch.length;
  }
  private backspace() {
    if (!this.cursor) return;
    this.text = this.text.slice(0, this.cursor - 1) + this.text.slice(this.cursor);
    this.cursor--;
  }
  private deleteWord() {
    const before = this.text.slice(0, this.cursor).replace(/\S+\s*$/, '');
    this.text = before + this.text.slice(this.cursor);
    this.cursor = before.length;
  }

  /** The draft screen, with the real cursor placed in the text. */
  render(size: Size, status: string, queued: string): string {
    const width = Math.max(10, size.cols - 6);
    const lines = wrap(this.text, width);
    if (this.text.length && this.text.length % width === 0) lines.push('');
    const body = [status, '', ...lines.map((l, n) => `${n ? '  ' : `${BOLD}>${RESET} `}${l}`)];
    if (!this.text) body[2] = `${BOLD}>${RESET} ${DIM}type your prompt…${RESET}`;
    const s = renderPanel({ title: 'Draft prompt', lines: body, scroll: 0, footer: `Enter queue prompt · Esc cancel · ←/→ move${queued}`, size });
    const row = 3 + 2 + Math.floor(this.cursor / width);
    const col = 3 + 2 + (this.cursor % width);
    return `${s}${at(Math.min(row, size.rows - 1), col)}\x1b[?25h`;
  }
}
