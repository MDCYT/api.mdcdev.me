const { TOYHOUSE_BASE } = require('./client');

// innerText-like text extraction: block elements and <br> become newlines
const innerText = ($, el) => {
    const $clone = $(el).clone();
    $clone.find("br").replaceWith("\n");
    $clone.find("p, div, li, h1, h2, h3, h4, h5, h6, tr, blockquote").after("\n");
    return $clone.text()
        .split("\n")
        .map((line) => line.replace(/[ \t]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
};

const parseTime = (timeElement) => {
    let timeString = (timeElement.attr("data-original-title") || timeElement.attr("title") || "").trim();
    if (timeString && !/[-+]\d{2}:\d{2}$/.test(timeString)) {
        timeString = `${timeString}-08:00`;
    }
    const time = timeString ? new Date(timeString) : new Date();
    return time;
};

const parseComment = ($, element) => {
    const $el = $(element);
    const contentElement = $el.find(".user-content").first();
    const content = contentElement.length
        ? innerText($, contentElement)
        : "Deleted content";

    const userBadge = $el.find(".forum-post-user-badge a").first();
    const user = userBadge.length ? userBadge.text().trim() : null;
    const avatar = $el.find(".forum-post-avatar img").first().attr("src") || null;

    const permalink = $el.find(".forum-post-permalink").first().attr("href");
    const url = permalink ? new URL(permalink, TOYHOUSE_BASE).href : undefined;
    const time = parseTime($el.find(".forum-post-time > abbr").first());

    // Las respuestas viven en el siguiente hermano .comment-replies
    const $next = $el.next();
    const replies = $next.length && $next.hasClass("comment-replies")
        ? $next.find(".comment.forum-post").toArray().map((reply) => parseComment($, reply))
        : [];

    return {
        user,
        avatarUrl: avatar,
        url,
        content: content.trim(),
        createdAt: time.toISOString(),
        createdAtTimestamp: time.getTime(),
        replies,
    };
};

// Solo los comentarios de primer nivel; las respuestas cuelgan de su padre
const parseComments = ($) => $(".comment.forum-post")
    .toArray()
    .filter((element) => $(element).parents(".comment-replies").length === 0)
    .map((element) => parseComment($, element));

const parseBulletinWrapper = ($, wrapper) => {
    const titleEl = wrapper.find(".bulletin-title a").first();
    const postEl = wrapper.find(".bulletin-post").first();
    const time = parseTime(wrapper.find(".bulletin-time > abbr").first());
    return {
        title: titleEl.text().trim(),
        url: titleEl.attr("href") ? new URL(titleEl.attr("href"), TOYHOUSE_BASE).href : undefined,
        content: postEl.length ? innerText($, postEl) : null,
        contentHTML: postEl.length ? postEl.html() : null,
        avatarUrl: wrapper.find(".bulletin-header-avatar img").first().attr("src"),
        user: wrapper.find(".bulletin-user-badge a").first().text().trim(),
        createdAt: time.toISOString(),
        createdAtTimestamp: time.getTime(),
    };
};

const parseBulletin = ($) => {
    const wrapper = $(".bulletin-wrapper").first();
    if (!wrapper.length) return null;
    try {
        return parseBulletinWrapper($, wrapper);
    } catch {
        return null;
    }
};

const parseBulletins = ($) => $(".bulletin-wrapper").toArray()
    .map((element) => {
        try {
            return parseBulletinWrapper($, $(element));
        } catch {
            return null;
        }
    })
    .filter(Boolean);

const parseCharacterThumb = ($, element) => {
    const $el = $(element);
    const href = $el.find(".thumb-image a").first().attr("href");
    if (!href) return null;
    const name = $el.find(".thumb-character-name a").first().text().replace(/\s+/g, " ").trim();
    const url = new URL(href, TOYHOUSE_BASE).href;
    const id = url.split("/")[3].split(".")[0];
    const img = $el.find(".thumb-image img").first().attr("src")
        || `https://f2.toyhou.se/file/f2-toyhou-se/characters/${id}?${Date.now()}`;
    const favorites = Number(
        $el.find(".thumb-character-stat.favorites span.th-favorite-count").first().text().trim()
    ) || 0;
    const images = Number(
        $el.find(".thumb-character-stat.images").first().text().trim()
    ) || 0;
    return {
        name,
        url,
        id,
        imageUrl: img,
        favoritesCount: favorites,
        imagesCount: images,
    };
};

const parseCharacterThumbs = ($) => $(".gallery-thumb.character-thumb").toArray()
    .map((element) => parseCharacterThumb($, element))
    .filter(Boolean);

// Imagen de una galería (art, gallery de personaje, etc.)
const parseGalleryItem = ($, element) => {
    const $el = $(element);
    const anchor = $el.find("a.magnific-item").first();
    let dataJson;
    try {
        dataJson = JSON.parse(anchor.attr("data-json") || "{}");
    } catch {
        dataJson = {};
    }
    const href = anchor.attr("href");
    const imageUrl = dataJson.image?.imageUrl || (href ? new URL(href, TOYHOUSE_BASE).href : null);

    const caption = $el.find(".magnific-caption");
    const artists = caption.find(".artist-credit").toArray()
        .map((el) => $(el).text().replace(/\s+/g, " ").trim())
        .filter(Boolean);
    const characters = caption.find(".image-characters a").toArray()
        .map((el) => {
            const characterHref = $(el).attr("href");
            return {
                name: $(el).text().replace(/\s+/g, " ").trim(),
                url: characterHref ? new URL(characterHref, TOYHOUSE_BASE).href : undefined,
            };
        })
        .filter((c) => c.name);

    return {
        id: anchor.attr("data-id") || null,
        imageUrl,
        thumbnailUrl: anchor.find("img").first().attr("src") || null,
        artists,
        characters,
    };
};

const parseGalleryItems = ($, scope = ".content-main") => $(`${scope} li.gallery-item`).toArray()
    .map((element) => parseGalleryItem($, element));

// Número total de páginas a partir de los elementos .pagination (1 si no hay)
const parsePagination = ($) => {
    let total = 1;
    $(".pagination a.page-link, .pagination li.page-item .page-link").each((_, el) => {
        const text = Number($(el).text().trim());
        if (Number.isInteger(text) && text > total) total = text;
        const href = $(el).attr("href") || "";
        const m = href.match(/[?&]page=(\d+)/);
        if (m && Number(m[1]) > total) total = Number(m[1]);
    });
    return total;
};

module.exports = {
    innerText,
    parseTime,
    parseComment,
    parseComments,
    parseBulletin,
    parseBulletins,
    parseCharacterThumb,
    parseCharacterThumbs,
    parseGalleryItem,
    parseGalleryItems,
    parsePagination,
};
