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

test('Render origin fails closed for unsafe URLs', async () => {
  for (const url of ['http://aura-motors-c5az.onrender.com', 'https://user:pw@aura-motors-c5az.onrender.com',
    'https://aura-motors-c5az.onrender.com/api', 'https://aura-motors-c5az.onrender.com?x=1',
    'https://aura.example.invalid', 'https://127.0.0.1']) {
    const response = await forwardOrigin(request, { AURA_RENDER_ORIGIN_URL: url }, visitor);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

test('Render origin proxies health and API requests cleanly without requiring verified header', async t => {
  const renderOrigin = 'https://aura-motors-c5az.onrender.com';
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ href: url.href, method: options.method, headers: options.headers, redirect: options.redirect });
    if (url.pathname === '/health') {
      return Response.json({ ok: true, database: 'connected' }, { status: 200 });
    }
    const headers = new Headers({
      'Content-Type': 'application/json',
      'Location': `${renderOrigin}/mi-aura.html?ok=1`
    });
    headers.append('Set-Cookie', 'aura_sid=abc; Path=/; HttpOnly; Secure; SameSite=Lax');
    headers.append('Set-Cookie', 'aura_pref=dark; Path=/');
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  });

  const env = { AURA_RENDER_ORIGIN_URL: renderOrigin };
  const healthRes = await forwardOrigin(new Request('https://aura.example.invalid/__worker/health'), env, new URL('https://aura.example.invalid/__worker/health'), { health: true });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await healthRes.json(), { ok: true, profile: 'render-origin', database: 'connected' });

  const loginReq = new Request(visitor, {
    method: 'POST',
    body: '{"email":"a@b.com"}',
    headers: {
      'Content-Type': 'application/json',
      'Origin': visitor.origin,
      'Cookie': 'aura_sid=old',
      'CF-Connecting-IP': '203.0.113.10',
      'X-Forwarded-For': '10.0.0.1',
      'X-Aura-Origin-Token': 'browser'
    }
  });
  const loginRes = await forwardOrigin(loginReq, env, visitor);
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.headers.get('cache-control'), 'no-store');
  assert.equal(loginRes.headers.get('location'), `${visitor.origin}/mi-aura.html?ok=1`);
  assert.equal(loginRes.headers.getSetCookie().length, 2);
  assert.equal(calls[0].href, `${renderOrigin}/health`);
  assert.equal(calls[1].href, `${renderOrigin}/api/auth/login`);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].redirect, 'manual');
  assert.equal(calls[1].headers.get('origin'), visitor.origin);
  assert.equal(calls[1].headers.get('cookie'), 'aura_sid=old');
  assert.equal(calls[1].headers.get('x-forwarded-for'), '203.0.113.10');
  assert.equal(calls[1].headers.has('x-aura-origin-token'), false);
});
