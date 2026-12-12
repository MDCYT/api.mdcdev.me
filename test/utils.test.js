require('./helpers/setup');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { sortObject, objectToCamelCase, responseHandler } = require('../src/utils/utils');
const { getCustomErrorCodes } = require('../src/utils/error-codes');
const { safeEqual } = require('../src/utils/security');

function mockRes() {
    return {
        headers: {},
        body: undefined,
        setHeader(key, value) {
            this.headers[key.toLowerCase()] = value;
        },
        send(payload) {
            this.body = payload;
        },
        json(payload) {
            this.body = payload;
        },
    };
}

describe('responseHandler content negotiation', () => {
    const data = { user_id: 1, user_name: 'x' };

    it('defaults to JSON when no Accept header', () => {
        const res = mockRes();
        responseHandler(undefined, res, data, 'user');
        assert.equal(res.headers['content-type'], 'application/json');
        assert.deepEqual(res.body, { userId: 1, userName: 'x' });
    });

    it('responds XML for application/xml', () => {
        const res = mockRes();
        responseHandler('application/xml', res, data, 'user');
        assert.equal(res.headers['content-type'], 'application/xml');
        assert.match(res.body, /<user>/);
        assert.match(res.body, /<userId>1<\/userId>/);
    });

    it('responds YAML for application/yaml', () => {
        const res = mockRes();
        responseHandler('application/yaml', res, data, 'user');
        assert.equal(res.headers['content-type'], 'application/yaml');
        assert.match(res.body, /userId: 1/);
    });

    it('responds stringified JSON for text/plain', () => {
        const res = mockRes();
        responseHandler('text/plain', res, data, 'user');
        assert.equal(res.headers['content-type'], 'text/plain');
        assert.equal(res.body, JSON.stringify({ userId: 1, userName: 'x' }));
    });

    it('a typical browser Accept header still gets JSON', () => {
        const res = mockRes();
        responseHandler('text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', res, data, 'user');
        assert.equal(res.headers['content-type'], 'application/json');
        assert.deepEqual(res.body, { userId: 1, userName: 'x' });
    });
});

describe('utils helpers', () => {
    it('sortObject sorts keys and camelCases them', () => {
        const sorted = sortObject({ b_key: 2, a_key: 1 });
        assert.deepEqual(Object.keys(sorted), ['aKey', 'bKey']);
    });

    it('objectToCamelCase converts snake_case keys', () => {
        assert.deepEqual(objectToCamelCase({ foo_bar: 1, baz: 2 }), { fooBar: 1, baz: 2 });
    });

    it('getCustomErrorCodes returns known codes and falls back to 10002', () => {
        assert.deepEqual(getCustomErrorCodes(10005), {
            message: 'This resource does not exist',
            code: 404,
        });
        assert.deepEqual(getCustomErrorCodes(500), {
            message: 'Internal server error',
            code: 500,
        });
        assert.deepEqual(getCustomErrorCodes(99999), {
            message: 'Something went wrong, please try again later',
            code: 500,
        });
    });

    it('safeEqual compares secrets safely', () => {
        assert.equal(safeEqual('abc', 'abc'), true);
        assert.equal(safeEqual('abc', 'abd'), false);
        assert.equal(safeEqual('', ''), false);
        assert.equal(safeEqual(undefined, undefined), false);
        assert.equal(safeEqual('abc', undefined), false);
        assert.equal(safeEqual('short', 'a-much-longer-value'), false);
    });
});
