import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import type { AddressInfo } from 'node:net';
import type { ShareHub } from './share.js';
import { parseClientMsg, PROTOCOL_VERSION, type ServerMsg } from '../shared/protocol.js';
export const DEFAULT_PORT = 4545;
const MAX_FRAME = 256 * 1024;
export async function startServer(opts: { hub: ShareHub; port: number; host?: string }): Promise<{ port: number;
close(): Promise<void> }> {
  const app = Fastify({ logger: false });
  await app.register(websocket, { options: { maxPayload: MAX_FRAME } });
  app.get('/health', async () => ({ ok: true, protocolVersion: PROTOCOL_VERSION }));
  app.get('/ws', { websocket: true }, (socket, req) => {
    const send = (m: ServerMsg) => { if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m)); };
    let closed = false;
    const handlers = opts.hub.connect({
      ip: req.ip,
      send,
      close: () => { if (!closed) socket.close(); },
    });
    socket.on('message', (data) => {
      const msg = parseClientMsg(data.toString());
      if (!msg) return send({ type: 'error', code: 'bad_message', message: 'Malformed message.' });
      handlers.onMessage(msg);
    });
    socket.on('close', () => { closed = true; handlers.onClose(); });
    socket.on('error', () => socket.terminate());
  });
  await app.listen({ port: opts.port, host: opts.host ?? '0.0.0.0' });
  const port = (app.server.address() as AddressInfo).port;
  return { port, close: () => app.close() };
}