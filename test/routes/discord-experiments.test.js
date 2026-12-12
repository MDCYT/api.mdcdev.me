const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const app = createApp();

const ROLLOUTS = [
    {
        type: 'guild',
        id: '2024-01_test',
        data: { id: '2024-01_test', type: 'guild', title: 'Guild Experiment', description: ['a', 'b'], buckets: [1] },
        rollout: [[10000, [[2, [10000]]]]],
    },
    {
        type: 'user',
        id: '2024-02_user',
        data: { id: '2024-02_user', type: 'user', title: 'User Experiment', description: ['x'], buckets: [1] },
        rollout: [[5000, [[1, [5000]]]]],
    },
];

test('experiments: rollouts fetched once and shared across routes', async () => {
    nock('https://experiments.dscrd.workers.dev')
        .get('/experiments')
        .once()
        .reply(200, ROLLOUTS);

    const res = await request(app).get('/v1/experiments');
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 2);

    // guild and user variants must reuse the cached rollouts (no second upstream call)
    const guilds = await request(app).get('/v1/experiments/guilds');
    assert.equal(guilds.status, 200);
    assert.equal(guilds.body.length, 1);
    assert.equal(guilds.body[0].type, 'guild');
    assert.equal(guilds.body[0].id, '2024-01_test');

    const users = await request(app).get('/v1/experiments/users');
    assert.equal(users.status, 200);
    assert.equal(users.body.length, 1);
    assert.equal(users.body[0].type, 'user');

    const v2 = await request(app).get('/v2/discord/experiments');
    assert.equal(v2.status, 200);
    assert.equal(v2.body.length, 2);

    const v2Guilds = await request(app).get('/v2/discord/experiments/guilds');
    assert.equal(v2Guilds.status, 200);
    assert.equal(v2Guilds.body.length, 1);
    assert.equal(v2Guilds.body[0].type, 'guild');

    const v2Users = await request(app).get('/v2/discord/experiments/users');
    assert.equal(v2Users.status, 200);
    assert.equal(v2Users.body.length, 1);
    assert.equal(v2Users.body[0].type, 'user');
});

test('experiments: upstream failure -> 503', async () => {
    // fresh code path requires a non-cached upstream call; nock the upstream as down
    const { Cache } = require('../../src/utils/cache');
    await new Cache('discord-rollouts', 4, 3600).delete('rollouts');
    nock('https://experiments.dscrd.workers.dev').get('/experiments').reply(500);
    const res = await request(app).get('/v1/experiments');
    assert.equal(res.status, 503);
});
