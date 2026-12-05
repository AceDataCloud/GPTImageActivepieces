const assert = require('node:assert/strict');
const test = require('node:test');
const https = require('node:https');
const { EventEmitter } = require('node:events');
const { PropertyType } = require('@activepieces/pieces-framework');
const { editImage } = require('../dist/src/lib/actions/edit-image.js');
const { generateImage } = require('../dist/src/lib/actions/generate-image.js');
const { gptImageClient } = require('../dist/src/lib/common/client.js');
const fixture = require('./fixtures/edit-api-schema.json');
const schema = fixture.definition.paths['/openai/images/edits'].post.requestBody.content['application/json'].schema.properties;
const auth = { secret_text: 'offline-only' };
const base = { imageUrls:'https://example.test/a.png', prompt:'Make it blue', model:'gpt-image-2', count:1 };

function mockCatalog(responses) {
  const original = https.get, requests = [];
  https.get = (url, options, callback) => {
    const pending = new EventEmitter();
    pending.setTimeout = () => pending;
    pending.destroy = error => pending.emit('error', error);
    requests.push({ url, options });
    queueMicrotask(() => {
      const next = responses.shift();
      if (next.error) { pending.emit('error', next.error); return; }
      const response = new EventEmitter();
      response.statusCode = next.status ?? 200;
      response.setEncoding = () => {};
      callback(response);
      response.emit('data', JSON.stringify(next.body));
      response.emit('end');
    });
    return pending;
  };
  return { requests, restore: () => { https.get = original; } };
}

test('edit dropdowns use the editing API enums and never send the connection to metadata', async () => {
  const mock = mockCatalog([{body:fixture},{body:fixture},{body:fixture},{body:fixture}]);
  try {
    assert.equal(editImage.props.model.type, PropertyType.DROPDOWN);
    assert.equal(editImage.props.quality.type, PropertyType.DROPDOWN);
    const models = await editImage.props.model.options({auth:{secret_text:'DO_NOT_SEND'}},{});
    const quality = await editImage.props.quality.options({model:'gpt-image-2'},{});
    const dalle = await editImage.props.quality.options({model:'dall-e-3'},{});
    const extended = await editImage.props.quality.options({model:'gpt-image-2.6-flare:official'},{});
    assert.deepEqual(models.options.map(x=>x.value),schema.model.enum);
    assert.deepEqual(quality.options.map(x=>x.value),['auto','high','medium','low']);
    assert.deepEqual(dalle.options.map(x=>x.value),['standard']);
    assert.deepEqual(extended.options.map(x=>x.value),['auto','high','medium','low','xhigh','max']);
    assert(mock.requests.every(x=>x.url===fixture.source && x.options.rejectUnauthorized===true));
    assert(mock.requests.every(x=>JSON.stringify(x.options.headers)==='{"Accept":"application/json"}'));
    assert.doesNotMatch(JSON.stringify(mock.requests),/DO_NOT_SEND|Bearer/);
  } finally { mock.restore(); }
});

test('one image URL produces one async edit and returns the original task ID', async (t) => {
  const post=t.mock.method(gptImageClient,'post',async()=>({task_id:'edit-task'}));
  const result=await editImage.run({auth,propsValue:base});
  assert.deepEqual(result,{task_id:'edit-task',status:'pending',success:false});
  assert.equal(post.mock.callCount(),1);
  assert.deepEqual(post.mock.calls[0].arguments[0],{token:'offline-only',path:'/openai/images/edits',
    body:{image:'https://example.test/a.png',prompt:'Make it blue',model:'gpt-image-2',n:1,async:true,response_format:'url'}});
});

test('multiple URLs and supported 2.6 annotation options are mapped without fetching media', async (t) => {
  const post=t.mock.method(gptImageClient,'post',async()=>({task_id:'edit-task'}));
  await editImage.run({auth,propsValue:{...base,imageUrls:'["https://example.test/a.png","https://example.test/b.jpg"]',
    model:'gpt-image-2.6-flare:official',quality:'max',size:'2048x2048',count:2,
    markupUrl:'https://example.test/annotation.png',complexity:'high',background:'transparent',outputFormat:'webp',
    outputCompression:80}});
  assert.equal(post.mock.callCount(),1);
  assert.deepEqual(post.mock.calls[0].arguments[0].body,{image:['https://example.test/a.png','https://example.test/b.jpg'],
    prompt:'Make it blue',model:'gpt-image-2.6-flare:official',n:2,async:true,response_format:'url',
    quality:'max',size:'2048x2048',background:'transparent',output_format:'webp',complexity:'high',
    markup:'https://example.test/annotation.png',output_compression:80});
});

test('line-separated reference images, supported fidelity and GIF options reach the API unchanged', async (t) => {
  const post=t.mock.method(gptImageClient,'post',async()=>({task_id:'edit-task'}));
  await editImage.run({auth,propsValue:{...base,imageUrls:'https://example.test/a.png\nhttps://example.test/b.png',
    model:'gpt-image-1.5',inputFidelity:'high'}});
  assert.deepEqual(post.mock.calls[0].arguments[0].body.image,['https://example.test/a.png','https://example.test/b.png']);
  assert.equal(post.mock.calls[0].arguments[0].body.input_fidelity,'high');
  await editImage.run({auth,propsValue:{...base,model:'gpt-image-2.6-sunburst',
    outputFormat:'gif',frameCount:9,frameDurationMs:200}});
  assert.equal(post.mock.calls[1].arguments[0].body.output_format,'gif');
  assert.equal(post.mock.calls[1].arguments[0].body.frame_count,9);
  assert.equal(post.mock.calls[1].arguments[0].body.frame_duration_ms,200);
});

test('invalid inputs and unsupported option combinations never reach the billable API', async (t) => {
  const post=t.mock.method(gptImageClient,'post',async()=>({task_id:'edit-task'}));
  const bad=[
    {imageUrls:''},{imageUrls:'not-json'},{imageUrls:'http://example.test/a.png'},
    {imageUrls:'https://user:pass@example.test/a.png'},
    {imageUrls:JSON.stringify(Array(17).fill('https://example.test/a.png'))},
    {imageUrls:'["https://example.test/a.png","https://example.test/b.png"]',model:'dall-e-2'},
    {model:'dall-e-3',count:2},{model:'dall-e-3',quality:'hd'},{model:'gpt-image-2',quality:'max'},
    {model:'dall-e-2',prompt:'x'.repeat(1001)},
    {model:'gpt-image-2',markupUrl:'https://example.test/annotation.png'},
    {model:'gpt-image-2.6-flare',markupUrl:'https://example.test/annotation.png',outputFormat:'gif'},
    {model:'gpt-image-2',outputFormat:'gif'},
    {background:'transparent',outputFormat:'jpeg'},
    {inputFidelity:'high'},{frameCount:9},{model:'gpt-image-2.6-flare',outputFormat:'gif',frameCount:17},
    {outputCompression:30},{size:'4K'},{count:0},
  ];
  for (const change of bad) await assert.rejects(editImage.run({auth,propsValue:{...base,...change}}),JSON.stringify(change));
  await assert.rejects(generateImage.run({auth,propsValue:{prompt:'test',model:'dall-e-3',size:'1024x1024',count:2}}),/one image/);
  assert.equal(post.mock.callCount(),0);
});

test('an ambiguous or rate-limited edit is never retried', async (t) => {
  const post=t.mock.method(gptImageClient,'post',async()=>({}));
  await assert.rejects(editImage.run({auth,propsValue:base}),/request history/);
  assert.equal(post.mock.callCount(),1);
  post.mock.mockImplementation(async()=>{throw new Error('HTTP 429');});
  await assert.rejects(editImage.run({auth,propsValue:base}),/429/);
  assert.equal(post.mock.callCount(),2);
});

test('both credential-free examples keep their original task mapping and disable retry', () => {
  const piece=require('..').gptImage;
  assert(piece.getAction('generate_image') && piece.getAction('edit_image') && piece.getAction('get_task'));
  const { version } = require('../package.json');
  for (const name of ['gpt-image-quickstart.json','gpt-image-edit-quickstart.json']) {
    const flow=require('../examples/'+name);
    const first=flow.flows[0].trigger.nextAction, second=first.nextAction;
    assert.equal(first.settings.input.auth,''); assert.equal(second.settings.input.auth,'');
    assert.equal(first.settings.pieceVersion,version); assert.equal(second.settings.pieceVersion,version);
    assert.equal(first.settings.errorHandlingOptions.retryOnFailure.value,false);
    assert.equal(second.settings.input.taskId,"{{step_1['output']['task_id']}}");
  }
});
