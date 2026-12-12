const axios = require('axios');

const HTTP = require('./HTTP');
const { UserFlags, ApplicationFlags, RoleFlags } = require('./flags');
const { Image } = require('./images');
const { UserPermissions } = require('./permissions');
const { Cache } = require('../cache');
const { sortObject } = require('../utils');

const usersCache = new Cache("discord-users", 0, 60 * 60 * 24)
const guildsCache = new Cache("discord-guilds", 3, 60 * 60 * 3)
const applicationsCache = new Cache("discord-applications", 1, 60 * 60 * 24)
const invitesCache = new Cache("discord-invites", 1, 60 * 60 * 24)
const rolloutsCache = new Cache("discord-rollouts", 4, 60 * 60 * 1)

//Error thrown when a Discord upstream request fails; `code` is the statusCodeHandler code to answer with
class DiscordAPIError extends Error {
    constructor(code, upstreamStatus) {
        super(`Discord upstream error (code ${code}${upstreamStatus ? `, status ${upstreamStatus}` : ''})`);
        this.code = code;
        this.upstreamStatus = upstreamStatus;
    }
}

//Maps an axios failure to the resource's statusCodeHandler code
function toDiscordError(err, notFoundCode) {
    const status = err?.response?.status;
    if (status === 400 || status === 403 || status === 404) return new DiscordAPIError(notFoundCode, status);
    if (status === 401) return new DiscordAPIError(401, status);
    if (status === 429) return new DiscordAPIError(10006, status);
    if (status && status >= 500) return new DiscordAPIError(502, status);
    if (status) return new DiscordAPIError(status, status);
    return new DiscordAPIError(502, null);
}

async function fetchUser(id, { token } = {}) {
    const customToken = Boolean(token);
    if (!customToken) {
        const cached = await usersCache.get(id);
        if (cached) return cached;
    }
    let data;
    try {
        const response = await new HTTP(token || process.env.DISCORD_BOT_TOKEN).get('USER_URL', "path", id);
        data = response.data;
    } catch (err) {
        throw toDiscordError(err, 11001);
    }
    if (!customToken) await usersCache.set(id, data);
    return data;
}

async function fetchGuild(id) {
    const cached = await guildsCache.get(id);
    if (cached) return cached;
    let data;
    try {
        const response = await new HTTP(process.env.DISCORD_BOT_TOKEN).get('GUILD_URL', "path", id);
        data = response.data;
    } catch (err) {
        throw toDiscordError(err, 13001);
    }
    await guildsCache.set(id, data);
    return data;
}

async function fetchInvite(code, { eventId } = {}) {
    const cached = await invitesCache.get(code);
    if (cached) return cached;
    let data;
    try {
        const response = await new HTTP(process.env.DISCORD_BOT_TOKEN).get('INVITE_URL', "path", code, eventId);
        data = response.data;
    } catch {
        try {
            const response = await new HTTP().get('INVITE_URL', "path", code, eventId);
            data = response.data;
        } catch (err) {
            throw toDiscordError(err, 12001);
        }
    }
    //Check if have expires_at
    if (data.expires_at) {
        //Get the difference between the date of when the invite expires and the current date
        let difference = new Date(data.expires_at).getTime() - new Date().getTime();
        //If the difference is less than 0, the invite has expired
        if (difference < 0) {
            throw new DiscordAPIError(12003);
        }
        //If the difference is more than 0, the invite has not expired
        //Set the cache to expire in the difference
        await invitesCache.set(code, data, Math.min(Math.floor(difference / 1000), 86400));
    } else {
        await invitesCache.set(code, data);
    }
    return data;
}

async function fetchApplication(id, { token } = {}) {
    const customToken = Boolean(token);
    if (!customToken) {
        const cached = await applicationsCache.get(id);
        if (cached) return cached;
    }
    let data;
    try {
        const response = await new HTTP(token || process.env.DISCORD_BOT_TOKEN).get('APPLICATION_URL', "path", id);
        data = response.data;
    } catch (err) {
        throw toDiscordError(err, 14001);
    }
    if (!customToken) await applicationsCache.set(id, data);
    return data;
}

async function fetchRollouts() {
    const cached = await rolloutsCache.get('rollouts');
    if (cached) return cached;
    let data;
    try {
        const response = await axios.get('https://experiments.dscrd.workers.dev/experiments');
        data = response.data;
    } catch {
        throw new DiscordAPIError(503);
    }
    await rolloutsCache.set('rollouts', data);
    return data;
}

function formatUserV1(data) {
    data.raw = JSON.parse(JSON.stringify(data))

    //If the user dont have a bot property, add it to the user object
    if (!data.bot) data.bot = false;

    //If the user has a username and discriminator, add it to the user object
    data.tag = `${data.username}#${data.discriminator}`;

    //Show the user's flags
    let flags = new UserFlags(data.public_flags);

    //If system is true, add "SYSTEM" to the flags
    if (data.system) flags.addFlag("SYSTEM");

    //If user has a banner, or a avatar with "a_" in front of it, add "NITRO" to the flags
    if (data.banner || data.avatar?.startsWith("a_")) flags.addFlag("NITRO");

    //If the user have DISCORD_PARTNER or DISCORD_EMPLOYEE, add "NITRO" to the flags
    if ((flags.hasFlag("DISCORD_PARTNER") || flags.hasFlag("DISCORD_EMPLOYEE")) && !flags.hasFlag("NITRO")) flags.addFlag("NITRO");

    //Add the flags to the user object
    data.formedFlags = flags.getFlags();

    //Convert hash of avatar and banner to a url
    //If the banner or avatar starts with "a_", it's animated, so add ".gif" to the end of the url
    let avatar = data.avatar ? new Image("UserAvatar", data.id, data.avatar) : new Image("DefaultUserAvatar", (data.discriminator === "0" || !data.discriminator) ? data.id : data.discriminator, { format: "png" });
    let banner = data.banner ? new Image("UserBanner", data.id, data.banner) : null;

    let avatarURL = avatar.url;
    let bannerURL = banner ? banner.url : null;

    //Add the avatar and banner url to the user object
    data.avatarURL = avatarURL;
    data.bannerURL = bannerURL;

    //Now add a object called "avatarURLs" and bannerURLs to the user object, and add all the sizes of the avatar and banner
    if (avatarURL) data.avatarURLs = avatar.sizes;
    if (bannerURL) data.bannerURLs = banner.sizes;

    //Get with the Discord Snowflake the date of when the user was created
    let date = new Date(parseInt(data.id) / 4194304 + 1420070400000);

    //Add the date to the user object
    data.createdAt = date.toISOString();
    data.createdAtTimestamp = date.getTime();

    //Get all avatar decorations
    if(data.avatar_decoration_data?.asset) data.avatarDecoration = data.avatar_decoration_data?.asset;

    let avatarDecoration = data.avatar_decoration_data?.asset ? new Image("AvatarDecoration", data.avatar_decoration_data.asset, {format: "png"}) : null;

    let avatarDecorationURL = avatarDecoration ? avatarDecoration.url : null;

    data.avatarDecorationURL = avatarDecorationURL;

    if (avatarDecorationURL) data.avatarDecorationURLs = avatarDecoration.sizes;

    delete data.avatar_decoration_data;

    //Rename banner_color to bannerColor
    data.bannerColor = data.banner_color;
    delete data.banner_color;

    //Rename accent_color to accentColor
    data.accentColor = data.accent_color;
    delete data.accent_color;

    //Rename display_name to displayName
    data.displayName = data.display_name;
    delete data.display_name;

    //Rename global_name to globalName
    data.globalName = data.global_name;
    delete data.global_name;

    //Rename public_flags to publicFlags
    data.publicFlags = data.public_flags;
    delete data.public_flags;

    //Rename bot to isBot
    data.isBot = Boolean(data.bot);
    delete data.bot;

    //Rename system to isSystem
    data.isSystem = Boolean(data.system);
    delete data.system;

    //Rename premium_type to premiumType
    data.premiumType = data.premium_type ? data.premium_type : 0;
    delete data.premium_type;

    //Order all properties in the user object alphabetically, except for the id
    data = Object.fromEntries(Object.entries(data).sort(([a], [b]) => a.localeCompare(b)));

    return data;
}

function formatUserV2(data) {
    data.raw = JSON.parse(JSON.stringify(data))

    if (!data.bot) data.bot = false;

    data.tag = `${data.username}#${data.discriminator}`;

    let flags = new UserFlags(data.public_flags);

    const conditions = {
        dataSystem: data.system,
        dataBannerOrAvatar: data.banner || data.avatar?.startsWith("a_"),
        discordPartnerOrEmployee: (flags.hasFlag("DISCORD_PARTNER") || flags.hasFlag("DISCORD_EMPLOYEE")) && !flags.hasFlag("NITRO")
    };

    const mappedFlags = {
        dataSystem: "SYSTEM",
        dataBannerOrAvatar: "NITRO",
        discordPartnerOrEmployee: "NITRO"
    };

    Object.keys(conditions).forEach(key => {
        if (conditions[key]) {
            flags.addFlag(mappedFlags[key]);
        }
    });

    data.formedFlags = flags.getFlags();

    let avatar = data.avatar ? new Image("UserAvatar", data.id, data.avatar) : new Image("DefaultUserAvatar", (data.discriminator === "0" || !data.discriminator) ? data.id : data.discriminator, { format: "png" });
    let banner = data.banner ? new Image("UserBanner", data.id, data.banner) : null;

    let avatarURL = avatar.url;
    let bannerURL = banner ? banner.url : null;

    data.avatarURL = avatarURL;
    data.bannerURL = bannerURL;

    if (avatarURL) data.avatarURLs = avatar.sizes;
    if (bannerURL) data.bannerURLs = banner.sizes;

    let date = new Date(parseInt(data.id) / 4194304 + 1420070400000);

    data.createdAt = date.toISOString();
    data.createdAtTimestamp = date.getTime();

    if(data.avatar_decoration_data?.asset) data.avatarDecoration = data.avatar_decoration_data?.asset;

    let avatarDecoration = data.avatar_decoration_data?.asset ? new Image("AvatarDecoration", data.avatar_decoration_data.asset, {format: "png"}) : null;

    let avatarDecorationURL = avatarDecoration ? avatarDecoration.url : null;

    data.avatarDecorationURL = avatarDecorationURL;

    if (avatarDecorationURL) data.avatarDecorationURLs = avatarDecoration.sizes;

    delete data.avatar_decoration_data;

    let clanBadge = data.clan ? new Image("ClanBadge", data.clan.identity_guild_id, data.clan.badge) : null;

    let clanBadgeURL = clanBadge ? clanBadge.url : null;

    data.clanBadgeURL = clanBadgeURL;

    data.clanBadgeURLs = clanBadge ? clanBadge.sizes : null;

    return data;
}

async function formatGuildV1(data) {
    if(data.emojis) {
        data.emojis.forEach(emoji => {
            emoji.isRequiredColons = emoji.require_colons;
            delete emoji.require_colons;

            emoji.isManagedByIntegration = emoji.managed;
            delete emoji.managed;

            emoji.URL = new Image("CustomEmoji", emoji.id, { format: emoji.animated ? "gif" : "png" }).url;
            emoji.URLs = new Image("CustomEmoji", emoji.id, { format: emoji.animated ? "gif" : "png" }).sizes;

            let date = new Date(parseInt(emoji.id) / 4194304 + 1420070400000);
            emoji.createdAt = date;
            emoji.createdTimestamp = date.getTime();
        });
    }

    if(data.stickers) {
        data.stickers.forEach(sticker => {
            sticker.formatType = sticker.format_type;
            delete sticker.format_type;

            sticker.guildId = sticker.guild_id;
            delete sticker.guild_id;

            sticker.isAvailable = sticker.available;
            delete sticker.available;

            let date = new Date(parseInt(sticker.id) / 4194304 + 1420070400000);
            sticker.createdAt = date;
            sticker.createdTimestamp = date.getTime();

            sticker.URL = new Image("Sticker", sticker.id, { format: "png" }).url;
            sticker.URLs = new Image("Sticker", sticker.id, { format: "png" }).sizes;
        });
    }

    if(data.roles) {
        data.roles.forEach(async role => {
            let date = new Date(parseInt(role.id) / 4194304 + 1420070400000);
            role.createdAt = date;
            role.createdTimestamp = date.getTime();

            role.isHoisted = role.hoist;
            delete role.hoist;

            role.isManaged = role.managed;
            delete role.managed;

            role.isMentionable = role.mentionable;
            delete role.mentionable;

            role.unicodeEmoji = role.unicode_emoji;
            delete role.unicode_emoji;

            role.colorHex = role.color ? `#${role.color.toString(16).padStart(6, '0')}` : null;
            role.colorRGB = role.color ? `rgb(${role.color >> 16}, ${(role.color >> 8) & 0xFF}, ${role.color & 0xFF})` : null;

            role.publicFlags = role.flags;
            role.flags = new RoleFlags(role.flags).getFlags();

            role.publicPermissions = role.permissions;
            role.permissions = new UserPermissions(BigInt(role.permissions)).getPermissions();

            if(role.tags) {

                role.tags.botId = role.tags.bot_id;
                delete role.tags.bot_id;

                role.tags.integrationId = role.tags.integration_id;
                delete role.tags.integration_id;

                role.tags.premiumSubscriber = role.tags.premium_subscriber;
                delete role.tags.premium_subscriber;
            }
        });
    }

    data.approximateMemberCount = data.approximate_member_count;
    delete data.approximate_member_count;

    data.approximatePresenceCount = data.approximate_presence_count;
    delete data.approximate_presence_count;

    data.AFKChannelID = data.afk_channel_id;
    delete data.afk_channel_id;

    data.AFKTimeout = data.afk_timeout;
    delete data.afk_timeout;

    data.applicationId = data.application_id;
    delete data.application_id;

    if(data.banner) {
        data.bannerURL = new Image("GuildBanner", data.id, data.banner).url;
        data.bannerURLs = new Image("GuildBanner", data.id, data.banner).sizes;
    }

    data.defaultMessageNotifications = data.default_message_notifications;
    delete data.default_message_notifications;

    data.discoverySplash = data.discovery_splash;
    delete data.discovery_splash;
    if(data.discoverySplash) {
        data.discoverySplashURL = new Image("GuildDiscoverySplash", data.id, data.discoverySplash).url;
        data.discoverySplashURLs = new Image("GuildDiscoverySplash", data.id, data.discoverySplash).sizes;
    }

    data.explicitContentFilter = data.explicit_content_filter ? data.explicit_content_filter : 0;
    delete data.explicit_content_filter;

    data.homeHeader = data.home_header;
    delete data.home_header;

    if(data.homeHeader){
        data.homeHeaderURL = new Image("GuildHomeHeader", data.id, data.homeHeader).url;
        data.homeHeaderURLs = new Image("GuildHomeHeader", data.id, data.homeHeader).sizes;
    }

    data.hubType = data.hub_type;
    delete data.hub_type;

    if(data.icon) {
        data.iconURL = new Image("GuildIcon", data.id, data.icon).url;
        data.iconURLs = new Image("GuildIcon", data.id, data.icon).sizes;
    }

    data.latestOnboardingQuestionId = data.latest_onboarding_question_id;
    delete data.latest_onboarding_question_id;

    data.maxMembers = data.max_members ? data.max_members : 1;
    delete data.max_members;

    data.maxPresences = data.max_presences ? data.max_presences : data.maxMembers;
    delete data.max_presences;

    data.maxStageVideoChannelUsers = data.max_video_channel_users ? data.max_video_channel_users : 1;
    delete data.max_video_channel_users;

    data.maxVideoChannelUsers = data.max_video_channel_users ? data.max_video_channel_users : 1;
    delete data.max_video_channel_users;

    data.mfaLevel = data.mfa_level ? data.mfa_level : 0;
    delete data.mfa_level;

    data.nsfwLevel = data.nsfw_level ? data.nsfw_level : 0;
    delete data.nsfw_level;

    data.ownerId = data.owner_id;
    delete data.owner_id;

    if(data.ownerId) {
        try {
            data.owner = formatUserV1(await fetchUser(data.ownerId));
        } catch { /* enrichment is best-effort */ }
    }

    data.preferredLocale = data.preferred_locale;
    delete data.preferred_locale;

    data.premiumProgressBar = Boolean(data.premium_progress_bar_enabled);
    delete data.premium_progress_bar_enabled;

    data.premiumTier = data.premium_tier ? data.premium_tier : 0;
    delete data.premium_tier;

    data.premiumSubscriptionCount = data.premium_subscription_count ? data.premium_subscription_count : 0;
    delete data.premium_subscription_count;

    data.publicUpdatesChannelId = data.public_updates_channel_id;
    delete data.public_updates_channel_id;

    data.rulesChannelId = data.rules_channel_id;
    delete data.rules_channel_id;

    data.safetyAlertsChannelId = data.safety_alerts_channel_id;
    delete data.safety_alerts_channel_id;

    if(data.splash) {
        data.splashURL = new Image("GuildSplash", data.id, data.splash).url;
        data.splashURLs = new Image("GuildSplash", data.id, data.splash).sizes;
    }

    data.systemChannelFlags = data.system_channel_flags ? data.system_channel_flags : 0;
    delete data.system_channel_flags;

    data.systemChannelId = data.system_channel_id;
    delete data.system_channel_id;

    data.verificationLevel = data.verification_level ? data.verification_level : 0;
    delete data.verification_level;

    data.vanityCode = data.vanity_url_code;
    delete data.vanity_url_code;

    if(data.vanityCode) {
        data.vanityURL = `https://discord.gg/${data.vanityCode}`;
    }

    data.widgetChannelId = data.widget_channel_id;
    delete data.widget_channel_id;

    data.widget = Boolean(data.widget_enabled);
    delete data.widget_enabled;

    if(data.widgetChannelId) {
        data.widgetURL = `https://discord.com/widget?id=${data.id}&theme=dark`;
        data.widgetJSONURL = `https://discord.com/api/guilds/${data.id}/widget.json`;
    }

    data.maxStageVideoChannelUsers = data.max_video_channel_users ? data.max_video_channel_users : 1;
    delete data.max_video_channel_users;

    let date = new Date(data.id / 4194304 + 1420070400000);
    data.createdAt = date.toISOString();
    data.createdTimestamp = date.getTime();

    data.embedChannelId = data.embed_channel_id;
    delete data.embed_channel_id;

    data.embedEnabled = Boolean(data.embed_enabled);
    delete data.embed_enabled;

    return data;
}

async function formatGuildV2(data) {
    if (data.emojis) {
        data.emojis.forEach(emoji => {
            emoji.URL = new Image("CustomEmoji", emoji.id, { format: emoji.animated ? "gif" : "png" }).url;
            emoji.URLs = new Image("CustomEmoji", emoji.id, { format: emoji.animated ? "gif" : "png" }).sizes;

            let date = new Date(parseInt(emoji.id) / 4194304 + 1420070400000);
            emoji.createdAt = date;
            emoji.createdTimestamp = date.getTime();
        });
    }

    if (data.stickers) {
        data.stickers.forEach(sticker => {
            let date = new Date(parseInt(sticker.id) / 4194304 + 1420070400000);
            sticker.createdAt = date;
            sticker.createdTimestamp = date.getTime();

            sticker.URL = new Image("Sticker", sticker.id, { format: "png" }).url;
            sticker.URLs = new Image("Sticker", sticker.id, { format: "png" }).sizes;
        });
    }

    if (data.roles) {
        data.roles.forEach(async role => {
            let date = new Date(parseInt(role.id) / 4194304 + 1420070400000);
            role.createdAt = date;
            role.createdTimestamp = date.getTime();

            role.colorHex = role.color ? `#${role.color.toString(16).padStart(6, '0')}` : null;
            role.colorRGB = role.color ? `rgb(${role.color >> 16}, ${(role.color >> 8) & 0xFF}, ${role.color & 0xFF})` : null;

            role.publicFlags = role.flags;
            role.flags = new RoleFlags(role.flags).getFlags();

            role.publicPermissions = role.permissions;
            role.permissions = new UserPermissions(BigInt(role.permissions)).getPermissions();
        });
    }

    if (data.banner) {
        data.bannerURL = new Image("GuildBanner", data.id, data.banner).url;
        data.bannerURLs = new Image("GuildBanner", data.id, data.banner).sizes;
    }

    data.discoverySplash = data.discovery_splash;
    delete data.discovery_splash;
    if (data.discoverySplash) {
        data.discoverySplashURL = new Image("GuildDiscoverySplash", data.id, data.discoverySplash).url;
        data.discoverySplashURLs = new Image("GuildDiscoverySplash", data.id, data.discoverySplash).sizes;
    }

    if (data.home_header) {
        data.homeHeaderURL = new Image("GuildHomeHeader", data.id, data.home_header).url;
        data.homeHeaderURLs = new Image("GuildHomeHeader", data.id, data.home_header).sizes;
    }

    if (data.icon) {
        data.iconURL = new Image("GuildIcon", data.id, data.icon).url;
        data.iconURLs = new Image("GuildIcon", data.id, data.icon).sizes;
    }

    if (data.owner_id) {
        try {
            data.owner = formatUserV1(await fetchUser(data.owner_id));
        } catch { /* enrichment is best-effort */ }
    }

    if (data.splash) {
        data.splashURL = new Image("GuildSplash", data.id, data.splash).url;
        data.splashURLs = new Image("GuildSplash", data.id, data.splash).sizes;
    }

    if (data.vanity_url_code) data.vanityURL = `https://discord.gg/${data.vanity_url_code}`;

    if (data.widget_channel_id) {
        data.widgetURL = `https://discord.com/widget?id=${data.id}&theme=dark`;
        data.widgetJSONURL = `https://discord.com/api/guilds/${data.id}/widget.json`;
    }

    let date = new Date(data.id / 4194304 + 1420070400000);
    data.createdAt = date.toISOString();
    data.createdTimestamp = date.getTime();

    data.explicit_content_filter = data.explicit_content_filter || 0;
    data.max_members = data.max_members || 1;
    data.max_presences = data.max_presences || data.max_members || 1;
    data.max_video_channel_users = data.max_video_channel_users || 1;
    data.mfa_level = data.mfa_level || 0;
    data.nsfw_level = data.nsfw_level || 0;
    data.premium_progress_bar_enabled = data.premium_progress_bar_enabled || false;
    data.premium_tier = data.premium_tier || 0;
    data.premium_subscription_count = data.premium_subscription_count || 0;
    data.system_channel_flags = data.system_channel_flags || 0;
    data.verification_level = data.verification_level || 0;
    data.widget_enabled = data.widget_enabled || false;
    data.embed_enabled = data.embed_enabled || false;

    return data;
}

//Shared guild transform used by the v1 invite route
function formatInviteGuildV1(guild) {
    // Convert hash of icon, banner and splash to a url
    // If the icon, banner or splash starts with "a_", it's animated, so add ".gif" to the end of the url
    let icon = guild.icon ? new Image("GuildIcon", guild.id, guild.icon) : null;
    let banner = guild.banner ? new Image("GuildBanner", guild.id, guild.banner) : null;
    let splash = guild.splash ? new Image("GuildSplash", guild.id, guild.splash) : null;

    let iconURL = icon ? icon.url : null;
    let bannerURL = banner ? banner.url : null;
    let splashURL = splash ? splash.url : null;

    guild.iconURL = iconURL;
    guild.bannerURL = bannerURL;
    guild.splashURL = splashURL;


    //Now add iconURLs, bannerURLs and splashURLs to the guild object, and add all the sizes of the icon, banner and splash
    if (iconURL) {
        guild.iconURLs = icon.sizes
    }
    if (bannerURL) {
        guild.bannerURLs = banner.sizes
    }
    if (splashURL) {
        guild.splashURLs = splash.sizes
    }



    //If the guild has a vanity url, add it to the data
    if (guild.vanity_url_code) {
        guild.vanityURL = `https://discord.gg/${guild.vanity_url_code}`;
    }

    //Rename vanity_url_code to vanityURLCode
    guild.vanityURLCode = guild.vanity_url_code;
    delete guild.vanity_url_code;

    //Get with the Discord Snowflake the date of when the user was created
    let date = new Date(parseInt(guild.id) / 4194304 + 1420070400000);

    //Add the date to the user object
    guild.createdAt = date.toISOString();
    guild.createdAtTimestamp = date.getTime()

    //Check if exist guild.welcome_screen.welcome_channels
    if (guild.welcome_screen?.welcome_channels) {
        //Loop through the welcome_channels
        for (let i = 0; i < guild.welcome_screen.welcome_channels.length; i++) {
            //Get the date of when the channel was created
            let date = new Date(parseInt(guild.welcome_screen.welcome_channels[i].channel_id) / 4194304 + 1420070400000);

            //Add the date to the channel object
            guild.welcome_screen.welcome_channels[i].channelCreatedAt = date.toISOString();
            guild.welcome_screen.welcome_channels[i].channelCreatedAtTimestamp = date.getTime()

            //If the emoji_id exist, add the url to the emoji object
            if (guild.welcome_screen.welcome_channels[i].emoji_id) {
                //Get the date when the emoji was created
                date = new Date(parseInt(guild.welcome_screen.welcome_channels[i].emoji_id) / 4194304 + 1420070400000);

                //Add the date to the emoji object
                guild.welcome_screen.welcome_channels[i].emojiCreatedAt = date.toISOString();
                guild.welcome_screen.welcome_channels[i].emojiCreatedAtTimestamp = date.getTime()

                //Add a url to the emoji
                guild.welcome_screen.welcome_channels[i].emojiURL = new Image("CustomEmoji", guild.welcome_screen.welcome_channels[i].emoji_id).url;

                //Add a urls for the emoji
                guild.welcome_screen.welcome_channels[i].emojiURLs = new Image("CustomEmoji", guild.welcome_screen.welcome_channels[i].emoji_id).sizes;
            }

            guild.welcome_screen.welcome_channels[i].emojiId = guild.welcome_screen.welcome_channels[i].emoji_id
            guild.welcome_screen.welcome_channels[i].emojiName = guild.welcome_screen.welcome_channels[i].emoji_name
            guild.welcome_screen.welcome_channels[i].channelId = guild.welcome_screen.welcome_channels[i].channel_id

            delete guild.welcome_screen.welcome_channels[i].emoji_id;
            delete guild.welcome_screen.welcome_channels[i].emoji_name;
            delete guild.welcome_screen.welcome_channels[i].channel_id;

        }

        guild.welcome_screen.welcomeChannels = guild.welcome_screen.welcome_channels;
        delete guild.welcome_screen.welcome_channels;

        guild.welcomeScreen = guild.welcome_screen;
        delete guild.welcome_screen;

    }

    //If in guild.features is "DISCOVERABLE", add a property "isDiscoverable" with the value "true"
    guild.isDiscoverable = (guild.features || []).includes("DISCOVERABLE");

    //add nsfwLevel property and delete nsfw_level
    guild.nsfwLevel = guild.nsfw_level;
    delete guild.nsfw_level;


    //If premium_subscription_count, add premiumSubscriptionCount property and delete
    guild.premiumSubscriptionCount = guild.premium_subscription_count;
    guild.premiumLevel = guild.premium_subscription_count >= 15 ? 3 : guild.premium_subscription_count >= 7 ? 2 : guild.premium_subscription_count >= 2 ? 1 : 0;
    delete guild.premium_subscription_count;

    //If verification_level, add verificationLevel property and delete verification_level
    guild.verificationLevel = guild.verification_level;
    delete guild.verification_level;

    return guild;
}

//Shared guild transform used by the v2 invite route
function formatInviteGuildV2(guild) {
    // Convert hash of icon, banner and splash to a url
    // If the icon, banner or splash starts with "a_", it's animated, so add ".gif" to the end of the url
    let icon = guild.icon ? new Image("GuildIcon", guild.id, guild.icon) : null;
    let banner = guild.banner ? new Image("GuildBanner", guild.id, guild.banner) : null;
    let splash = guild.splash ? new Image("GuildSplash", guild.id, guild.splash) : null;

    let iconURL = icon ? icon.url : null;
    let bannerURL = banner ? banner.url : null;
    let splashURL = splash ? splash.url : null;

    guild.iconURL = iconURL;
    guild.bannerURL = bannerURL;
    guild.splashURL = splashURL;


    //Now add iconURLs, bannerURLs and splashURLs to the guild object, and add all the sizes of the icon, banner and splash
    if (iconURL) {
        guild.iconURLs = icon.sizes
    }
    if (bannerURL) {
        guild.bannerURLs = banner.sizes
    }
    if (splashURL) {
        guild.splashURLs = splash.sizes
    }



    //If the guild has a vanity url, add it to the data
    if (guild.vanity_url_code) {
        guild.vanityURL = `https://discord.gg/${guild.vanity_url_code}`;
    }

    //Get with the Discord Snowflake the date of when the user was created
    let date = new Date(parseInt(guild.id) / 4194304 + 1420070400000);

    //Add the date to the user object
    guild.createdAt = date.toISOString();
    guild.createdAtTimestamp = date.getTime()

    //Check if exist guild.welcome_screen.welcome_channels
    if (guild.welcome_screen?.welcome_channels) {
        //Loop through the welcome_channels
        for (let i = 0; i < guild.welcome_screen.welcome_channels.length; i++) {
            //Get the date of when the channel was created
            let date = new Date(parseInt(guild.welcome_screen.welcome_channels[i].channel_id) / 4194304 + 1420070400000);

            //Add the date to the channel object
            guild.welcome_screen.welcome_channels[i].channelCreatedAt = date.toISOString();
            guild.welcome_screen.welcome_channels[i].channelCreatedAtTimestamp = date.getTime()

            //If the emoji_id exist, add the url to the emoji object
            if (guild.welcome_screen.welcome_channels[i].emoji_id) {
                //Get the date when the emoji was created
                date = new Date(parseInt(guild.welcome_screen.welcome_channels[i].emoji_id) / 4194304 + 1420070400000);

                //Add the date to the emoji object
                guild.welcome_screen.welcome_channels[i].emojiCreatedAt = date.toISOString();
                guild.welcome_screen.welcome_channels[i].emojiCreatedAtTimestamp = date.getTime()

                //Add a url to the emoji
                guild.welcome_screen.welcome_channels[i].emojiURL = new Image("CustomEmoji", guild.welcome_screen.welcome_channels[i].emoji_id).url;

                //Add a urls for the emoji
                guild.welcome_screen.welcome_channels[i].emojiURLs = new Image("CustomEmoji", guild.welcome_screen.welcome_channels[i].emoji_id).sizes;
            }

        }

    }

    //If in guild.features is "DISCOVERABLE", add a property "isDiscoverable" with the value "true"
    guild.isDiscoverable = (guild.features || []).includes("DISCOVERABLE");

    //If premium_subscription_count, add premiumSubscriptionCount property and delete
    guild.premiumLevel = guild.premium_subscription_count >= 15 ? 3 : guild.premium_subscription_count >= 7 ? 2 : guild.premium_subscription_count >= 2 ? 1 : 0;

    return guild;
}

//Shared scheduled-event transform (v1 renames all fields)
async function formatInviteEventV1(event) {
    if ((event.creator && event.creator?.id) || event.creator_id) {
        let id = event.creator?.id || event.creator_id;
        try {
            let creator = formatUserV1(await fetchUser(id));
            if (event.creator) {
                delete event.creator;
            }
            event.creator = creator;
        } catch { /* enrichment is best-effort */ }

        event.creatorId = event.creator?.id || event.creator_id;
        delete event.creator_id;
    }

    // With discord snowflake, get the date of when the guild scheduled event was created
    let date = new Date(parseInt(event.id) / 4194304 + 1420070400000);

    //Add the date to the guild scheduled event object
    event.createdAt = date.toISOString();
    event.createdAtTimestamp = date.getTime();

    //Rename guild_id to guildID
    event.guildId = event.guild_id;
    delete event.guild_id;

    //Rename channel_id to channelID
    event.channelId = event.channel_id;
    delete event.channel_id;

    //Rename scheduled_start_time to scheduledStartTime, and add a property scheduledStartTimeTimestamp with the value of the scheduledStartTime
    event.scheduledStartTime = event.scheduled_start_time;
    event.scheduledStartTimeTimestamp = new Date(event.scheduled_start_time).getTime();
    delete event.scheduled_start_time;

    //Rename scheduled_end_time to scheduledEndTime, and add a property scheduledEndTimeTimestamp with the value of the scheduledEndTime
    event.scheduledEndTime = event.scheduled_end_time;
    event.scheduledEndTimeTimestamp = new Date(event.scheduled_end_time).getTime();
    delete event.scheduled_end_time;

    //Make a property "eventDuration" with the value of the difference between the scheduledEndTime and the scheduledStartTime
    let duration = (event.scheduledEndTime != null && event.scheduledStartTime != null)
        ? event.scheduledEndTimeTimestamp - event.scheduledStartTimeTimestamp
        : NaN;
    event.eventDurationTimestamp = Number.isFinite(duration) ? duration : null;
    event.eventDuration = Number.isFinite(duration) ? new Date(duration).toISOString() : null;

    //Rename privacy_level to privacyLevel
    event.privacyLevel = event.privacy_level;
    delete event.privacy_level;

    //Rename entity_type to entityType
    event.entityType = event.entity_type;
    delete event.entity_type;

    //Rename entity_id to entityID
    event.entityId = event.entity_id;
    delete event.entity_id;

    //Rename entity_metadata to entityMetadata
    event.entityMetadata = event.entity_metadata;
    delete event.entity_metadata;

    //Rename user_count to userCount
    event.userCount = event.user_count;
    delete event.user_count;

    //get the Image URL
    if (event.image) {
        event.imageURL = new Image("ScheduledEventCover", event.id, event.image).url;
        event.imageURLs = new Image("ScheduledEventCover", event.id, event.image).sizes;
    }

    event.skuIds = event.sku_ids;
    delete event.sku_ids;

    return event;
}

//Shared scheduled-event transform used by the v2 invite route
async function formatInviteEventV2(event) {
    if ((event.creator && event.creator?.id) || event.creator_id) {
        let id = event.creator?.id || event.creator_id;
        try {
            let creator = formatUserV1(await fetchUser(id));
            if (event.creator) {
                delete event.creator;
            }
            event.creator = creator;
        } catch { /* enrichment is best-effort */ }
    }

    // With discord snowflake, get the date of when the guild scheduled event was created
    let date = new Date(parseInt(event.id) / 4194304 + 1420070400000);

    //Add the date to the guild scheduled event object
    event.createdAt = date.toISOString();
    event.createdAtTimestamp = date.getTime();

    //Rename scheduled_start_time to scheduledStartTime, and add a property scheduledStartTimeTimestamp with the value of the scheduledStartTime
    event.scheduledStartTimeTimestamp = new Date(event.scheduled_start_time).getTime();

    //Rename scheduled_end_time to scheduledEndTime, and add a property scheduledEndTimeTimestamp with the value of the scheduledEndTime
    event.scheduledEndTimeTimestamp = new Date(event.scheduled_end_time).getTime();

    //Make a property "eventDuration" with the value of the difference between the scheduledEndTime and the scheduledStartTime
    let duration = (event.scheduled_end_time != null && event.scheduled_start_time != null)
        ? event.scheduledEndTimeTimestamp - event.scheduledStartTimeTimestamp
        : NaN;
    event.eventDurationTimestamp = Number.isFinite(duration) ? duration : null;
    event.eventDuration = Number.isFinite(duration) ? new Date(duration).toISOString() : null;

    //get the Image URL
    if (event.image) {
        event.imageURL = new Image("ScheduledEventCover", event.id, event.image).url;
        event.imageURLs = new Image("ScheduledEventCover", event.id, event.image).sizes;
    }

    return event;
}

async function formatInviteV1(data) {
    if (data.guild) {
        formatInviteGuildV1(data.guild);
    }

    //Check if have a channel
    if (data.channel) {
        //Get the date of when the channel was created
        let date = new Date(parseInt(data.channel.id) / 4194304 + 1420070400000);

        //Add the date to the channel object
        data.channel.createdAt = date.toISOString();
        data.channel.createdAtTimestamp = date.getTime()
    }

    //If have inviter object, with the id of the inviter check the user data
    if (data.inviter) {
        try {
            data.inviter = formatUserV1(await fetchUser(data.inviter.id));
        } catch {
            delete data.inviter;
        }
    }

    //If have expires_at, add a property "expiresIn" with the value of the difference between the expires_at and the current time
    if (data.expires_at) {
        data.expiresIn = new Date(data.expires_at) - Date.now();
        data.expiresAtTimestamp = new Date(data.expires_at).getTime();
        data.expiresAt = new Date(data.expires_at).toISOString();
    } else {
        //expiresIn is -1 if the invite is permanent
        data.expiresIn = -1;
        data.expiresAtTimestamp = -1;
        //expiresAt is in 12 months if the invite is permanent
        data.expiresAt = new Date(Date.now() + 31536000000).toISOString();
    }
    delete data.expires_at;

    //If have approximate_member_count, add a property "approximateMemberCount" with the value of the approximate_member_count
    if (data.approximate_member_count) {
        data.approximateMemberCount = data.approximate_member_count;
        delete data.approximate_member_count;
    }

    //If have approximate_presence_count, add a property "approximatePresenceCount" with the value of the approximate_presence_count
    if (data.approximate_presence_count) {
        data.approximatePresenceCount = data.approximate_presence_count;
        delete data.approximate_presence_count;
    }

    if (data.target_application) {
        try {
            data.targetApplication = await formatApplicationV1(await fetchApplication(data.target_application.id));
        } catch {
            data.targetApplication = data.target_application;
        }

        delete data.target_application;
    }

    //If target_type is 1, add a property "targetType" with the value of the target_type
    if (data.target_type) {
        data.targetType = data.target_type;
        delete data.target_type;
    }

    //If exists guild_scheduled_event
    if (data.guild_scheduled_event) {
        data.guildScheduledEvent = await formatInviteEventV1(data.guild_scheduled_event);
        delete data.guild_scheduled_event;
    }

    data.inviteURL = "https://discord.gg/" + data.code;

    return sortObject(data);
}

async function formatInviteV2(data) {
    if (data.guild) {
        formatInviteGuildV2(data.guild);
    }

    //Check if have a channel
    if (data.channel) {
        //Get the date of when the channel was created
        let date = new Date(parseInt(data.channel.id) / 4194304 + 1420070400000);

        //Add the date to the channel object
        data.channel.createdAt = date.toISOString();
        data.channel.createdAtTimestamp = date.getTime()
    }

    //If have inviter object, with the id of the inviter check the user data
    if (data.inviter) {
        try {
            data.inviter = formatUserV1(await fetchUser(data.inviter.id));
        } catch {
            delete data.inviter;
        }
    }

    //If have expires_at, add a property "expiresIn" with the value of the difference between the expires_at and the current time
    if (data.expires_at) {
        data.expiresIn = new Date(data.expires_at) - Date.now();
        data.expiresAtTimestamp = new Date(data.expires_at).getTime();
        data.expiresAt = new Date(data.expires_at).toISOString();
    } else {
        //expiresIn is -1 if the invite is permanent
        data.expiresIn = -1;
        data.expiresAtTimestamp = -1;
        //expiresAt is in 12 months if the invite is permanent
        data.expiresAt = new Date(Date.now() + 31536000000).toISOString();
    }

    if (data.target_application) {
        try {
            data.targetApplication = await formatApplicationV1(await fetchApplication(data.target_application.id));
        } catch {
            data.targetApplication = data.target_application;
        }
    }

    //If exists guild_scheduled_event
    if (data.guild_scheduled_event) {
        data.guild_scheduled_event = await formatInviteEventV2(data.guild_scheduled_event);
    }

    data.inviteURL = "https://discord.gg/" + data.code;

    return data;
}

async function formatApplicationV1(data) {
    //If the application has a cover image, add it to the object
    if (data.cover_image) {
        data.coverImageURL = new Image("ApplicationCover", data.id, data.cover_image).url;
        data.coverImageURLs = new Image("ApplicationCover", data.id, data.cover_image).sizes;
        data.coverImage = data.cover_image;
    }
    delete data.cover_image;

    //If the application has a icon, add it to the object
    if (data.icon) {
        data.iconURL = new Image("ApplicationIcon", data.id, data.icon).url;
        data.iconURLs = new Image("ApplicationIcon", data.id, data.icon).sizes;
    }

    if (data.team) {
        if (data.team.icon) {
            data.team.iconURL = new Image("TeamIcon", data.team.id, data.team.icon).url;
            data.team.iconURLs = new Image("TeamIcon", data.team.id, data.team.icon).sizes;
        }

        await Promise.all(data.team.members.map(async member => {

            //Rename membership_state to membershipState
            member.membershipState = member.membership_state;
            delete member.membership_state;

            //Rename team_id to teamId
            member.teamId = member.team_id;
            delete member.team_id;

            //Get a axios get request to the user
            try {
                member.user = formatUserV1(await fetchUser(member.user.id));
            } catch { /* enrichment is best-effort */ }
        }));

        //Sort the team members by their membershipState
        data.team.members = data.team.members.sort((a, b) => {
            return a.membershipState - b.membershipState;
        });

        //Rename owner_user_id to ownerUserId
        data.team.ownerUserId = data.team.owner_user_id;
        delete data.team.owner_user_id;
    }

    //If the application has a owner, add it to the object
    if (data.owner) {
        //Get a axios get request to the user
        try {
            data.owner = formatUserV1(await fetchUser(data.owner.id));
        } catch { /* enrichment is best-effort */ }
    }

    //Rename rpc_origins to rpcOrigins
    data.rpcOrigins = data.rpc_origins;
    delete data.rpc_origins;

    //Rename bot_public to isBotPublic
    data.isBotPublic = data.bot_public;
    delete data.bot_public;

    //Rename bot_require_code_grant to isBotRequireCodeGrant
    data.isBotRequireCodeGrant = data.bot_require_code_grant;
    delete data.bot_require_code_grant;

    //Rename terms_of_service_url to termsOfServiceURL
    data.termsOfServiceURL = data.terms_of_service_url;
    delete data.terms_of_service_url;

    //Rename privacy_policy_url to privacyPolicyURL
    data.privacyPolicyURL = data.privacy_policy_url;
    delete data.privacy_policy_url;

    //Rename verify_key to verifyKey
    data.verifyKey = data.verify_key;
    delete data.verify_key;

    //Rename guild_id to guildId
    data.guildId = data.guild_id;
    delete data.guild_id;

    //Rename primary_sku_id to primarySkuId
    data.primarySkuId = data.primary_sku_id;
    delete data.primary_sku_id;

    //Rename flags to publicFlags
    data.publicFlags = data.flags;
    delete data.flags;

    //Get the application's flags
    let flags = new ApplicationFlags(data.publicFlags);
    data.flags = flags.getFlags();

    //Rename install_params to installParams
    data.installParams = data.install_params;
    delete data.install_params;

    //Rename custom_install_url to customInstallURL
    data.customInstallURL = data.custom_install_url;
    delete data.custom_install_url;

    //Rename role_connections_verification_url to roleConnectionsVerificationURL
    data.roleConnectionsVerificationURL = data.role_connections_verification_url;
    delete data.role_connections_verification_url;

    //If have id, get the user from api
    if (data.id) {
        //Get a axios get request to the user
        try {
            data.user = formatUserV1(await fetchUser(data.id));
        } catch { /* enrichment is best-effort */ }
        let date = new Date(parseInt(data.id) / 4194304 + 1420070400000);

        //Get the createdAt, createdAtTimestamp by Discord Snowflake
        data.createdAt = date.toISOString();
        data.createdAtTimestamp = date.getTime();
    }


    //If have max_participants, rename it to maxParticipants
    if (data.max_participants) {
        data.maxParticipants = data.max_participants;
        delete data.max_participants;
    }

    //Sort the object
    data = sortObject(data);

    return data;
}

async function formatApplicationV2(data) {
    data.raw = JSON.parse(JSON.stringify(data));

    //If the application has a cover image, add it to the object
    if (data.cover_image) {
        data.coverImageURL = new Image("ApplicationCover", data.id, data.cover_image).url;
        data.coverImageURLs = new Image("ApplicationCover", data.id, data.cover_image).sizes;
    }

    //If the application has a icon, add it to the object
    if (data.icon) {
        data.iconURL = new Image("ApplicationIcon", data.id, data.icon).url;
        data.iconURLs = new Image("ApplicationIcon", data.id, data.icon).sizes;
    }

    if (data.team) {
        if (data.team.icon) {
            data.team.iconURL = new Image("TeamIcon", data.team.id, data.team.icon).url;
            data.team.iconURLs = new Image("TeamIcon", data.team.id, data.team.icon).sizes;
        }

        await Promise.all(data.team.members.map(async member => {

            //Get a axios get request to the user
            try {
                member.user = sortObject(formatUserV2(await fetchUser(member.user.id)));
            } catch { /* enrichment is best-effort */ }
        }));

        //Sort the team members by their membershipState
        data.team.members = data.team.members.sort((a, b) => {
            return a.membershipState - b.membershipState;
        });
    }

    //If the application has a owner, add it to the object
    if (data.owner) {
        //Get a axios get request to the user
        try {
            data.owner = formatUserV1(await fetchUser(data.owner.id));
        } catch { /* enrichment is best-effort */ }
    }

    //Get the application's flags
    data.publicFlags = data.flags;
    let flags = new ApplicationFlags(data.publicFlags);
    data.flags = flags.getFlags();

    //If have id, get the user from api
    if (data.id) {
        //Get a axios get request to the user
        try {
            data.user = formatUserV1(await fetchUser(data.id));
        } catch {
            // Some apps don't have a user, or have a user id different from the application id
            data.user = null;
        }
        let date = new Date(parseInt(data.id) / 4194304 + 1420070400000);

        //Get the createdAt, createdAtTimestamp by Discord Snowflake
        data.createdAt = date.toISOString();
        data.createdAtTimestamp = date.getTime();
    }

    return data;
}

module.exports = {
    DiscordAPIError,
    fetchUser,
    fetchGuild,
    fetchInvite,
    fetchApplication,
    fetchRollouts,
    formatUserV1,
    formatUserV2,
    formatGuildV1,
    formatGuildV2,
    formatInviteV1,
    formatInviteV2,
    formatApplicationV1,
    formatApplicationV2,
};
