let emusksModulePromise = null;
let clientInstance = null;
let loginPromise = null;
let shutdownHookRegistered = false;

/**
 * Extracts a raw X/Twitter `auth_token` from:
 * - A plain auth_token string (e.g. 40-char hex from x.com cookies)
 * - A raw cookie string containing `auth_token=...`
 * - A legacy Rettiwt base64-encoded cookie string containing `auth_token=...`
 *
 * @param {string | undefined} rawToken
 * @returns {string | null}
 */
function extractAuthToken(rawToken) {
    if (!rawToken || typeof rawToken !== 'string') return null;

    const trimmed = rawToken.trim().replace(/^["']|["']$/g, '');
    if (!trimmed) return null;

    // Plain cookie string containing auth_token=...
    const directMatch = trimmed.match(/(?:^|;\s*)auth_token=([^;\s]+)/i);
    if (directMatch) return directMatch[1];

    // Standard X auth_token (20-50 chars, no spaces or semicolons)
    if (trimmed.length >= 20 && trimmed.length <= 50 && !/[\s;=]/.test(trimmed)) {
        return trimmed;
    }

    // Legacy Rettiwt base64-encoded cookie header
    try {
        const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
        const decodedMatch = decoded.match(/(?:^|;\s*)auth_token=([^;\s]+)/i);
        if (decodedMatch) return decodedMatch[1];
    } catch {
        // Ignore invalid base64
    }

    return trimmed;
}

async function loadEmusks() {
    if (!emusksModulePromise) {
        emusksModulePromise = import('emusks');
    }
    return emusksModulePromise;
}

function registerShutdownHooks(Emusks) {
    if (shutdownHookRegistered) return;
    shutdownHookRegistered = true;

    const cleanup = () => {
        if (typeof Emusks?.close === 'function') {
            Emusks.close().catch(() => {});
        }
    };

    process.once('SIGINT', cleanup);
    process.once('SIGTERM', cleanup);
}

/**
 * Returns an authenticated singleton Emusks client instance.
 * Deduplicates concurrent login calls and supports optional proxy / guest fallback.
 *
 * @param {{ forceRelogin?: boolean }} [options]
 */
async function getTwitterClient(options = {}) {
    const { forceRelogin = false } = options;

    if (forceRelogin) {
        clientInstance = null;
        loginPromise = null;
    }

    if (clientInstance && clientInstance.auth) {
        return clientInstance;
    }

    if (!loginPromise) {
        loginPromise = (async () => {
            const { default: Emusks } = await loadEmusks();
            registerShutdownHooks(Emusks);

            const client = new Emusks();
            const rawToken = process.env.TWITTER_AUTH_TOKEN || process.env.TWITTER_TOKEN;
            const authToken = extractAuthToken(rawToken);
            const proxy = process.env.TWITTER_PROXY || undefined;

            if (authToken) {
                await client.login({
                    auth_token: authToken,
                    ...(proxy ? { proxy } : {}),
                });
            } else {
                console.warn('[twitter/emusks] No TWITTER_AUTH_TOKEN or TWITTER_TOKEN configured; falling back to guest session (limited endpoints).');
                await client.login({
                    type: 'guest',
                    ...(proxy ? { proxy } : {}),
                });
            }

            clientInstance = client;
            return client;
        })().catch((err) => {
            clientInstance = null;
            loginPromise = null;
            throw err;
        });
    }

    return loginPromise;
}

/**
 * Executes an Emusks operation with automatic single re-login retry on 401/403 auth errors.
 *
 * @template T
 * @param {(client: any) => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function withTwitterClient(fn) {
    const client = await getTwitterClient();
    try {
        return await fn(client);
    } catch (err) {
        const isAuthError = err?.status === 401 || err?.status === 403;
        if (isAuthError) {
            const refreshedClient = await getTwitterClient({ forceRelogin: true });
            return await fn(refreshedClient);
        }
        throw err;
    }
}

/**
 * Checks whether an error returned by Emusks represents a rate limit (HTTP 429).
 *
 * @param {any} err
 * @returns {boolean}
 */
function isRateLimitError(err) {
    if (!err) return false;
    if (err.status === 429) return true;
    if (typeof err.message === 'string' && err.message.toLowerCase().includes('rate limit')) return true;
    return false;
}

/**
 * Checks whether an error returned by Emusks indicates a missing user or tweet.
 *
 * @param {any} err
 * @returns {boolean}
 */
function isNotFoundError(err) {
    if (!err) return false;
    if (err.status === 404) return true;
    const msg = typeof err.message === 'string' ? err.message.toLowerCase() : '';
    return msg.includes("couldn't get tweet") || msg.includes("couldn't get user");
}

async function closeTwitterClient() {
    clientInstance = null;
    loginPromise = null;
    if (emusksModulePromise) {
        const { default: Emusks } = await emusksModulePromise;
        if (typeof Emusks?.close === 'function') {
            await Emusks.close();
        }
    }
}

module.exports = {
    extractAuthToken,
    getTwitterClient,
    withTwitterClient,
    isRateLimitError,
    isNotFoundError,
    closeTwitterClient,
};
