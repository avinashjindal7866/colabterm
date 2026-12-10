# Canonical copy for releases: https://github.com/avinashjindal7866/homebrew-colabterm
class Colabterm < Formula
  desc "Open-source shared Claude Code terminal over the office LAN"
  homepage "https://github.com/avinashjindal7866/colabterm"
  url "https://github.com/avinashjindal7866/colabterm/archive/refs/tags/v0.1.1.tar.gz"
  sha256 "c787f19ff47976a34e567c38fdae26a416da790ad5a16db1dca9812565c56f46"
  license "MIT"
  head "https://github.com/avinashjindal7866/colabterm.git", branch: "main"

  depends_on "node@22"

  def install
    ENV.prepend_path "PATH", Formula["node@22"].opt_bin
    system "npm", "install", *std_npm_args
  end

  test do
    ENV.prepend_path "PATH", Formula["node@22"].opt_bin
    assert_match "colabterm", shell_output("#{bin}/colabterm --help")
  end
end