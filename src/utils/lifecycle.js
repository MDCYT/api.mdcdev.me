const hooks = [];

const HOOK_TIMEOUT_MS = 5000;

function onShutdown(name, fn) {
    hooks.push({ name, fn });
}

async function runShutdownHooks() {
    for (const { name, fn } of hooks) {
        try {
            await Promise.race([
                Promise.resolve().then(() => fn()),
                new Promise((resolve) => setTimeout(resolve, HOOK_TIMEOUT_MS)),
            ]);
        } catch (error) {
            console.warn(`Shutdown hook "${name}" failed:`, error.message);
        }
    }
}

module.exports = {
    onShutdown,
    runShutdownHooks,
};
