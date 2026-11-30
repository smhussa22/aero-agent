#!/bin/sh
# Brings up the whole stack on a fresh Ubuntu/Debian VPS (4 GB RAM or more; Kafka and TimescaleDB are not small).
#   git clone <this repo> && cd aero-agent/deploy/docker
#   sudo sh vps-setup.sh <public ip or domain> <supabase url> <supabase anon key>
# Safe to re-run: it keeps the .env and certificate it made the first time.
set -eu
[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }
host=${1:?usage: vps-setup.sh <public ip or domain> <supabase url> <supabase anon key>}
sb_url=${2:?missing supabase url}
sb_key=${3:?missing supabase anon key}
cd "$(dirname "$0")"

if ! command -v docker >/dev/null; then
  if grep -q -E '^ID_LIKE=.*(rhel|fedora)|^ID=(ol|rhel|rocky|almalinux)' /etc/os-release; then
    # Oracle Linux and friends: Docker's convenience script does not support them, use the RHEL repo
    dnf install -y -q dnf-plugins-core git openssl
    dnf config-manager --add-repo https://download.docker.com/linux/rhel/docker-ce.repo
    dnf install -y -q docker-ce docker-ce-cli containerd.io docker-compose-plugin
    systemctl enable --now docker
  else
    curl -fsSL https://get.docker.com | sh
  fi
fi
# these hosts use firewalld; open our ports there too
if command -v firewall-cmd >/dev/null && systemctl is-active -q firewalld; then
  for p in 8080 50051 50052; do firewall-cmd -q --permanent --add-port="$p/tcp"; done
  firewall-cmd -q --reload
fi

# a small swap file, so the image builds do not run the box out of memory
if [ ! -f /swapfile ] && [ "$(awk '/MemTotal/ {print int($2/1048576)}' /proc/meminfo)" -lt 6 ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
fi

# Oracle Cloud images ship iptables rules that reject new inbound connections: open our three ports (a no-op elsewhere)
if iptables -S INPUT 2>/dev/null | grep -q REJECT; then
  for p in 8080 50051 50052; do iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport "$p" -j ACCEPT; done
  command -v netfilter-persistent >/dev/null && netfilter-persistent save >/dev/null || true
fi

# certificate for the name agents and browsers will use (self-signed: browsers warn, agents are given it with --cacert)
[ -f certs/server.crt ] || sh gen-certs.sh "$host" localhost

if [ ! -f .env ]; then
  pw=$(head -c 24 /dev/urandom | base64 | tr -d '/+=')
  cat >.env <<EOF
POSTGRES_PASSWORD=$pw
PUBLIC_URL=https://$host:8080
GATEWAY_PUBLIC_ADDR=$host:50051
SUPABASE_URL=$sb_url
SUPABASE_ANON_KEY=$sb_key
SIGNUP_OPEN=1
EOF
  chmod 600 .env
fi

# with no releases here, the installer fetches the agent binaries from the project's public GitHub releases
mkdir -p releases
docker compose up -d --build

echo
echo "up: https://$host:8080   (sign up, then set SIGNUP_OPEN=0 in .env and run: docker compose up -d)"
echo "open these ports in the VPS firewall: 8080, 50051, 50052 (never 5432 or 9092)"
echo "in Supabase, add https://$host:8080 to Authentication > URL Configuration"
echo "servers you monitor trust the certificate with:  --cacert <copy of $(pwd)/certs/server.crt>"
