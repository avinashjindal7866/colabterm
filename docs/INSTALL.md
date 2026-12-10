# Install colabterm

Pick your platform. **Homebrew** is the recommended install on macOS, Linux, and Windows (via [Homebrew on Windows](https://docs.brew.sh/Homebrew-on-Windows) / WSL).

Requirements for running sessions: **Node.js 22.5+** is bundled via the formula; only the **host** needs [Claude Code](https://docs.anthropic.com/en/docs/claude-code) on your `PATH`.

## Homebrew (macOS, Linux, Windows)

**One command** (installs from the formula in this repo):

```bash
brew install https://raw.githubusercontent.com/avinashjindal7866/colabterm/main/Formula/colabterm.rb
```

**Or** tap this repository (use the full GitHub URL — the repo is `colabterm`, not `homebrew-colabterm`):

```bash
brew tap avinashjindal7866/colabterm https://github.com/avinashjindal7866/colabterm.git
brew trust avinashjindal7866/colabterm
brew install colabterm
brew upgrade colabterm   # later
```

Homebrew may ask you to `brew trust` third-party taps before the first install ([tap trust](https://docs.brew.sh/Tap-Trust)).

Upgrade later:

```bash
brew upgrade colabterm
```

### macOS

1. Install [Homebrew](https://brew.sh/) if needed.
2. Run the install command above.
3. `colabterm --help`

Apple Silicon and Intel are supported (`node-pty` ships prebuilt binaries).

### Linux

1. Install [Homebrew on Linux](https://docs.brew.sh/Homebrew-on-Linux).
2. Install [build prerequisites](https://docs.brew.sh/Homebrew-on-Linux#requirements) if Homebrew asks.
3. `brew install avinashjindal7866/colabterm/colabterm`

### Windows

Homebrew’s supported path on Windows is **[Homebrew on Windows](https://docs.brew.sh/Homebrew-on-Windows)** (including WSL2).

1. Set up WSL2 and a Linux distro (Ubuntu is fine).
2. Install Homebrew inside that environment ([Linux steps](https://docs.brew.sh/Homebrew-on-Linux#install)).
3. `brew install avinashjindal7866/colabterm/colabterm`
4. Run `colabterm` from the same WSL terminal. Teammates on macOS/Linux reach the host via the **WSL machine’s LAN IP** (use `colabterm netcheck`).

For sharing a session with the Windows host’s Claude Code install, run the **host** where `claude` is installed (often WSL if that is where Claude Code lives).

**Without WSL:** use the [npm / git install](#from-git-npm-all-platforms) below in PowerShell or Git Bash with Node 22.5+.

## From git / npm (all platforms)

```bash
git clone https://github.com/avinashjindal7866/colabterm.git
cd colabterm
npm install
npm link
```

Or from GitHub over SSH:

```bash
git clone git@github.com:avinashjindal7866/colabterm.git
cd colabterm && npm install && npm link
```

## Verify

```bash
colabterm --help
npm test   # only if you cloned the repo
```

## Uninstall

**Homebrew:**

```bash
brew uninstall colabterm
brew untap avinashjindal7866/colabterm   # optional
```

**npm link:**

```bash
npm unlink -g colabterm
```