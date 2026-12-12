const Sentry = require('@sentry/node');
const config = require('../config');
const pkg = require('../../package.json');

const sentryEnabled = Boolean(config.sentry.dsn) && !config.isTest && process.env.ENVIRONMENT !== 'development';

if (sentryEnabled) {
    const { nodeProfilingIntegration } = require('@sentry/profiling-node');
    Sentry.init({
        dsn: config.sentry.dsn,
        environment: config.sentry.environment,
        release: `${pkg.name}@${pkg.version}`,
        integrations: [nodeProfilingIntegration()],
        tracesSampleRate: config.sentry.tracesSampleRate,
        profileSessionSampleRate: config.sentry.profileSessionSampleRate,
        profileLifecycle: 'trace',
        sendDefaultPii: false,
    });
}

module.exports = {
    Sentry,
    sentryEnabled,
};
