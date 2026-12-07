import assert from 'node:assert/strict';
import test from 'node:test';
import { openMembershipDatabase } from './sqlite.mjs';
import worker from './worker.mjs';

const origin = 'https://agenthub.example';
function send(path, env, { id, form, from = origin } = {}) {
  const headers = new Headers();
  if (id) headers.set('oai-authenticated-user-id', id);
  if (form) headers.set('origin', from);
  return worker.fetch(new Request(origin + path, { method: form ? 'POST' : 'GET', headers, body: form ? new URLSearchParams(form) : undefined }), env);
}

test('homepage shows all membership plans and connects to the account flow', async () => {
  const response = await send('/', {});
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Ücretsiz[\s\S]*Pro[\s\S]*Ekip/);
  const redirect = await send('/account?plan=team', {});
  assert.equal(redirect.status, 302);
  assert.equal(new URL(redirect.headers.get('location')).searchParams.get('return_to'), '/account?plan=team');
});

test('membership persists and belongs only to its authenticated user', async t => {
  const DB = openMembershipDatabase();
  t.after(() => DB.close());
  assert.equal((await send('/account', { DB }, { id: 'alice', form: { action: 'join' } })).status, 303);
  assert.equal((await send('/account', { DB }, { id: 'alice', form: { plan: 'team' } })).status, 303);
  const member = await send('/account', { DB }, { id: 'alice' });
  assert.match(await member.text(), /Etkin planın <strong>Ücretsiz<\/strong>[\s\S]*Ekip beta ilgin kaydedildi/);
  const other = await send('/account', { DB }, { id: 'bob' });
  assert.doesNotMatch(await other.text(), /Ekip beta ilgin kaydedildi/);
});

test('membership rejects cross-origin writes and invalid plan values', async t => {
  const DB = openMembershipDatabase();
  t.after(() => DB.close());
  const headers = { id: 'alice', form: { plan: 'team' } };
  assert.equal((await send('/account', { DB }, { ...headers, from: 'https://elsewhere.example' })).status, 403);
  assert.equal((await send('/account', { DB }, { id: 'alice', form: { plan: 'other' } })).status, 400);
});
