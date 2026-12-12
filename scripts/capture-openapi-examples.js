// Captures live JSON responses for each GET operation marked with `x-sample`
// into src/openapi/examples/<operationId>.json. Read-only, ≥300 ms between calls.
// Usage: BASE_URL=http://localhost:4318 node scripts/capture-openapi-examples.js
require('../src/load-env');
const { writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const BASE_URL = process.env.BASE_URL || 'http://localhost:4318';
const OUT_DIR = join(__dirname, '../src/openapi/examples');

const SECRETS = [
    process.env.TOYHOUSE_SESSION_COOKIE,
    process.env.TWITTER_AUTH_TOKEN,
    process.env.TWITTER_CT0,
    process.env.GITHUB_TOKEN,
    process.env.API_KEY,
    process.env.TRUCKY_WEBHOOK_SECRET,
].filter(Boolean);

// Third-party emails from public profiles are not committed to the repo
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const redactEmails = (text) => text.replace(EMAIL_RE, (m) => (m.toLowerCase().endsWith('@mdcdev.me') ? m : 'user@example.com'));

function truncate(value) {
    if (typeof value === 'string') value = redactEmails(value);
    if (Array.isArray(value)) return value.slice(0, 3).map(truncate);
    if (typeof value === 'string') return value.length > 500 ? `${value.slice(0, 500)}…` : value;
    if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) out[k] = truncate(v);
        return out;
    }
    return value;
}

function checkSecrets(text, id) {
    for (const secret of SECRETS) {
        if (secret && text.includes(secret)) {
            console.error(`ABORT: response for ${id} contains a secret value`);
            process.exit(1);
        }
    }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
    const { getRawPaths } = require('../src/openapi');
    mkdirSync(OUT_DIR, { recursive: true });
    let captured = 0;
    let fixture = 0;
    let skipped = 0;
    for (const item of Object.values(getRawPaths())) {
        const op = item.get;
        if (!op) continue;
        if (op['x-example-source'] === 'fixture') {
            fixture += 1;
            continue;
        }
        const sample = op['x-sample'];
        if (!sample || !sample.path) {
            skipped += 1;
            continue;
        }
        const url = BASE_URL + sample.path;
        try {
            const res = await fetch(url, { headers: { Accept: 'application/json' } });
            const text = await res.text();
            checkSecrets(text, op.operationId);
            if (res.status !== 200 || !res.headers.get('content-type')?.includes('json')) {
                console.log(`skip ${op.operationId} ${sample.path} -> ${res.status}`);
                skipped += 1;
            } else {
                writeFileSync(join(OUT_DIR, `${op.operationId}.json`), JSON.stringify(truncate(JSON.parse(text)), null, 2));
                console.log(`ok   ${op.operationId} ${sample.path}`);
                captured += 1;
            }
        } catch (err) {
            console.log(`fail ${op.operationId} ${sample.path}: ${err.message}`);
            skipped += 1;
        }
        await sleep(300);
    }
    console.log(`done: ${captured} captured, ${fixture} fixture-marked, ${skipped} skipped`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
