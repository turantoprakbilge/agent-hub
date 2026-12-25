# Agent Hub Studio

[![License: MIT](https://img.shields.io/badge/License-MIT-34d399.svg?style=flat-square)](LICENSE)
[![Release](https://img.shields.io/badge/Release-v0.1.0-0ea5e9.svg?style=flat-square)](https://github.com/turantoprakbilge/agent-hub/releases/tag/v0.1.0)
[![Live Showcase](https://img.shields.io/badge/Showcase-GitHub%20Pages-111827.svg?style=flat-square)](https://turantoprakbilge.github.io/agent-hub/)
[![Node.js](https://img.shields.io/badge/Node.js-24+-339933.svg?style=flat-square)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/Platform-Windows%2011%20Local--First-0078D6.svg?style=flat-square)](#quick-start)

**A local-first, self-evolving AI IDE, multi-provider router, and Kaggle-grade agent harness workstation.**

> **Zero cloud lock-in. Zero plaintext `.env` sprawl. Deterministic test & rollback gates.**  
> Explore the interactive [**Live Showcase & All-Model Composite Benchmark (889 Models) →**](https://turantoprakbilge.github.io/agent-hub/#benchmarks)

Built for engineers who already pay for multiple AI subscriptions and gateways (ChatGPT/Codex, Google Gemini/Antigravity, OpenRouter, Vercel AI Gateway, Claude, Grok, Groq) and want **one fast desktop workspace** where models switch instantaneously, agents share live MCP tools, and the environment itself can inspect, test, checkpoint, and upgrade its own codebase.

<p align="center">
  <img src="docs/assets/agent-hub-ide-dark.png" alt="Agent Hub Studio — Obsidian Dark AI IDE with Unified Switcher, Integrated Terminal, and Self-Control" width="100%">
</p>

<details>
<summary>View Swiss Light Mode Screenshot</summary>
<p align="center">
  <img src="docs/assets/agent-hub-ide-light.png" alt="Agent Hub Studio — Swiss Paper Light Mode" width="100%">
</p>
</details>

---

## Why Agent Hub Exists (Problems It Solves)

| Pain Point Today | What Agent Hub Does Instead |
| --- | --- |
| **1. Model & Subscription Fragmentation**<br>Codex CLI in one window, Gemini/Antigravity in another, Hermes/OpenClaw/Nanobot in separate dashboards, OpenRouter/Vercel in browser tabs. | **Unified Switcher (`Ctrl+K`) & Pinned Chips**<br>Switch mid-task between **Codex OAuth**, **Antigravity Gemini OAuth**, **OpenRouter (438+ models)**, **Vercel AI Gateway (328+ models)**, and direct APIs from one workspace sidebar. |
| **2. The "Model-Only" Fallacy (`Agent = Model + Harness`)**<br>Kaggle PLE and SWE benchmarks show swapping the execution harness swings solve rates by double digits. Chat wrappers lack code-graph navigation and verification gates. | **Built-In Kaggle SWE & PLE Harness Stack**<br>Ships with **Hermes Agent**, **Pi Coding Agent**, and a native **Tool-Loop Harness** featuring `get_code_neighbors`, `rg_search`, line-scoped reads, context compaction, and `submit_patch` verification gates. |
| **3. Scattered MCP Servers & Plaintext `.env` Secrets**<br>Copy-pasting API keys into `.env` files across repos and losing track of which MCP tools exist or work. | **Centralized `Tools & MCP` Console + DPAPI Vault**<br>Connects **Sequential Thinking**, **Persistent Memory Graph**, **Filesystem**, **Context7**, **Fetch**, **Playwright**, and **Kaggle Official MCP** (`mcp-remote`) with live schema inspection. Keys stay encrypted in **Windows DPAPI**. |
| **4. Static Tools That Can't Maintain Themselves**<br>Traditional IDEs are passive shells. If you want a new provider, shortcut, or UI workflow, you leave the app to patch and restart manually. | **Self-Managing & Self-Evolving Control Plane**<br>Built-in `/status`, `/test`, `/diff`, `/checkpoint`, `/rollback`, `/reload` chat & terminal (`hub ...`) commands plus autonomous `self_*` harness tools gated by automated tests and Git rollback checkpoints. |
| **5. Single-Leaderboard Mirage**<br>Evaluating models from a single site hides coding/agent tradeoffs. | **Multi-Site Normalized Composite Benchmarks**<br>Live crawler across **Artificial Analysis**, **Terminal-Bench 2.0**, **SWE-bench Verified**, and **Aider Polyglot** computing normalized composite averages alongside AI news feeds. |

---

## Architecture

```mermaid
flowchart LR
    UI["Desktop PWA / Edge --app<br/>Workspace IDE · Tools & MCP · Benchmarks · Vault"]
    Server["Local Node 24 Control Server (127.0.0.1:9178)<br/>CSRF Token + Strict CSP + Origin Lock"]
    IDE["ide.mjs<br/>Explorer · Editor · Terminal · CLI Chat"]
    Harness["harness.mjs<br/>SWE Tool Loop · Hermes PLE · Pi PLE"]
    MCP["mcp-bridge.mjs<br/>Stdio JSON-RPC Client Pool"]
    Self["self-control.mjs<br/>Git Checkpoints · Self-Test Gate · Hot Reload"]
    Vault["vault.ps1 / gateways.mjs<br/>Windows DPAPI Key Vault"]

    UI --> Server
    Server --> IDE
    Server --> Harness
    Server --> Self
    Server --> Vault
    Harness --> MCP
    Harness --> Self
```

---

## Key Capabilities

- **VS Code-Style Workspace IDE:** Project folder switcher, collapsible explorer, quick-open (`Ctrl+P`), multi-tab editor with line numbers and `Ctrl+S`, integrated PowerShell terminal (`Ctrl+\``), and one-click **`Apply to Editor`** on AI code blocks.
- **Self-Evolving Control Plane:** Ask the AI agent in `Self-Manage` mode to extend Agent Hub itself, or run deterministic control commands directly:
  - Terminal: `hub status`, `hub test`, `hub diff`, `hub checkpoint "msg"`, `hub rollback`, `hub mcp`, `hub reload`
  - AI Chat: `/status`, `/test`, `/diff`, `/checkpoint <msg>`, `/rollback`, `/mcp`, `/reload`
- **Live MCP Tool Discovery & Inspector:** Probe enabled servers in 1 click, inspect exact JSON parameter schemas, run live MCP calls from the UI, or register custom stdio MCP servers cleanly.
- **Bilingual & Theme-Ready:** Instant **TR / EN** language switching and **Dark / Light** theme toggle with crisp monochrome SVG UI icons and offline brand marks.
- **Installable Desktop PWA:** Launches cleanly via [Start-Agent-Hub.ps1](Start-Agent-Hub.ps1) with a dedicated desktop icon and standalone app window.

---

## Quick Start (Windows)

```powershell
# 1. Start the local server and launch standalone desktop window
powershell -NoProfile -ExecutionPolicy Bypass -File .\Start-Agent-Hub.ps1

# 2. Or start the Node 24 server directly
.\runtime\node-v24.22.1-win-x64\node.exe .\server.mjs
```

### Keyboard Shortcuts (Inside Workspace IDE)

| Shortcut | Action |
| --- | --- |
| `Ctrl + K` | Open unified provider & model switcher |
| `Ctrl + P` | Quick-open file search across workspace |
| `Ctrl + B` | Toggle File Explorer sidebar |
| `Ctrl + L` | Focus / toggle AI Assistant panel |
| ``Ctrl + ` `` | Toggle integrated PowerShell terminal |
| `Ctrl + S` | Save active file |
| `Ctrl + Enter` | Send AI prompt |

---

## Running Tests

```powershell
node .\chat-stream.test.mjs
node .\ide.test.mjs
node .\harness.test.mjs
node .\self-control.test.mjs
node --test --test-isolation=none .\website\worker.test.mjs
```

---

## Security Model

- Bound strictly to `127.0.0.1:9178` with per-boot 256-bit `X-Agent-Hub` session token, strict `Origin` validation, `Sec-Fetch-Site: cross-site` blocking, and `Content-Security-Policy: default-src 'self'`.
- Workspace file APIs forbid path traversal (`..`), NUL-byte binaries, and credential directories (`.ssh`, `.codex`, `.openclaw`, `runtime/vault`).
- API keys are encrypted per-Windows-user via **DPAPI** (`ProtectedData`) and never returned in full or logged.

---

## License

MIT — see [LICENSE](LICENSE).
