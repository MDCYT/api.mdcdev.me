process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_ENABLED = 'false';
process.env.BACKGROUND_JOBS_ENABLED = 'false';
process.env.INTERNAL_API_KEY = 'test-internal-key';
process.env.DISCORD_BOT_TOKEN = 'Bot test-token';
process.env.GITHUB_TOKEN = 'test-gh-token';
process.env.DISABLED_ROUTES = '';

delete process.env.REDIS_URL;
delete process.env.SENTRY_DSN;
delete process.env.RAPIDAPI_PROXY_SECRET;

for (const key of Object.keys(process.env)) {
    if (
        key.startsWith('DB_') ||
        key.startsWith('CF_') ||
        key.startsWith('SUPABASE_') ||
        key.startsWith('NEXT_PUBLIC_SUPABASE_') ||
        key.startsWith('TWITTER_')
    ) {
        delete process.env[key];
    }
}

const nock = require('nock');
nock.disableNetConnect();
nock.enableNetConnect((host) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host));

const { createApp } = require('../../src/app');

module.exports = {
    createApp,
};
