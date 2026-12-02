# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-03

### Added
- `agentproof init` — create `.agentproof/` with config and empty manifest
- `agentproof record --objective "..." --agent <name> -- <cmd>` — wrap a command; capture stdout/stderr, exit code, timestamps, git status/diff at start and end
- `agentproof verify --test-result <file>` — ingest test-result JSONL; detect secret patterns in added lines; compute affected components from changed files (tracked + untracked)
- `agentproof cost [--session-log <file>] [--model <name>]` — estimate USD cost from agent session logs or env vars
- `agentproof rollback` — list changed files (tracked + untracked) and generate `git checkout` / `git revert` / `git clean` commands
- `agentproof check` — recompute the sha256 hash chain; exit 0 if intact, 1 if tampered
- `agentproof report` — render the one-page proof as HTML, Markdown and JSON (prompt, tools, files, tests, cost, rollback)
- `agentproof serve [--port N]` — serve the proof on 127.0.0.1 (default port 4173; `--port 0` binds ephemeral)
- VS Code extension skeleton (`vscode-extension/`) rendering the one-page proof in a webview sidebar
- End-to-end and consistency tests covering record → verify → report → rollback agreement

[0.1.0]: https://github.com/agentproof/agentproof/releases/tag/v0.1.0
