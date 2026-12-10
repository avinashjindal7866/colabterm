class Colabterm < Formula
  desc "Open-source shared Claude Code terminal over the office LAN"
  homepage "https://github.com/avinashjindal7866/colabterm"
  url "https://github.com/avinashjindal7866/colabterm/archive/refs/tags/v0.1.0.tar.gz"
  sha256 "bab8d99c85f9d7abb7489530035f2b41c2fc5296ca436dc5a7ed8822e3a34b11"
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