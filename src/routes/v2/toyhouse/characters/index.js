const { Router } = require("express");
const router = Router();

const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const { fetchToyhousePage, TOYHOUSE_BASE } = require('../../../../utils/toyhouse/client');
const {
    innerText,
    parseTime,
    parseComments,
    parseGalleryItems,
    parsePagination,
} = require('../../../../utils/toyhouse/parsers');
const { parsePageQuery, toyhouseRoute } = require('../../../../utils/toyhouse/route');

const characterCache = new Cache("toyhouse-characters", 0, 60 * 60 * 6);
const galleryCache = new Cache("toyhouse-characters-gallery", 0, 60 * 60 * 6);
const commentsCache = new Cache("toyhouse-characters-comments", 0, 60 * 60 * 6);

const characterLimit = RateLimit(15, 50, 'v2-toyhouse-characters');
const galleryLimit = RateLimit(15, 50, 'v2-toyhouse-characters-gallery');
const commentsLimit = RateLimit(15, 50, 'v2-toyhouse-characters-comments');

const ID_RE = /^\d{1,12}$/;

// Las subpáginas del personaje (gallery/comments) no tienen .character-profile
const SUBPAGE_MARKER = '.display-user';

const validIdParams = (req, { paginated = true } = {}) => {
    const { id } = req.params;
    if (!ID_RE.test(id)) return null;
    if (!paginated) return { id };
    const page = parsePageQuery(req.query.page);
    if (page === null) return null;
    return { id, page };
};

const fieldsPairs = ($, dts) => dts
    .map(($dt) => ({
        label: $dt.text().trim(),
        value: $dt.next("dd").text().replace(/\s+/g, " ").trim(),
    }))
    .filter((f) => f.label);

router.get("/:id/gallery", galleryLimit, toyhouseRoute({
    cache: galleryCache,
    root: "gallery",
    validate: validIdParams,
    key: ({ id, page }) => `${id}:${page}`,
    load: async ({ id, page }) => {
        // /<id>/gallery es 404; la forma que funciona es /<id>./gallery
        const { $ } = await fetchToyhousePage(`/${id}./gallery`, { page }, { marker: SUBPAGE_MARKER });
        return {
            id,
            page,
            totalPages: parsePagination($),
            images: parseGalleryItems($),
        };
    },
}));

router.get("/:id/comments", commentsLimit, toyhouseRoute({
    cache: commentsCache,
    root: "comments",
    validate: validIdParams,
    key: ({ id, page }) => `${id}:${page}`,
    load: async ({ id, page }) => {
        const { $ } = await fetchToyhousePage(`/${id}./comments`, { page }, { marker: SUBPAGE_MARKER });
        return {
            id,
            page,
            totalPages: parsePagination($),
            comments: parseComments($),
        };
    },
}));

router.get("/:id", characterLimit, toyhouseRoute({
    cache: characterCache,
    root: "character",
    validate: (req) => validIdParams(req, { paginated: false }),
    key: ({ id }) => id,
    load: async ({ id }) => {
        // /<id> redirige a /<id>. (la página del personaje)
        const { $, url } = await fetchToyhousePage(`/${id}`);

        const name = $(".profile-name-info h1").first().text().replace(/\s+/g, " ").trim() || id;

        const ownerLink = $(".profile-name-info .display-user a").first();
        const ownerAvatar = $(".profile-name-info .display-user-avatar").first().attr("src")
            || $(".display-user-avatar").first().attr("src")
            || null;
        const owner = ownerLink.length && ownerLink.attr("href")
            ? {
                username: ownerLink.text().replace(/\s+/g, " ").trim(),
                url: new URL(ownerLink.attr("href"), TOYHOUSE_BASE).href,
                avatarUrl: ownerAvatar,
            }
            : null;

        const statsDts = $(".profile-stats-content dl.fields dt").toArray().map((dt) => $(dt));
        const stats = fieldsPairs($, statsDts);
        const statDd = (label) => statsDts.find(($dt) => $dt.text().trim() === label)?.next("dd");

        const createdDd = statDd("Created");
        const createdAbbr = createdDd?.find("abbr").first();
        const createdAt = createdDd ? createdDd.text().replace(/\s+/g, " ").trim() : null;
        const createdAtDate = createdAbbr && createdAbbr.length
            ? parseTime(createdAbbr).toISOString()
            : null;

        const creatorDd = statDd("Creator");
        const creator = creatorDd
            ? (creatorDd.find("a").first().text().trim() || creatorDd.text().replace(/\s+/g, " ").trim() || null)
            : null;

        const favoritesCount = Number(stats.find((s) => s.label === "Favorites")?.value) || 0;

        const tags = $(".profile-tags-content a").toArray()
            .map((el) => $(el).text().replace(/\s+/g, " ").trim())
            .filter(Boolean);

        const fields = fieldsPairs($, $(".profile-fields-content dt.field-title").toArray().map((dt) => $(dt)));

        const profileEl = $(".profile-content-section").first();
        const profileContent = profileEl.length ? innerText($, profileEl) : null;
        const profileContentHTML = profileEl.length ? profileEl.html() : null;

        const images = parseGalleryItems($, ".profile-gallery-section");

        return {
            id,
            name,
            url,
            owner,
            creator,
            createdAt,
            createdAtDate,
            favoritesCount,
            tags,
            stats,
            fields,
            profileContent,
            profileContentHTML,
            images,
        };
    },
}));

module.exports = router;
