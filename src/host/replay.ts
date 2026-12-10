/** Rolling capture of terminal bytes for late catch-up / replay (host memory only). */
export class ReplayBuffer {
  private buf = '';
  private readonly maxChars: number;

  constructor(maxChars = 512 * 1024) {
    this.maxChars = maxChars;
  }

  append(data: string): void {
    this.buf += data;
    if (this.buf.length > this.maxChars) this.buf = this.buf.slice(-this.maxChars);
  }

  /** Last N characters, with ANSI stripped for readable summaries. */
  excerpt(chars = 4000): string {
    const slice = this.buf.slice(-chars);
    return slice.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\x1b\].*?\x07/g, '');
  }

  /** Wall-clock span we still have in the buffer (approximate). */
  spanMs(): number {
    return this.buf.length ? 10 * 60 * 1000 : 0;
  }
}