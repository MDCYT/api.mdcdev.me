#!/usr/bin/env node
/**
 * HTTP smoke checks against a running instance of the API.
 *
 * Env:
 *   SMOKE_BASE_URL    target base URL (default http://localhost:4310)
 *   SMOKE_MODE        "local" (default, all checks) | "remote" (GET + OPTIONS only)
 *   SMOKE_RATE_LIMIT  "1" (local only) also bursts 61 GETs to verify rate limiting
 */

const BASE_URL = (process.env.SMOKE_BASE_URL || 'http://localhost:4310').replace(/\/+$/, '');
const MODE = (process.env.SMOKE_MODE || 'local').toLowerCase();
const RATE_LIMIT_CHECK = process.env.SMOKE_RATE_LIMIT === '1' && MODE === 'local';

const DEFAULT_TIMEOUT_MS = 30000;

// { method, path, expect, contentType?, headers?, body?, timeoutMs?, knownIssue? }
const CHECKS = [
    // --- core ---
    { method: 'GET', path: '/', expect: [200] },
    { method: 'GET', path: '/health', expect: [200] },
    { method: 'GET', path: '/nonexistent', expect: [404] },
    {
        method: 'OPTIONS',
        path: '/v2/peruserver/trucky/webhook',
        expect: [204],
        headers: {
            Origin: 'https://example.com',
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'content-type',
        },
    },

    // --- discord v2 ---
    { method: 'GET', path: '/v2/discord', expect: [200] },
    { method: 'GET', path: '/v2/discord/users/1103388964485869609', expect: [200] },
    { method: 'GET', path: '/v2/discord/users/1103388964485869609/avatar', expect: [302] },
    { method: 'GET', path: '/v2/discord/guilds/949096817050648636', expect: [200] },
    { method: 'GET', path: '/v2/discord/invites/dae', expect: [200, 404] },
    { method: 'GET', path: '/v2/discord/applications/1145470626178535625', expect: [200] },
    { method: 'GET', path: '/v2/discord/experiments', expect: [200] },
    { method: 'GET', path: '/v2/discord/experiments/guilds', expect: [200] },
    { method: 'GET', path: '/v2/discord/experiments/users', expect: [200] },

    // --- discord v1 ---
    { method: 'GET', path: '/v1/users/1103388964485869609', expect: [200] },
    { method: 'GET', path: '/v1/guilds/949096817050648636', expect: [200] },
    { method: 'GET', path: '/v1/invites/dae', expect: [200, 404] },
    { method: 'GET', path: '/v1/applications/1145470626178535625', expect: [200] },
    { method: 'GET', path: '/v1/experiments', expect: [200] },

    // --- github ---
    { method: 'GET', path: '/v2/github/users/mdcyt', expect: [200] },
    { method: 'GET', path: '/v2/github/users/mdcyt/avatar', expect: [302] },
    { method: 'GET', path: '/v2/github/users/mdcyt/repositories', expect: [200] },
    { method: 'GET', path: '/v2/github/users/mdcyt/followers', expect: [200] },
    { method: 'GET', path: '/v2/github/repositories/mdcyt/api.mdcdev.me', expect: [200] },
    { method: 'GET', path: '/v2/github/repositories/mdcyt/api.mdcdev.me/languages', expect: [200] },

    // --- sunat ---
    { method: 'GET', path: '/v2/sunat/ruc/123', expect: [400] },
    {
        method: 'GET',
        path: '/v2/sunat/ruc/20100070970',
        expect: [404],
        knownIssue: 'SUNAT behind Cloudflare challenge',
    },

    // --- avatar generator ---
    { method: 'GET', path: '/v2/avatar-generator/MDC', expect: [200], contentType: 'image/png' },
    { method: 'GET', path: '/v1/avatar-generator/MDC', expect: [200], contentType: 'image/png' },

    // --- cameras ---
    { method: 'GET', path: '/v2/peru/cameras', expect: [200] },
    { method: 'GET', path: '/v2/peru/cameras/1.m3u8', expect: [302] },

    // --- twitter ---
    { method: 'GET', path: '/v2/twitter/users/mdc_dev', expect: [200] },
    { method: 'GET', path: '/v2/twitter/tweets/1756031350723821514', expect: [200], knownIssue: 'tweet id returns upstream 404 (session itself works)' },

    // --- peru (read-only) ---
    { method: 'GET', path: '/v2/peru/igp/earthquakes', expect: [200] },
    { method: 'GET', path: '/v2/peru/igp/earthquakes/latest', expect: [200, 404] },
    { method: 'GET', path: '/v2/peru/igp/earthquakes/significant', expect: [200] },
    { method: 'GET', path: '/v2/peru/igp/status', expect: [200] },
    { method: 'GET', path: '/v2/peru/bomberos/incidentes', expect: [200] },
    { method: 'GET', path: '/v2/peru/bomberos/incidentes/status', expect: [200] },
    { method: 'GET', path: '/v2/peru/indeci/incidentes', expect: [200] },
    { method: 'GET', path: '/v2/peru/indeci/incidentes/status', expect: [200] },
    { method: 'GET', path: '/v2/peru/inei/criminals?limit=5', expect: [200] },
    { method: 'GET', path: '/v2/peru/inei/criminals/stats', expect: [200] },
    { method: 'GET', path: '/v2/peru/inei/criminals/types', expect: [200] },

    // --- trucky (read-only; useDbCache=false avoids cache-table writes) ---
    { method: 'GET', path: '/v2/peruserver/trucky/health', expect: [200] },
    { method: 'GET', path: '/v2/peruserver/trucky/public/companies?limit=5', expect: [200], knownIssue: 'peruserver Supabase upstream suspended (403 "Account Suspended")' },
    { method: 'GET', path: '/v2/peruserver/trucky/public/users/ranking?limit=5', expect: [200], knownIssue: 'peruserver Supabase upstream suspended (403 "Account Suspended")' },
    { method: 'GET', path: '/v2/peruserver/trucky/public/routes?companyId=41407&routesLimit=5', expect: [200], knownIssue: 'peruserver Supabase upstream suspended (403 "Account Suspended")' },
    { method: 'GET', path: '/v2/peruserver/trucky/live-jobs/summary?useDbCache=false', expect: [200], timeoutMs: 90000, knownIssue: 'peruserver Supabase upstream suspended (403 "Account Suspended")' },
    { method: 'GET', path: '/v2/peruserver/trucky/live-jobs/jobs?useDbCache=false&perPage=5', expect: [200], timeoutMs: 90000, knownIssue: 'peruserver Supabase upstream suspended (403 "Account Suspended")' },

    // --- local-only POSTs (rejected before any side effect) ---
    {
        method: 'POST',
        path: '/v2/peru/igp/earthquakes/update',
        expect: [401],
        localOnly: true,
    },
    {
        method: 'POST',
        path: '/v2/peru/indeci/incidentes/deduplicate',
        expect: [401],
        localOnly: true,
    },
    {
        method: 'POST',
        path: '/v2/peruserver/trucky/webhook',
        expect: [400],
        headers: { 'Content-Type': 'text/plain' },
        body: 'not json',
        localOnly: true,
    },
];

const pad = (value, length) => String(value).padEnd(length).slice(0, length);

async function runCheck(check) {
    const started = Date.now();
    const url = `${BASE_URL}${check.path}`;
    try {
        const res = await fetch(url, {
            method: check.method,
            redirect: 'manual',
            headers: check.headers,
            body: check.body,
            signal: AbortSignal.timeout(check.timeoutMs || DEFAULT_TIMEOUT_MS),
        });
        const ms = Date.now() - started;
        await res.arrayBuffer().catch(() => {});
        const statusOk = check.expect.includes(res.status);
        let note = '';
        let ok = statusOk;
        if (statusOk && check.contentType) {
            const actual = res.headers.get('content-type') || '';
            if (!actual.startsWith(check.contentType)) {
                ok = false;
                note = `content-type ${actual || '(none)'}`;
            }
        }
        if (!statusOk) note = `expected ${check.expect.join('/')}`;
        return { check, ok, status: res.status, ms, note, headers: res.headers };
    } catch (error) {
        return {
            check,
            ok: false,
            status: 'ERR',
            ms: Date.now() - started,
            note: String(error && error.cause ? error.cause : error).slice(0, 80),
            headers: null,
        };
    }
}

async function main() {
    console.log(`Smoke mode=${MODE} base=${BASE_URL}`);
    const checks = MODE === 'remote' ? CHECKS.filter((c) => !c.localOnly) : CHECKS;
    const results = [];
    for (const check of checks) {
        const result = await runCheck(check);
        results.push(result);
        const mark = result.ok ? 'OK  ' : (result.check.knownIssue ? 'WARN' : 'FAIL');
        let note = result.note || '';
        if (result.check.knownIssue) {
            note = note ? `${note} (${result.check.knownIssue})` : result.check.knownIssue;
        }
        console.log(
            `${mark} ${pad(result.check.method, 7)} ${pad(result.check.path, 62)} ${pad(result.status, 5)} ${pad(`${result.ms}ms`, 8)} ${note}`
        );
    }

    let failed = results.filter((r) => !r.ok && !r.check.knownIssue);
    let knownFailed = results.filter((r) => !r.ok && r.check.knownIssue);

    if (RATE_LIMIT_CHECK) {
        const path = '/v2/discord/experiments';
        let last;
        for (let i = 0; i < 61; i += 1) {
            last = await runCheck({ method: 'GET', path, expect: [200, 429] });
        }
        const hasHeaders = last.headers
            && (last.headers.get('ratelimit-limit') !== null || last.headers.get('ratelimit-remaining') !== null);
        const ok = last.status === 429 && hasHeaders;
        console.log(
            `${ok ? 'OK  ' : 'FAIL'} ${pad('GET', 7)} ${pad(`${path} x61`, 62)} ${pad(last.status, 5)} ${pad(`${last.ms}ms`, 8)} ${ok ? 'rate limited' : 'expected 429 + RateLimit-* headers'}`
        );
        if (!ok) failed.push(last);
    }

    console.log(`\n${results.length} checks, ${results.filter((r) => r.ok).length} ok, ${knownFailed.length} known-issue, ${failed.length} failed`);
    process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((error) => {
    console.error('smoke failed:', error);
    process.exit(1);
});
