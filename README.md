# colabterm

**The real Claude Code CLI — together.** One host, every teammate’s terminal, zero screen-share lag.

**Open source** ([MIT](LICENSE)) · [GitHub](https://github.com/avinashjindal7866/colabterm)

colabterm shares **one live `claude` session** over your office LAN. Everyone sees the same screen in their own terminal. One person **drives** at a time; handoff is one keypress (**F2**). Built for pair programming, mob sessions, and “watch me fix prod” moments — without rebuilding your workflow around a custom chat UI.

| | |
|---|---|
| **Repository** | https://github.com/avinashjindal7866/colabterm |
| **License** | [MIT](LICENSE) — commercial & personal use OK |
| **Requires** | Node.js 22.5+ (Homebrew ships it); only the **host** needs [Claude Code](https://docs.anthropic.com/en/docs/claude-code) |

---

## What makes colabterm different

Most “collab” tools make you stare at a Zoom cursor or paste into Slack. colabterm keeps you in the **actual Claude Code terminal** — same tools, same permissions, same muscle memory — with teamwork baked in.

### Core

| Feature | What you get |
|--------|----------------|
| **Live shared terminal** | Byte-accurate stream to every joiner; window size follows whoever is driving. |
| **Smart driver handoff** | **F2** to take the wheel instantly, or just start typing after ~2s idle — no fight over the keyboard. |
| **Status in the title bar** | Who’s driving, who’s online, raise-hand names — **without drawing on Claude’s screen**. |
| **Owner controls** | Join codes, kick, viewer vs contributor, invite line to clipboard (**F5** on host). |
| **Reconnect** | `colabterm attach` + `colabterm sessions` — drop Wi‑Fi, come back. |
| **netcheck** | One command to see if office Wi‑Fi actually lets laptops talk to each other. |

### Team superpowers (built in)

| Feature | Why teams love it |
|--------|-------------------|
| **Draft queue** (`Ctrl-] p`) | **Prepare your next prompt while someone else types.** Private draft in the title; **Enter** queues it. Host runs prompts in order when the driver goes idle — no more staring at the screen waiting your turn. |
| **Raise hand** (`Ctrl-] r`) | Driver sees *“Rahul, Priya want to type”* in the title — polite queue without Slack pings. |
| **Approval alerts** | When Claude looks like it’s waiting for **Allow / Yes / permission**, **every** window **beeps** and flashes — with a hint about **who triggered** the prompt. No more silent 5-minute stalls. |
| **Who typed what** | Host-side timeline of submitted prompts. `colabterm timeline` for the story of the session. |
| **Co-author credit** | `colabterm coauthors` prints ready-to-paste **`Co-authored-by:`** git trailers for everyone who contributed — great for reviews and honest history. |
| **Catch-up** (`Ctrl-] c` or `colabterm catchup`) | Late to the session? Recent prompts + screen excerpt from the host — get context in seconds. |
| **Replay** (`colabterm replay`) | Owner can dump the last ~10 minutes of scrollback from the host buffer — “what did I miss?” without a recording bot. |
| **Office-only lock** (`colabterm host --lan-only`) | Reject joins from non–private-LAN IPs — a simple story for security-conscious offices. |

> **LAN-only by design** — traffic stays on your network (not encrypted). Built for trusted office Wi‑Fi, not the public internet.

---

## Install

### Homebrew (macOS, Linux, Windows)

```bash
brew install avinashjindal7866/colabterm/colabterm
```

First time, Homebrew may ask you to trust the tap:

```bash
brew tap avinashjindal7866/colabterm
brew trust avinashjindal7866/colabterm
brew install colabterm
```

Tap: [homebrew-colabterm](https://github.com/avinashjindal7866/homebrew-colabterm). Details: [**docs/INSTALL.md**](docs/INSTALL.md).

### From source

```bash
git clone https://github.com/avinashjindal7866/colabterm.git
cd colabterm && npm install && npm link
```

---

## Quick start

**1. Check the network**

```bash
colabterm netcheck                 # on the host
colabterm netcheck 192.168.0.108   # on a teammate’s machine
```

If you see ✗, Wi‑Fi or firewall may block laptop-to-laptop traffic. On macOS: **System Settings → Network → Firewall → Options… → node → Allow incoming connections**. Follow your company’s policy.

**2. Host**

```bash
cd my-project
colabterm host
colabterm host --lan-only          # private LAN joins only
colabterm host -- --continue       # flags after -- go to claude
```

Share the printed `colabterm join … --code …` line. Press **Enter** to attach your own terminal.

**3. Join**

```bash
colabterm join 192.168.0.108:4545 --code 146882 --name YourName
colabterm attach <session-id>
```

---

## In-session keys

| Key | Effect |
|-----|--------|
| Typing | Reaches Claude only if you are the **driver** (else beep) |
| *(just type)* | After driver idle ~2s, you become driver |
| **F2** | Drive now |
| **F3** | Who is online |
| **F5** | Host: copy join command |
| **F4** | Leave (host ends session for everyone) |
| **F1** | Shortcut help (title bar) |
| **Ctrl-] p** | **Draft queue** — private prompt, runs when driver idle |
| **Ctrl-] r** | **Raise hand** |
| **Ctrl-] c** | **Catch-up** |

Use **Fn+F2** on laptops that need Fn for function keys. Legacy: **Ctrl-]** then `d` / `w` / `q` / `i` / `p` / `r` / `c`.

---

## Owner commands (second terminal on the host)

```bash
colabterm invite
colabterm who
colabterm code              # `colabterm code --new` rotates join code
colabterm kick Someone
colabterm role Someone viewer

colabterm timeline          # who typed what
colabterm coauthors         # git Co-authored-by: trailers
colabterm catchup           # session summary for late joiners
colabterm replay            # ~10 min scrollback buffer
```

---

## Security & expectations

- **Trusted LAN only** — not TLS-wrapped; don’t expose the port to the internet.
- The **driver** has full Claude Code power on the **host** (files, tools, approval prompts).
- All file changes happen on the **host machine**.

---

## Develop

```bash
npm run typecheck
npm test
COLABTERM_CMD=/bin/bash colabterm host
```

Design notes (historical “gostty” name): [`docs/superpowers/`](docs/superpowers/).

---

## Contributing

Issues and PRs welcome on [GitHub](https://github.com/avinashjindal7866/colabterm). Contributions are MIT-licensed.

## Author

[Avinash Jindal](https://github.com/avinashjindal7866) — **colabterm** is independent open source, not affiliated with Anthropic.