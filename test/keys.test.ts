import { describe, it, expect } from 'vitest';
import { KeyRouter, F2_DRIVE, F4_LEAVE, titleFor } from '../src/client/keys.js';

describe('KeyRouter', () => {
  it('the driver’s keys pass through untouched', () => {
    const k = new KeyRouter();
    expect(k.feed('ls -la\r', true)).toEqual({ send: 'ls -la\r', actions: [], bell: false });
  });
  it('a watcher’s mouse moves, focus changes and arrow keys are dropped silently (no bell)', () => {
    const k = new KeyRouter();
    for (const report of ['\x1b[<35;10;5M', '\x1b[<0;3;4m', '\x1b[I', '\x1b[O', '\x1b[M #!', '\x1b[A', '\x1bOB'])
      expect(k.feed(report, false)).toEqual({ send: '', actions: [], bell: false });
    expect(k.feed('\x1b[<0;3;4M', true).send).toBe('\x1b[<0;3;4M');
    expect(k.feed('\x1b[I', false).actions).toEqual([]);
    expect(k.feed(F2_DRIVE, false).actions).toEqual(['take']);
  });
  it('a watcher’s typed keys go up to the host, which decides whether they may take over', () => {
    const k = new KeyRouter();
    expect(k.feed('hello', false)).toEqual({ send: 'hello', actions: [], bell: false });
  });
  it('F2 / F4 / F3 are colabterm actions, for drivers and watchers', () => {
    const k = new KeyRouter();
    expect(k.feed(F2_DRIVE, false).actions).toEqual(['take']);
    expect(k.feed(F4_LEAVE, true).actions).toEqual(['leave']);
    expect(k.feed('\x1bOR', true)).toEqual({ send: '', actions: ['who'], bell: false });
    expect(k.feed('\x1b[15~', false).actions).toEqual(['invite']);
    expect(k.feed('\x1bOP', true).actions).toEqual(['help']);
  });
  it('legacy Ctrl-] then d / q / w still work', () => {
    const k = new KeyRouter();
    expect(k.feed('\x1dd', false).actions).toEqual(['take']);
    expect(k.feed('\x1dq', true).actions).toEqual(['leave']);
    expect(k.feed('\x1dw', true)).toEqual({ send: '', actions: ['who'], bell: false });
    expect(k.feed('\x1di', false).actions).toEqual(['invite']);
    expect(k.feed('\x1dp', false).actions).toEqual(['draft']);
    expect(k.feed('\x1dr', false).actions).toEqual(['raise']);
    expect(k.feed('\x1dc', false).actions).toEqual(['catchup']);
  });
  it('the prefix can arrive in its own chunk', () => {
    const k = new KeyRouter();
    expect(k.feed('\x1d', true)).toEqual({ send: '', actions: [], bell: false });
    expect(k.feed('d', true).actions).toEqual(['take']);
    expect(k.feed('d', true)).toEqual({ send: 'd', actions: [], bell: false });
  });
  it('text around the prefix still goes through for the driver', () => {
    const k = new KeyRouter();
    expect(k.feed('ab\x1dwcd', true)).toEqual({ send: 'abcd', actions: ['who'], bell: false });
  });
  it('Ctrl-] Ctrl-] sends a literal Ctrl-]; an unknown letter shows help', () => {
    const k = new KeyRouter();
    expect(k.feed('\x1d\x1d', true).send).toBe('\x1d');
    expect(k.feed('\x1dx', true).actions).toEqual(['help']);
  });
});
describe('titleFor', () => {
  const base = { driverId: 'r', driverName: 'Rahul', online: ['Avinash', 'Rahul'], cols: 100, rows: 30 };
  it('names the driver and the head count', () => {
    expect(titleFor(base, 'a', { cols: 120, rows: 40 }, 's1')).toBe(
      'colabterm s1 · watching Rahul · 2 online · F2 to drive · Ctrl-] p draft',
    );
  });
  it('says when I am driving', () => {
    expect(titleFor(base, 'r', { cols: 100, rows: 30 }, 's1')).toBe('colabterm s1 · you are driving · 2 online');
  });
  it('asks a watcher with a smaller window to enlarge it', () => {
    expect(titleFor(base, 'a', { cols: 80, rows: 30 }, 's1')).toContain('enlarge window to 100x30');
  });
  it('handles nobody driving', () => {
    expect(titleFor({ ...base, driverId: null, driverName: null }, 'a', { cols: 120, rows: 40 }, 's1')).toContain(
      'nobody is driving',
    );
  });
});