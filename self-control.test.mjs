import assert from 'node:assert/strict';
import { executeControlCommand, selfDiff, selfReload, selfStatus } from './self-control.mjs';

// 1. Live self status
const status = await selfStatus();
assert.equal(status.name, 'agent-hub');
assert.ok(typeof status.pid === 'number' && status.pid > 0);
assert.equal(typeof status.dirtyCount, 'number');

// 2. Git diff inspection
const diff = await selfDiff();
assert.equal(diff.ok, true);

// 3. Reload dry-run syntax gate
const dry = await selfReload('unit-test dry check', true);
assert.equal(dry.ok, true);
assert.equal(dry.dryRun, true);

// 4. Control-plane slash / CLI command router
const help = await executeControlCommand('/help');
assert.equal(help.ok, true);
assert.ok(help.data.commands.length >= 6);

const stCmd = await executeControlCommand('hub status');
assert.equal(stCmd.ok, true);
assert.equal(stCmd.command, 'status');

console.log(JSON.stringify({
  ok: true,
  pid: status.pid,
  branch: status.branch,
  dirtyCount: status.dirtyCount,
  commands: help.data.commands.length,
}, null, 2));
