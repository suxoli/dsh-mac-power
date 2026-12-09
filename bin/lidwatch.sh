#!/bin/bash
# dsh-mac-power lid watcher (user LaunchAgent).
# On lid close, cover the built-in display with a black window at screen-saver
# level instead of sleeping the display or changing its brightness, so macOS
# still considers the display on (no lock, no screen saver, auto brightness
# untouched). The black window is removed when the lid opens. The shade can be
# turned off with the plugin's "合盖黑屏" switch (config file shade=off), which
# keeps the screen visible for remote control while the Mac stays awake.
LOG="/tmp/dsh-mac-power-lid.log"
[ -f "$LOG" ] && [ "$(stat -f%z "$LOG")" -gt 1048576 ] && : > "$LOG"
DIR="$(cd "$(dirname "$0")" && pwd)"
BIN="$DIR/dsh-shade"
PIDFILE="$DIR/shade.pid"
log() { printf '%s %s\n' "$(date '+%F %T')" "$*" >>"$LOG"; }

shade_enabled() {
  local value
  value=$(/usr/bin/grep -s '^shade=' "$DIR/config" 2>/dev/null | /usr/bin/cut -d= -f2)
  [ "$value" != "off" ]
}

stop_shade() {
  if [ -f "$PIDFILE" ]; then
    pid=$(cat "$PIDFILE" 2>/dev/null)
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null
      log "shade stopped (pid $pid)"
    fi
    rm -f "$PIDFILE"
  fi
  for stray in $(/usr/bin/pgrep -f "$BIN" 2>/dev/null); do
    kill "$stray" 2>/dev/null
  done
}

start_shade() {
  if [ ! -x "$BIN" ]; then log "shade binary missing"; return; fi
  stop_shade
  "$BIN" >/dev/null 2>&1 &
  pid=$!
  printf '%s\n' "$pid" >"$PIDFILE"
  log "screen shaded (pid $pid)"
}

trap 'stop_shade' EXIT
trap 'stop_shade; exit 0' TERM INT HUP

sleep 3
log "watcher started (pid $$)"
prev=""
last_check=0
external_online=0
while true; do
  lid=$(/usr/sbin/ioreg -r -k AppleClamshellState -d 4 2>/dev/null | /usr/bin/awk -F'= ' '/AppleClamshellState/{print $2; exit}')
  now=$(/bin/date +%s)
  if [ "$lid" != "$prev" ]; then
    log "lid=$lid"
    if [ "$lid" = "Yes" ]; then
      disabled=$(/usr/bin/pmset -g | /usr/bin/awk '$1=="SleepDisabled"{print $2; exit}')
      online=$(/usr/sbin/system_profiler SPDisplaysDataType 2>/dev/null | /usr/bin/grep -c "Online: Yes")
      external_online=0
      [ "${online:-0}" -gt 1 ] && external_online=1
      if [ "$external_online" = "1" ]; then
        log "external display online ($online), shade skipped"
      elif ! shade_enabled; then
        log "shade disabled by setting, lid close left visible"
      elif [ "$disabled" = "1" ]; then
        start_shade
      else
        log "shade skipped (SleepDisabled=${disabled:-?})"
      fi
    else
      stop_shade
      external_online=0
    fi
    prev="$lid"
  fi

  if [ "$lid" = "Yes" ] && ! shade_enabled; then
    if [ -f "$PIDFILE" ]; then
      stop_shade
      log "shade removed (setting turned off)"
    fi
  fi

  if [ "$lid" = "Yes" ] && [ "$external_online" = "0" ] && shade_enabled && [ $((now - last_check)) -ge 15 ]; then
    last_check=$now
    pid=$(cat "$PIDFILE" 2>/dev/null)
    if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
      log "shade vanished, restarting"
      start_shade
    fi
  fi
  /bin/sleep 1
done
