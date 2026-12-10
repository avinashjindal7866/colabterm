import { describe, it, expect } from 'vitest';
import { spawn, execFile } from 'node:child_process';
import { join } from 'node:path';
import { connect } from 'node:net';
import { promisify } from 'node:util';
const BIN = join(import.meta.dirname, '..', 'bin', 'colabterm.js');
const run = promisify(execFile);
describe('colabterm netcheck', () => {
  it('the listener survives a check and the checker reports success', async () => {
    const port = String(40000 + Math.floor(Math.random() * 5000));
    const srv = spawn(process.execPath, [BIN, 'netcheck', '--port', port]);
    let out = '';
    srv.stdout.on('data', (d) => { out += d; });
    srv.stderr.on('data', (d) => { out += d; });
    const t = Date.now();
    while (!out.includes('Waiting on port')) { if (Date.now() - t > 10000) throw new Error('no listener'); await
new Promise((r) => setTimeout(r, 50)); }
    // a connection that is reset mid-way (what a blocking firewall does) must not kill the listener
    await new Promise<void>((resolve) => {
      const s = connect({ host: '127.0.0.1', port: Number(port) }, () => { s.resetAndDestroy(); resolve(); });
    });
    await new Promise((r) => setTimeout(r, 300));
    for (let i = 0; i < 2; i++) {
      const r = await run(process.execPath, [BIN, 'netcheck', `127.0.0.1:${port}`]);
      expect(r.stdout).toContain('✓');
    }
    await new Promise((r) => setTimeout(r, 300));
    expect(srv.exitCode).toBeNull();
    expect(out).not.toContain('Unhandled');
    srv.kill();
  }, 30000);
});