# Gostty v2 — Shared real `claude` terminal — Design
Date: 2026-12-07. Supersedes the "shared chat (Agent SDK)" approach of
`2026-12-07-gostty-multiplayer-design.md` for the user-facing experience.
## Why the change
The user tried the chat version and rejected it: "every developer has the habit of
the claude CLI … I want my teammates to see the Claude Code session and contribute in
the claude CLI itself, like they see every day." So the product is a shared **real
`claude` terminal**, not a custom chat screen.
## Decisions (user)
- Everyone sees and types into the real `claude` TUI.
- **One driver at a time** (option B). Others watch; a key hands control over.
- Still LAN-only, host laptop runs everything, full power for whoever drives.
## Proven by spike (2026-12-07)
`node-pty` 1.1 (prebuilt darwin-arm64; its `spawn-helper` needs `chmod +x`) runs
`claude` 2.1.337 in a PTY; `@xterm/headless` 6 + `@xterm/addon-serialize` 0.14 mirror
the screen; a typed prompt + `\r` got a real reply.
## Design
```
host laptop                                         teammate laptop
gostty host ── spawns `claude` in a PTY (cwd)        gostty join <ip> --code
   │  PTY output ──► headless xterm mirror           raw terminal mode
   │             └─► every client (incl. host's own  ◄── output bytes
   │                 terminal, via the same server)  ──► keystrokes (dropped
   │  keystrokes ◄── only from the current driver         unless driving)
```
- `gostty host [-- <claude args>]`: start the server, spawn `claude <args>` in a PTY in
  the cwd, attach the host's own terminal as the first client and first driver.
  Args pass through, so `gostty host -- --continue` resumes the last claude session.
- **Late join / reconnect:** server sends a serialized snapshot of the mirror
  (screen + up to 5000 scrollback lines), then live output. No blank screen.
- **Driver:** host drives first. **Ctrl-]** is gostty's only key, then one letter:
  `d` take the wheel (immediate), `q` leave, `w` who is online/driving.
  Every other key goes to claude when you are the driver and is dropped otherwise.
  When a watcher types, gostty rings the bell once (no screen overlay).
- **Status without touching claude's screen:** the terminal **title** shows
  `gostty · <session> · Rahul is driving · 3 online`. Join/leave/driver changes also set it.
- **Screen size:** the PTY takes the driver's terminal size; it resizes when the driver
  changes or resizes. A watcher whose window is smaller sees wrapped lines; the title says
  "enlarge window to WxH".
- **Owner commands from a second terminal on the host laptop** (no overlay UI):
  `gostty who`, `gostty code [--new]`, `gostty kick <name>` (revokes + rotates code).
  They use the owner login the host saves to `~/.gostty/known.json`.
- **End:** when `claude` exits (e.g. `/exit`) or the host presses Ctrl-] q, the session ends
  for everyone; their terminals are restored.
- **Kept from v1:** Fastify+ws server, join code / tokens / 5-strike block, unique names,
  kick, reconnect with backoff, `known.json`, `attach`, `sessions`, `netcheck`,
  firewall warning, SQLite for sessions + participants.
- **Removed:** Agent SDK runtime, prompt queue, `/allow` `/deny`, the Ink chat screen,
  the event log. Claude's own permission prompt is answered by whoever drives.
## Non-goals
Shared scroll position, per-person cursors, recording/replay after the host restarts
(claude's own `--continue` covers conversation continuity), TLS.
## Risks
- Two people agree verbally who drives; a take-over is instant (by design, like pair programming).
- The host's claude runs with the host's full setup; whoever drives has full power.