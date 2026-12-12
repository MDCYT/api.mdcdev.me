const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');

const SRC = join(__dirname, '..', '..', 'src');
// Cameras builds its own response URLs from req.host/req.protocol — allowed
const EXCLUDED = new Set([join(SRC, 'routes', 'v2', 'peru', 'cameras', 'index.js')]);

function* walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) yield* walk(full);
        else if (entry.name.endsWith('.js')) yield full;
    }
}

test('no source file builds outbound URLs from req host/protocol', () => {
    const offenders = [];
    for (const file of walk(SRC)) {
        if (EXCLUDED.has(file)) continue;
        const src = fs.readFileSync(file, 'utf8');
        if (/req\.get\(\s*['"]host['"]\s*\)/.test(src) || /req\.protocol/.test(src)) {
            offenders.push(file);
        }
    }
    assert.deepEqual(offenders, []);
});
