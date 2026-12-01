# Aero Agent

Monitors your Linux servers. When an alert fires, an AI works out the cause, explains it in plain English and
proposes a fix. You choose how much it may do on each machine: look, ask first, or act alone within strict limits.
The AI never gets a shell, and every step is recorded.

It runs on your own AI key (Anthropic, OpenAI or a local model), so the platform never stores a key or pays for inference.

> **Pre-release.** It works end to end and has unit tests, but it hasn't run on a real fleet or been reviewed by
> outsiders. Read `docs/threat-model.md` before pointing it at servers you care about.

![Aero Agent demo](docs/demo.gif)

**Live demo:** the link in this repo's About box (top right). It runs on my own machine through a Cloudflare tunnel, so it can be offline and the address can change.

## How it works

```mermaid
flowchart LR
  subgraph server["each monitored server"]
    A["aero-agent (C++)<br/>CPU, memory, disk, network, processes"]
    R["aero-remediation (Go)<br/>investigates, runs approved fixes"]
  end
  subgraph stack["Aero server"]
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
  API -. "sign-in" .-> SB[(Supabase)]
  U -. "chat, your key" .-> AI
```

1. The agent streams metrics. Rules you set turn them into alerts.
2. An alert opens an incident. The AI on that server looks at top processes, logs, disk and failed services, then reports a cause and proposed fixes.
3. Each fix is checked against an allowlist. Depending on the mode, it runs or waits for your approval.
4. After a fix it re-checks the metric, and escalates to you if the problem is still there.

**Modes, per server:** *Observe* explains only. *Recommend* asks you to approve every fix. *Autonomous* runs safe fixes alone and still asks for dangerous ones. Each server also has a local limit the dashboard can't exceed.

## Try it

1. Open the live demo and sign up.
2. On **Hosts**, click **Add a server**, tick the AI agent, enter your provider, model and API key, and list the services it may restart (for example `nginx`). Copy the command.
3. Paste it into a Linux server with systemd. The server shows up within a minute.
4. Set the server to **Recommend**.
5. Make some trouble, then watch the incident appear and approve the fix:

```sh
curl -fsSL <live demo address>/releases/chaos.sh -o chaos.sh
sudo sh chaos.sh start cpu      # or mem, disk; run "stop" to clean up
```

Your AI key goes only to the server you install on. It is never sent to the Aero site.

## Repository

| Path | What |
|---|---|
| `agent/` | C++23 monitoring agent |
| `remediation-agent/` | Go agent: AI investigation, allowlisted actions, approvals |
| `backend/` | Go services: ingest, metrics writer, alert engine, orchestrator, API |
| `web/` | React + TypeScript dashboard |
| `proto/` | gRPC definitions shared by all of the above |
| `deploy/` | Docker Compose stack and Terraform |
| `site/` | static landing page |
| `docs/` | install guide, threat model |

## Security

`docs/threat-model.md` covers what is and isn't protected. Report vulnerabilities privately: `SECURITY.md`.

## License

Not chosen yet.
