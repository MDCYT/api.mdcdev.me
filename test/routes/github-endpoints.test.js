const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

process.env.GITHUB_TOKEN = 'test-token';

// Octokit's fetch is the global fetch — mock it (nock cannot intercept undici)
const calls = [];
mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const u = String(url);
    calls.push(u);

    if (u.includes('/graphql')) {
        const body = JSON.parse(options.body || '{}');
        if (body.variables?.login === 'ghostcontrib') {
            return new Response(JSON.stringify({ data: { user: null } }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (body.variables?.login === 'notfounderr') {
            return new Response(JSON.stringify({ errors: [{ type: 'NOT_FOUND', message: 'Could not resolve to a User' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response(JSON.stringify({
            data: {
                user: {
                    contributionsCollection: {
                        contributionCalendar: {
                            totalContributions: 7,
                            weeks: [
                                {
                                    contributionDays: [
                                        { date: '2025-01-01', contributionCount: 3, color: '#9be9a8', contributionLevel: 'SECOND_QUARTILE' },
                                        { date: '2025-01-02', contributionCount: 0, color: '#ebedf0', contributionLevel: 'NONE' },
                                    ],
                                },
                                {
                                    contributionDays: [
                                        { date: '2025-01-08', contributionCount: 4, color: '#216e39', contributionLevel: 'FOURTH_QUARTILE' },
                                    ],
                                },
                            ],
                        },
                    },
                },
            },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/users/repouser/repos')) {
        return new Response(JSON.stringify([
            {
                id: 1, name: 'repo-one', full_name: 'repouser/repo-one',
                html_url: 'https://github.com/repouser/repo-one',
                owner: { login: 'repouser', id: 5, avatar_url: 'a', created_at: '2020-01-01T00:00:00Z', updated_at: '2020-01-01T00:00:00Z' },
                created_at: '2020-01-01T00:00:00Z', updated_at: '2020-06-01T00:00:00Z', pushed_at: '2020-06-02T00:00:00Z',
            },
        ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/repos/o/r/releases/latest')) {
        return new Response(JSON.stringify({
            id: 9, tag_name: 'v2.0.0', name: 'Latest', body: 'latest body',
            draft: false, prerelease: false,
            created_at: '2024-01-01T00:00:00Z', published_at: '2024-01-02T00:00:00Z',
            html_url: 'https://github.com/o/r/releases/tag/v2.0.0',
            author: { login: 'releaser', avatar_url: 'https://avatars.githubusercontent.com/u/9' },
            assets: [],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/repos/o/r/releases')) {
        return new Response(JSON.stringify([
            {
                id: 8, tag_name: 'v1.0.0', name: 'First', body: 'release body',
                draft: false, prerelease: true,
                created_at: '2023-01-01T00:00:00Z', published_at: '2023-01-02T00:00:00Z',
                html_url: 'https://github.com/o/r/releases/tag/v1.0.0',
                author: { login: 'releaser', avatar_url: 'https://avatars.githubusercontent.com/u/9' },
                assets: [
                    { id: 100, name: 'app.zip', size: 1234, download_count: 55, content_type: 'application/zip', browser_download_url: 'https://github.com/o/r/releases/download/v1.0.0/app.zip' },
                ],
            },
        ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/repos/o/r/commits')) {
        return new Response(JSON.stringify([
            {
                sha: 'abc123',
                html_url: 'https://github.com/o/r/commit/abc123',
                commit: { message: 'feat: x', author: { name: 'Dev', email: 'dev@example.com', date: '2024-03-01T00:00:00Z' } },
                author: { login: 'dev', avatar_url: 'https://avatars.githubusercontent.com/u/1' },
            },
        ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/repos/o/r/issues')) {
        return new Response(JSON.stringify([
            {
                number: 10, title: 'A bug', state: 'open', html_url: 'https://github.com/o/r/issues/10',
                comments: 3, labels: [{ name: 'bug' }, 'help wanted'],
                user: { login: 'reporter', avatar_url: 'https://avatars.githubusercontent.com/u/2' },
                created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-03T00:00:00Z', closed_at: null,
            },
            {
                number: 11, title: 'Not an issue (PR)', state: 'open', html_url: 'https://github.com/o/r/pull/11',
                pull_request: { url: 'x' }, comments: 0, labels: [],
                user: { login: 'prequester', avatar_url: '' },
                created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z', closed_at: null,
            },
        ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/repos/o/r/pulls')) {
        return new Response(JSON.stringify([
            {
                number: 12, title: 'Add feature', state: 'closed', draft: false,
                merged_at: '2024-02-01T00:00:00Z',
                html_url: 'https://github.com/o/r/pull/12',
                user: { login: 'contributor', avatar_url: 'https://avatars.githubusercontent.com/u/3' },
                head: { ref: 'feature-x' }, base: { ref: 'main' },
                created_at: '2024-01-15T00:00:00Z', updated_at: '2024-02-01T00:00:00Z', closed_at: '2024-02-01T00:00:00Z',
            },
        ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/repos/o/r/readme')) {
        return new Response(JSON.stringify({
            name: 'README.md', path: 'README.md',
            html_url: 'https://github.com/o/r/blob/main/README.md',
            download_url: 'https://raw.githubusercontent.com/o/r/main/README.md',
            content: Buffer.from('# Hello\nworld\n').toString('base64'),
            encoding: 'base64',
        }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/repos/ghost')) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    }

    return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404, headers: { 'content-type': 'application/json' } });
});

const app = createApp();

test('github users/:username/repos returns paginated repos', async () => {
    const res = await request(app).get('/v2/github/users/repouser/repos');
    assert.equal(res.status, 200);
    assert.equal(res.body.username, 'repouser');
    assert.equal(res.body.page, 1);
    assert.equal(res.body.perPage, 30);
    assert.equal(res.body.repositories.length, 1);
    assert.equal(res.body.repositories[0].name, 'repo-one');
    assert.equal(res.body.repositories[0].url, 'https://github.com/repouser/repo-one');
    assert.equal(res.body.repositories[0].owner.username, 'repouser');
});

test('github users/:username/repos query params forwarded', async () => {
    const res = await request(app).get('/v2/github/users/repouser/repos?type=all&sort=pushed&direction=asc&page=2&per_page=10');
    assert.equal(res.status, 200);
    assert.equal(res.body.page, 2);
    assert.equal(res.body.perPage, 10);
    const called = calls.filter((u) => u.includes('/users/repouser/repos')).at(-1);
    assert.ok(called.includes('type=all'));
    assert.ok(called.includes('sort=pushed'));
    assert.ok(called.includes('direction=asc'));
    assert.ok(called.includes('page=2'));
    assert.ok(called.includes('per_page=10'));
});

test('github users/:username/repos invalid params -> 400', async () => {
    assert.equal((await request(app).get('/v2/github/users/x/repos?type=nope')).status, 400);
    assert.equal((await request(app).get('/v2/github/users/x/repos?per_page=0')).status, 400);
    assert.equal((await request(app).get('/v2/github/users/x/repos?per_page=101')).status, 400);
    assert.equal((await request(app).get('/v2/github/users/x/repos?page=0')).status, 400);
    assert.equal((await request(app).get('/v2/github/users/x/repos?page=abc')).status, 400);
    assert.equal((await request(app).get('/v2/github/users/x/repos?sort=name')).status, 400);
    assert.equal((await request(app).get('/v2/github/users/x/repos?direction=up')).status, 400);
});

test('github users/:username/repos keeps the original default order', async () => {
    const res = await request(app).get('/v2/github/users/repouser/repositories?page=3');
    assert.equal(res.status, 200);
    const called = calls.filter((u) => u.includes('/users/repouser/repos')).at(-1);
    assert.ok(called.includes('sort=full_name'));
    assert.ok(!called.includes('direction='));
});

test('github users/:username/contributions returns calendar', async () => {
    const res = await request(app).get('/v2/github/users/contrib/contributions');
    assert.equal(res.status, 200);
    assert.equal(res.body.username, 'contrib');
    assert.equal(res.body.year, null);
    assert.equal(res.body.total, 7);
    assert.equal(res.body.days.length, 3);
    assert.deepEqual(res.body.days[0], { date: '2025-01-01', count: 3, level: 2, color: '#9be9a8' });
    assert.equal(res.body.days[1].level, 0);
    assert.equal(res.body.days[2].level, 4);
});

test('github users/:username/contributions?year= sends from/to', async () => {
    const res = await request(app).get('/v2/github/users/contrib2/contributions?year=2025');
    assert.equal(res.status, 200);
    assert.equal(res.body.year, 2025);
});

test('github contributions: bad year -> 400', async () => {
    assert.equal((await request(app).get('/v2/github/users/x/contributions?year=1999')).status, 400);
    assert.equal((await request(app).get('/v2/github/users/x/contributions?year=abc')).status, 400);
});

test('github contributions: user null -> 16001', async () => {
    const res = await request(app).get('/v2/github/users/ghostcontrib/contributions');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 16001);
});

test('github contributions: NOT_FOUND error -> 16001', async () => {
    const res = await request(app).get('/v2/github/users/notfounderr/contributions');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 16001);
});

test('github repos/:u/:r/releases returns mapped releases', async () => {
    const res = await request(app).get('/v2/github/repositories/o/r/releases');
    assert.equal(res.status, 200);
    assert.equal(res.body.releases.length, 1);
    const rel = res.body.releases[0];
    assert.equal(rel.tagName, 'v1.0.0');
    assert.equal(rel.prerelease, true);
    assert.equal(rel.url, 'https://github.com/o/r/releases/tag/v1.0.0');
    assert.equal(rel.author.login, 'releaser');
    assert.equal(rel.assets.length, 1);
    assert.equal(rel.assets[0].downloadCount, 55);
    assert.equal(rel.assets[0].url, 'https://github.com/o/r/releases/download/v1.0.0/app.zip');
});

test('github repos/:u/:r/releases/latest returns single release', async () => {
    const res = await request(app).get('/v2/github/repositories/o/r/releases/latest');
    assert.equal(res.status, 200);
    assert.equal(res.body.tagName, 'v2.0.0');
    assert.equal(res.body.name, 'Latest');
});

test('github repos/:u/:r/commits returns commits without emails', async () => {
    const res = await request(app).get('/v2/github/repositories/o/r/commits');
    assert.equal(res.status, 200);
    assert.equal(res.body.commits.length, 1);
    const c = res.body.commits[0];
    assert.equal(c.sha, 'abc123');
    assert.equal(c.message, 'feat: x');
    assert.equal(c.date, '2024-03-01T00:00:00Z');
    assert.equal(c.author.name, 'Dev');
    assert.equal(c.author.login, 'dev');
    assert.equal(JSON.stringify(res.body).includes('email'), false);
    assert.equal(JSON.stringify(res.body).includes('dev@example.com'), false);
});

test('github repos/:u/:r/commits bad sha -> 400', async () => {
    const res = await request(app).get(`/v2/github/repositories/o/r/commits?sha=${'x'.repeat(101)}`);
    assert.equal(res.status, 400);
});

test('github repos/:u/:r/issues excludes pull requests', async () => {
    const res = await request(app).get('/v2/github/repositories/o/r/issues?state=all');
    assert.equal(res.status, 200);
    assert.equal(res.body.issues.length, 1);
    const i = res.body.issues[0];
    assert.equal(i.number, 10);
    assert.equal(i.title, 'A bug');
    assert.deepEqual(i.labels, ['bug', 'help wanted']);
    assert.equal(i.author.login, 'reporter');
    assert.equal(i.comments, 3);
});

test('github repos/:u/:r/issues bad state -> 400', async () => {
    const res = await request(app).get('/v2/github/repositories/o/r/issues?state=nope');
    assert.equal(res.status, 400);
});

test('github repos/:u/:r/pulls returns mapped pulls', async () => {
    const res = await request(app).get('/v2/github/repositories/o/r/pulls?state=all');
    assert.equal(res.status, 200);
    assert.equal(res.body.pulls.length, 1);
    const p = res.body.pulls[0];
    assert.equal(p.number, 12);
    assert.equal(p.merged, true);
    assert.equal(p.head, 'feature-x');
    assert.equal(p.base, 'main');
    assert.equal(p.mergedAt, '2024-02-01T00:00:00Z');
    assert.equal(p.author.login, 'contributor');
});

test('github repos/:u/:r/readme decodes content', async () => {
    const res = await request(app).get('/v2/github/repositories/o/r/readme');
    assert.equal(res.status, 200);
    assert.equal(res.body.name, 'README.md');
    assert.equal(res.body.content, '# Hello\nworld\n');
    assert.equal(res.body.downloadUrl, 'https://raw.githubusercontent.com/o/r/main/README.md');
});

test('github repos: upstream 404 -> 18001', async () => {
    const res = await request(app).get('/v2/github/repositories/ghost/r/readme');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 18001);
});
