import { describe, it, expect } from 'vitest';
import { DraftEditor, wrap } from '../src/client/panel.js';

describe('DraftEditor', () => {
  it('types, moves the cursor, edits in the middle, and submits on Enter', () => {
    const d = new DraftEditor();
    expect(d.feed('fix bug')).toEqual({ kind: 'stay' });
    d.feed('\x1b[D\x1b[D\x1b[D'); // ← ← ←
    d.feed('the ');
    expect(d.text).toBe('fix the bug');
    expect(d.feed('\r')).toEqual({ kind: 'submit', text: 'fix the bug' });
  });
  it('Esc cancels; an empty Enter cancels; Ctrl-W deletes a word; Backspace deletes a character', () => {
    expect(new DraftEditor().feed('abc\x1b')).toEqual({ kind: 'cancel' });
    expect(new DraftEditor().feed('   \r')).toEqual({ kind: 'cancel' });
    const d = new DraftEditor();
    d.feed('add tests now\x17');
    expect(d.text).toBe('add tests ');
    d.feed('\x7f');
    expect(d.text).toBe('add tests');
  });
  it('understands kitty-keyboard Enter / Esc and ignores bracketed-paste markers', () => {
    const d = new DraftEditor();
    d.feed('\x1b[200~pasted\x1b[201~');
    expect(d.text).toBe('pasted');
    expect(d.feed('\x1b[13u')).toEqual({ kind: 'submit', text: 'pasted' });
    expect(new DraftEditor().feed('x\x1b[27u')).toEqual({ kind: 'cancel' });
  });
});
describe('wrap', () => {
  it('splits long lines and keeps blank ones', () => {
    expect(wrap('aaaaaaaaaaaa\n\nb', 10)).toEqual(['aaaaaaaaaa', 'aa', '', 'b']);
  });
});
describe('wrap safety', () => {
  it('drops carriage returns and control bytes from recorded screen text', () => {
    expect(wrap('a\r\nb\x1b]0;x\x07c', 20)).toEqual(['a', 'b]0;xc']);
  });
});
