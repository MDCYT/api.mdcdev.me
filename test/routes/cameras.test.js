const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const app = createApp();

test('cameras: list count and proxyStream URLs', async () => {
    const res = await request(app).get('/v2/peru/cameras');
    assert.equal(res.status, 200);
    assert.ok(res.body.count > 0);
    const withProxy = res.body.data.filter((c) => c.proxyStream);
    assert.ok(withProxy.length > 0);
    for (const cam of withProxy) {
        assert.match(cam.proxyStream, new RegExp(`/v2/peru/cameras/${cam.id}\\.m3u8$`));
    }
    assert.match(res.body.baseUrl, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
    for (const cam of withProxy) {
        assert.ok(cam.proxyStream.startsWith(res.body.baseUrl));
    }
});

test('cameras: /:id.m3u8 redirects to the stream', async () => {
    const res = await request(app).get('/v2/peru/cameras/1.m3u8').redirects(0);
    assert.equal(res.status, 302);
    assert.match(res.headers.location, /^https:\/\//);
    assert.match(res.headers.location, /index\.m3u8$/);
});

test('cameras: special camera -> 400', async () => {
    const res = await request(app).get('/v2/peru/cameras/9.m3u8');
    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.ok(res.body.specialCamera);
});

test('cameras: unknown id -> 404', async () => {
    const res = await request(app).get('/v2/peru/cameras/999.m3u8');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
});
