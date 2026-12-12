require('./helpers/setup');

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const { Cache } = require('../src/utils/cache');
const { DB } = require('../src/utils/db');

const rejections = [];
process.on('unhandledRejection', (reason) => {
    rejections.push(reason);
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('cache (memory store)', () => {
    it('set/get/has/delete roundtrip', async () => {
        const cache = new Cache('test-mem', 0, 60);
        await cache.set('key1', { hello: 'world' });
        assert.equal(await cache.has('key1'), 1);
        assert.deepEqual(await cache.get('key1'), { hello: 'world' });
        await cache.delete('key1');
        assert.equal(await cache.get('key1'), null);
        assert.equal(await cache.has('key1'), 0);
    });

    it('expires entries after the ttl', async () => {
        const cache = new Cache('test-ttl', 0, 60);
        await cache.set('short', 'value', 1);
        assert.equal(await cache.get('short'), 'value');
        await sleep(1100);
        assert.equal(await cache.get('short'), null);
    });

    it('does not store values with ttl <= 0 or non-finite', async () => {
        const cache = new Cache('test-nottl', 0, 60);
        await cache.set('zero', 'value', 0);
        await cache.set('negative', 'value', -5);
        await cache.set('nan', 'value', Number.NaN);
        assert.equal(await cache.get('zero'), null);
        assert.equal(await cache.get('negative'), null);
        assert.equal(await cache.get('nan'), null);
    });

    it('reads the double-encoded wire format written by the old code', async () => {
        const db = new DB(0, 'wire');
        const cache = new Cache('wire', 0, 60);
        const value = { nested: { list: [1, 2, 3] }, flag: true };
        // El código viejo escribía JSON.stringify(JSON.stringify(v)) bajo `${prefix}-${key}`
        await db.set('k', JSON.stringify(value));
        assert.deepEqual(await cache.get('k'), value);
    });
});

describe('cache with Redis unreachable', () => {
    after(async () => {
        const { quitAllClients } = require('../src/utils/db');
        await quitAllClients();
    });

    it('resolves quickly and produces no unhandled rejections', async () => {
        process.env.REDIS_URL = 'redis://127.0.0.1:6399';
        for (const mod of ['../src/config', '../src/utils/lifecycle', '../src/utils/db', '../src/utils/cache']) {
            delete require.cache[require.resolve(mod)];
        }
        const { DB: RedisDB } = require('../src/utils/db');
        const { Cache: RedisCache } = require('../src/utils/cache');
        delete process.env.REDIS_URL;

        const db = new RedisDB(0, 'down');
        const cache = new RedisCache('down', 0, 60);

        const started = Date.now();
        assert.equal(await db.get('missing'), null);
        await db.set('k', 'v');
        assert.deepEqual(await db.get('k'), 'v');
        await cache.set('k', { a: 1 });
        assert.deepEqual(await cache.get('k'), { a: 1 });
        assert.equal(await cache.get('missing'), null);
        assert.ok(Date.now() - started < 8000);

        await sleep(100);
        assert.equal(rejections.length, 0);
    });
});
