# Aero Agent

Monitors your Linux servers and, when an alert fires, has an AI investigate the cause, explain it in plain
English, and propose a fix. You decide how much it may do on each machine: look, ask first, or act alone
within strict limits. The AI never gets a shell, and every step is recorded.

Built for solo operators, indie developers, homelabs and small teams with no dedicated SRE. The AI runs on
**your own** provider key (Anthropic, OpenAI or a local model), so the platform never stores a key and never pays
for inference.

> **Status: pre-release.** All the pieces exist and work together end to end on one machine, with unit tests
> and a security review of its own design. It has not been run on a real fleet, load-tested, or reviewed by
> outsiders. Read `docs/threat-model.md` before pointing it at servers you care about.

## How it works

```mermaid
flowchart LR
  subgraph server["each monitored server"]
    A["aero-agent (C++)<br/>CPU, memory, disk, network, processes"]
    R["aero-remediation (Go)<br/>investigates, runs approved fixes"]
  end
  subgraph stack["your Aero stack (Docker Compose)"]
    I[ingest] --> K[(Kafka)]
    K --> W[metrics writer] --> DB[(TimescaleDB + Postgres)]
    K --> AL[alert engine] --> K
    K --> O[orchestrator]
    O <--> DB
    API[API + web app] <--> DB
  end
  A -- "TLS + token" --> I
  R <-- "TLS + token" --> O
  R -- "your key" --> AI[(your AI provider)]
  U[you, in a browser] --> API
  U -. "chat, your key" .-> AI
```

1. The agent streams metrics. Rules you write turn them into alerts.
2. An alert opens an incident. The remediation agent on that server gathers context (top processes, logs, disk,
   failed services), asks your AI, and reports a plain-English cause with proposed fixes.
3. Each proposal is checked against an allowlist. Depending on the mode, it runs, or waits for your approval in the dashboard.
4. After a fix it re-checks the metric. If the problem persists, it escalates to you.

**Permission modes, per machine:** *Observe* (explain only), *Recommend* (you approve every fix), *Autonomous*
(safe fixes run alone; dangerous ones still ask). Each machine also sets a local ceiling the dashboard cannot exceed.

## Try it

You need Docker. This starts the whole stack on one machine:

```sh
cd deploy/docker
./gen-certs.sh localhost
cp .env.example .env            # set POSTGRES_PASSWORD, SUPABASE_URL, SUPABASE_ANON_KEY and SIGNUP_OPEN=1
docker compose up -d --build
```

Open <https://localhost:8080> (your browser will warn about the self-signed certificate) and sign up. Sign-in is
Supabase (a free project works): add the site's address under Authentication > URL Configuration. Set
`SIGNUP_OPEN=0` in `.env` afterwards to close sign-up.

**Add a server.** On the Hosts page, open "Add a server". Optionally tick the AI agent, pick a provider, model and
API key, and list the services the AI may restart (for example `nginx,postgresql`). It makes a single-use command
that is good for 15 minutes. Paste it into a Linux server with systemd, as a sudo user; it installs the agents and
the server appears on the dashboard within a minute. New servers start in observe mode.

**Reach it from other machines.** Servers you monitor must be able to reach the stack. Set `PUBLIC_URL` and
`GATEWAY_PUBLIC_ADDR` in `.env`. For a home PC, a Cloudflare tunnel to port 8080 gives the site a public address;
the agents' own ports (50051, 50052) use the stack's self-signed certificate, which the installer fetches and
trusts for you.

**See it work.** Set the server to **Recommend** on the Hosts page, then start a runaway process on it:

```sh
curl -fsSL <your site>/releases/chaos.sh -o chaos.sh
sudo sh chaos.sh start cpu     # also: mem, disk, all;  stop  to clean up
```

The CPU alert fires, an incident opens with the AI's diagnosis (rendered as markdown), and a restart of the
runaway service waits for your **Approve**. The load runs once, so the restart really fixes it. Alerts resolve only
after the metric has stayed under its threshold for 30 seconds.

**Deploy it cheaply.** One small VPS (4 GB RAM) runs the whole stack with a single script:
`sudo sh deploy/docker/vps-setup.sh <ip or domain> <supabase url> <anon key>`. Details, and the AWS Terraform
option, are in `deploy/README.md`. A static landing page lives in `site/` and deploys to GitHub Pages from `main`.

The dashboard is customizable: drag, resize and add widgets, keep several views, export a layout as JSON, and
chat with your own AI about your servers (paste a key; it stays in your browser).

## Layout of the repository

| Path | What |
|---|---|
| `agent/` | C++23 monitoring agent |
| `remediation-agent/` | Go agent: AI investigation, allowlisted actions, approvals, audit chain |
| `backend/` | Go services: ingest gateway, metrics writer, alert engine, orchestrator, API; migrations |
| `web/` | React + TypeScript dashboard |
| `proto/` | gRPC and Protobuf definitions shared by all of the above |
| `deploy/` | Docker Compose stack, Terraform for AWS |
| `docs/` | install guide, threat model |

## Developing

Generated protobuf code is not committed; generate it first. Needs Go (the version in `go.mod`), Node 22,
`protoc`, and for the agent GCC 14 with CMake and gRPC.

```sh
make -C backend proto                       # needs protoc, protoc-gen-go, protoc-gen-go-grpc
(cd backend && go test ./...)
(cd remediation-agent && go test ./...)     # imports the backend's generated code
(cd web && npm ci && npm test && npm run build)
cmake -S agent -B build -DCMAKE_CXX_COMPILER=g++-14 && cmake --build build && ctest --test-dir build
```

CI (`.github/workflows/ci.yml`) runs all of this plus vulnerability, container, Terraform and secret scans on
every change and weekly. The agent builds and runs on Linux only.

## Security

`docs/threat-model.md` describes what is protected and what is not. Report vulnerabilities privately: `SECURITY.md`.

## License

Not chosen yet.
