const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const twitterService = require('../../src/utils/twitter/service');

const USER = {
    id: '123456',
    username: 'mdcdev',
    name: 'MDC',
    profilePicture: { original: 'https://pbs.twimg.com/profile_images/1/original.jpg' },
    profileImage: 'https://pbs.twimg.com/profile_images/1/normal.jpg',
    createdAt: '2020-01-01T00:00:00Z',
};

mock.method(twitterService, 'getUser', async (username) => {
    if (username === 'mdcdev') return USER;
    if (username === 'ghost') return null;
    if (username === 'limited') {
        const err = new Error('rate limit exceeded');
        err.status = 429;
        throw err;
    }
    return null;
});

const app = createApp();

test('twitter: user 200', async () => {
    const res = await request(app).get('/v2/twitter/users/mdcdev');
    assert.equal(res.status, 200);
    assert.equal(res.body.id, '123456');
    assert.equal(res.body.username, 'mdcdev');
});

test('twitter: user not found -> 15001', async () => {
    const res = await request(app).get('/v2/twitter/users/ghost');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 15001);
});

test('twitter: rate limit -> 10008', async () => {
    const res = await request(app).get('/v2/twitter/users/limited');
    assert.equal(res.status, 429);
    assert.equal(res.body.code, 10008);
});

test('twitter: avatar redirect', async () => {
    const res = await request(app).get('/v2/twitter/users/mdcdev/avatar').redirects(0);
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, 'https://pbs.twimg.com/profile_images/1/original.jpg');
});
