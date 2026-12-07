import assert from 'node:assert/strict';
import test from 'node:test';
import { forwardChatStream } from './gateways.mjs';

async function relay(...parts) {
  const events = [];
  const body = new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(typeof part === 'string' ? Buffer.from(part) : part);
      controller.close();
    },
  });
  const res = {
    writeHead(status) { assert.equal(status, 200); },
    write(line) { events.push(JSON.parse(line)); },
    end() {},
  };
  await forwardChatStream({ body }, res, new AbortController().signal);
  return events;
}

test('preserves UTF-8 across chunks and accepts a final marker without a newline', async () => {
  const input = Buffer.from('data: {"choices":[{"delta":{"content":"Merhaba 🌙"}}]}\n\ndata: [DONE]');
  const middle = input.indexOf(Buffer.from('🌙')) + 1;
  const events = await relay(input.subarray(0, middle), input.subarray(middle));
  assert.deepEqual(events, [{ delta: 'Merhaba 🌙' }, { done: true }]);
});

test('accepts a provider finish reason and preserves the trailing usage', async () => {
  const events = await relay('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
    'data: {"usage":{"prompt_tokens":12,"completion_tokens":2,"cost":0.002}}\n');
  assert.deepEqual(events, [{ delta: 'ok' }, { usage: { input: 12, output: 2, cost: 0.002 } }, { done: true }]);
});

test('does not save a truncated reply as completed', async () => {
  const events = await relay('data: {"choices":[{"delta":{"content":"partial"}}]}\n');
  assert.deepEqual(events[0], { delta: 'partial' });
  assert.match(events[1].error, /bağlantı kesildi/);
  assert.equal(events.some(event => event.done), false);
});

test('does not relay provider error bodies or malformed JSON to the client', async () => {
  for (const payload of ['{"error":{"message":"private upstream details"}}', 'private upstream details']) {
    const events = await relay(`data: ${payload}\n\n`);
    assert.ok(events[0].error);
    assert.doesNotMatch(events[0].error, /private upstream details/);
    assert.equal(events.some(event => event.done), false);
  }
});
