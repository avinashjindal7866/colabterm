# Gostty v2 (shared real claude terminal) Implementation Plan
> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.
**Goal:** `gostty host` runs real `claude` in a PTY; teammates `gostty join` and see/drive the same screen, one 
driver at a time.
**Architecture:** Host: node-pty + @xterm/headless mirror → ShareHub (auth, driver, sizes) → Fastify ws. Every 
terminal (host's too) is a raw-mode TerminalClient.
**Tech:** node-pty 1.1, @xterm/headless 6, @xterm/addon-serialize 0.14, fastify 5, ws 8, zod 4, vitest.
**Spec:** `docs/superpowers/specs/2026-12-07-gostty-shared-terminal-design.md`
## Global Constraints
- PROTOCOL_VERSION = 2. Port 4545, bind 0.0.0.0. Join code 6 digits; 5 strikes; tokens sha256 in SQLite.
- Gostty key: Ctrl-] (0x1d) then `d` drive, `q` leave, `w` who; Ctrl-] Ctrl-] sends a literal 0x1d.
- PTY size = driver's size. Mirror scrollback 5000. Snapshot then live output on every (re)join.
- Non-driver input is dropped by the HOST (client only rings the bell).
- `GOSTTY_CMD` overrides the program (tests use `/bin/cat`/`/bin/sh`); default `claude`. Args after `--` pass 
through.
- node-pty spawn-helper must be executable: postinstall chmod + chmod at startup.
## Review Focus
1. Driver disconnects → someone online gets the wheel (owner first), never "nobody can type" while people are 
online.
2. Late join mid-output → snapshot then live, no duplicated or missing bytes (snapshot and subscribe in one sync
step).
3. Watcher keystrokes never reach the PTY, including during a take-over race.
4. Program exits → every client gets `end`, terminals restored, host process exits 0.
5. Kicked / old code / old token rejected (carried over from v1).
### Task 1: protocol v2 — `src/shared/protocol.ts` (+test)
ClientMsg: hello{protocolVersion, sessionId?, token?, joinCode?, name?, cols, rows, control?}, input{data}, 
resize{cols, rows}, take{}, cmd{name, args}.
ServerMsg: welcome{sessionId, participantId, token, name, role, cwd, joinCode?}, snapshot{data}, output{data}, 
state{driverId|null, driverName|null, online: string[], cols, rows}, info{text}, error{code, message}, 
end{reason}.
### Task 2: TermSession — `src/host/term.ts` (+test with /bin/cat and /bin/sh)
`new TermSession({cmd, args, cwd, cols, rows})`; `onData(cb)`, `onExit(cb)`, `write(s)`, `resize(c, r)`, 
`snapshot(): string`, `size`, `kill()`.
### Task 3: ShareHub — `src/host/share.ts` (+test, fake conns, real /bin/cat TermSession)
Auth/join/kick/code from v1 hub; driver rules; size follows driver; control connections; `end` on exit; 
`shutdown()`.
### Task 4: server wiring — `src/host/server.ts` (+test) ; remove v1 runtime files and deps.
### Task 5: TerminalClient — `src/client/keys.ts` (pure key/title logic, +test), `src/client/terminal.ts` (raw 
mode, reconnect, title, resize, bell).
### Task 6: CLI — host/join/attach/sessions/who/code/kick/netcheck (+e2e with GOSTTY_CMD=/bin/cat); README.
### Task 7: real `claude` verification through a PTY driver (two clients, take-over, late join).