/** Heuristic: an AI agent (Claude Code, Codex, ...) is waiting for a human approval on the host screen. */
const HINTS = [
  /allow\s+(this|execution|running|the)/i,
  /do you want to (allow|proceed|run)/i,
  /permission to/i,
  /\(y\/n\)/i,
  /yes\s*\/\s*no/i,
  /approve\s+this/i,
  /tool use.*waiting/i,
  /press enter to confirm/i,
  // Aider marks accelerators as (Y)es/(N)o, not (y/n).
  /^[ \t]*(?:\x1b\[[0-9;]*m)*Add file to the chat\?[ \t]+\(Y\)es\/\(N\)o(?=\/|[ \t]*(?:\[|:|$))/im,
];

export function looksLikeApprovalPrompt(chunk: string): boolean {
  const tail = chunk.slice(-4000);
  return HINTS.some((re) => re.test(tail));
}