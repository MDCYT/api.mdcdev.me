const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

// setup.js strips SUPABASE_* env at load time; routes read them lazily or at
// createApp(), so set them after requiring setup but before createApp
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

const app = createApp();
const SUPABASE = 'https://supabase.test';

// several endpoints share the same table paths — drop any mocks left pending by
// a previous test so they cannot shadow this test's replies
beforeEach(() => nock.cleanAll());

function nockCompanies(rows) {
    return nock(SUPABASE)
        .get('/rest/v1/trucky_companies')
        .query(true)
        .reply(200, rows);
}

test('trucky public: /companies returns mapped companies', async () => {
    nockCompanies([
        {
            company_id: 41407,
            name: 'PERU SERVER',
            tag: 'PSV',
            members_count: 10,
            description: 'd',
            rules: 'r',
            discord_invite_url: null,
            requirements: null,
            has_active_recruitment: false,
            public_url: 'https://hub.truckyapp.com/company/41407',
            logo_url: null,
            cover_url: null,
        },
    ]);
    const res = await request(app).get('/v2/peruserver/trucky/public/companies');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.items.length, 1);
    assert.equal(res.body.items[0].id, 41407);
});

test('trucky live-jobs: /summary with useDbCache=false', async () => {
    // company registry
    nock(SUPABASE)
        .get('/rest/v1/trucky_companies')
        .query(true)
        .reply(200, [{ company_id: 41407, name: 'PERU SERVER' }]);
    // live jobs (single page, fewer than pageSize)
    nock(SUPABASE)
        .get('/rest/v1/jobs_webhooks')
        .query(true)
        .reply(200, [
            {
                job_id: 1,
                company_id: 41407,
                status: 'in_progress',
                source_city_id: 'lima',
                destination_city_id: 'cusco',
                cargo_id: 'cargo',
                planned_distance_km: 100,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                raw: '{}',
            },
        ]);
    const res = await request(app).get('/v2/peruserver/trucky/live-jobs/summary?useDbCache=false');
    assert.equal(res.status, 200);
    assert.equal(res.body.totalJobs, 1);
    assert.equal(res.body.companiesProcessed, 1);
    assert.deepEqual(res.body.truckyRequestConfig, {
        companyBatchSize: res.body.truckyRequestConfig.companyBatchSize,
        explicitProxiesCount: 0,
        useProxyPool: false,
        proxyPoolSize: 0,
    });
});

test('trucky live-jobs: /jobs with useDbCache=false', async () => {
    nock(SUPABASE)
        .get('/rest/v1/trucky_companies')
        .query(true)
        .reply(200, [{ company_id: 41407, name: 'PERU SERVER' }]);
    nock(SUPABASE)
        .get('/rest/v1/jobs_webhooks')
        .query(true)
        .reply(200, [
            {
                job_id: 2,
                company_id: 41407,
                status: 'in_progress',
                source_city_id: 'lima',
                destination_city_id: 'cusco',
                cargo_id: 'cargo',
                planned_distance_km: 100,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                raw: '{}',
            },
        ]);
    const res = await request(app).get('/v2/peruserver/trucky/live-jobs/jobs?useDbCache=false');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.jobs));
    assert.equal(res.body.jobs.length, 1);
    assert.ok(res.body.pagination);
});

test('trucky top-km: happy path returns ranking', async () => {
    // jobs within the current month
    nock(SUPABASE)
        .get('/rest/v1/jobs_webhooks')
        .query(true)
        .reply(200, [
            {
                company_id: 41407,
                driven_distance_km: 500,
                real_driven_distance_km: 500,
                job_id: 1,
                created_at: new Date().toISOString(),
                status: 'delivered',
                event_type: 'job_delivered',
            },
        ]);
    nock(SUPABASE)
        .get('/rest/v1/trucky_companies')
        .query(true)
        .reply(200, [{ company_id: 41407, name: 'PERU SERVER', tag: 'PSV', members_count: 10 }]);
    nock(SUPABASE)
        .post('/rest/v1/trucky_top_km_cache')
        .reply(201, []);

    const now = new Date();
    const res = await request(app).get(
        `/v2/peruserver/trucky/top-km?month=${now.getUTCMonth() + 1}&year=${now.getUTCFullYear()}&limit=10`
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.ok(Array.isArray(res.body.items));
    assert.equal(res.body.items[0].id, 41407);
    assert.equal(res.body.items[0].total_distance, 500);
    assert.equal(res.body.items[0].name, 'PERU SERVER');
});
