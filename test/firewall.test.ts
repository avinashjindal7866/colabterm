import { describe, it, expect } from 'vitest';
import { firewallWarning } from '../src/host/firewall.js';
describe('firewallWarning', () => {
  const node = '/opt/homebrew/Cellar/node/26.14.0_2/bin/node';
  it('warns with the fix when the firewall is on and blocks node', () => {
    const w = firewallWarning(node, 'Firewall is enabled. (State = 1)', `Incoming connection to ${node} is blocked.`);
    expect(w).toContain('blocks incoming connections');
    expect(w).toContain(`socketfilterfw --unblockapp ${node}`);
  });
  it('is silent when node is permitted', () => {
    expect(firewallWarning(node, 'Firewall is enabled. (State = 1)', `Incoming connection to ${node} is permitted.`)).toBeNull();
  });
  it('is silent when the firewall is off', () => {
    expect(firewallWarning(node, 'Firewall is disabled. (State = 0)', `Incoming connection to ${node} is blocked.`)).toBeNull();
  });
});