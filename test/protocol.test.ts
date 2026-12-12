import { describe, it, expect } from 'vitest';
import { parseClientMsg, parseServerMsg, PROTOCOL_VERSION } from '../src/shared/protocol.js';
const j = (x: unknown) => JSON.stringify(x);
describe('protocol v2', () => {
  it('is version 3', () => expect(PROTOCOL_VERSION).toBe(3));
  it('parses hello with terminal size', () => {
    expect(parseClientMsg(j({ type: 'hello', protocolVersion: 2, joinCode: '123456', name: 'Rahul', cols: 120, 
rows: 40 }))?.type).toBe('hello');
  });
  it('rejects hello without a size', () => {
    expect(parseClientMsg(j({ type: 'hello', protocolVersion: 2, joinCode: '1', name: 'R' }))).toBeNull();
  });
  it('parses input, resize, take, cmd, queue, raise', () => {
    expect(parseClientMsg(j({ type: 'input', data: 'ls\r' }))?.type).toBe('input');
    expect(parseClientMsg(j({ type: 'resize', cols: 80, rows: 24 }))?.type).toBe('resize');
    expect(parseClientMsg(j({ type: 'take' }))?.type).toBe('take');
    expect(parseClientMsg(j({ type: 'cmd', name: 'kick', args: ['Rahul'] }))?.type).toBe('cmd');
    expect(parseClientMsg(j({ type: 'queue', text: 'hi\r' }))?.type).toBe('queue');
    expect(parseClientMsg(j({ type: 'raise', up: true }))?.type).toBe('raise');
  });
  it('rejects absurd sizes and huge input', () => {
    expect(parseClientMsg(j({ type: 'resize', cols: 0, rows: 24 }))).toBeNull();
    expect(parseClientMsg(j({ type: 'resize', cols: 5000, rows: 24 }))).toBeNull();
    expect(parseClientMsg(j({ type: 'input', data: 'x'.repeat(70_000) }))).toBeNull();
  });
  it('rejects names with control or escape characters', () => {
    const h = (name: string) => parseClientMsg(j({ type: 'hello', protocolVersion: 2, joinCode: '123456', name, 
cols: 80, rows: 24 }));
    expect(h('x\x07\x1b]52;c;aGk=\x07')).toBeNull();
    expect(h('a\nb')).toBeNull();
    expect(h('Rahul K.')?.type).toBe('hello');
    expect(h('राहुल_1-x')?.type).toBe('hello');
  });
  it('rejects garbage', () => {
    expect(parseClientMsg('{nope')).toBeNull();
    expect(parseClientMsg(j({ type: 'prompt.submit', clientMsgId: 'a', text: 'x' }))).toBeNull();
  });
  it('parses server state and end', () => {
    expect(parseServerMsg(j({ type: 'state', driverId: null, driverName: null, online: ['A'], cols: 80, rows: 24
}))?.type).toBe('state');
    expect(parseServerMsg(j({ type: 'end', reason: 'claude exited' }))?.type).toBe('end');
    expect(parseServerMsg(j({ type: 'output', data: '\x1b[2J' }))?.type).toBe('output');
    expect(parseServerMsg(j({ type: 'invite', text: 'colabterm join 1.2.3.4:4545 --code 123456 --name <your name>' }))?.type).toBe('invite');
    expect(parseServerMsg(j({ type: 'alert', kind: 'approval', text: 'wait', promptBy: 'Rahul' }))?.type).toBe('alert');
    expect(parseServerMsg(j({ type: 'state', driverId: null, driverName: null, online: ['A'], raised: ['B'], cols: 80, rows: 24 }))?.type).toBe('state');
  });
});