const env = process.env;

const nodeEnv = env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

function parseBoolean(value, defaultValue) {
    if (value === undefined || value === null || value === '') return defaultValue;
    const normalized = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return defaultValue;
}

function parseSampleRate(value) {
    const parsed = parseFloat(value);
    if (!Number.isFinite(parsed)) return 1.0;
    return Math.min(1, Math.max(0, parsed));
}

function parseTrustProxy(value) {
    if (value === undefined || value === null || value === '') {
        return 'loopback, linklocal, uniquelocal';
    }
    const normalized = String(value).trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
    if (/^\d+$/.test(normalized)) return Number(normalized);
    return value;
}

const config = Object.freeze({
    port: parseInt(env.PORT, 10) || 3000,
    nodeEnv,
    isProduction,
    isTest,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    internalApiKey: env.INTERNAL_API_KEY || '',
    rapidApiProxySecret: env.RAPIDAPI_PROXY_SECRET || '',
    rateLimitEnabled: parseBoolean(env.RATE_LIMIT_ENABLED, true),
    backgroundJobsEnabled: parseBoolean(env.BACKGROUND_JOBS_ENABLED, !isTest),
    redisUrl: env.REDIS_URL || '',
    redisCommandTimeoutMs: parseInt(env.REDIS_COMMAND_TIMEOUT_MS, 10) || 2000,
    disabledRoutes: (env.DISABLED_ROUTES || '')
        .split(',')
        .map((route) => route.trim())
        .filter(Boolean),
    jsonBodyLimit: '2mb',
    httpTimeoutMs: parseInt(env.OUTBOUND_HTTP_TIMEOUT_MS, 10) || 15000,
    sentry: Object.freeze({
        dsn: env.SENTRY_DSN || '',
        environment: env.ENVIRONMENT || env.NODE_ENV || 'production',
        tracesSampleRate: parseSampleRate(env.SENTRY_TRACES_SAMPLE_RATE),
        profileSessionSampleRate: parseSampleRate(env.SENTRY_PROFILE_SESSION_SAMPLE_RATE),
    }),
});

module.exports = config;
