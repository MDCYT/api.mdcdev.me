const { Cache } = require('../cache');
const { withTwitterClient, isNotFoundError } = require('./client');
const { normalizeTweet, normalizeUser } = require('./normalizers');

// Keep exact same cache prefixes and TTLs as the previous implementation
const tweetsCache = new Cache('twitter-tweets', 0, 60 * 60 * 24 * 30);
const tweetsRetweetsCache = new Cache('twitter-retweets-tweets', 0, 60 * 60 * 24 * 30);

const userCache = new Cache('twitter-users', 0, 60 * 60 * 24 * 1.5);
const userTweetsCache = new Cache('twitter-users-tweets', 0, 60 * 60 * 6);
const userRepliesCache = new Cache('twitter-users-replies', 0, 60 * 60 * 6);
const userFollowersCache = new Cache('twitter-users-followers', 0, 60 * 60 * 6);
const userFollowingsCache = new Cache('twitter-users-followings', 0, 60 * 60 * 6);
const userHighlightsCache = new Cache('twitter-users-highlights', 0, 60 * 60 * 6);
const userSubscriptionsCache = new Cache('twitter-users-subscriptions', 0, 60 * 60 * 6);

function extractCachedList(cached, fallbackKey) {
    if (!cached) return null;
    if (Array.isArray(cached)) return cached;
    if (Array.isArray(cached.list)) return cached.list;
    if (fallbackKey && Array.isArray(cached[fallbackKey])) return cached[fallbackKey];
    return null;
}

async function getTweet(id) {
    const cached = await tweetsCache.get(id);
    if (cached) {
        return normalizeTweet(cached);
    }

    try {
        const details = await withTwitterClient((client) => client.tweets.get(id));
        const normalized = normalizeTweet(details);
        if (!normalized) return null;

        await tweetsCache.set(id, normalized);
        return normalized;
    } catch (err) {
        if (isNotFoundError(err)) return null;
        throw err;
    }
}

async function getTweetWithQuoted(id, maxQuotedDepth = 3, currentDepth = 0, visited = new Set()) {
    const tweet = await getTweet(id);
    if (!tweet) return null;

    const result = { ...tweet };
    visited.add(result.id);

    const quotedRef = result.quoted;
    if (quotedRef) {
        const quotedId = typeof quotedRef === 'string' ? quotedRef : quotedRef.id;

        if (currentDepth < maxQuotedDepth && quotedId && !visited.has(quotedId)) {
            let resolvedQuoted = null;
            try {
                resolvedQuoted = await getTweetWithQuoted(quotedId, maxQuotedDepth, currentDepth + 1, new Set(visited));
            } catch {
                resolvedQuoted = typeof quotedRef === 'object' ? { ...quotedRef } : null;
            }

            result.quotedID = quotedId;
            if (resolvedQuoted) {
                result.quoted = resolvedQuoted;
            } else if (typeof quotedRef === 'object') {
                result.quoted = quotedRef;
            } else {
                delete result.quoted;
            }
        } else {
            result.quotedID = quotedId || quotedRef;
            delete result.quoted;
        }
    } else {
        delete result.quoted;
    }

    return result;
}

async function getTweetRetweeters(id, count = 100) {
    const cached = await tweetsRetweetsCache.get(id);
    const cachedList = extractCachedList(cached, 'users');
    if (cachedList !== null) {
        return cachedList.map(normalizeUser).filter(Boolean);
    }

    const timeline = await withTwitterClient((client) => client.tweets.retweeters(id, { count }));
    if (!timeline) return null;

    const users = (timeline.users || []).map(normalizeUser).filter(Boolean);
    await tweetsRetweetsCache.set(id, {
        list: users,
        nextCursor: timeline.nextCursor ?? null,
        previousCursor: timeline.previousCursor ?? null,
    });
    return users;
}

async function getUser(username) {
    const key = username.toLowerCase();
    const cached = await userCache.get(key);
    if (cached) {
        return normalizeUser(cached);
    }

    try {
        const details = await withTwitterClient((client) => client.users.getByUsername(key));
        const normalized = normalizeUser(details);
        if (!normalized) return null;

        await userCache.set(key, normalized);
        return normalized;
    } catch (err) {
        if (isNotFoundError(err)) return null;
        throw err;
    }
}

async function getUserTweets(username, count = 20) {
    const key = username.toLowerCase();
    const cached = await userTweetsCache.get(key);
    const cachedList = extractCachedList(cached, 'tweets');
    if (cachedList !== null) {
        return cachedList.map(normalizeTweet).filter(Boolean);
    }

    const timeline = await withTwitterClient((client) => client.users.tweets(key, { count }));
    if (!timeline) return null;

    const tweets = (timeline.tweets || []).map(normalizeTweet).filter(Boolean);
    await userTweetsCache.set(key, {
        list: tweets,
        nextCursor: timeline.nextCursor ?? null,
        previousCursor: timeline.previousCursor ?? null,
    });
    return tweets;
}

async function getUserReplies(username, count = 20) {
    const key = username.toLowerCase();
    const cached = await userRepliesCache.get(key);
    const cachedList = extractCachedList(cached, 'tweets');
    if (cachedList !== null) {
        return cachedList.map(normalizeTweet).filter(Boolean);
    }

    const timeline = await withTwitterClient((client) => client.users.repliesOnly(key, { count }));
    if (!timeline) return null;

    const tweets = (timeline.tweets || []).map(normalizeTweet).filter(Boolean);
    await userRepliesCache.set(key, {
        list: tweets,
        nextCursor: timeline.nextCursor ?? null,
        previousCursor: timeline.previousCursor ?? null,
    });
    return tweets;
}

async function getUserFollowers(username, count = 100) {
    const key = username.toLowerCase();
    const cached = await userFollowersCache.get(key);
    const cachedList = extractCachedList(cached, 'users');
    if (cachedList !== null) {
        return cachedList.map(normalizeUser).filter(Boolean);
    }

    const timeline = await withTwitterClient((client) => client.users.followers(key, { count }));
    if (!timeline) return null;

    const users = (timeline.users || []).map(normalizeUser).filter(Boolean);
    await userFollowersCache.set(key, {
        list: users,
        nextCursor: timeline.nextCursor ?? null,
        previousCursor: timeline.previousCursor ?? null,
    });
    return users;
}

async function getUserFollowing(username, count = 100) {
    const key = username.toLowerCase();
    const cached = await userFollowingsCache.get(key);
    const cachedList = extractCachedList(cached, 'users');
    if (cachedList !== null) {
        return cachedList.map(normalizeUser).filter(Boolean);
    }

    const timeline = await withTwitterClient((client) => client.users.following(key, { count }));
    if (!timeline) return null;

    const users = (timeline.users || []).map(normalizeUser).filter(Boolean);
    await userFollowingsCache.set(key, {
        list: users,
        nextCursor: timeline.nextCursor ?? null,
        previousCursor: timeline.previousCursor ?? null,
    });
    return users;
}

async function getUserMedia(username, count = 20) {
    const key = username.toLowerCase();
    const timeline = await withTwitterClient((client) => client.users.userMedia(key, { count }));
    if (!timeline) return null;

    return (timeline.tweets || []).map(normalizeTweet).filter(Boolean);
}

async function getUserHighlights(username, count = 20) {
    const key = username.toLowerCase();
    const cached = await userHighlightsCache.get(key);
    const cachedList = extractCachedList(cached, 'tweets');
    if (cachedList !== null) {
        return cachedList.map(normalizeTweet).filter(Boolean);
    }

    const timeline = await withTwitterClient((client) => client.users.highlights(key, { count }));
    if (!timeline) return null;

    const tweets = (timeline.tweets || []).map(normalizeTweet).filter(Boolean);
    await userHighlightsCache.set(key, {
        list: tweets,
        nextCursor: timeline.nextCursor ?? null,
        previousCursor: timeline.previousCursor ?? null,
    });
    return tweets;
}

async function getUserSubscriptions(username, count = 20) {
    const key = username.toLowerCase();
    const cached = await userSubscriptionsCache.get(key);
    const cachedList = extractCachedList(cached, 'users');
    if (cachedList !== null) {
        return cachedList.map(normalizeUser).filter(Boolean);
    }

    const timeline = await withTwitterClient((client) => client.users.subscriptions(key, { count }));
    if (!timeline) return null;

    const users = (timeline.users || []).map(normalizeUser).filter(Boolean);
    await userSubscriptionsCache.set(key, {
        list: users,
        nextCursor: timeline.nextCursor ?? null,
        previousCursor: timeline.previousCursor ?? null,
    });
    return users;
}

module.exports = {
    getTweet,
    getTweetWithQuoted,
    getTweetRetweeters,
    getUser,
    getUserTweets,
    getUserReplies,
    getUserFollowers,
    getUserFollowing,
    getUserMedia,
    getUserHighlights,
    getUserSubscriptions,
};
