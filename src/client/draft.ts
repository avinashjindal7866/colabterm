/** Local private line while someone else drives; submitted with Enter as a host queue item. */
export class DraftEditor {
  active = false;
  private text = '';

  enter(): void {
    this.active = true;
    this.text = '';
  }

  cancel(): void {
    this.active = false;
    this.text = '';
  }

  get line(): string {
    return this.text;
  }

  /** Result of one key in draft mode. */
  key(ch: string): { kind: 'stay' } | { kind: 'submit'; text: string } | { kind: 'cancel' } {
    if (ch === '\x03') {
      this.cancel();
      return { kind: 'cancel' };
    }
    if (ch === '\x1b') {
      this.cancel();
      return { kind: 'cancel' };
    }
    if (ch === '\r' || ch === '\n') {
      const t = this.text.trim();
      this.active = false;
      this.text = '';
      return t ? { kind: 'submit', text: t } : { kind: 'cancel' };
    }
    if (ch === '\x7f' || ch === '\b') {
      this.text = this.text.slice(0, -1);
      return { kind: 'stay' };
    }
    if (ch.length === 1 && ch >= ' ' && ch !== '\x7f') {
      this.text += ch;
      return { kind: 'stay' };
    }
    return { kind: 'stay' };
  }

  titlePrefix(): string {
    const preview = this.text.length > 36 ? `${this.text.slice(0, 36)}…` : this.text;
    return `draft: ${preview || '(type your prompt)'} · Enter submit · Esc cancel`;
  }
}