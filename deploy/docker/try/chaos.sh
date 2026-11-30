#!/bin/sh
# Demo load generator for a Linux VM with an Aero agent installed. Starts runaway services so alerts fire and the AI
# agent has something to investigate. Each is a systemd unit named chaos-<kind>, so it can be listed in --allow-restart.
#   sudo sh chaos.sh start [cpu|mem|disk|all]     sudo sh chaos.sh stop
set -eu
[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }
command -v stress-ng >/dev/null || { apt-get update -qq && apt-get install -y -qq stress-ng; }

fill=/var/tmp/aero-chaos.fill
cpus=$(nproc)
mem_pct=${CHAOS_MEM_PCT:-85}   # share of RAM to hold
disk_gb=${CHAOS_DISK_GB:-5}    # shortcut: fixed size, set it above your free space share to trip the disk alert

start() {
  case "$1" in
    cpu) systemd-run -q --unit=chaos-cpu stress-ng --cpu "$cpus" --cpu-load 100 --timeout 0 ;;
    mem) systemd-run -q --unit=chaos-mem stress-ng --vm 1 --vm-bytes "${mem_pct}%" --vm-keep --timeout 0 ;;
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
    done
    rm -f "$fill"
    ;;
  *) echo "usage: sudo sh chaos.sh start [cpu|mem|disk|all] | stop" >&2; exit 1 ;;
esac
