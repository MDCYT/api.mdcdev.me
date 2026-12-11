const { Router } = require('express');
const router = Router();
const { join } = require('node:path');

const RateLimit = require(join(__basedir, 'utils', 'rate-limit'));
const { statusCodeHandler } = require(join(__basedir, 'utils', 'status-code-handler'));
const { responseHandler } = require(join(__basedir, 'utils', 'utils'));
const { isRateLimitError } = require(join(__basedir, 'utils', 'twitter', 'client'));
const {
    getTweetWithQuoted,
    getUser,
    getUserTweets,
    getUserReplies,
    getUserFollowers,
    getUserFollowing,
    getUserMedia,
    getUserHighlights,
    getUserSubscriptions,
} = require(join(__basedir, 'utils', 'twitter', 'service'));

const limit = RateLimit(15, 50);

function handleTwitterError(err, res, fallbackCode = 15003) {
    console.error('[twitter/users]', err);
    if (isRateLimitError(err)) {
        return statusCodeHandler({ statusCode: 10008 }, res);
    }
    return statusCodeHandler({ statusCode: fallbackCode }, res);
}

const betterTwitterProfileData = async (data) => {
    const profile = { ...data };

    if (!profile.createdAtTimestamp && profile.createdAt) {
        profile.createdAtTimestamp = new Date(profile.createdAt).getTime();
    }

    // Expand pinned tweet if it is a tweet ID string
    if (profile.pinnedTweet && typeof profile.pinnedTweet === 'string') {
        const pinnedTweetId = profile.pinnedTweet;
        let tweet = null;
        try {
            tweet = await getTweetWithQuoted(pinnedTweetId, 3, 0);
        } catch {
            tweet = null;
        }

        if (tweet) {
            const cleanedTweet = { ...tweet };
            delete cleanedTweet.tweetBy;
            delete cleanedTweet.user;
            profile.pinnedTweet = cleanedTweet;
        } else {
            profile.pinnedTweet = null;
        }
        profile.pinnedTweetId = pinnedTweetId;
    }

    return profile;
};

router.get('/:username', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        let data = await getUser(username);
        if (!data?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        data = await betterTwitterProfileData(data);
        return responseHandler(req.headers.accept, res, data, 'user');
    } catch (err) {
        return handleTwitterError(err, res, 15001);
    }
});

router.get('/:username/avatar:ext?', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const data = await getUser(username);
        if (!data?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        const avatarUrl = data.profilePicture?.original
            || (data.profileImage ? data.profileImage.replace('_normal', '') : null);

        if (!avatarUrl) {
            return statusCodeHandler({ statusCode: 404 }, res);
        }

        return res.redirect(avatarUrl);
    } catch (err) {
        return handleTwitterError(err, res, 15001);
    }
});

router.get('/:username/banner:ext?', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const data = await getUser(username);
        if (!data?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        const bannerUrl = data.profileBanner || data.banner;
        if (!bannerUrl) {
            return statusCodeHandler({ statusCode: 15002 }, res);
        }

        return res.redirect(bannerUrl);
    } catch (err) {
        return handleTwitterError(err, res, 15001);
    }
});

router.get('/:username/tweets', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const user = await getUser(username);
        if (!user?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        if (user.statusesCount === 0) {
            return responseHandler(req.headers.accept, res, { tweets: [] }, 'tweets');
        }

        const tweets = await getUserTweets(username, 20);
        if (!tweets) {
            return statusCodeHandler({ statusCode: 15003 }, res);
        }

        return responseHandler(req.headers.accept, res, { tweets }, 'tweets');
    } catch (err) {
        return handleTwitterError(err, res, 15003);
    }
});

router.get('/:username/replies', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const user = await getUser(username);
        if (!user?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        if (user.statusesCount === 0) {
            return responseHandler(req.headers.accept, res, { tweets: [] }, 'tweets');
        }

        const tweets = await getUserReplies(username, 20);
        if (!tweets) {
            return statusCodeHandler({ statusCode: 15003 }, res);
        }

        return responseHandler(req.headers.accept, res, { tweets }, 'tweets');
    } catch (err) {
        return handleTwitterError(err, res, 15003);
    }
});

// Deprecated: Twitter (API) doesn't allow to get the likes of another user, for now we will return an empty array
router.get('/:username/likes', limit, async (req, res) => {
    return responseHandler(
        req.headers.accept,
        res,
        { tweets: [], message: "Twitter (API) doesn't allow to get the likes of a tweet" },
        'tweets',
    );
});

router.get('/:username/followers', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const user = await getUser(username);
        if (!user?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        const users = await getUserFollowers(username, 100);
        if (!users) {
            return statusCodeHandler({ statusCode: 15003 }, res);
        }

        return responseHandler(req.headers.accept, res, { users }, 'users');
    } catch (err) {
        return handleTwitterError(err, res, 15003);
    }
});

router.get('/:username/following', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const user = await getUser(username);
        if (!user?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        const users = await getUserFollowing(username, 100);
        if (!users) {
            return statusCodeHandler({ statusCode: 15003 }, res);
        }

        return responseHandler(req.headers.accept, res, { users }, 'users');
    } catch (err) {
        return handleTwitterError(err, res, 15003);
    }
});

router.get('/:username/media', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const user = await getUser(username);
        if (!user?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        const media = await getUserMedia(username, 20);
        if (!media) {
            return statusCodeHandler({ statusCode: 15003 }, res);
        }

        return responseHandler(req.headers.accept, res, media, 'media');
    } catch (err) {
        return handleTwitterError(err, res, 15003);
    }
});

router.get('/:username/highlights', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const user = await getUser(username);
        if (!user?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        const tweets = await getUserHighlights(username, 20);
        if (!tweets) {
            return statusCodeHandler({ statusCode: 15003 }, res);
        }

        return responseHandler(req.headers.accept, res, { tweets }, 'tweets');
    } catch (err) {
        return handleTwitterError(err, res, 15003);
    }
});

router.get('/:username/subscriptions', limit, async (req, res) => {
    const username = req.params.username.toLowerCase();

    try {
        const user = await getUser(username);
        if (!user?.id) {
            return statusCodeHandler({ statusCode: 15001 }, res);
        }

        const users = await getUserSubscriptions(username, 20);
        if (!users) {
            return statusCodeHandler({ statusCode: 15003 }, res);
        }

        return responseHandler(req.headers.accept, res, { users }, 'users');
    } catch (err) {
        return handleTwitterError(err, res, 15003);
    }
});

module.exports = router;
