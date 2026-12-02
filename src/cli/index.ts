#!/usr/bin/env node
import { CORE_VERSION, initProject, recordRun, verifyRun, estimateCosts, buildRollback, checkIntegrity, writeIntegrity, writeReport, startServer } from '../core/index.js';

const args = process.argv.slice(2);
const cmd = args[0];

async function main() {
  if (cmd === '--version' || cmd === '-v') {
    console.log(CORE_VERSION);
  } else if (cmd === '--help' || cmd === '-h' || !cmd) {
    console.log('agentproof — local-first agent proof CLI');
    console.log('Usage: agentproof <command> [options]');
    console.log('Commands: init, record, verify, cost, rollback, check, report, serve');
  } else if (cmd === 'init') {
    const res = await initProject();
    if (res.alreadyExisted) {
      console.log(`.agentproof/ already exists — kept existing files`);
    } else {
      console.log(`Initialized .agentproof/ (config.json, manifest.json)`);
    }
    console.log(`  config:   ${res.configPath}`);
    console.log(`  manifest: ${res.manifestPath}`);
  } else if (cmd === 'record') {
    const rest = args.slice(1);
    let objective = '', agent = '', command: string[] = [];
    const sep = rest.indexOf('--');
    const head = sep >= 0 ? rest.slice(0, sep) : rest;
    if (sep >= 0) command = rest.slice(sep + 1);
    for (let i = 0; i < head.length; i++) {
      if (head[i] === '--objective') objective = head[++i] ?? '';
      else if (head[i] === '--agent') agent = head[++i] ?? '';
      else if (head[i] === '--') { command = rest.slice(rest.indexOf('--') + 1); break; }
    }
    if (!objective || !agent || !command.length) {
      console.error('Usage: agentproof record --objective "..." --agent <name> -- <cmd> [args...]');
      process.exit(1);
    }
    const entry = await recordRun({ objective, agent, command });
    console.log(`Recorded run ${entry.id}`);
    console.log(`  agent:    ${entry.agent}`);
    console.log(`  command:  ${entry.command.join(' ')}`);
    console.log(`  exit:     ${entry.exitCode}`);
    console.log(`  duration: ${entry.durationMs}ms`);
    console.log(`  git:      ${entry.gitEnd.isRepo ? `${entry.gitEnd.branch ?? 'detached'} @ ${entry.gitEnd.head?.slice(0,7) ?? '?'}` : 'not a repo'}`);
    process.exit(entry.exitCode ?? 0);
  } else if (cmd === 'verify') {
    const rest = args.slice(1);
    let testResultFile = '';
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--test-result') testResultFile = rest[++i] ?? '';
    }
    if (!testResultFile) {
      console.error('Usage: agentproof verify --test-result <file>');
      process.exit(1);
    }
    const v = await verifyRun({ testResultFile });
    console.log(`Verification ${v.id}`);
    console.log(`  tests:    ${v.passed}/${v.total} passed (${v.failed} failed, ${v.skipped} skipped, ${v.unknown} unknown)`);
    console.log(`  status:   ${v.status}`);
    console.log(`  secrets:  ${v.secrets.length} finding(s)`);
    console.log(`  files:    ${v.changedFiles.length} changed`);
    console.log(`  components: ${v.components.join(', ') || '(none)'}`);
    process.exit(v.status === 'pass' ? 0 : 1);
  } else if (cmd === 'cost') {
    const rest = args.slice(1);
    let sessionLog = '', model = '';
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--session-log') sessionLog = rest[++i] ?? '';
      else if (rest[i] === '--model') model = rest[++i] ?? '';
    }
    const est = await estimateCosts({ sessionLog: sessionLog || undefined, model: model || undefined });
    console.log(`Cost estimate ${est.id}`);
    console.log(`  source:   ${est.source}`);
    console.log(`  model:    ${est.model}`);
    console.log(`  tokens:   ${est.inputTokens} in / ${est.outputTokens} out (${est.totalTokens} total)`);
    console.log(`  cost:     $${est.totalCostUsd.toFixed(6)} (in $${est.inputCostUsd.toFixed(6)} + out $${est.outputCostUsd.toFixed(6)})`);
  } else if (cmd === 'rollback') {
    const plan = await buildRollback();
    console.log(`Rollback plan ${plan.id}`);
    console.log(`  repo:     ${plan.isRepo ? 'yes' : 'no'}`);
    console.log(`  branch:   ${plan.branch ?? '(none)'}`);
    console.log(`  files:    ${plan.changedFiles.length} tracked, ${plan.untrackedFiles.length} untracked`);
    console.log(`  summary:  ${plan.summary}`);
    for (const c of plan.commands) console.log(`  $ ${c}`);
  } else if (cmd === 'check') {
    const r = await writeIntegrity();
    console.log(`Integrity ${r.ok ? 'OK' : 'FAILED'}`);
    console.log(`  entries:  ${r.entriesChecked}`);
    console.log(`  head:     ${r.chainHead?.slice(0, 12) ?? '(none)'}`);
    console.log(`  manifest: ${r.manifestHash.slice(0, 12)}`);
    for (const c of r.checks.filter((c) => !c.ok)) console.log(`  FAIL [${c.index}] ${c.id}: ${c.reason}`);
    process.exit(r.ok ? 0 : 1);
  } else if (cmd === 'serve') {
    const rest = args.slice(1);
    if (rest.includes('--help') || rest.includes('-h')) {
      console.log('Usage: agentproof serve [--port <port>]');
      console.log('');
      console.log('Serve the one-page proof locally on localhost.');
      console.log('');
      console.log('Options:');
      console.log('  --port <port>   Port to bind (default 4173; 0 = ephemeral)');
      console.log('  -h, --help      Show this help');
      return;
    }
    let port: number | undefined;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--port') {
        const v = Number(rest[++i]);
        if (!Number.isInteger(v) || v < 0 || v > 65535) { console.error('agentproof: invalid --port value'); process.exit(1); }
        port = v;
      } else if (rest[i].startsWith('--port=')) {
        const v = Number(rest[i].slice('--port='.length));
        if (!Number.isInteger(v) || v < 0 || v > 65535) { console.error('agentproof: invalid --port value'); process.exit(1); }
        port = v;
      }
    }
    let handle;
    try {
      handle = await startServer({ port });
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      if (e && e.code === 'EADDRINUSE') {
        console.error(`agentproof: port ${port ?? 4173} is already in use.`);
        console.error('Try another port, e.g.: agentproof serve --port 0 (ephemeral) or --port 8080');
        process.exit(1);
      }
      throw err;
    }
    console.log(`AgentProof serving on ${handle.url}`);
    console.log(`  html: ${handle.url}`);
    console.log(`  md:   ${handle.url}report.md`);
    console.log(`  json: ${handle.url}report.json`);
    console.log('Press Ctrl+C to stop.');
    process.on('SIGINT', async () => { await handle.close(); process.exit(0); });
    process.on('SIGTERM', async () => { await handle.close(); process.exit(0); });
    await new Promise(() => {});
  } else if (cmd === 'report') {
    const res = await writeReport();
    console.log(`Report written`);
    console.log(`  html: ${res.htmlPath}`);
    console.log(`  md:   ${res.mdPath}`);
    console.log(`  json: ${res.jsonPath}`);
  } else {
    console.error(`Unknown command: ${cmd}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`agentproof: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
