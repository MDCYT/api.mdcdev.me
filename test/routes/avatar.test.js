const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const app = createApp();

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

const binaryParser = (res, callback) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => callback(null, Buffer.concat(chunks)));
};

test('avatar: returns PNG', async () => {
    const res = await request(app)
        .get('/v2/avatar-generator/Test')
        .buffer(true)
        .parse(binaryParser);
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /image\/png/);
    assert.deepEqual(res.body.subarray(0, 4), PNG_SIGNATURE);
});

test('avatar: repeat request returns identical bytes (cache)', async () => {
    const r1 = await request(app).get('/v2/avatar-generator/CacheMe?size=64').buffer(true).parse(binaryParser);
    assert.equal(r1.status, 200);
    const r2 = await request(app).get('/v2/avatar-generator/CacheMe?size=64').buffer(true).parse(binaryParser);
    assert.equal(r2.status, 200);
    assert.deepEqual(r2.body, r1.body);
});

test('avatar: fontsize <= 0 falls back to default', async () => {
    const res = await request(app).get('/v2/avatar-generator/Font?fontsize=0&size=64').buffer(true).parse(binaryParser);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.subarray(0, 4), PNG_SIGNATURE);
});

test('avatar: v1 returns PNG', async () => {
    const res = await request(app).get('/v1/avatar-generator/V1').buffer(true).parse(binaryParser);
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /image\/png/);
    assert.deepEqual(res.body.subarray(0, 4), PNG_SIGNATURE);
});
