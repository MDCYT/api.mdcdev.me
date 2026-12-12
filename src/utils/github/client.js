const { Octokit } = require("@octokit/rest");

const pkg = require('../../../package.json');
const config = require('../../config');

const fetchWithTimeout = (url, options = {}) => {
    if (!options.signal) {
        options = { ...options, signal: AbortSignal.timeout(config.httpTimeoutMs) };
    }
    return fetch(url, options);
};

const octokit = new Octokit({
    auth: process.env.GITHUB_TOKEN,
    userAgent: `${pkg.name}/${pkg.version}`,
    log: {
        debug: () => {},
        info: () => {},
        warn: console.warn,
        error: console.error
    },
    request: {
        userAgent: `${pkg.name}/${pkg.version}`,
        fetch: fetchWithTimeout,
    }
});

//Maps an Octokit failure to the resource's statusCodeHandler code
function toGithubError(err, notFoundCode) {
    const status = err?.status;
    if (status === 404) return notFoundCode;
    if (status === 429) return 10007;
    if (status === 403 && String(err?.response?.headers?.['x-ratelimit-remaining']) === '0') return 10007;
    return 502;
}

module.exports = {
    octokit,
    toGithubError,
};
