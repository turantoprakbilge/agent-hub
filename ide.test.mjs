import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  createWorkspaceEntry,
  listTree,
  listUnifiedProviders,
  listWorkspaces,
  readWorkspaceFile,
  resolveWorkspacePath,
  runTerminalCommand,
  searchFiles,
  unifiedCapacity,
  writeWorkspaceFile,
} from './ide.mjs';
import { closePtySession, createPtySession, ptyAvailable, writePtySession } from './pty.mjs';

const agentHubRoot = 'C:\\Users\\turan\\AgentHub';

// 1. Workspaces list
const wsList = await listWorkspaces();
assert.ok(wsList.workspaces.some(w => w.name === 'AgentHub' && w.default === true), 'AgentHub workspace listed');

// 2. Security: reject traversal & secret vault dirs
await assert.rejects(() => resolveWorkspacePath(agentHubRoot, '../../Windows/System32'), /dışına|kullanıcı/);
await assert.rejects(() => resolveWorkspacePath(agentHubRoot, 'runtime/vault'), /Güvenlik/);
await assert.rejects(() => readWorkspaceFile(agentHubRoot, 'runtime/vault/vercel.dpapi'), /Güvenlik/);

// 3. Tree & search
const tree = await listTree(agentHubRoot, '');
assert.ok(tree.entries.some(e => e.name === 'server.mjs' && e.kind === 'file'), 'server.mjs in root tree');
assert.ok(tree.entries.some(e => e.name === 'ui' && e.kind === 'dir'), 'ui dir in root tree');

const search = await searchFiles(agentHubRoot, 'studio');
assert.ok(search.files.some(f => f.path.endsWith('ui/studio.js')), 'Quick search finds ui/studio.js');

// 4. Create / read / write roundtrip in temporary path
const relScratch = 'runtime/_ide_test_tmp/sample.txt';
const fullScratchDir = join(agentHubRoot, 'runtime', '_ide_test_tmp');
await rm(fullScratchDir, { recursive: true, force: true });
try {
  const created = await createWorkspaceEntry(agentHubRoot, relScratch, 'file');
  assert.equal(created.ok, true);
  assert.equal(existsSync(join(agentHubRoot, 'runtime', '_ide_test_tmp', 'sample.txt')), true);

  const written = await writeWorkspaceFile(agentHubRoot, relScratch, 'const ok = 42;\n');
  assert.equal(written.ok, true);

  const readBack = await readWorkspaceFile(agentHubRoot, relScratch);
  assert.equal(readBack.content, 'const ok = 42;\n');
  assert.equal(readBack.language, 'txt');
} finally {
  await rm(fullScratchDir, { recursive: true, force: true });
}

// 5. Integrated terminal execution
const cmdRes = await runTerminalCommand(agentHubRoot, 'Write-Output "TERMINAL_VERIFY_OK"');
assert.equal(cmdRes.ok, true);
assert.equal(cmdRes.exitCode, 0);
assert.match(cmdRes.stdout, /TERMINAL_VERIFY_OK/);

// 6. Unified provider & model catalog
const unified = await listUnifiedProviders(true);
const ids = unified.providers.map(p => p.id);
for (const expected of ['codex-cli', 'agy-cli', 'vercel', 'openrouter', 'google', 'openai', 'anthropic', 'xai', 'groq']) {
  assert.ok(ids.includes(expected), `Provider ${expected} missing from unified list`);
}
const codexP = unified.providers.find(p => p.id === 'codex-cli');
const agyP = unified.providers.find(p => p.id === 'agy-cli');
assert.equal(typeof codexP.ready, 'boolean', 'codex-cli ready must be boolean');
assert.ok(codexP.models.length >= 1, 'codex-cli models loaded');
assert.equal(agyP.ready, true, 'agy-cli must be ready');
assert.ok(agyP.models.length >= 4, 'agy-cli models loaded');

const orProv = unified.providers.find(p => p.id === 'openrouter');
assert.ok(orProv.models.some(m => m.isFree === true), 'openrouter exposes free models');

// 7. Interactive ConPTY session + live unified capacity
assert.equal(ptyAvailable(), true, 'ConPTY node-pty must be available');
const ptySession = await createPtySession(agentHubRoot, 90, 20);
assert.ok(ptySession.id && ptySession.backend === 'conpty', 'ConPTY session created');
writePtySession(ptySession.id, 'exit\r');
closePtySession(ptySession.id);

const cap = await unifiedCapacity(true);
assert.ok(Array.isArray(cap.items) && cap.items.length >= 8, 'unified capacity includes CLI + gateways');
assert.ok(cap.items.some(i => i.id === 'openrouter' && i.freeCount > 0), 'openrouter freeCount tracked in capacity');

console.log(JSON.stringify({
  ok: true,
  workspacesCount: wsList.workspaces.length,
  providers: unified.providers.map(p => ({ id: p.id, kind: p.kind, ready: p.ready, modelsCount: p.models.length, freeCount: p.models.filter(m => m.isFree).length })),
  capacityItems: cap.items.map(i => ({ id: i.id, ready: i.ready, detail: i.detail })),
}, null, 2));
