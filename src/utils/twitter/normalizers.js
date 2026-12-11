/**
 * Normalizes Emusks models into a hybrid format that preserves backward
 * compatibility with legacy Rettiwt-API consumers while also exposing the
 * richer extended fields returned by Emusks.
 */

const MEDIA_TYPE_MAP = {
    photo: 'PHOTO',
    video: 'VIDEO',
    animated_gif: 'GIF',
};

function toTimestamp(dateValue) {
    if (!dateValue) return null;
    const ms = new Date(dateValue).getTime();
    return Number.isNaN(ms) ? null : ms;
}

function normalizeMediaItem(item) {
    if (!item || typeof item !== 'object') return item;

    let directUrl = item.media_url_https || item.url || null;
    const thumbnailUrl = item.media_url_https || item.thumbnailUrl || null;

    const variants = item.video_info?.variants || item.videoInfo?.variants;
    if (Array.isArray(variants) && variants.length > 0) {
        const mp4Variants = variants
            .filter((v) => (v.content_type || v.contentType) === 'video/mp4' && v.url)
            .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

        if (mp4Variants.length > 0) {
            directUrl = mp4Variants[0].url;
        }
    }

    const rawType = (item.rawType || item.type || '').toString().toLowerCase();
    const mappedType = MEDIA_TYPE_MAP[rawType] || item.type || null;

    return {
        ...item,
        id: item.id_str || item.id || null,
        type: mappedType,
        rawType: item.rawType || item.type || null,
        url: directUrl,
        ...(thumbnailUrl && rawType !== 'photo' ? { thumbnailUrl } : {}),
    };
}

function normalizeUser(user) {
    if (!user || typeof user !== 'object' || !user.id) return null;

    const createdAt = user.created_at ?? user.createdAt ?? null;
    const createdAtTimestamp = user.createdAtTimestamp ?? toTimestamp(createdAt);
    const username = user.username ?? user.userName ?? null;
    const name = user.name ?? user.fullName ?? null;
    const profilePicture = user.profile_picture ?? user.profilePicture ?? (
        user.profileImage
            ? {
                url: user.profileImage,
                original: user.profileImage.replace(/_(normal|bigger|mini|x96|200x200|400x400)(\.\w+)$/, '$2'),
                shape: 'Circle',
            }
            : null
    );
    const profileImage = profilePicture?.url || user.profileImage || '';
    const profileBanner = user.banner ?? user.profileBanner ?? null;
    const pinnedTweets = Array.isArray(user.pinned_tweets)
        ? user.pinned_tweets
        : Array.isArray(user.pinnedTweets)
            ? user.pinnedTweets
            : user.pinnedTweet && typeof user.pinnedTweet === 'string'
                ? [user.pinnedTweet]
                : [];
    const pinnedTweet = pinnedTweets[0] ?? (typeof user.pinnedTweet === 'string' ? user.pinnedTweet : null);

    const stats = user.stats ?? null;
    const verification = user.verification ?? {
        verified: Boolean(user.isVerified),
        verified_type: null,
    };

    return {
        // Legacy Rettiwt-compatible fields
        id: user.id,
        userName: username,
        fullName: name,
        createdAt,
        createdAtTimestamp,
        description: user.description ?? '',
        isVerified: Boolean(verification?.verified ?? user.isVerified),
        isProtected: Boolean(user.protected ?? user.isProtected),
        favouritesCount: stats?.likes ?? user.favouritesCount ?? 0,
        followersCount: stats?.followers?.count ?? user.followersCount ?? 0,
        followingsCount: stats?.following ?? user.followingsCount ?? 0,
        statusesCount: stats?.posts ?? user.statusesCount ?? 0,
        mediaCount: stats?.media ?? user.mediaCount ?? 0,
        listedCount: stats?.listed ?? user.listedCount ?? 0,
        location: user.location ?? '',
        pinnedTweet,
        profileBanner,
        profileImage,
        url: user.url ?? null,

        // Extended Emusks fields
        username,
        name,
        banner: profileBanner,
        protected: Boolean(user.protected ?? user.isProtected),
        ...(user.backgroundColor !== undefined ? { backgroundColor: user.backgroundColor } : {}),
        profilePicture,
        stats,
        verification,
        professional: user.professional ?? null,
        pinnedTweets,
        birthdate: user.birthdate ?? {},
        labels: user.labels ?? null,
        misc: user.misc ?? null,
    };
}

function normalizeTweet(tweet) {
    if (!tweet || typeof tweet !== 'object' || tweet.tombstone || !tweet.id) return null;

    const createdAt = tweet.created_at ?? tweet.createdAt ?? null;
    const createdAtTimestamp = tweet.createdAtTimestamp ?? toTimestamp(createdAt);
    const fullText = tweet.text ?? tweet.fullText ?? '';
    const author = normalizeUser(tweet.user ?? tweet.tweetBy);
    const media = Array.isArray(tweet.media) ? tweet.media.map(normalizeMediaItem) : [];

    const rawHashtags = Array.isArray(tweet.hashtags) ? tweet.hashtags : [];
    const rawMentions = Array.isArray(tweet.user_mentions)
        ? tweet.user_mentions
        : Array.isArray(tweet.userMentions)
            ? tweet.userMentions
            : [];
    const rawUrls = Array.isArray(tweet.urls) ? tweet.urls : [];

    const entities = tweet.entities || {
        hashtags: rawHashtags
            .map((h) => (typeof h === 'string' ? h : (h?.text || h?.tag)))
            .filter(Boolean),
        mentionedUsers: rawMentions
            .map((u) => (typeof u === 'string' ? u : (u?.screen_name || u?.username)))
            .filter(Boolean),
        urls: rawUrls
            .map((u) => (typeof u === 'string' ? u : (u?.expanded_url || u?.url)))
            .filter(Boolean),
    };

    const stats = tweet.stats ?? {
        retweets: tweet.retweetCount ?? 0,
        likes: tweet.likeCount ?? 0,
        replies: tweet.replyCount ?? 0,
        quotes: tweet.quoteCount ?? 0,
        bookmarks: tweet.bookmarkCount ?? 0,
        views: tweet.viewCount ?? 0,
    };

    const rawQuoted = tweet.quoting ?? tweet.quoted ?? null;
    const quoted = rawQuoted && typeof rawQuoted === 'object' && !rawQuoted.tombstone
        ? normalizeTweet(rawQuoted)
        : null;

    const rawRetweeted = tweet.retweeting ?? tweet.retweetedTweet ?? null;
    const retweetedTweet = rawRetweeted && typeof rawRetweeted === 'object' && !rawRetweeted.tombstone
        ? normalizeTweet(rawRetweeted)
        : null;

    const result = {
        // Legacy Rettiwt-compatible fields
        id: tweet.id,
        createdAt,
        createdAtTimestamp,
        fullText,
        tweetBy: author,
        entities,
        media,
        likeCount: stats.likes ?? tweet.likeCount ?? 0,
        retweetCount: stats.retweets ?? tweet.retweetCount ?? 0,
        replyCount: stats.replies ?? tweet.replyCount ?? 0,
        quoteCount: stats.quotes ?? tweet.quoteCount ?? 0,
        bookmarkCount: stats.bookmarks ?? tweet.bookmarkCount ?? 0,
        viewCount: stats.views ?? tweet.viewCount ?? 0,
        lang: tweet.lang ?? null,
        conversationId: tweet.conversation_id ?? tweet.conversationId ?? null,
        replyTo: tweet.in_reply_to_status_id ?? tweet.replyTo ?? null,
        ...(quoted ? { quoted } : {}),
        ...(retweetedTweet ? { retweetedTweet } : {}),

        // Extended Emusks fields
        text: fullText,
        isNoteTweet: Boolean(tweet.is_note_tweet ?? tweet.isNoteTweet),
        user: author,
        stats,
        engagement: tweet.engagement ?? null,
        urls: rawUrls,
        hashtags: rawHashtags,
        userMentions: rawMentions,
        inReplyToStatusId: tweet.in_reply_to_status_id ?? tweet.inReplyToStatusId ?? null,
        inReplyToUserId: tweet.in_reply_to_user_id ?? tweet.inReplyToUserId ?? null,
        inReplyToScreenName: tweet.in_reply_to_screen_name ?? tweet.inReplyToScreenName ?? null,
        source: tweet.source ?? null,
        editControl: tweet.edit_control ?? tweet.editControl ?? null,
        card: tweet.card ?? null,
        cardDetails: tweet.card_details ?? tweet.cardDetails ?? null,
        poll: tweet.poll ?? null,
        communityNote: tweet.community_note ?? tweet.communityNote ?? null,
        communityId: tweet.community_id ?? tweet.communityId ?? null,
        limitedActions: tweet.limited_actions ?? tweet.limitedActions ?? [],
        subscriberOnly: Boolean(tweet.subscriber_only ?? tweet.subscriberOnly),
        subscription: tweet.subscription ?? null,
        labels: tweet.labels ?? null,
        visibility: tweet.visibility ?? null,
        cta: tweet.cta ?? null,
        misc: tweet.misc ?? null,
    };

    if (tweet.pinned) result.pinned = true;
    if (tweet.promoted) result.promoted = true;
    if (tweet.ad) result.ad = tweet.ad;
    if (tweet.social_context ?? tweet.socialContext) {
        result.socialContext = tweet.social_context ?? tweet.socialContext;
    }

    return result;
}

module.exports = {
    toTimestamp,
    normalizeMediaItem,
    normalizeUser,
    normalizeTweet,
};
