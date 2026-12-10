/** Who submitted which prompt line — kept on the host for timeline / co-author credit. */
export interface AttributionEntry {
  at: number;
  name: string;
  text: string;
}

export class AttributionLog {
  private entries: AttributionEntry[] = [];
  private readonly max: number;

  constructor(maxEntries = 500) {
    this.max = maxEntries;
  }

  record(name: string, text: string): void {
    const line = text.replace(/\r?\n/g, ' ').trim();
    if (!line) return;
    this.entries.push({ at: Date.now(), name, text: line.slice(0, 500) });
    if (this.entries.length > this.max) this.entries.shift();
  }

  timeline(limit = 20): AttributionEntry[] {
    return this.entries.slice(-limit);
  }

  /** Distinct contributors (excluding viewers is done by caller). */
  contributors(): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const e of this.entries) {
      if (seen.has(e.name)) continue;
      seen.add(e.name);
      out.push(e.name);
    }
    return out;
  }

  formatTimeline(limit = 15): string {
    const rows = this.timeline(limit);
    if (!rows.length) return 'No prompts recorded yet this session.';
    return rows
      .map((e) => {
        const t = new Date(e.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        return `${t} ${e.name}: ${JSON.stringify(e.text)}`;
      })
      .join('\n');
  }

  /** Git trailers for teammates who typed in this session. */
  coAuthorTrailers(emails?: Record<string, string>): string {
    const names = this.contributors();
    if (!names.length) return 'No contributors recorded yet.';
    return names
      .map((n) => {
        const email = emails?.[n] ?? `${n.replace(/\s+/g, '.').toLowerCase()}@users.noreply`;
        return `Co-authored-by: ${n} <${email}>`;
      })
      .join('\n');
  }
}