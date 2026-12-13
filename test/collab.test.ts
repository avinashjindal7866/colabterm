import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AttributionLog } from '../src/host/attribution.js';
import { looksLikeApprovalPrompt } from '../src/host/approval.js';
import { allowClientIp } from '../src/host/office.js';
import { Store } from '../src/host/store.js';
import { TermSession } from '../src/host/term.js';
import { ShareHub } from '../src/host/share.js';
import type { ClientMsg, ServerMsg, StateMsg } from '../src/shared/protocol.js';

describe('AttributionLog', () => {
  it('records and formats timeline + coauthors', () => {
    const log = new AttributionLog();
    log.record('Rahul', 'fix login test');
    expect(log.formatTimeline()).toContain('Rahul');
    expect(log.coAuthorTrailers()).toContain('Co-authored-by: Rahul');
  });
});

describe('approval heuristic', () => {
  it('detects likely permission prompts', () => {
    expect(looksLikeApprovalPrompt('Do you want to allow execution of')).toBe(true);
    expect(looksLikeApprovalPrompt('listing files')).toBe(false);
  });

  it('detects the Aider add-file confirmation from public terminal transcripts', () => {
    // Aider issue #4691 (v0.86.1) and #3689 (v0.80.0); use only the prompt line.
    expect(looksLikeApprovalPrompt("Add file to the chat? (Y)es/(N)o/(A)ll/(S)kip all/(D)on't ask again [Yes]: ")).toBe(true);
    expect(looksLikeApprovalPrompt("Add file to the chat? (Y)es/(N)o/(D)on't ask again [Yes]: ")).toBe(true);
  });

  it('does not alert on ordinary Aider-looking text', () => {
    expect(looksLikeApprovalPrompt('Add file to the chat?')).toBe(false);
    expect(looksLikeApprovalPrompt('Continue? (Y)es/(N)o')).toBe(false);
    expect(looksLikeApprovalPrompt('Example: Add file to the chat? (Y)es/(N)o')).toBe(false);
  });
});

describe('LAN-only lock', () => {
  it('allows private IPs when lan-only', () => {
    expect(allowClientIp('192.168.1.5', true)).toBe(true);
    expect(allowClientIp('8.8.8.8', true)).toBe(false);
    expect(allowClientIp('8.8.8.8', false)).toBe(true);
  });
});

class FakeConn {
  msgs: ServerMsg[] = [];
  closed = false;
  handlers!: { onMessage(m: ClientMsg): void; onClose(): void };
  constructor(public ip = '10.0.0.2') {}
  send(m: ServerMsg) {
    this.msgs.push(m);
  }
  close() {
    if (!this.closed) {
      this.closed = true;
      this.handlers?.onClose();
    }
  }
  in(m: ClientMsg) {
    this.handlers.onMessage(m);
  }
  state() {
    return this.msgs.filter((m): m is StateMsg => m.type === 'state').at(-1);
  }
}

const until = async (fn: () => boolean, ms = 5000) => {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
};

let store: Store;
let term: TermSession;
let hub: ShareHub;

beforeEach(() => {
  store = new Store(join(mkdtempSync(join(tmpdir(), 'colabterm-')), 'g.db'));
  term = new TermSession({ cmd: '/bin/cat', args: [], cwd: process.cwd(), cols: 80, rows: 24 });
  hub = new ShareHub({ store, sessionId: store.createSession('/proj').id, term, ownerName: 'Avinash', takeoverIdleMs: 200 });
});

afterEach(async () => {
  await hub.shutdown('test over');
  term.kill();
});

const hello = (x: Partial<Extract<ClientMsg, { type: 'hello' }>>) =>
  ({ type: 'hello', protocolVersion: 3, cols: 80, rows: 24, ...x }) as ClientMsg;

describe('ShareHub collaboration', () => {
  it('queues a draft and runs it after the driver goes idle', async () => {
    const o = new FakeConn('127.0.0.1');
    o.handlers = hub.connect(o);
    o.in(hello({ token: hub.ownerToken }));
    const r = new FakeConn();
    r.handlers = hub.connect(r);
    r.in(hello({ joinCode: hub.joinCode, name: 'Rahul' }));
    await until(() => r.msgs.some((m) => m.type === 'snapshot'));
    o.in({ type: 'input', data: 'busy\r' });
    r.in({ type: 'queue', text: 'from-queue\r' });
    await new Promise((res) => setTimeout(res, 280));
    await until(() => o.state()?.driverName === 'Rahul');
    await until(() => o.msgs.some((m) => m.type === 'output' && (m as { data: string }).data.includes('from-queue')));
  });

  it('broadcasts raise-hand names in state', async () => {
    const o = new FakeConn('127.0.0.1');
    o.handlers = hub.connect(o);
    o.in(hello({ token: hub.ownerToken }));
    const r = new FakeConn();
    r.handlers = hub.connect(r);
    r.in(hello({ joinCode: hub.joinCode, name: 'Rahul' }));
    await until(() => r.msgs.some((m) => m.type === 'snapshot'));
    r.in({ type: 'raise', up: true });
    await until(() => (o.state()?.raised ?? []).includes('Rahul'));
  });

  it('rejects public IPs when lan-only', () => {
    const locked = new ShareHub({
      store,
      sessionId: store.createSession('/x').id,
      term,
      ownerName: 'Avinash',
      lanOnly: true,
    });
    const c = new FakeConn('8.8.8.8');
    c.handlers = locked.connect(c);
    expect(c.closed).toBe(true);
    expect(c.msgs.some((m) => m.type === 'error')).toBe(true);
  });
});