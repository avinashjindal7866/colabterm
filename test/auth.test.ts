import { describe, it, expect } from 'vitest';
import { newJoinCode, newToken, hashToken, Strikes } from '../src/host/auth.js';
describe('auth', () => {
  it('join code is 6 digits', () => {
    for (let i = 0; i < 200; i++) expect(newJoinCode()).toMatch(/^\d{6}$/);
  });
  it('tokens are 64 hex chars and unique', () => {
    const a = newToken();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(newToken()).not.toBe(a);
  });
  it('hash is stable and not the token', () => {
    expect(hashToken('abc')).toBe(hashToken('abc'));
    expect(hashToken('abc')).not.toBe('abc');
  });
  it('blocks an ip on the 5th failure only', () => {
    const s = new Strikes();
    for (let i = 0; i < 4; i++) s.fail('1.2.3.4');
    expect(s.blocked('1.2.3.4')).toBe(false);
    s.fail('1.2.3.4');
    expect(s.blocked('1.2.3.4')).toBe(true);
    expect(s.blocked('5.6.7.8')).toBe(false);
  });
});