require('./helpers/setup');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const errorHandler = require('../src/middleware/error-handler');

describe('error handler middleware', () => {
    it('returns a 500 JSON error without leaking details', async () => {
        const app = express();
        app.get('/boom', async () => {
            throw new Error('sensitive-internal-detail');
        });
        app.use(errorHandler);

        const res = await request(app).get('/boom');
        assert.equal(res.status, 500);
        assert.deepEqual(res.body, { message: 'Internal server error', code: 500 });
        assert.equal(JSON.stringify(res.body).includes('sensitive-internal-detail'), false);
    });

    it('maps known numeric 4xx statuses', async () => {
        const app = express();
        app.get('/nope', () => {
            const err = new Error('hidden');
            err.status = 404;
            throw err;
        });
        app.use(errorHandler);

        const res = await request(app).get('/nope');
        assert.equal(res.status, 404);
        assert.deepEqual(res.body, { message: 'Not found', code: 404 });
    });

    it('delegates to the default handler when headers are already sent', () => {
        const handler = errorHandler;
        const err = new Error('late failure');
        let delegated = null;
        const req = { method: 'GET', originalUrl: '/late' };
        const res = { headersSent: true };
        const next = (e) => {
            delegated = e;
        };
        handler(err, req, res, next);
        assert.equal(delegated, err);
    });
});
