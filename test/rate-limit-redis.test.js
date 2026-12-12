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

// Tests purge require.cache and re-require modules — each re-require produces a
// fresh module instance with its own clientCache, so we must quit every instance
// we actually loaded, not just the one `require` returns here.
const dbModuleInstances = new Set();
const requireDb = () => {
    const db = require('../src/utils/db');
    dbModuleInstances.add(db);
    return db;
};

describe('rate limiter with Redis down', () => {
    after(async () => {
        for (const db of dbModuleInstances) {
            await db.quitAllClients();
        }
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
        requireDb();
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
        assert.ok(elapsed < 20000, `requests took too long: ${elapsed}ms`);

        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(rejections.length, 0);
    });

    it('getRedisClient waits for ready up to waitForReadyMs then throws', async () => {
        process.env.REDIS_URL = 'redis://127.0.0.1:6399';
        process.env.REDIS_COMMAND_TIMEOUT_MS = '300';
        for (const mod of MODULES_TO_PURGE) {
            delete require.cache[require.resolve(mod)];
        }
        const { getRedisClient } = requireDb();
        delete process.env.REDIS_URL;
        delete process.env.REDIS_COMMAND_TIMEOUT_MS;

        const started = Date.now();
        await assert.rejects(() => getRedisClient(1, { waitForReadyMs: 250 }), /no conectado/);
        const elapsed = Date.now() - started;
        assert.ok(elapsed >= 200 && elapsed < 3000, `waited ${elapsed}ms`);

        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(rejections.length, 0);
    });

    it('getRedisClient throws immediately when REDIS_URL is not configured', async () => {
        delete process.env.REDIS_URL;
        for (const mod of MODULES_TO_PURGE) {
            delete require.cache[require.resolve(mod)];
        }
        const { getRedisClient } = requireDb();
        await assert.rejects(() => getRedisClient(1), /REDIS_URL/);
    });
});
