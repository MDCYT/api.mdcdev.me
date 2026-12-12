require('./helpers/setup');

const { describe, it, after } = require('node:test');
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

const rejections = [];
process.on('unhandledRejection', (reason) => {
    rejections.push(reason);
});

describe('rate limiter with Redis down', () => {
    after(async () => {
        const { quitAllClients } = require('../src/utils/db');
        await quitAllClients();
    });

    it('fails open quickly and without unhandled rejections', async () => {
        process.env.REDIS_URL = 'redis://127.0.0.1:6399';
        process.env.RATE_LIMIT_ENABLED = 'true';
        delete process.env.INTERNAL_API_KEY;
        delete process.env.RAPIDAPI_PROXY_SECRET;
        for (const mod of MODULES_TO_PURGE) {
            delete require.cache[require.resolve(mod)];
        }
        const RateLimit = require('../src/utils/rate-limit');
        delete process.env.REDIS_URL;

        const app = express();
        app.set('trust proxy', 'loopback, linklocal, uniquelocal');
        app.use(RateLimit(1, 1, 'test-redis-down'));
        app.use((req, res) => res.status(200).json({ ok: true }));

        const started = Date.now();
        for (let i = 0; i < 3; i += 1) {
            const res = await request(app).get('/x');
            assert.equal(res.status, 200);
        }
        const elapsed = Date.now() - started;
        assert.ok(elapsed < 8000, `requests took too long: ${elapsed}ms`);

        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(rejections.length, 0);
    });
});
