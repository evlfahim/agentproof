#!/usr/bin/env node
import { CORE_VERSION, initProject } from '../core/index.js';

const args = process.argv.slice(2);
const cmd = args[0];

async function main() {
  if (cmd === '--version' || cmd === '-v') {
    console.log(CORE_VERSION);
  } else if (cmd === '--help' || cmd === '-h' || !cmd) {
    console.log('agentproof — local-first agent proof CLI');
    console.log('Usage: agentproof <command> [options]');
    console.log('Commands: init, record, verify, check, report, serve');
  } else if (cmd === 'init') {
    const res = await initProject();
    if (res.alreadyExisted) {
      console.log(`.agentproof/ already exists — kept existing files`);
    } else {
      console.log(`Initialized .agentproof/ (config.json, manifest.json)`);
    }
    console.log(`  config:   ${res.configPath}`);
    console.log(`  manifest: ${res.manifestPath}`);
  } else {
    console.error(`Unknown command: ${cmd}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`agentproof: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
