# AgentProof

> A local-first CLI and one-page web proof that turns any coding-agent run into an auditable, integrity-checked evidence page — prompt, tools, files, tests, cost and rollback — instead of a chat log you can't verify.

Task: AgentProof: local-first agent proof that turns runs into a one-page proof with prompt, tools, files, tests, cost and rollback; better than chat logs by showing why, later a VS Code plugin #productivity #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- Chat logs: unverifiable, unstructured, no integrity check
- ralabarta/agentproof: evidence bundle but no cost/rollback/prompt-first one-page view
- Zardron/agentproof: CI-style checks but no agent-run provenance or rollback
- PawanPatil19/agentproof: receipts but no human-readable one-page proof
- AdelElo13/agentproofs: hash-chained logs but no cost/rollback/files summary

## Features
- One-page proof: objective/prompt, agent, timestamp, git association
- Tool-call and file-change timeline with diffs and blast radius
- Test/check ingestion with pass/fail and duration
- Token/cost estimate from agent session logs
- Rollback plan: files touched, git revert command, one-click undo
- Integrity: hash-chained manifest, fail-closed evidence status
- Markdown/HTML/JSON export, local-only, no telemetry
- VS Code plugin: sidebar proof panel + inline hover on changed files

## Stack
TypeScript/Node CLI (zero-dependency core) + local static HTML/web viewer; core logic separate from UI so it wraps as a VS Code extension

## Becoming a plugin
VS Code extension (TypeScript) that shells out to the same core module and renders the one-page proof in a webview sidebar; core stays UI-free so the CLI, web viewer and plugin share one engine

## Steps
- [x] 1. Scaffold npm package (TypeScript, vitest, tsc) with src/core (proof engine) and src/cli (bin) separated; add test script and run it
- [x] 2. Implement `agentproof init`: create .agentproof/ directory with config and empty manifest
- [x] 3. Implement `agentproof record --objective "..." --agent codex -- <cmd>`: wrap a command, capture stdout/stderr, exit code, timestamps, and git status/diff at start and end
- [x] 4. Implement `agentproof verify --test-result <file>`: ingest test results JSONL, detect secret patterns in added lines, compute affected components from changed files
- [x] 5. Add cost/token estimation: parse agent session logs (or env vars) and estimate USD cost per model; store in manifest
- [x] 6. Add rollback plan: list changed files, generate `git revert`/`git checkout` commands, write rollback section into proof
- [x] 7. Build hash-chained manifest (sha256 of each entry) and integrity check command `agentproof check`
- [x] 8. Render one-page proof as static HTML + Markdown + JSON (`agentproof report`), with prompt, tools, files, tests, cost, rollback sections
- [x] 9. Add local web viewer: `agentproof serve` serves the proof on localhost, no network
- [x] 10. Write README with quickstart, privacy model, and how to wrap as a VS Code plugin
- [x] 11. Create VS Code extension skeleton (package.json, src/extension.ts) that imports the core proof module and renders the one-page proof in a webview sidebar
- [x] 12. Add end-to-end test: record a fake agent run, verify, report, and assert the one-page proof contains all sections
- [x] 13. Fix serve port handling so --port 0 binds ephemeral (use `port ?? default`, not `port || default`) and add a friendly EADDRINUSE hint plus serve-specific --help
- [x] 14. Make verify/report count untracked files (git status --porcelain) so the Files section matches rollback
- [x] 15. Generate rollback commands for untracked files (e.g. git clean/rm) when no tracked changes exist
- [ ] 16. Add a test asserting verify/report/rollback agree on changed-file counts including untracked files
