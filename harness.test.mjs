import assert from 'node:assert/strict';
import { getHarnessInfo, harnessTools } from './harness.mjs';
import { callMcpTool, probeMcpServer, shutdownMcpPool, toggleMcpServer } from './mcp-bridge.mjs';

const ws = 'C:\\Users\\turan\\AgentHub';

try {
  // 1. Harness inventory & installed binaries
  const info = await getHarnessInfo();
  assert.ok(info.engines.some(e => e.id === 'agent-hub-harness' && e.ready), 'agent-hub-harness must be ready');
  assert.ok(info.engines.some(e => e.id === 'hermes-ple' && e.ready), 'hermes-ple must be ready');
  assert.ok(info.engines.some(e => e.id === 'pi-ple' && e.ready), 'pi-ple must be ready');
  assert.equal(info.rgAvailable, true, 'ripgrep rg.exe must be available');
  assert.ok(info.skills.length >= 4, 'at least 4 Kaggle skills loaded');
  assert.ok(info.mcpServers.length >= 8, 'at least 8 MCP servers configured');

  // 2. Built-in Kaggle SWE & Code-Graph tools
  const rgOut = await harnessTools.rgSearch(ws, 'listUnifiedProviders');
  assert.match(rgOut, /ide\.mjs/, 'rgSearch finds listUnifiedProviders in ide.mjs');

  const neighbors = JSON.parse(await harnessTools.getCodeNeighbors(ws, 'ide.mjs'));
  assert.ok(neighbors.imports.includes('./gateways.mjs'), 'getCodeNeighbors detects ./gateways.mjs import');
  assert.ok(neighbors.definitions.includes('listUnifiedProviders'), 'getCodeNeighbors detects exported definition');

  const scoped = await harnessTools.readScoped(ws, 'server.mjs', 1, 15);
  assert.match(scoped, /^Dosya: server\.mjs \(1-15.*\n1: import http/, 'readScoped returns numbered slice');

  // 3. Context compaction
  const longMsgs = [
    { role: 'system', content: 'sys' },
    { role: 'tool', content: 'X'.repeat(1200) },
    { role: 'user', content: 'u1' },
    { role: 'assistant', content: 'a1' },
    { role: 'user', content: 'u2' },
    { role: 'assistant', content: 'a2' },
    { role: 'user', content: 'u3' },
    { role: 'assistant', content: 'a3' },
  ];
  const { compacted, savedChars } = harnessTools.compactMessagesForContext(longMsgs, 4);
  assert.ok(savedChars > 400, 'compaction compresses older long tool outputs');
  assert.match(compacted[1].content, /sıkıştırıldı/);

  // 4. Live MCP server probe + tool calls (Sequential Thinking + Memory + Filesystem)
  const seqProbe = await probeMcpServer('sequential-thinking', ws);
  assert.ok(seqProbe.tools.some(t => t.name === 'sequentialthinking'));

  const memProbe = await probeMcpServer('memory', ws);
  assert.ok(memProbe.tools.some(t => t.name === 'read_graph'));
  const memRead = await callMcpTool('memory', 'read_graph', {}, ws);
  assert.equal(memRead.ok, true);

  const fsProbe = await probeMcpServer('filesystem', ws);
  assert.ok(fsProbe.tools.some(t => t.name === 'list_directory'));
  const fsList = await callMcpTool('filesystem', 'list_directory', { path: ws }, ws);
  assert.equal(fsList.ok, true);
  assert.match(fsList.text, /server\.mjs/);

  // 5. Toggle state round-trip (non-destructive)
  const before = (await getHarnessInfo()).mcpServers.find(s => s.id === 'shadcn-ui').enabled;
  await toggleMcpServer('shadcn-ui', !before);
  const flipped = (await getHarnessInfo()).mcpServers.find(s => s.id === 'shadcn-ui').enabled;
  assert.equal(flipped, !before);
  await toggleMcpServer('shadcn-ui', before);

  console.log(JSON.stringify({
    ok: true,
    engines: info.engines.map(e => `${e.id}:${e.ready}`),
    mcpServers: info.mcpServers.map(s => `${s.id}:avail=${s.available}`),
    neighborsCount: neighbors.definitions.length,
    savedChars,
  }, null, 2));
} finally {
  await shutdownMcpPool();
}
