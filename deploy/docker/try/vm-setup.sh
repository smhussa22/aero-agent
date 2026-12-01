#!/bin/sh
# Enrolls this Linux machine (a VM or WSL with systemd) as a monitored server, with the AI agent, then stays ready for chaos.sh.
#   sudo env AERO_AI_KEY=<key> sh vm-setup.sh <server host:port> <enroll code> [model]
# The code is single use: make a new one on the Hosts page for every run.
set -eu
[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }
addr=${1:?usage: vm-setup.sh <host:port> <enroll code> [model]}
code=${2:?missing enroll code}
model=${3:-claude-sonnet-5-5}
: "${AERO_AI_KEY:?set AERO_AI_KEY}"

# trust the stack's self-signed certificate; with AERO_CERT_SHA256 set, refuse any other certificate
cert=/root/aero-server.crt
openssl s_client -connect "$addr" </dev/null 2>/dev/null | openssl x509 >"$cert"
fp=$(openssl x509 -in "$cert" -noout -fingerprint -sha256 | cut -d= -f2)
echo "certificate $fp"
[ -z "${AERO_CERT_SHA256:-}" ] || [ "$fp" = "$AERO_CERT_SHA256" ] || { echo "certificate does not match AERO_CERT_SHA256: stopping" >&2; exit 1; }

# install the agents; the allowed restarts are exactly the units chaos.sh creates
curl -fsSL --cacert "$cert" "https://$addr/install.sh" -o /root/aero-install.sh
AERO_AI_PROVIDER=${AERO_AI_PROVIDER:-anthropic} AERO_AI_MODEL=$model sh /root/aero-install.sh --server "https://$addr" --code "$code" --ai \
  --allow-restart chaos-cpu,chaos-mem --cacert "$cert"
systemctl is-active aero-agent aero-remediation

# the load generator for the demo, as a command: sudo aero-chaos start cpu | stop
curl -fsSL --cacert "$cert" "https://$addr/releases/chaos.sh" -o /usr/local/bin/aero-chaos
chmod 755 /usr/local/bin/aero-chaos
echo "ready: sudo aero-chaos start cpu   (and: sudo aero-chaos stop)"
