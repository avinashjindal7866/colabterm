import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
const FW = '/usr/libexec/ApplicationFirewall/socketfilterfw';
/** Pure: decide from socketfilterfw output whether teammates will be blocked. */
export function firewallWarning(nodePath: string, globalState: string, appState: string): string | null {
  if (!/enabled/i.test(globalState) || !/is blocked/i.test(appState)) return null;
  return [
    '⚠ The macOS firewall blocks incoming connections for node, so teammates cannot join.',
    '  Fix (pick one):',
    '   • System Settings → Network → Firewall → Options… → node → "Allow incoming connections"',
    `   • sudo ${FW} --unblockapp ${nodePath}`,
  ].join('\n');
}
/** macOS only; never throws. */
export function checkFirewall(): string | null {
  if (process.platform !== 'darwin') return null;
  try {
    const node = realpathSync(process.execPath);
    const g = execFileSync(FW, ['--getglobalstate'], { encoding: 'utf8' });
    const a = execFileSync(FW, ['--getappblocked', node], { encoding: 'utf8' });
    return firewallWarning(node, g, a);
  } catch {
    return null;
  }
}