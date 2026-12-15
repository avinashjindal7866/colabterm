import { parseArgs } from 'node:util';
import { createServer, connect as tcpConnect } from 'node:net';
import { createInterface } from 'node:readline/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { userInfo } from 'node:os';
import WebSocket from 'ws';
import { lanIPs } from './host/netaddr.js';
import { Store } from './host/store.js';
import { TermSession, programEnv } from './host/term.js';
import { ShareHub } from './host/share.js';
import { startServer, DEFAULT_PORT } from './host/server.js';
import { checkFirewall } from './host/firewall.js';
import { TerminalClient, type Auth, type Me } from './client/terminal.js';
import { colabtermHome, loadKnown, saveKnown, type KnownSession } from './client/known.js';
import { parseServerMsg, PROTOCOL_VERSION } from './shared/protocol.js';
const HELP = `colabterm — multiplayer terminal for AI coding agents: share one live session with your team over the same network
  colabterm host [<agent>] [--port 4545] [--name you] [--headless] [--lan-only] [-- <agent options>]
      Start an agent in this folder and let teammates join. <agent> is any command on your PATH
      (claude, codex, gemini, aider, ...); default: claude. Example: colabterm host codex
  colabterm join <host-ip[:port]> --code <6 digits> [--name <your name>]
  colabterm attach <session-id> [--host <new-ip[:port]>]      reconnect to a session you joined
  colabterm sessions                                          sessions hosted here / joined
  colabterm invite                                            print the join command to share
  colabterm who | code [--new] | kick <name> | role <name> viewer|contributor
  colabterm timeline | coauthors | catchup | replay
      Owner commands, from another terminal on the host laptop.
  colabterm --version, -v                                     print the installed version
  colabterm netcheck [<host-ip>]                              test laptop-to-laptop reachability
Inside a session:  F1 help · F2 drive · F3 who · F4 leave · F5 invite (host)
  F6 draft a prompt · F7 raise hand · F8 session panel (catch-up, timeline, co-authors, replay)
The terminal title shows who is driving. Only the driver's keys reach the agent.
`;
const wsUrl = (addr: string): string => `ws://${addr.includes(':') ? addr : `${addr}:${DEFAULT_PORT}`}/ws`;
const isLocal = (url: string) => url.startsWith('ws://127.0.0.1:');
function die(msg: string): never {
  console.error(msg);
  process.exit(1);
}
async function attachTerminal(url: string, auth: Auth, sessionId?: string, onWelcome?: (me: Me) => void): Promise<string> {
  const client = new TerminalClient({ url, auth, sessionId });
  if (onWelcome) client.on('welcome', onWelcome);
  const reason = await client.run();
  console.log(`colabterm: ${reason}`);
  return reason;
}
async function host(argv: string[]): Promise<void> {
  const dash = argv.indexOf('--');
  const programArgs = dash >= 0 ? argv.slice(dash + 1) : [];
  const { values, positionals } = parseArgs({
    args: dash >= 0 ? argv.slice(0, dash) : argv,
    allowPositionals: true,
    options: {
      port: { type: 'string', default: String(DEFAULT_PORT) },
      name: { type: 'string', default: userInfo().username },
      headless: { type: 'boolean', default: false },
      'lan-only': { type: 'boolean', default: false },
    },
  });
  if (positionals.length > 1) die(`colabterm: host takes one agent command, got: ${positionals.join(' ')}. Put agent options after --`);
  const cmd = positionals[0] ?? process.env.COLABTERM_CMD ?? 'claude';
  const headless = values.headless || !process.stdout.isTTY;
  const cols = headless ? 120 : process.stdout.columns ?? 120;
  const rows = headless ? 40 : process.stdout.rows ?? 40;
  let term: TermSession;
  try {
    term = new TermSession({ cmd, args: programArgs, cwd: process.cwd(), cols, rows, env: programEnv(cmd) });
  } catch (e) {
    die(`colabterm: ${(e as Error).message}. Is ${cmd} installed and on your PATH?`);
  }
  const store = new Store(join(colabtermHome(), 'colabterm.db'));
  const sessionId = store.createSession(process.cwd()).id;
  const hub = new ShareHub({
    store,
    sessionId,
    term,
    ownerName: values.name!,
    programName: basename(cmd),
    lanOnly: values['lan-only'],
  });
  const srv = await startServer({ hub, port: Number(values.port) });
  const ownerUrl = `ws://127.0.0.1:${srv.port}/ws`;
  hub.setJoinAddrs(lanIPs().map((ip) => `${ip}:${srv.port}`));
  saveKnown({ sessionId, url: ownerUrl, token: hub.ownerToken, name: values.name! });
  let stopping = false;
  const stop = async (reason: string, code = 0) => {
    if (stopping) process.exit(1); // second Ctrl-C / signal: leave now
    stopping = true;
    setTimeout(() => process.exit(1), 5000).unref();
    await hub.shutdown(reason);
    await srv.close();
    store.close();
    process.exit(code);
  };
  process.on('SIGTERM', () => void stop('host stopped'));
  process.on('SIGHUP', () => void stop('host stopped'));
  if (headless) process.on('SIGINT', () => void stop('host stopped'));
  let attached = false;
  hub.onEnd((reason) => {
    // Once the owner's terminal is attached it gets 'end' itself and stops the host below.
    if (stopping || attached) return;
    console.error(`colabterm: ${reason}`);
    void stop(reason);
  });
  console.log(`colabterm session ${sessionId} · ${cmd} in ${process.cwd()}`);
  console.log(`listening on port ${srv.port} (all network interfaces)`);
  console.log('Share with your team:');
  for (const ip of lanIPs().length ? lanIPs() : ['<your-ip>']) console.log(`  colabterm join ${ip}:${srv.port} --code ${hub.joinCode} --name <their name>`);
  const fw = checkFirewall();
  if (fw) console.log(fw);
  if (values['lan-only']) console.log('LAN-only: only private network addresses may join.');
  console.log('Inside: F1 help · F2 drive · F4 end · F6 draft · F7 raise hand · F8 session panel');
  if (headless) {
    console.log(`Owner screen from this laptop: colabterm attach ${sessionId}`);
    return; // runs until SIGINT/SIGTERM or the program exits
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', () => { rl.close(); void stop('host stopped'); }); // Ctrl-C at the prompt
  await rl.question('Press Enter to start… ');
  rl.close();
  if (stopping) return;
  attached = true;
  const reason = await attachTerminal(ownerUrl, { token: hub.ownerToken }, sessionId);
  await stop(reason === 'You left the session.' ? 'the host ended the session' : reason);
}
async function join_(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { code: { type: 'string' }, name: { type: 'string', default: userInfo().username } },
  });
  const addr = positionals[0] ?? die('Usage: colabterm join <host-ip[:port]> --code <code> --name <name>');
  if (!values.code) die('Missing --code. Ask the host for the 6-digit join code.');
  const url = wsUrl(addr);
  await attachTerminal(url, { joinCode: values.code, name: values.name! }, undefined,
    (me) => saveKnown({ sessionId: me.sessionId, url, token: me.token, name: me.name }));
}
async function attach(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { host: { type: 
'string' } } });
  const id = positionals[0] ?? die('Usage: colabterm attach <session-id> [--host <ip[:port]>]');
  const k = loadKnown().find((x) => x.sessionId === id) ?? die(`You have not joined session ${id}. See: colabterm sessions`);
  const url = values.host ? wsUrl(values.host) : k.url;
  if (url !== k.url) saveKnown({ ...k, url });
  await attachTerminal(url, { token: k.token }, id);
}
function sessions(): void {
  const db = join(colabtermHome(), 'colabterm.db');
  if (existsSync(db)) {
    const store = new Store(db);
    const rows = store.listSessions();
    console.log(rows.length ? 'Hosted on this laptop:' : 'No hosted sessions.');
    for (const s of rows) console.log(`  ${s.id}  ${s.status.padEnd(6)}  ${new Date(s.createdAt).toLocaleString()}  ${s.cwd}`);
    store.close();
  }
  const joined = loadKnown().filter((k) => !isLocal(k.url));
  if (joined.length) console.log('Joined:');
  for (const k of joined) console.log(`  ${k.sessionId}  as ${k.name}  at ${k.url}`);
}
/** Owner commands: a short-lived control connection with the owner login saved by `colabterm host`. */
async function control(name: string, argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { session: { type: 
'string' }, new: { type: 'boolean', default: false } } });
  const owners: KnownSession[] = loadKnown().filter((k) => isLocal(k.url));
  const k = (values.session ? owners.find((o) => o.sessionId === values.session) : owners[0])
    ?? die('No session hosted on this laptop. Start one with: colabterm host');
  const args = name === 'code' && values.new ? ['new'] : positionals;
  const text = await new Promise<string>((resolve, reject) => {
    const ws = new WebSocket(k.url);
    const timer = setTimeout(() => reject(new Error('the host did not answer')), 5000);
    ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: 
k.sessionId, token: k.token, cols: 80, rows: 24, control: true })));
    ws.on('message', (d) => {
      const m = parseServerMsg(d.toString());
      if (m?.type === 'welcome') ws.send(JSON.stringify({ type: 'cmd', name, args }));
      if (m?.type === 'info' || m?.type === 'invite' || m?.type === 'error') {
        clearTimeout(timer);
        ws.close();
        if (m.type === 'error') reject(new Error(m.message)); else resolve(m.text);
      }
    });
    ws.on('error', () => { clearTimeout(timer); reject(new Error(`session ${k.sessionId} is not running`)); });
  }).catch((e: Error) => die(`colabterm: ${e.message}`));
  console.log(text);
}
async function netcheck(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { port: { type: 'string', default: String(DEFAULT_PORT) } } });
  const target = positionals[0];
  if (!target) {
    const srv = createServer((sock) => {
      sock.on('error', (e) => console.log(`  (connection from ${sock.remoteAddress} broke: ${e.message} — a firewall may be resetting it)`));
      console.log(`✓ connection from ${sock.remoteAddress} — laptops can reach each other.`);
      sock.end('colabterm-netcheck-ok\n');
    });
    srv.listen(Number(values.port), '0.0.0.0', () => {
      console.log(`Waiting on port ${values.port}. On a teammate's laptop run one of:`);
      for (const ip of lanIPs()) console.log(`  colabterm netcheck ${ip}:${values.port}     (or: nc -vz ${ip} ${values.port})`);
      console.log('Press Ctrl-C to stop.');
      const fw = checkFirewall();
      if (fw) console.log(fw);
    });
    return;
  }
  const [h, p] = target.includes(':') ? target.split(':') : [target, values.port];
  const sock = tcpConnect({ host: h, port: Number(p), timeout: 5000 });
  let ok = false;
  sock.on('data', (d) => {
    ok = true;
    console.log(`✓ reached ${h}:${p} (${d.toString().trim()}) — laptops can reach each other.`);
    sock.end();
  });
  sock.on('close', () => { if (!ok) { console.error(`✗ ${h}:${p} accepted then dropped the connection. On the host, the macOS firewall may block node. See README.`); process.exit(1); } });
  sock.on('timeout', () => { console.error(`✗ no answer from ${h}:${p} in 5s. The network may block device-to-device traffic (common on guest Wi-Fi), or the host firewall is blocking node. On a managed network, ask your admin; do not bypass it.`); process.exit(1); });
  sock.on('error', (e) => {
    if (ok) return;
    const hint = (e as NodeJS.ErrnoException).code === 'ECONNRESET' ? ' The host accepted then reset it: its macOS firewall probably blocks node. See README.' : '';
    console.error(`✗ cannot reach ${h}:${p}: ${e.message}.${hint}`);
    process.exit(1);
  });
}
const [cmd, ...rest] = process.argv.slice(2);
switch (cmd) {
  case '--version':
  case '-v': {
    const { version } = createRequire(import.meta.url)('../package.json') as { version: string };
    console.log(`colabterm ${version}`);
    break;
  }
  case 'host': await host(rest); break;
  case 'join': await join_(rest); process.exit(0); break;
  case 'attach': await attach(rest); process.exit(0); break;
  case 'sessions': sessions(); break;
  case 'who':
  case 'invite':
  case 'code':
  case 'kick':
  case 'role':
  case 'timeline':
  case 'coauthors':
  case 'catchup':
  case 'replay':
    await control(cmd, rest);
    process.exit(0);
    break;
  case 'netcheck': await netcheck(rest); break;
  default: console.log(HELP); process.exit(cmd && cmd !== 'help' && cmd !== '--help' ? 1 : 0);
}