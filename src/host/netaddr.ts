import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';
/** VPN / tunnel interfaces (Zscaler, Tailscale, WireGuard, PPP): teammates on the Wi-Fi cannot reach these. */
const TUNNEL = /^(utun|tun|tap|ppp|ipsec|wg|gif|stf|awdl|llw)/;
/** 100.64.0.0/10 — carrier-grade NAT, used by VPN clients; never the office LAN. */
const isCgnat = (ip: string) => { const [a, b] = ip.split('.').map(Number); return a === 100 && b >= 64 && b <= 
127; };
/** IPv4 addresses a teammate on the same Wi-Fi/Ethernet can reach. */
export function lanIPs(ifaces: Record<string, NetworkInterfaceInfo[] | undefined> = networkInterfaces()): 
string[] {
  const out: string[] = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (TUNNEL.test(name)) continue;
    for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal && !isCgnat(i.address)) 
out.push(i.address);
  }
  return out;
}