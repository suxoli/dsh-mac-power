#!/bin/bash
# Installs the user-level lid watcher (no root required):
#   - compiles bin/shade.m into ~/Library/Application Support/DSHMacPower/dsh-shade
#   - copies bin/lidwatch.sh there
#   - writes ~/Library/LaunchAgents/com.dsh.macpower.lidwatch.plist and starts it
#
# Usage: bin/install-user-agent.sh [--uninstall]
set -euo pipefail

LABEL="com.dsh.macpower.lidwatch"
DIR="$HOME/Library/Application Support/DSHMacPower"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SRC="$(cd "$(dirname "$0")" && pwd)"

if [ "${1:-}" = "--uninstall" ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL (the watcher scripts in \"$DIR\" were left in place)"
  exit 0
fi

if ! command -v clang >/dev/null 2>&1; then
  echo "clang not found. Install the Xcode Command Line Tools first: xcode-select --install" >&2
  exit 1
fi

mkdir -p "$DIR" "$HOME/Library/LaunchAgents"
install -m 0755 "$SRC/lidwatch.sh" "$DIR/lidwatch.sh"
install -m 0644 "$SRC/shade.m" "$DIR/shade.m"
clang -O2 -framework Cocoa -o "$DIR/dsh-shade" "$DIR/shade.m"
chmod 0755 "$DIR/dsh-shade"

cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$DIR/lidwatch.sh</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/dsh-mac-power-lid.log</string>
  <key>StandardErrorPath</key><string>/tmp/dsh-mac-power-lid.log</string>
</dict>
</plist>
PLIST_EOF

plutil -lint "$PLIST" >/dev/null
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed $LABEL; log: /tmp/dsh-mac-power-lid.log"
