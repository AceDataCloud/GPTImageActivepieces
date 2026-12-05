const assert = require('node:assert/strict');
const test = require('node:test');

const { generateImage } = require('../dist/src/lib/actions/generate-image.js');
const { gptImageClient } = require('../dist/src/lib/common/client.js');

const auth = { secret_text: 'offline-only' };
const base = { prompt: 'An icon on a plain background', model: 'gpt-image-2', size: '1024x1024', count: 1 };

test('generation submits one async request with no callback and keeps zero compression', async (t) => {
  const post = t.mock.method(gptImageClient, 'post', async () => ({ task_id: 'original-task' }));
  const result = await generateImage.run({
    auth,
    propsValue: { ...base, background: 'transparent', outputFormat: 'webp', outputCompression: 0 },
  });
  assert.deepEqual(result, { task_id: 'original-task', status: 'pending', success: false });
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(post.mock.calls[0].arguments[0], {
    token: 'offline-only',
    path: '/openai/images/generations',
    body: {
      model: base.model, prompt: base.prompt, size: base.size, n: 1,
      background: 'transparent', output_format: 'webp', output_compression: 0, async: true,
    },
  });
});

test('optional settings validate before submission and older saved inputs still work', async (t) => {
  const post = t.mock.method(gptImageClient, 'post', async () => ({ task_id: 'original-task' }));
  for (const props of [
    { outputFormat: 'gif' },
    { background: 'transparent', outputFormat: 'jpeg' },
    { outputCompression: 0 },
    { outputFormat: 'webp', outputCompression: -1 },
    { model: 'nano-banana', outputFormat: 'webp' },
    { outputFormat: 'svg' },
  ]) {
    await assert.rejects(generateImage.run({ auth, propsValue: { ...base, ...props } }));
  }
  assert.equal(post.mock.callCount(), 0);

  await generateImage.run({ auth, propsValue: base });
  assert.deepEqual(post.mock.calls[0].arguments[0].body,
    { model: base.model, prompt: base.prompt, size: base.size, n: 1, async: true });
  await generateImage.run({
    auth, propsValue: { ...base, model: 'gpt-image-2.6-flare:official', outputFormat: 'gif' },
  });
  assert.equal(post.mock.calls[1].arguments[0].body.output_format, 'gif');
});
