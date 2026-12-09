#!/bin/bash
# Installs the macpower helper and a narrow sudoers rule.
# Runs as root through `osascript … with administrator privileges`.
set -euo pipefail
PATH=/usr/bin:/bin:/usr/sbin:/sbin

src_dir="$(cd "$(dirname "$0")" && pwd)"
target_dir="/usr/local/libexec/dsh-mac-power"

if [ ! -f "$src_dir/macpower" ]; then
  echo "macpower helper not found next to install.sh" >&2
  exit 1
fi

mkdir -p "$target_dir"
chown root:wheel "$target_dir"
chmod 0755 "$target_dir"
install -m 0755 -o root -g wheel "$src_dir/macpower" "$target_dir/macpower"

tmp="$(mktemp /tmp/dsh-mac-power-sudoers.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
printf '%%admin ALL=(root) NOPASSWD: %s\n' "$target_dir/macpower" >"$tmp"
visudo -cf "$tmp" >/dev/null
install -m 0440 -o root -g wheel "$tmp" /etc/sudoers.d/dsh-mac-power

echo "installed $target_dir/macpower"
