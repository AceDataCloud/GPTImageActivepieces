const assert = require('node:assert/strict');
const test = require('node:test');

const { gptImageClient } = require('../dist/src/lib/common/client.js');

test('pending image task never exposes preview media', () => {
  const result = gptImageClient.normalizeTask({
    taskId: 'same-task',
    body: { id: 'same-task', finished_at: null, response: { data: [{ url: 'https://example.com/preview.png' }] } },
  });
  assert.equal(result.status, 'pending');
  assert.deepEqual(result.media_urls, []);
  assert.deepEqual(result.result, {});
  assert.doesNotMatch(JSON.stringify(result), /preview/);
});

test('completed image task exposes final URL and removes internal routing', () => {
  const result = gptImageClient.normalizeTask({
    taskId: 'same-task',
    body: { id: 'same-task', finished_at: 1763142637, response: { success: true, data: [{ url: 'https://example.com/final.png', supplier: 'internal' }] } },
  });
  assert.equal(result.status, 'succeeded');
  assert.equal(result.success, true);
  assert.deepEqual(result.media_urls, ['https://example.com/final.png']);
  assert.equal(JSON.stringify(result).includes('internal'), false);
});

test('missing or failed tasks cannot appear successful', () => {
  assert.throws(() => gptImageClient.normalizeTask({ body: {}, taskId: 'missing' }), /not found/);
  const result = gptImageClient.normalizeTask({
    taskId: 'failed',
    body: { id: 'failed', finished_at: 1763142637, response: { success: false, error: { message: 'private detail' }, data: [{ url: 'https://example.com/not-final.png' }] } },
  });
  assert.equal(result.status, 'failed');
  assert.deepEqual(result.media_urls, []);
  assert.equal(JSON.stringify(result).includes('private detail'), false);
  assert.doesNotMatch(JSON.stringify(result), /not-final/);
});

test('a task without a finish time cannot publish a completed-looking preview', () => {
  const result = gptImageClient.normalizeTask({ taskId: 'same-task', body: {
    id: 'same-task', response: { status: 'succeeded', data: [{ url: 'https://example.com/preview.png' }] },
  } });
  assert.equal(result.status, 'pending');
  assert.equal(result.success, false);
  assert.deepEqual(result.media_urls, []);
  assert.deepEqual(result.result, {});
});

test('a finished task without an image cannot report success', () => {
  const result = gptImageClient.normalizeTask({ taskId: 'same-task', body: {
    id: 'same-task', finished_at: 1, response: { success: true, data: [] },
  } });
  assert.equal(result.status, 'failed');
  assert.equal(result.success, false);
  assert.deepEqual(result.media_urls, []);
});

test('task and terminal response must match the requested original ID or trace', () => {
  assert.throws(() => gptImageClient.normalizeTask({taskId:'requested',body:{id:'different',finished_at:null}}),/original task/);
  assert.throws(() => gptImageClient.normalizeTask({taskId:'requested',body:{finished_at:null,response:{}}}),/original task/);
  assert.throws(() => gptImageClient.normalizeTask({taskId:'requested',body:{id:'requested',finished_at:1,
    response:{task_id:'different',success:true,data:[{url:'https://example.test/image.png'}]}}}),/original task/);
  assert.throws(() => gptImageClient.normalizeTask({taskId:'',traceId:'original',body:{id:'task',trace_id:'different',finished_at:null}}),/original trace/);
  assert.throws(() => gptImageClient.normalizeTask({taskId:'',traceId:'original',body:{id:'task',finished_at:null}}),/original trace/);
  assert.throws(() => gptImageClient.normalizeTask({taskId:'requested',body:{id:'requested',trace_id:'original',finished_at:1,
    response:{task_id:'requested',trace_id:'different',success:true}}}),/original trace/);
});
