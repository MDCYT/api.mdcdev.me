require('./helpers/setup');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freshScheduler(enabled) {
    if (enabled) {
        process.env.BACKGROUND_JOBS_ENABLED = 'true';
    } else {
        process.env.BACKGROUND_JOBS_ENABLED = 'false';
    }
    for (const mod of ['../src/config', '../src/utils/scheduler']) {
        delete require.cache[require.resolve(mod)];
    }
    const scheduler = require('../src/utils/scheduler');
    process.env.BACKGROUND_JOBS_ENABLED = 'false';
    return scheduler;
}

describe('scheduler', () => {
    it('does not run jobs when disabled', async () => {
        const { scheduleJob, scheduleOnce, stopAllJobs } = freshScheduler(false);
        let called = 0;
        scheduleJob('disabled-job', () => { called += 1; }, 10);
        scheduleOnce('disabled-once', () => { called += 1; }, 10);
        await sleep(60);
        assert.equal(called, 0);
        stopAllJobs();
    });

    it('runs immediately, catches errors and stopAllJobs clears timers', async () => {
        const { scheduleJob, scheduleOnce, stopAllJobs } = freshScheduler(true);
        let calls = 0;
        scheduleJob('ok-job', () => { calls += 1; }, 40);
        assert.equal(calls, 1);

        let boom = 0;
        scheduleJob('err-job', () => { boom += 1; throw new Error('boom'); }, 40);
        assert.equal(boom, 1);

        let once = 0;
        scheduleOnce('once-job', () => { once += 1; }, 5);
        await sleep(30);
        assert.equal(once, 1);

        scheduleJob('ok-job', () => { calls += 100; }, 40);
        await sleep(50);
        const callsAfterDedupe = calls;
        assert.ok(callsAfterDedupe >= 1 && callsAfterDedupe < 50);

        stopAllJobs();
        const frozen = calls;
        await sleep(80);
        assert.equal(calls, frozen);
    });
});
