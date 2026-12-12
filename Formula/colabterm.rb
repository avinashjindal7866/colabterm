# Canonical copy for releases: https://github.com/avinashjindal7866/homebrew-colabterm
class Colabterm < Formula
  desc "Multiplayer Claude Code: share one live terminal over the local network"
  homepage "https://github.com/avinashjindal7866/colabterm"
  url "https://github.com/avinashjindal7866/colabterm/archive/refs/tags/v0.1.2.tar.gz"
  sha256 "aa4ecaae81212cbdb44aec4db17f8243ea1b27fdcf6b26d329df2387fd1eb8de"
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