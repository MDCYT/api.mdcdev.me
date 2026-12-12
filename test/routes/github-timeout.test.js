// Dedicated file: needs a tiny outbound timeout configured before config.js loads
process.env.OUTBOUND_HTTP_TIMEOUT_MS = '50';

const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

// a fetch that only settles when the abort signal fires
mock.method(globalThis, 'fetch', (url, options = {}) => {
    return new Promise((resolve, reject) => {
        const signal = options.signal;
        if (signal) {
            signal.addEventListener('abort', () => reject(signal.reason));
        }
    });
});

const app = createApp();

test('github: upstream timeout -> 502', async () => {
    const res = await request(app).get('/v2/github/users/hanging-user');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 502);
});
