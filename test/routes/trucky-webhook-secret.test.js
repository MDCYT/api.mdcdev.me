const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

// setup.js strips SUPABASE_* env at load time, so set them after requiring it
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.TRUCKY_WEBHOOK_SECRET = 'shh-secret';

// never hit the network; supabase company lookup returns a row, job lookup empty, insert ok
mock.method(globalThis, 'fetch', async (url) => {
    const u = String(url);
    if (u.includes('trucky_companies')) return new Response('[{"company_id":41407}]', { status: 200 });
    if (u.includes('jobs_webhooks?')) return new Response('[]', { status: 200 });
    return new Response('[]', { status: 201 });
});

const app = createApp();

const HEADERS = {
    'content-type': 'application/json',
    'x-client': 'Trucky',
    'user-agent': 'Trucky Webhooks/1.0',
    'x-trucky-company-id': '41407',
};

const BODY = { event: 'job_created', data: { id: 1 } };

test('webhook: no secret -> 401', async () => {
    const res = await request(app).post('/v2/peruserver/trucky/webhook').set(HEADERS).send(BODY);
    assert.equal(res.status, 401);
    assert.equal(res.body.error, 'Unauthorized');
});

test('webhook: wrong secret -> 401', async () => {
    const res = await request(app).post('/v2/peruserver/trucky/webhook')
        .set({ ...HEADERS, 'x-webhook-secret': 'wrong' })
        .send(BODY);
    assert.equal(res.status, 401);
});

test('webhook: correct secret reaches the insert path', async () => {
    const res = await request(app).post('/v2/peruserver/trucky/webhook')
        .set({ ...HEADERS, 'x-webhook-secret': 'shh-secret' })
        .send(BODY);
    assert.equal(res.status, 200);
    assert.equal(res.body.inserted, true);
});

test('webhook: query secret passes auth check', async () => {
    const res = await request(app).post('/v2/peruserver/trucky/webhook?secret=shh-secret')
        .set(HEADERS)
        .send(BODY);
    assert.equal(res.status, 200);
    assert.equal(res.body.inserted, true);
});
