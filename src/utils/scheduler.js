const config = require('../config');

const timers = new Map();

function scheduleJob(name, fn, intervalMs, { runImmediately = true } = {}) {
    if (!config.backgroundJobsEnabled) {
        console.log(`[jobs] ${name} deshabilitado (BACKGROUND_JOBS_ENABLED=false)`);
        return;
    }
    if (timers.has(name)) return;

    const wrapped = () => {
        try {
            const result = fn();
            if (result && typeof result.catch === 'function') {
                result.catch((error) => {
                    console.error(`[jobs] ${name} falló:`, error);
                });
            }
        } catch (error) {
            console.error(`[jobs] ${name} falló:`, error);
        }
    };

    if (runImmediately) wrapped();
    const timer = setInterval(wrapped, intervalMs);
    if (typeof timer.unref === 'function') timer.unref();
    timers.set(name, timer);
}

function scheduleOnce(name, fn, delayMs) {
    if (!config.backgroundJobsEnabled) {
        console.log(`[jobs] ${name} deshabilitado (BACKGROUND_JOBS_ENABLED=false)`);
        return;
    }
    if (timers.has(name)) return;

    const timer = setTimeout(() => {
        timers.delete(name);
        try {
            const result = fn();
            if (result && typeof result.catch === 'function') {
                result.catch((error) => {
                    console.error(`[jobs] ${name} falló:`, error);
                });
            }
        } catch (error) {
            console.error(`[jobs] ${name} falló:`, error);
        }
    }, delayMs);
    if (typeof timer.unref === 'function') timer.unref();
    timers.set(name, timer);
}

function stopAllJobs() {
    for (const timer of timers.values()) {
        clearInterval(timer);
        clearTimeout(timer);
    }
    timers.clear();
}

module.exports = {
    scheduleJob,
    scheduleOnce,
    stopAllJobs,
};
