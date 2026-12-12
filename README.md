<div align="center">

# colabterm

### Multiplayer terminal for AI coding agents.

Share one live agent session (Claude Code, Codex, Gemini CLI, Aider, or any CLI) with everyone on your network.<br>
Each person stays in their own terminal. One person drives at a time. **F2** hands off.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A522.5-brightgreen.svg)](https://nodejs.org)
[![Homebrew](https://img.shields.io/badge/homebrew-avinashjindal7866%2Fcolabterm-orange.svg)](https://github.com/avinashjindal7866/homebrew-colabterm)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-ff69b4.svg)](https://github.com/avinashjindal7866/colabterm/pulls)

```bash
brew install avinashjindal7866/colabterm/colabterm
```

[Quick start](#quick-start) · [Features](#features) · [Keys](#in-session-keys) · [Install](docs/INSTALL.md) · [Security](#security)

</div>

---

## Why colabterm?

Pairing on an AI coding session usually means one person shares their screen and everyone else watches a blurry video feed, or pastes prompts into a chat. colabterm makes any terminal agent multiplayer:

- **Real terminals, not video.** Every teammate gets an exact copy of the host's terminal in their own window: sharp text, real scrollback, no lag.
- **Bring your own agent.** Claude Code, Codex CLI, Gemini CLI, Aider, OpenCode, or any other terminal program. You keep the agent's own tools, permissions and commands, with no new UI to learn.
- **Built for working together.** Driver handoff, a queue for drafted prompts, raised hands, approval alerts and co-author credit are all built in.

It works anywhere your machines can reach each other on the same network: at the office, at home, at a hackathon, in a classroom, or at a coworking space.

```
              ┌──────────────────────────── host machine ────────────────────────────┐
              │   agent   ◀──▶  colabterm host  (owns the session, runs all tools)  │
              └───────────────────────────────┬─────────────────────────────────────┘
                                              │  same network (Wi-Fi / Ethernet)
                     ┌────────────────────────┼────────────────────────┐
                     ▼                        ▼                        ▼
              colabterm join           colabterm join           colabterm join
               (driving ✍️)             (watching 👀)           (drafting a prompt 📝)
```

Only the **host** needs the agent installed. Teammates just need colabterm.

---

## Works with your agent

| Agent | Command | Notes |
|---|---|---|
| Claude Code | `colabterm host` | Default, with extra tuning (no full-screen mode, so everyone keeps their own scrollback) |
| Codex CLI | `colabterm host codex` | |
| Gemini CLI | `colabterm host gemini` | |
| Aider | `colabterm host aider` | |
| Anything else | `colabterm host <command>` | Any interactive terminal program works, including shells, REPLs and other agents |

Approval alerts look for common prompts such as *Allow*, *(y/n)* and *Do you want to proceed*, so they work with most agents.

---

## Features

### Share the session

| | |
|---|---|
| **Live shared terminal** | Every joiner gets an exact copy of the host's terminal output. The window size follows whoever is driving. |
| **Driver handoff** | Press **F2** to take over now, or just start typing once the driver has been idle for about 2 seconds. No fighting over the keyboard. |
| **Status in the title bar** | Shows who's driving, who's online and who raised a hand, without drawing anything over the agent's screen. |
| **Owner controls** | Join codes, kick, viewer or contributor roles, and **F5** on the host copies the invite line to your clipboard. |
| **Reconnect** | Lost Wi-Fi? `colabterm sessions`, then `colabterm attach`, and you're back. |
| **netcheck** | One command tells you whether your network lets machines talk to each other. |

### Work as a team

| | |
|---|---|
| **Draft queue** · `F6` | Write your next prompt while someone else is typing, on a private draft screen with a real cursor. Press **Enter** to queue it: it runs as soon as the driver pauses, and the shared screen comes right back. |
| **Raise hand** · `F7` | The driver and host get a beep, a title-bar message and a desktop notification: *"✋ Priya raised a hand and wants to type"*. Press F7 again to lower it. |
| **Approval alerts** | When the agent waits for **Allow / Yes / permission**, every window beeps and flashes and shows who triggered it, so nobody sits through a silent 5-minute stall. |
| **Session panel** · `F8` | One screen with tabs, available to everyone in the session: |
| ↳ Catch-up | Joined late? Who's driving, the recent prompts and the latest screen output. |
| ↳ Timeline | Every submitted prompt and who sent it. |
| ↳ Co-authors | `Co-authored-by:` git trailers for everyone who contributed. Press **c** to copy them. |
| ↳ Replay | The last ~10 minutes of output (host only). |
| **Private-network lock** | `colabterm host --lan-only` turns away anyone not on a private network address. |

---

## Quick start

**1. Install** (macOS, Linux, or Windows via WSL)

```bash
brew install avinashjindal7866/colabterm/colabterm
```

Other options, including building from source, are in [docs/INSTALL.md](docs/INSTALL.md).

**2. Host a session** from your project folder with the agent of your choice

```bash
cd my-project
colabterm host            # Claude Code (default)
colabterm host codex      # OpenAI Codex CLI
colabterm host gemini     # Gemini CLI
colabterm host aider      # Aider, or any command on your PATH
```

colabterm prints a join line such as `colabterm join 192.168.0.108:4545 --code 146882`. Send it to your teammates, then press **Enter** to open your own view.

**3. Join** from any machine on the same network

```bash
colabterm join 192.168.0.108:4545 --code 146882 --name Priya
```

That's it. Press **F2** to drive.

<details>
<summary><b>Can't connect?</b></summary>

<br>

```bash
colabterm netcheck                 # on the host
colabterm netcheck 192.168.0.108   # on the joining machine
```

If you see ✗, the network or a firewall is blocking traffic between machines. Common causes:

- **macOS firewall:** System Settings → Network → Firewall → Options… → allow incoming connections for `node`.
- **Guest or public Wi-Fi** often isolates devices from each other ("client isolation"). Try a different network or a phone hotspot.
- **Managed networks:** follow your organization's policy. Don't try to get around it.

</details>

<details>
<summary><b>More host options</b></summary>

<br>

```bash
colabterm host --lan-only          # only allow private network addresses
colabterm host --port 5000         # custom port (default 4545)
colabterm host -- --continue       # anything after -- is passed to the agent
colabterm host aider -- --model sonnet
colabterm attach <session-id>      # reopen a session you hosted or joined
```

</details>

---

## In-session keys

| Key | Action |
|-----|--------|
| *just type* | Reaches the agent only if you're the **driver**. After ~2s of driver idle, you take over automatically. |
| **F1** | Help |
| **F2** | Drive now |
| **F3** | Who's online |
| **F4** | Leave (the host leaving ends the session) |
| **F5** | Copy the join command (host) |
| **F6** | Draft a prompt: it runs when the driver pauses |
| **F7** | Raise / lower your hand |
| **F8** | Session panel: catch-up, timeline, co-authors, replay |

> **Mac laptops:** the top row controls brightness and media by default, so hold **Fn** (Fn+F6) or turn on *System Settings → Keyboard → Keyboard Shortcuts → Function Keys → "Use F1, F2, etc. keys as standard function keys"*.

---

## Owner commands

Everything in the F8 panel is also available as a command. Run these in a second terminal on the host:

```bash
colabterm invite                  # print the join command
colabterm who                     # who's connected
colabterm code [--new]            # show or rotate the join code
colabterm kick <name>
colabterm role <name> viewer      # or: contributor

colabterm timeline                # who typed what
colabterm coauthors               # Co-authored-by: trailers
colabterm catchup                 # summary for late joiners
colabterm replay                  # ~10 min of scrollback
```

---

## Security

colabterm is built for **trusted local networks**, such as your team's Wi-Fi, your home network or a hackathon LAN.

- Traffic is **not encrypted** (no TLS). Never expose the port to the public internet.
- Joining needs a 6-digit code, which the owner can rotate at any time (`colabterm code --new`).
- The **driver** has the agent's full power on the **host**: files, tools and approval prompts. Give contributor access only to people you trust, and make everyone else a viewer.
- All file changes happen on the host machine.

---

## Use with your agent's terms

colabterm shares the agent session running on the host, using the host's account and plan. Anyone who drives types into that account.

- **Check your provider's terms before letting others type.** Some personal plans don't allow making your account available to other people (for example, [Anthropic's terms](https://www.anthropic.com/legal/consumer-terms) for Claude Pro and Max).
- **Team, enterprise or API-key plans** are usually the right fit for shared sessions.
- **Want to show without sharing?** Make teammates viewers (`colabterm role <name> viewer`): they watch, and only you type.
- **Work laptops:** check your company's policy before hosting or joining.

Each host is responsible for following their AI provider's terms and their organization's policies.

---

## How it works

The host runs your agent inside a pseudo-terminal (`node-pty`) and keeps a headless copy of the screen (`@xterm/headless`). Joiners connect over WebSocket: each one first gets a snapshot of the current screen, then the live output as it happens. Keystrokes from the current driver go straight to the agent; everyone else's keys are held back or queued. Built with TypeScript, Fastify and `ws`.

---

## Development

```bash
git clone https://github.com/avinashjindal7866/colabterm.git
cd colabterm && npm install && npm link

npm run typecheck
npm test
colabterm host bash                      # try it with a plain shell
```

Design notes (from back when it was called "gostty") are in [`docs/superpowers/`](docs/superpowers/).

## Contributing

Issues, ideas and PRs are very welcome. Open one on [GitHub](https://github.com/avinashjindal7866/colabterm/issues). If colabterm helps your team, a ⭐ helps others find it.

## License

[MIT](LICENSE) © [Avinash Jindal](https://github.com/avinashjindal7866)

<sub>colabterm is an independent open-source project, not affiliated with or endorsed by Anthropic, OpenAI, Google or any agent vendor. Product names are trademarks of their owners.</sub>
