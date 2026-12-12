const { Router } = require('express');
const axios = require('axios');
const router = Router();

const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const config = require('../../../../config');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');

const BCRP_API = 'https://estadisticas.bcrp.gob.pe/estadisticas/series/api';
const EXCHANGE_CODES = 'PD04639PD-PD04640PD'; // TC Sistema bancario SBS: compra, venta
const CODE_RE = /^[A-Z0-9]{5,15}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RANGE_RE = /^(\d{4}-\d{2}-\d{2}|\d{4}-\d{2}|\d{4})$/;

const MONTHS = {
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6,
  jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12,
};

const exchangeRateCache = new Cache('peru-bcrp-exchange', 0, 60 * 60);
const seriesCache = new Cache('peru-bcrp-series', 0, 60 * 60);

const exchangeRateLimit = RateLimit(15, 50, 'v2-peru-bcrp-exchange');
const seriesLimit = RateLimit(15, 50, 'v2-peru-bcrp-series');

async function fetchSeries(codes, range = '') {
  const url = `${BCRP_API}/${codes}/json${range ? `/${range.replace(/^\//, '')}` : ''}`;
  const response = await axios.get(url, { timeout: config.httpTimeoutMs });
  const data = response.data;
  if (!data || typeof data !== 'object' || !Array.isArray(data.periods)) {
    const e = new Error('BCRP: respuesta no valida');
    e.statusCode = 404;
    throw e;
  }
  return data;
}

// Label "01.Dic.26" | "Ene.2025" | "Trim1.2020" | "2020" -> period ISO-ish
function parsePeriod(label) {
  let m = label.match(/^(\d{2})\.([A-Za-z]{3})\.(\d{2})$/);
  if (m) {
    const month = MONTHS[m[2].toLowerCase()];
    if (month) return `20${m[3]}-${String(month).padStart(2, '0')}-${m[1]}`;
  }
  m = label.match(/^([A-Za-z]{3})\.(\d{4})$/);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    if (month) return `${m[2]}-${String(month).padStart(2, '0')}`;
  }
  m = label.match(/^(?:Trim\.?\s?|T)([1-4])\.(\d{4})$|^(\d{4})\.Trim([1-4])$/i);
  if (m) return `${m[2] || m[3]}-Q${m[1] || m[4]}`;
  if (/^\d{4}$/.test(label)) return label;
  return label;
}

function toNumber(value) {
  if (value === undefined || value === null) return null;
  const n = Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function diffDays(from, to) {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
}

/**
 * GET /v2/peru/bcrp/exchange-rate
 * Tipo de cambio SBS (compra/venta). Sin query: ultimo dia con ambos valores.
 * ?from=YYYY-MM-DD&to=YYYY-MM-DD (ambos requeridos, rango <= 366 dias)
 */
router.get('/exchange-rate', exchangeRateLimit, async (req, res) => {
  try {
    const { from, to } = req.query;
    if ((from !== undefined) !== (to !== undefined)) {
      return statusCodeHandler({ statusCode: 400 }, res);
    }

    let range = '';
    let cacheKey = 'latest';
    if (from !== undefined) {
      if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
        return statusCodeHandler({ statusCode: 400 }, res);
      }
      const days = diffDays(from, to);
      if (!Number.isFinite(days) || days < 0 || days > 366) {
        return statusCodeHandler({ statusCode: 400 }, res);
      }
      range = `/${from}/${to}`;
      cacheKey = `${from}:${to}`;
    } else {
      const end = new Date();
      const start = new Date(end.getTime() - 15 * 86400000);
      const fmt = (d) => d.toISOString().slice(0, 10);
      range = `/${fmt(start)}/${fmt(end)}`;
    }

    const cached = await exchangeRateCache.get(cacheKey);
    if (cached) return responseHandler(req.headers.accept, res, cached, 'exchange-rate');

    const data = await fetchSeries(EXCHANGE_CODES, range);

    if (from !== undefined) {
      const rates = data.periods.map((p) => ({
        date: parsePeriod(p.name),
        buy: toNumber(p.values && p.values[0]),
        sell: toNumber(p.values && p.values[1]),
      })).filter((r) => r.buy !== null && r.sell !== null);
      const payload = { from, to, rates };
      await exchangeRateCache.set(cacheKey, payload);
      return responseHandler(req.headers.accept, res, payload, 'exchange-rate');
    }

    const latest = [...data.periods].reverse().find((p) => {
      const buy = toNumber(p.values && p.values[0]);
      const sell = toNumber(p.values && p.values[1]);
      return buy !== null && sell !== null;
    });

    if (!latest) return statusCodeHandler({ statusCode: 502 }, res);

    const payload = {
      date: parsePeriod(latest.name),
      buy: toNumber(latest.values[0]),
      sell: toNumber(latest.values[1]),
      source: 'BCRP - TC Sistema bancario SBS',
    };
    await exchangeRateCache.set(cacheKey, payload);
    return responseHandler(req.headers.accept, res, payload, 'exchange-rate');
  } catch (error) {
    return statusCodeHandler({ statusCode: error.statusCode || 502 }, res);
  }
});

/**
 * GET /v2/peru/bcrp/series/:code
 * Serie del BCRPData. ?from&to opcionales (YYYY-MM-DD, YYYY-MM o YYYY, ambos juntos)
 */
router.get('/series/:code', seriesLimit, async (req, res) => {
  try {
    const code = req.params.code.toUpperCase();
    if (!CODE_RE.test(code)) return statusCodeHandler({ statusCode: 400 }, res);

    const { from, to } = req.query;
    if ((from !== undefined) !== (to !== undefined)) {
      return statusCodeHandler({ statusCode: 400 }, res);
    }

    let range = '';
    if (from !== undefined) {
      if (!RANGE_RE.test(from) || !RANGE_RE.test(to) || from.length !== to.length) {
        return statusCodeHandler({ statusCode: 400 }, res);
      }
      if (from > to) return statusCodeHandler({ statusCode: 400 }, res);
      range = `/${from}/${to}`;
    }

    const cacheKey = `${code}:${from || ''}:${to || ''}`;
    const cached = await seriesCache.get(cacheKey);
    if (cached) return responseHandler(req.headers.accept, res, cached, 'series');

    const data = await fetchSeries(code, range);
    const serie = data.config && data.config.series && data.config.series[0];

    const payload = {
      code,
      title: (data.config && data.config.title) || null,
      name: (serie && serie.name) || null,
      data: data.periods.map((p) => ({
        period: parsePeriod(p.name),
        label: p.name,
        value: toNumber(p.values && p.values[0]),
      })),
    };
    await seriesCache.set(cacheKey, payload);
    return responseHandler(req.headers.accept, res, payload, 'series');
  } catch (error) {
    return statusCodeHandler({ statusCode: error.statusCode || 502 }, res);
  }
});

module.exports = router;
