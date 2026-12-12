require('./helpers/setup');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');

const MODULES_TO_PURGE = [
    '../src/config',
    '../src/utils/lifecycle',
    '../src/utils/scheduler',
    '../src/utils/db',
    '../src/utils/cache',
    '../src/utils/security',
    '../src/utils/error-codes',
    '../src/utils/status-code-handler',
    '../src/utils/rate-limit',
];

// Recarga el módulo con un env específico (config se lee en el momento del require)
function freshRateLimit(env = {}) {
    const saved = {};
    for (const [key, value] of Object.entries(env)) {
        saved[key] = process.env[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
    for (const mod of MODULES_TO_PURGE) {
        delete require.cache[require.resolve(mod)];
    }
    const RateLimit = require('../src/utils/rate-limit');
    for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
    return RateLimit;
}

function buildApp(limiter, { trustProxy = 'loopback, linklocal, uniquelocal' } = {}) {
    const app = express();
    app.set('trust proxy', trustProxy);
    app.use(limiter);
    app.use((req, res) => res.status(200).json({ ok: true }));
    return app;
}

const ENABLED_ENV = {
    RATE_LIMIT_ENABLED: 'true',
    INTERNAL_API_KEY: undefined,
    RAPIDAPI_PROXY_SECRET: undefined,
    REDIS_URL: undefined,
};

describe('rate limiter', () => {
    it('returns 429 with code 10001 and rate limit headers after the limit', async () => {
        const RateLimit = freshRateLimit(ENABLED_ENV);
        const app = buildApp(RateLimit(1, 2, 'test-429'));

        await request(app).get('/x').expect(200);
        await request(app).get('/x').expect(200);
        const res = await request(app).get('/x');

        assert.equal(res.status, 429);
        assert.equal(res.body.code, 10001);
        assert.equal(res.body.message, 'You have reached the rate limit, please try again later');
        assert.ok(res.headers['ratelimit-limit']);
        assert.ok(res.headers['ratelimit-remaining'] !== undefined);
        assert.ok(res.headers['ratelimit-reset'] !== undefined);
        assert.ok(res.headers['retry-after']);
    });

    it('is NOT skipped when no x-api-key header and no secrets configured', async () => {
        const RateLimit = freshRateLimit(ENABLED_ENV);
        const app = buildApp(RateLimit(1, 1, 'test-no-secrets'));

        await request(app).get('/x').expect(200);
        const res = await request(app).get('/x');
        assert.equal(res.status, 429);
    });

    it('is NOT skipped when no x-api-key header and secrets are configured', async () => {
        const RateLimit = freshRateLimit({
            ...ENABLED_ENV,
            INTERNAL_API_KEY: 'super-secret',
            RAPIDAPI_PROXY_SECRET: 'rapid-secret',
        });
        const app = buildApp(RateLimit(1, 1, 'test-with-secrets'));

        await request(app).get('/x').expect(200);
        const res = await request(app).get('/x');
        assert.equal(res.status, 429);
    });

    it('is skipped with the correct x-api-key', async () => {
        const RateLimit = freshRateLimit({ ...ENABLED_ENV, INTERNAL_API_KEY: 'super-secret' });
        const app = buildApp(RateLimit(1, 1, 'test-api-key'));

        for (let i = 0; i < 4; i += 1) {
            const res = await request(app).get('/x').set('x-api-key', 'super-secret');
            assert.equal(res.status, 200);
        }
    });

    it('is NOT skipped with a wrong x-api-key', async () => {
        const RateLimit = freshRateLimit({ ...ENABLED_ENV, INTERNAL_API_KEY: 'super-secret' });
        const app = buildApp(RateLimit(1, 1, 'test-wrong-key'));

        await request(app).get('/x').set('x-api-key', 'wrong').expect(200);
        const res = await request(app).get('/x').set('x-api-key', 'wrong');
        assert.equal(res.status, 429);
    });

    it('discord-bot-token skips only under /v2/discord', async () => {
        const RateLimit = freshRateLimit(ENABLED_ENV);
        const app = buildApp(RateLimit(1, 1, 'test-discord'));

        for (let i = 0; i < 4; i += 1) {
            const res = await request(app)
                .get('/v2/discord/users/1')
                .set('discord-bot-token', 'Bot x');
            assert.equal(res.status, 200);
        }

        await request(app).get('/v2/discord/users/1').expect(200);
        const limitedDiscord = await request(app).get('/v2/discord/users/1');
        assert.equal(limitedDiscord.status, 429);

        const res = await request(app).get('/v1/users/1').set('discord-bot-token', 'Bot x');
        assert.notEqual(res.status, 200);
    });

    it('RATE_LIMIT_ENABLED=false disables limiting', async () => {
        const RateLimit = freshRateLimit({ ...ENABLED_ENV, RATE_LIMIT_ENABLED: 'false' });
        const app = buildApp(RateLimit(1, 1, 'test-disabled'));

        for (let i = 0; i < 5; i += 1) {
            const res = await request(app).get('/x');
            assert.equal(res.status, 200);
        }
    });

    it('different X-Forwarded-For values get separate buckets behind a proxy', async () => {
        const RateLimit = freshRateLimit(ENABLED_ENV);
        const app = buildApp(RateLimit(1, 1, 'test-xff'));

        await request(app).get('/x').set('X-Forwarded-For', '203.0.113.1').expect(200);
        const secondClient = await request(app).get('/x').set('X-Forwarded-For', '203.0.113.2');
        assert.equal(secondClient.status, 200);
        const firstClientAgain = await request(app).get('/x').set('X-Forwarded-For', '203.0.113.1');
        assert.equal(firstClientAgain.status, 429);
    });

    it('throws when name is missing', () => {
        const RateLimit = freshRateLimit(ENABLED_ENV);
        assert.throws(() => RateLimit(1, 1), /nombre/);
    });
});
