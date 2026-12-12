const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

// Octokit's fetch is the global fetch — mock it (nock cannot intercept undici)
const calls = [];
mock.method(globalThis, 'fetch', async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('/users/octocat')) {
        return new Response(JSON.stringify({
            login: 'octocat',
            id: 583231,
            avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4',
            created_at: '2011-01-25T18:44:36Z',
            updated_at: '2023-01-01T00:00:00Z',
        }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/users/ghost')) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/users/limited')) {
        return new Response(JSON.stringify({ message: 'rate limit' }), {
            status: 403,
            headers: { 'x-ratelimit-remaining': '0' },
        });
    }
    if (u.includes('/users/broken')) {
        return new Response(JSON.stringify({ message: 'boom' }), { status: 500, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/users/watcher/subscriptions')) {
        return new Response(JSON.stringify([
            {
                id: 1,
                name: 'repo',
                full_name: 'watcher/repo',
                description: 'a repo description',
                html_url: 'https://github.com/watcher/repo',
                owner: { login: 'watcher' },
                created_at: '2020-01-01T00:00:00Z',
                updated_at: '2020-01-01T00:00:00Z',
                pushed_at: '2020-01-01T00:00:00Z',
            },
        ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/users/ev/events')) {
        return new Response(JSON.stringify([
            {
                id: '1',
                type: 'IssueCommentEvent',
                actor: { login: 'ev', avatar_url: '', id: 2 },
                repo: { id: 1, name: 'ev/repo', url: '' },
                payload: {
                    comment: {
                        id: 42,
                        body: 'hi',
                        user: { login: 'ev' },
                        created_at: '2020-01-01T00:00:00Z',
                        updated_at: '2020-01-01T00:00:00Z',
                    },
                },
                created_at: '2020-01-01T00:00:00Z',
            },
        ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/users/foll/followers')) {
        return new Response(JSON.stringify([
            { login: 'okuser', id: 10, avatar_url: '' },
            { login: 'goneuser', id: 11, avatar_url: '' },
        ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/users/okuser')) {
        return new Response(JSON.stringify({
            login: 'okuser',
            id: 10,
            created_at: '2020-01-01T00:00:00Z',
            updated_at: '2020-01-01T00:00:00Z',
        }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    // enrichment calls for repo owners / actors
    if (u.includes('/users/watcher') || u.includes('/users/ev')) {
        return new Response(JSON.stringify({
            login: 'someone',
            id: 2,
            created_at: '2020-01-01T00:00:00Z',
            updated_at: '2020-01-01T00:00:00Z',
        }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ message: 'not mocked' }), { status: 404, headers: { 'content-type': 'application/json' } });
});

const app = createApp();

test('github: user ok', async () => {
    const res = await request(app).get('/v2/github/users/octocat');
    assert.equal(res.status, 200);
    assert.equal(res.body.username, 'octocat');
    assert.equal(res.body.url, 'https://github.com/octocat');
    assert.ok(res.body.createdAtTimestamp);
});

test('github: 404 -> 16001', async () => {
    const res = await request(app).get('/v2/github/users/ghost');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 16001);
});

test('github: rate limited (403 + remaining 0) -> 10007', async () => {
    const res = await request(app).get('/v2/github/users/limited');
    assert.equal(res.status, 429);
    assert.equal(res.body.code, 10007);
});

test('github: 500 -> 502', async () => {
    const res = await request(app).get('/v2/github/users/broken');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 502);
});

test('github: watched hits /users/:u/subscriptions and keeps description', async () => {
    calls.length = 0;
    const res = await request(app).get('/v2/github/users/watcher/watched');
    assert.equal(res.status, 200);
    assert.ok(calls.some((u) => u.includes('/users/watcher/subscriptions')));
    assert.equal(res.body.repositories[0].description, 'a repo description');
});

test('github: followers list keeps raw item when enrichment 404s', async () => {
    const res = await request(app).get('/v2/github/users/foll/followers');
    assert.equal(res.status, 200);
    assert.equal(res.body.users.length, 2);
    // enriched user comes through the profile formatter
    assert.equal(res.body.users[0].username, 'okuser');
    // failed enrichment falls back to the raw follower object
    assert.equal(res.body.users[1].login, 'goneuser');
    assert.equal(res.body.users[1].username, undefined);
});

test('github: events with comment payload are formatted', async () => {
    const res = await request(app).get('/v2/github/users/ev/events');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.events));
    assert.equal(res.body.events.length, 1);
    assert.ok(res.body.events[0].payload.comment);
    assert.ok(res.body.events[0].payload.comment.createdAtTimestamp);
});
