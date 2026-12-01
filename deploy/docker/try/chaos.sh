#!/bin/sh
# Demo load generator for a Linux VM with an Aero agent installed. Starts runaway services so alerts fire and the AI
# agent has something to investigate. Each is a real systemd unit named chaos-<kind>, so it can be listed in --allow-restart.
# Nice=19 keeps the agent able to report while every core is busy.
# The load runs once, so "restart the service" really fixes it: after a restart the unit just idles.
#   sudo sh chaos.sh start [cpu|mem|disk|all]     sudo sh chaos.sh stop
set -eu
[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }

fill=/var/tmp/aero-chaos.fill
cpus=$(nproc)
mem_pct=${CHAOS_MEM_PCT:-85}   # share of RAM to hold
disk_gb=${CHAOS_DISK_GB:-5}    # shortcut: fixed size, set it above your free space share to trip the disk alert

unit() { # name, shell snippet that causes the load
  cat >"/etc/systemd/system/chaos-$1.service" <<UNIT
[Unit]
Description=aero demo load ($1)
[Service]
Nice=19
ExecStart=/bin/sh -c 'if [ -e /run/aero-chaos-$1 ]; then rm -f /run/aero-chaos-$1; $2; else exec sleep infinity; fi'
UNIT
  systemctl daemon-reload
  touch "/run/aero-chaos-$1"
  systemctl reset-failed "chaos-$1" 2>/dev/null || true
  systemctl restart "chaos-$1"
}

start() {
  case "$1" in
    cpu) unit cpu "i=0; while [ \$i -lt $cpus ]; do while :; do :; done & i=\$((i+1)); done; wait" ;;
    mem) bytes=$(awk -v p="$mem_pct" '/MemTotal/ {printf "%.0f", $2*1024*p/100}' /proc/meminfo)
         unit mem "exec python3 -c \"import time; b=bytes([1])*$bytes; time.sleep(10**9)\"" ;;
    disk) fallocate -l "${disk_gb}G" "$fill" && echo "filled $fill (${disk_gb}G)" ;;
    *) echo "unknown kind: $1" >&2; exit 1 ;;
  esac
}

case "${1:-}" in
  start)
    kind=${2:-all}
    if [ "$kind" = all ]; then
      for k in cpu mem disk; do start "$k"; done
    else
      start "$kind"
    fi
    ;;
  stop)
    for u in chaos-cpu chaos-mem; do
      systemctl stop "$u" 2>/dev/null || true
      systemctl reset-failed "$u" 2>/dev/null || true
      rm -f "/etc/systemd/system/$u.service" "/run/aero-$u"
    done
    systemctl daemon-reload
    rm -f "$fill"
    ;;
  *) echo "usage: sudo sh chaos.sh start [cpu|mem|disk|all] | stop" >&2; exit 1 ;;
esac
