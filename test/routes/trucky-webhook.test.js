const { test, mock, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createApp } = require('../helpers/setup');

// setup.js strips SUPABASE_* env at load time, so set them after requiring it
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
delete process.env.TRUCKY_WEBHOOK_SECRET;

const app = createApp();

const HEADERS = {
    'content-type': 'application/json; charset=utf-8',
    'x-client': 'Trucky',
    'user-agent': 'Trucky Webhooks/1.0',
    'x-trucky-company-id': '41407',
};

const BODY = {
    event: 'job_created',
    data: { id: 23919628, status: 'in_progress', in_game_profile_id: 'p1', events: [] },
};

let fetchImpl;
mock.method(globalThis, 'fetch', (...args) => fetchImpl(...args));

beforeEach(() => {
    fetchImpl = async () => new Response('not mocked', { status: 500 });
});

test('webhook: charset content-type accepted', async () => {
    fetchImpl = async (url) => {
        const u = String(url);
        if (u.includes('trucky_companies')) return new Response('[]', { status: 200 });
        return new Response('{}', { status: 200 });
    };
    const res = await request(app).post('/v2/peruserver/trucky/webhook').set(HEADERS).send(BODY);
    // passes validation -> company not found
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Company not found');
});

test('webhook: non-json content-type -> 400', async () => {
    const res = await request(app).post('/v2/peruserver/trucky/webhook')
        .set({ ...HEADERS, 'content-type': 'text/plain' })
        .send('x');
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Content-Type must be application/json');
});

test('webhook: invalid client -> 400', async () => {
    const res = await request(app).post('/v2/peruserver/trucky/webhook')
        .set({ ...HEADERS, 'x-client': 'nope' })
        .send(BODY);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Invalid client');
});

test('webhook: missing company id -> 400 Missing ID', async () => {
    const h = { ...HEADERS };
    delete h['x-trucky-company-id'];
    const res = await request(app).post('/v2/peruserver/trucky/webhook').set(h).send(BODY);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Missing ID');
});

test('webhook: non-numeric company id -> 400', async () => {
    const res = await request(app).post('/v2/peruserver/trucky/webhook')
        .set({ ...HEADERS, 'x-trucky-company-id': '41407;drop' })
        .send(BODY);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Invalid company ID');
});

test('webhook: non-numeric job id -> 400', async () => {
    fetchImpl = async (url) => {
        const u = String(url);
        if (u.includes('trucky_companies')) return new Response('[{"company_id":41407}]', { status: 200 });
        return new Response('{}', { status: 200 });
    };
    const res = await request(app).post('/v2/peruserver/trucky/webhook')
        .set(HEADERS)
        .send({ ...BODY, data: { ...BODY.data, id: 'abc' } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Invalid job ID');
});

test('webhook: supabase lookup failure -> 502', async () => {
    fetchImpl = async () => new Response('{"code":"PGRST"}', { status: 500 });
    const res = await request(app).post('/v2/peruserver/trucky/webhook').set(HEADERS).send(BODY);
    assert.equal(res.status, 502);
    assert.equal(res.body.error, 'Upstream error');
});

test('webhook: insert path -> ok inserted', async () => {
    const seen = [];
    fetchImpl = async (url, opts = {}) => {
        const u = String(url);
        seen.push(`${opts.method || 'GET'} ${u}`);
        if (u.includes('trucky_companies')) return new Response('[{"company_id":41407}]', { status: 200 });
        if (u.includes('jobs_webhooks?')) return new Response('[]', { status: 200 });
        if (u.includes('jobs_webhooks') && opts.method === 'POST') return new Response('[]', { status: 201 });
        return new Response('{}', { status: 200 });
    };
    const res = await request(app).post('/v2/peruserver/trucky/webhook').set(HEADERS).send(BODY);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, inserted: true });
    assert.ok(seen.some((s) => s.startsWith('POST') && s.includes('jobs_webhooks')));
});

test('webhook: update path -> ok updated', async () => {
    const seen = [];
    fetchImpl = async (url, opts = {}) => {
        const u = String(url);
        seen.push(`${opts.method || 'GET'} ${u}`);
        if (u.includes('trucky_companies')) return new Response('[{"company_id":41407}]', { status: 200 });
        if (u.includes('jobs_webhooks?')) return new Response('[{"job_id":23919628}]', { status: 200 });
        if (u.includes('jobs_webhooks') && opts.method === 'PATCH') return new Response('[]', { status: 200 });
        return new Response('{}', { status: 200 });
    };
    const res = await request(app).post('/v2/peruserver/trucky/webhook').set(HEADERS).send(BODY);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, updated: true });
    assert.ok(seen.some((s) => s.startsWith('PATCH')));
});

test('webhook: peruserver backend delegates to native endpoint', async () => {
    process.env.SUPABASE_URL = 'https://api-data.peruserver.de';
    try {
        let delegated = null;
        fetchImpl = async (url, opts = {}) => {
            delegated = { url: String(url), method: opts.method };
            return new Response('{"ok":true,"delegated":true}', { status: 200 });
        };
        const res = await request(app).post('/v2/peruserver/trucky/webhook').set(HEADERS).send(BODY);
        assert.equal(res.status, 200);
        assert.deepEqual(res.body, { ok: true, delegated: true });
        assert.ok(delegated.url.includes('/v2/peruserver/trucky/webhook'));
        assert.equal(delegated.method, 'POST');
    } finally {
        process.env.SUPABASE_URL = 'https://supabase.test';
    }
});
