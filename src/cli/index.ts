#!/usr/bin/env node
import { CORE_VERSION } from '../core/index.js';

const args = process.argv.slice(2);
const cmd = args[0];

if (cmd === '--version' || cmd === '-v') {
  console.log(CORE_VERSION);
} else if (cmd === '--help' || cmd === '-h' || !cmd) {
  console.log('agentproof — local-first agent proof CLI');
  console.log('Usage: agentproof <command> [options]');
  console.log('Commands: init, record, verify, check, report, serve');
} else {
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}
