import { describe, it, expect } from 'vitest';
import { lanIPs } from '../src/host/netaddr.js';
const v4 = (address: string, internal = false) => ({ address, family: 'IPv4' as const, internal, netmask: '', 
mac: '', cidr: null });
describe('lanIPs', () => {
  it('lists the Wi-Fi/Ethernet address, not VPN tunnels or loopback', () => {
    const ifaces = {
      lo0: [v4('127.0.0.1', true)],
      en0: [v4('192.168.0.108')],
      utun4: [v4('100.64.0.1')],            // Zscaler / VPN tunnel
      bridge100: [v4('10.0.2.2')],
      ppp0: [v4('10.8.0.5')],
    };
    expect(lanIPs(ifaces)).toEqual(['192.168.0.108', '10.0.2.2']);
  });
  it('skips carrier-grade NAT addresses (100.64.0.0/10) on any interface', () => {
    expect(lanIPs({ en5: [v4('100.100.1.2')], en0: [v4('10.1.2.3')] })).toEqual(['10.1.2.3']);
  });
});