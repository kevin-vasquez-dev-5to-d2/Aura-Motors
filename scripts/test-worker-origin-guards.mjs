import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forwardOrigin } from '../workers/origin.mjs';

const visitor = new URL('https://aura.example.invalid/api/auth/login');
const request = new Request(visitor, { method: 'POST', body: '{}', headers: {
  'Content-Type': 'application/json', 'X-Aura-Origin-Token': 'browser', 'X-Forwarded-For': '10.0.0.1'
} });
const token = 'a'.repeat(64);

test('Workers fails closed for a missing or unsafe origin', async () => {
  for (const url of [undefined, 'http://origin.example.invalid', 'https://aura.example.invalid',
    'https://user:pw@origin.example.invalid', 'https://origin.example.invalid/api', 'http://127.0.0.1:3000']) {
    const response = await forwardOrigin(request, { AURA_WORKER_ORIGIN_TOKEN: token, AURA_WORKER_ORIGIN_URL: url }, visitor);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match((await response.json()).error, /Aura Motors/);
  }
});

test('a proxy forwards body and uses manual redirects without exposing ingress credentials', async t => {
  t.mock.method(globalThis,'fetch',async (url, options)=>{
    assert.equal(url.href, 'https://origin.example.invalid/api/auth/login');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.get('x-aura-origin-token'), token);
    assert.equal(options.headers.get('x-aura-public-origin'), visitor.origin);
    assert.equal(options.headers.has('x-forwarded-for'),false);
    assert.equal(await new Response(options.body).text(),'{}');
    return new Response(null,{status:302,headers:{
      'X-Aura-Origin-Verified':'1',
      'X-Aura-Origin-Token':token,
      'Location':'https://origin.example.invalid//elsewhere.invalid/proof?a=1'
    }});
  });
  const response=await forwardOrigin(request,{AURA_WORKER_ORIGIN_TOKEN:token,AURA_WORKER_ORIGIN_URL:'https://origin.example.invalid'},visitor);
  assert.equal(response.status,302);
  assert.equal(response.headers.get('location'),'https://aura.example.invalid//elsewhere.invalid/proof?a=1');
  assert.equal(response.headers.has('x-aura-origin-token'),false);
});

test('Quick Tunnel stops the SSE reconnect loop only after the origin authorizes the staff request', async t => {
  let status = 401;
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url.pathname, /^\/api\/(?:admin|empleado)\/notifications$/);
    assert.equal(options.headers.get('cookie'), 'aura_sid=test');
    return new Response('{}', { status, headers: { 'X-Aura-Origin-Verified': '1' } });
  });
  const env = { AURA_WORKER_ORIGIN_TOKEN: token, AURA_WORKER_ORIGIN_URL: 'https://origin.trycloudflare.com' };
  for (const role of ['admin', 'empleado']) {
    const url = new URL('/api/' + role + '/notifications/stream', visitor);
    const req = new Request(url, { headers: { Cookie: 'aura_sid=test' } });
    for (const [upstream, expected] of [[401, 401], [403, 403], [200, 204]]) {
      status = upstream;
      const response = await forwardOrigin(req, env, url);
      assert.equal(response.status, expected);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
  }
  assert.equal(mock.mock.callCount(), 6);
});

test('the private VPC origin forwards the authenticated SSE stream and never falls back to public fetch', async t => {
  const publicFetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected public fetch'); });
  const url = new URL('/api/admin/notifications/stream', visitor);
  const req = new Request(url, { headers: { Cookie: 'aura_sid=test' } });
  const fetchPrivate = t.mock.fn(async (target, options) => {
    assert.equal(target.href, 'http://aura-origin.internal/api/admin/notifications/stream');
    assert.equal(options.headers.get('x-aura-origin-token'), token);
    assert.equal(options.headers.get('x-aura-public-origin'), url.origin);
    assert.equal(options.headers.get('cookie'), 'aura_sid=test');
    return new Response('data: {}\n\n', { headers: {
      'Content-Type': 'text/event-stream', 'X-Aura-Origin-Verified': '1'
    } });
  });
  const env = { AURA_ORIGIN: { fetch: fetchPrivate }, AURA_WORKER_ORIGIN_URL: 'https://old.trycloudflare.com' };
  assert.equal((await forwardOrigin(req, env, url)).status, 503);
  assert.equal(fetchPrivate.mock.callCount(), 0);
  const response = await forwardOrigin(req, { ...env, AURA_WORKER_ORIGIN_TOKEN: token }, url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/event-stream');
  assert.equal(response.headers.has('x-aura-origin-verified'), false);
  assert.equal(await response.text(), 'data: {}\n\n');
  assert.equal(fetchPrivate.mock.callCount(), 1);
  assert.equal(publicFetch.mock.callCount(), 0);
});
