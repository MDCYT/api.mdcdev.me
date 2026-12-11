const { Router } = require('express');
const router = Router();
const { join } = require('node:path');

const RateLimit = require(join(__basedir, 'utils', 'rate-limit'));
const { statusCodeHandler } = require(join(__basedir, 'utils', 'status-code-handler'));
const { responseHandler } = require(join(__basedir, 'utils', 'utils'));
const { isRateLimitError } = require(join(__basedir, 'utils', 'twitter', 'client'));
const {
    getTweet,
    getTweetWithQuoted,
    getTweetRetweeters,
} = require(join(__basedir, 'utils', 'twitter', 'service'));

const limit = RateLimit(15, 50);

function handleTwitterError(err, res, fallbackCode = 17001) {
    console.error('[twitter/tweets]', err);
    if (isRateLimitError(err)) {
        return statusCodeHandler({ statusCode: 10008 }, res);
    }
    return statusCodeHandler({ statusCode: fallbackCode }, res);
}

function parseMediaIndex(rawNumber) {
    let number = parseInt(rawNumber, 10);
    if (Number.isNaN(number)) number = 1;
    return number - 1 < 0 ? 0 : number - 1;
}

router.get('/:id', limit, async (req, res) => {
    const { id } = req.params;

    // Get max_quoted_depth from query params (default: 3, max: 16, min: 0)
    const parsedMaxDepth = req.query.max_quoted_depth !== undefined
        ? parseInt(req.query.max_quoted_depth, 10)
        : 3;
    let maxQuotedDepth = Number.isNaN(parsedMaxDepth) ? 3 : parsedMaxDepth;
    if (maxQuotedDepth > 16) maxQuotedDepth = 16;
    if (maxQuotedDepth < 0) maxQuotedDepth = 0;

    // Get current depth from query params (kept for compatibility)
    const parsedDepth = parseInt(req.query._depth, 10);
    const currentDepth = Number.isNaN(parsedDepth) || parsedDepth < 0 ? 0 : parsedDepth;

    try {
        const data = await getTweetWithQuoted(id, maxQuotedDepth, currentDepth);
        if (!data?.id) {
            return statusCodeHandler({ statusCode: 17001 }, res);
        }

        return responseHandler(req.headers.accept, res, data, 'tweet');
    } catch (err) {
        return handleTwitterError(err, res, 17001);
    }
});

// Deprecated: Twitter (API) doesn't allow to get the likes of a tweet, for now we will return an empty array
router.get('/:id/likes', limit, (req, res) => {
    return responseHandler(req.headers.accept, res, {
        users: [],
        message: "Twitter (API) doesn't allow to get the likes of a tweet",
    });
});

router.get('/:id/retweets', limit, async (req, res) => {
    const { id } = req.params;

    try {
        const users = await getTweetRetweeters(id);
        if (!users) {
            return statusCodeHandler({ statusCode: 404 }, res);
        }

        return responseHandler(req.headers.accept, res, { users });
    } catch (err) {
        return handleTwitterError(err, res, 17001);
    }
});

router.get('/:id/media', limit, async (req, res) => {
    const { id } = req.params;

    try {
        const data = await getTweet(id);
        if (!data?.id) {
            return statusCodeHandler({ statusCode: 17001 }, res);
        }

        if (!data.media || data.media.length === 0) {
            return responseHandler(req.headers.accept, res, { media: [] });
        }

        return responseHandler(req.headers.accept, res, { media: data.media });
    } catch (err) {
        return handleTwitterError(err, res, 17001);
    }
});

router.get('/:id/media/:number', limit, async (req, res) => {
    const { id } = req.params;
    const index = parseMediaIndex(req.params.number);

    try {
        const data = await getTweet(id);
        if (!data?.id) {
            return statusCodeHandler({ statusCode: 17001 }, res);
        }

        if (!data.media || data.media.length === 0) {
            return responseHandler(req.headers.accept, res, { media: [] });
        }

        return responseHandler(req.headers.accept, res, { media: data.media[index] ?? null });
    } catch (err) {
        return handleTwitterError(err, res, 17001);
    }
});

router.get('/:id/media/:number/preview', limit, async (req, res) => {
    const { id } = req.params;
    const index = parseMediaIndex(req.params.number);

    try {
        const data = await getTweet(id);
        if (!data?.id) {
            return statusCodeHandler({ statusCode: 17001 }, res);
        }

        if (!data.media || data.media.length === 0 || !data.media[index]?.url) {
            return responseHandler(req.headers.accept, res, { media: [] });
        }

        return res.redirect(data.media[index].url);
    } catch (err) {
        return handleTwitterError(err, res, 17001);
    }
});

module.exports = router;
