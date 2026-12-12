const axios = require("axios");
const cheerio = require("cheerio");
const config = require("../../config");

const TOYHOUSE_BASE = "https://toyhou.se";

// Los perfiles de usuario traen .user-profile y las páginas de personaje .character-profile
const DEFAULT_MARKERS = [".user-profile", ".character-profile"];

const toyhouseError = (statusCode, message) => {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
};

/**
 * Descarga una página de Toyhouse con la cookie de sesión.
 * @param {string} path Ruta dentro de toyhou.se (empieza con /)
 * @param {Object} query Parámetros de query string
 * @param {Object} options { marker } selector que debe existir en el HTML (por defecto .user-profile o .character-profile)
 * @returns {{ $, url }} cheerio root y URL final tras redirects
 */
const fetchToyhousePage = async (path, query = {}, { marker } = {}) => {
    if (!process.env.TOYHOUSE_COOKIES) {
        throw toyhouseError(503, "TOYHOUSE_COOKIES no configurado");
    }

    let response;
    try {
        response = await axios.get(`${TOYHOUSE_BASE}${path}`, {
            params: query,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
                Accept: 'text/html,application/xhtml+xml',
                'Accept-Language': 'en-US,en;q=0.9',
                Cookie: process.env.TOYHOUSE_COOKIES,
            },
            timeout: config.httpTimeoutMs,
            validateStatus: () => true,
            responseType: 'text',
        });
    } catch (error) {
        console.warn('Toyhouse: error de red para', path, '-', error.code || error.message);
        throw toyhouseError(502, "Error de red");
    }

    const url = response.request?.res?.responseUrl || `${TOYHOUSE_BASE}${path}`;

    if (response.status === 404) {
        throw toyhouseError(404, "No encontrado");
    }

    if (response.status !== 200) {
        console.warn('Toyhouse: estado inesperado', response.status, 'para', path);
        throw toyhouseError(502, "Estado inesperado");
    }

    const $ = cheerio.load(response.data);
    const markers = marker ? [marker] : DEFAULT_MARKERS;
    if (!markers.some((m) => $(m).length > 0)) {
        console.warn('Toyhouse: HTML sin marcador esperado', markers.join(','), 'para', path);
        throw toyhouseError(502, "HTML sin marcador esperado");
    }

    return { $, url };
};

module.exports = { fetchToyhousePage, TOYHOUSE_BASE };
