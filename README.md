# AgentProof

**Turn any coding-agent run into an auditable, integrity-checked one-page proof — prompt, tools, files, tests, cost and rollback — instead of a chat log you can't verify.**

![Desktop proof](docs/screenshots/desktop.png)

![Mobile proof](docs/screenshots/mobile.png)

## Why AgentProof is better

| | Chat log | ralabarta/agentproof | Zardron/agentproof | PawanPatil19/agentproof | AdelElo13/agentproofs | **AgentProof** |
| --- | --- | --- | --- | --- | --- | --- |
| Prompt-first one-page view | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| Tool-call & file-change timeline | ✗ | partial | ✗ | ✗ | ✗ | ✓ |
| Test/check ingestion (pass/fail, duration) | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ |
| Token/cost estimate | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| Rollback plan (files + git commands) | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| Hash-chained integrity check | ✗ | partial | ✗ | receipts only | ✓ | ✓ |
| Local-only, no telemetry | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

## Features

- **One-page proof**: objective/prompt, agent, timestamps, git association
- **Timeline**: tool calls and file changes with diffs and blast radius
- **Test ingestion**: pass/fail and duration from JSONL results
- **Cost estimation**: token/USD estimate from agent session logs or env vars
- **Rollback plan**: changed files, `git revert` / `git checkout` / `git clean` commands, one-click undo
- **Integrity**: sha256 hash-chained manifest; `agentproof check` fails closed on tampering
- **Exports**: Markdown / HTML / JSON, local-only, no telemetry
- **VS Code plugin**: sidebar proof panel + inline hover on changed files

## Install and run

Requires Node.js >= 18.

```bash
npm install
npm run build

# 1. Initialize a proof directory in your repo
npx agentproof init

# 2. Wrap an agent run (or any command)
npx agentproof record --objective "Fix the login bug" --agent codex -- npm test

# 3. Ingest test results (JSONL) and scan for secrets
npx agentproof verify --test-result test-results.jsonl

# 4. Estimate cost from an agent session log (or env vars)
npx agentproof cost --session-log session.log --model gpt-4o

# 5. Build the rollback plan
npx agentproof rollback

# 6. Verify integrity of the hash chain
npx agentproof check

# 7. Render the one-page proof (HTML + Markdown + JSON)
npx agentproof report

# 8. Serve it locally (no network)
npx agentproof serve --port 4173
```

The proof is written to `.agentproof/report.html` (also `.md` and `.json`). `agentproof serve` prints a `http://127.0.0.1:4173/` URL.

### CLI reference

| Command | Description |
| --- | --- |
| `agentproof init` | Create `.agentproof/` with config and empty manifest |
| `agentproof record --objective "..." --agent <name> -- <cmd> [args...]` | Wrap a command; captures stdout/stderr, exit code, timestamps, git status/diff at start and end |
| `agentproof verify --test-result <file>` | Ingest test-result JSONL; detect secret patterns in added lines; compute affected components |
| `agentproof cost [--session-log <file>] [--model <name>]` | Estimate USD cost from session log or env vars |
| `agentproof rollback` | List changed files and generate `git checkout` / `git revert` / `git clean` commands |
| `agentproof check` | Recompute the hash chain; exit 0 if intact, 1 if tampered |
| `agentproof report` | Render the one-page proof as HTML, Markdown and JSON |
| `agentproof serve [--port N]` | Serve the proof on 127.0.0.1 (default port 4173) |

## Tests

```bash
npm test        # vitest
npm run build   # tsc
npm run typecheck
```

## Privacy model

- **Local-only**: all data stays in `.agentproof/` inside your repository. The CLI makes no network requests; `serve` binds to `127.0.0.1` only.
- **No telemetry**: AgentProof never phones home.
- **Secrets**: `verify` scans added lines for common secret patterns (private keys, OpenAI/GitHub tokens, etc.) and reports findings — it does not upload anything.
- **Integrity**: each run entry is hashed (sha256) and chained to the previous entry; `agentproof check` recomputes the chain and fails closed if anything changed.

## How it wraps as a VS Code plugin

The core logic is UI-free (`src/core/`), so the same engine powers the CLI, the web viewer and a VS Code extension:

1. The extension imports the core module (`import { buildProof, writeReport } from 'agentproof'`).
2. A sidebar webview renders the one-page proof (`report.html`) — the same HTML the CLI produces.
3. Inline hover on changed files shows the rollback plan and per-file blast radius.

See `src/core/index.ts` for the exported API (`initProject`, `recordRun`, `verifyRun`, `estimateCosts`, `buildRollback`, `checkIntegrity`, `writeReport`, `startServer`).

A skeleton extension lives in `vscode-extension/` (package.json, `src/extension.ts`, `media/agentproof.svg`). It registers an `agentproof.proof` webview view in the Activity Bar, renders the one-page proof via the core's `buildProof` + `renderHtml`, and exposes `agentproof.showProof` / `agentproof.refreshProof` commands. Build it with `cd vscode-extension && npm install && npm run build`.

## License

MIT
