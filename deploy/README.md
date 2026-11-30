# Deploying Aero Agent

Two ways to run the platform. Both end up as the same Docker Compose stack.

| | Where | When |
|---|---|---|
| **Docker Compose** (`docker/`) | any Linux box with Docker | homelab, a VPS you already have |
| **Terraform on AWS** (`terraform/`) | one EC2 instance running that same stack | you want a server provisioned for you |

The monitoring agent (`agent/`) and the remediation agent (`remediation-agent/`) run **on the servers you
monitor**, not in this stack. They connect out to it.

## Docker Compose

```sh
cd deploy/docker
./gen-certs.sh localhost 203.0.113.7 aero.example.com   # names and IPs agents and browsers will use
cp .env.example .env                                    # then set POSTGRES_PASSWORD
docker compose up -d --build
```

Sign-in goes through an OpenID Connect provider, so Aero stores no passwords. Create an application at your
provider (for example WorkOS AuthKit) with the redirect URL `<PUBLIC_URL>/auth/callback`, and put its issuer, client
id and client secret in `.env`. Then let yourself in and register a server:

```sh
# open the site and sign up (SIGNUP_OPEN=1 in .env); then set SIGNUP_OPEN=0 and restart to close sign-up
docker compose run --rm -T tools hostctl add web-1     # prints that server's token once
```

Open `https://<your-host>:8080`. On each monitored server:

```sh
AERO_TOKEN=<token> AERO_CA_CERT=server.crt aero-agent <your-host>:50051            # metrics
AERO_TOKEN=<token> AERO_CA_CERT=server.crt AERO_ORCH_ADDR=<your-host>:50052 \
  AERO_AI_PROVIDER=anthropic AERO_AI_MODEL=... AERO_AI_KEY=... aero-remediation    # AI investigations
```

`server.crt` is `deploy/docker/certs/server.crt`, copied to the server. For production, replace
`certs/server.crt` and `certs/server.key` with a real certificate (for example Let's Encrypt) and drop `AERO_CA_CERT`.

What is exposed: the web app and API on 8080, and the agent ports 50051 (metrics) and 50052 (investigations).
The database and Kafka are on the private compose network only. Every service runs as an unprivileged user with
a read-only filesystem and no extra capabilities.

**Known limit:** traffic between containers on the private network (to Postgres and Kafka) is not encrypted.
It never leaves the host, but add TLS if you split the stack across machines.

Back up the `pgdata` volume. Upgrade with `git pull && docker compose up -d --build`; migrations run first.

## Cheapest: one small VPS

Any Ubuntu or Debian VPS with **4 GB RAM** (Kafka and TimescaleDB are the heavy parts; roughly $5 to $8 a month at the
budget providers, check current prices) runs the whole stack. Open ports 8080, 50051 and 50052 in its firewall.

```sh
git clone <this repo> && cd aero-agent/deploy/docker
sudo sh vps-setup.sh <public ip or domain> <supabase url> <supabase anon key>
```

It installs Docker, adds a small swap file, makes a certificate and a random database password, writes `.env` and
starts the stack. Sign-in is Supabase (a free project works): add `https://<your host>:8080` under Authentication >
URL Configuration. Sign up, then set `SIGNUP_OPEN=0` in `.env` and run `docker compose up -d`. With no `releases/` files on
the server, the one-line installer fetches the agent binaries from the project's public GitHub releases.

The certificate is self-signed, so browsers warn. Put a real certificate at `certs/server.crt` and `certs/server.key`
(for example Let's Encrypt for a domain) to remove the warning and drop `--cacert` on monitored servers.

## Terraform on AWS

See `terraform/README.md`. It defaults to a `t3.large`, which costs far more than a small VPS; lower `instance_type`
if you use it.
