import { z } from 'zod';
export const PROTOCOL_VERSION = 3;
/** Biggest keystroke/paste chunk a client may send in one message. */
export const MAX_INPUT_CHARS = 64 * 1024;
export const Role = z.enum(['owner', 'contributor', 'viewer']);
export type Role = z.infer<typeof Role>;
const Cols = z.number().int().min(10).max(1000);
const Rows = z.number().int().min(3).max(500);
const Hello = z.object({
  type: z.literal('hello'),
  protocolVersion: z.number().int(),
  sessionId: z.string().optional(),
  token: z.string().optional(),
  joinCode: z.string().optional(),
  // Letters, digits, space . _ - only: a name is shown in every teammate's terminal title,
  // so a control character could inject escape sequences there.
  name: z.string().trim().min(1).max(40).regex(/^[\p{L}\p{M}\p{N} ._-]+$/u).optional(),
  cols: Cols,
  rows: Rows,
  /** A one-shot owner command connection (colabterm who/code/kick): not shown online, gets no screen. */
  control: z.boolean().optional(),
});
const Input = z.object({ type: z.literal('input'), data: z.string().min(1).max(MAX_INPUT_CHARS) });
const Resize = z.object({ type: z.literal('resize'), cols: Cols, rows: Rows });
const Take = z.object({ type: z.literal('take') });
const Cmd = z.object({ type: z.literal('cmd'), name: z.string().min(1).max(20), args: 
z.array(z.string().max(100)).max(5) });
/** Private draft: typed while someone else drives; host runs it when the driver goes idle. */
const Queue = z.object({ type: z.literal('queue'), text: z.string().min(1).max(MAX_INPUT_CHARS) });
const Raise = z.object({ type: z.literal('raise'), up: z.boolean() });
/** Send me a fresh snapshot: the client drew a panel over the screen and wants it back. */
const Refresh = z.object({ type: z.literal('refresh') });
export const ClientMsg = z.discriminatedUnion('type', [Hello, Input, Resize, Take, Cmd, Queue, Raise, Refresh]);
export type ClientMsg = z.infer<typeof ClientMsg>;
const Welcome = z.object({
  type: z.literal('welcome'),
  sessionId: z.string(),
  participantId: z.string(),
  token: z.string(),
  name: z.string(),
  role: Role,
  cwd: z.string(),
  joinCode: z.string().optional(),
});
const Snapshot = z.object({ type: z.literal('snapshot'), data: z.string() });
const Output = z.object({ type: z.literal('output'), data: z.string() });
const State = z.object({
  type: z.literal('state'),
  driverId: z.string().nullable(),
  driverName: z.string().nullable(),
  online: z.array(z.string()),
  /** Names of teammates who pressed raise-hand (want to type). */
  raised: z.array(z.string()).optional(),
  cols: z.number().int(),
  rows: z.number().int(),
});
const Info = z.object({ type: z.literal('info'), text: z.string() });
const ErrorMsg = z.object({ type: z.literal('error'), code: z.string(), message: z.string() });
const End = z.object({ type: z.literal('end'), reason: z.string() });
/** Owner only: the ready-to-paste join command(s), one per LAN address. */
const Invite = z.object({ type: z.literal('invite'), text: z.string() });
/** Everyone beeps + title flash: e.g. the agent waiting for approval. */
const Alert = z.object({
  type: z.literal('alert'),
  kind: z.enum(['approval']),
  text: z.string(),
  /** Who submitted the prompt that likely triggered the wait, if known. */
  promptBy: z.string().nullable().optional(),
});
/** Longer text for a client panel (F8 session panel): catch-up, timeline, co-authors, replay. */
export const PanelKind = z.enum(['catchup', 'timeline', 'coauthors', 'replay']);
export type PanelKind = z.infer<typeof PanelKind>;
const Panel = z.object({ type: z.literal('panel'), kind: PanelKind, text: z.string() });
export const ServerMsg = z.discriminatedUnion('type', [Welcome, Snapshot, Output, State, Info, ErrorMsg, End, 
Invite, Alert, Panel]);
export type ServerMsg = z.infer<typeof ServerMsg>;
export type StateMsg = z.infer<typeof State>;
function parse<T>(schema: z.ZodType<T>, raw: string): T | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const r = schema.safeParse(json);
  return r.success ? r.data : null;
}
export const parseClientMsg = (raw: string): ClientMsg | null => parse(ClientMsg, raw);
export const parseServerMsg = (raw: string): ServerMsg | null => parse(ServerMsg, raw);