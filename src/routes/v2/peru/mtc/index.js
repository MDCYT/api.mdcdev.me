const { Router } = require('express');
const axios = require('axios');
const { HttpsProxyAgent } = require('https-proxy-agent');
const crypto = require('crypto');
const router = Router();

const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const config = require('../../../../config');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
const ocr = require('../../../../utils/ocr');
const ubigeo = require('../../../../data/ubigeo.json');

const MTC = 'https://rec.mtc.gob.pe';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; api.mdcdev.me)' };

// Departamentos MTC (1-25) con el mismo orden que los códigos INEI (01-25)
const DEPARTAMENTOS = {};
for (const d of ubigeo.departamentos) {
  DEPARTAMENTOS[d.code] = { code: String(parseInt(d.code, 10)), name: d.name };
}

const sessionStore = new Cache('mtc-citv-sessions', 0, 300);
const centrosCache = new Cache('mtc-citv-centros', 0, 60 * 60 * 24);
const ubigeoCache = new Cache('mtc-ubigeo', 0, 60 * 60 * 24);
const citvCache = new Cache('mtc-citv-results', 0, 60 * 60 * 12);

const captchaLimit = RateLimit(15, 30, 'v2-peru-mtc-citv-captcha');
const queryLimit = RateLimit(15, 30, 'v2-peru-mtc-citv-query');
const centrosLimit = RateLimit(15, 50, 'v2-peru-mtc-centros');

const SESSION_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAPTCHA_RE = /^[A-Za-z0-9]{4,6}$/;
const PLACA_RE = /^[A-Z0-9]{5,8}$/;
const CERTIFICADO_RE = /^[A-Z0-9-]{5,40}$/;
const CAPTCHA_DIGITS_RE = /^\d{6}$/;
const LOCAL_ATTEMPTS = 5;
const AI_ATTEMPTS = 3;
const MAX_AUTO_QUERIES = 4;
const MTC_QUERY_BUDGET = 20;
const QUERY_WINDOW_MS = 60 * 1000;
const BLOCK_MS = 10 * 60 * 1000;

const norm = (s) => String(s ?? '').trim().toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '');

// Cloudflare (error 1015) banea la IP por ráfagas contra JrCITVConsultarFiltro:
// pausa global tras un bloqueo + presupuesto compartido de consultas por minuto
let blockedUntil = 0;
const queryWindow = [];
const citvCacheKeys = new Set();

const citvCacheKey = (filtro, placa, certificado) => `${filtro}:${filtro === '1' ? placa : certificado}`;

function isRateBlock(err) {
  const status = err && err.response && err.response.status;
  if (status === 429) return true;
  if (status === 403) {
    const data = err.response.data;
    const body = typeof data === 'string' ? data : JSON.stringify(data ?? '');
    return body.includes('1015');
  }
  return false;
}

function sendBlocked(res, retryAfterSeconds) {
  const wait = Number.isFinite(retryAfterSeconds)
    ? retryAfterSeconds
    : Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000));
  res.set('Retry-After', String(Math.max(1, wait)));
  return statusCodeHandler({ statusCode: 19004 }, res);
}

function takeQueryToken() {
  const now = Date.now();
  while (queryWindow.length && now - queryWindow[0] >= QUERY_WINDOW_MS) queryWindow.shift();
  if (queryWindow.length >= MTC_QUERY_BUDGET) return false;
  queryWindow.push(now);
  return true;
}

function queryRetryAfterSeconds() {
  if (!queryWindow.length) return Math.ceil(QUERY_WINDOW_MS / 1000);
  return Math.max(1, Math.ceil((QUERY_WINDOW_MS - (Date.now() - queryWindow[0])) / 1000));
}

// Salida fija opcional (MTC_PROXY) para hosts cuya IP el MTC rechaza con 403
let proxyAgent = null;
let proxyAgentUrl = '';
function mtcProxyOptions() {
  const url = (process.env.MTC_PROXY || '').trim();
  if (!url) return {};
  if (url !== proxyAgentUrl) {
    proxyAgent = new HttpsProxyAgent(url);
    proxyAgentUrl = url;
  }
  return { httpsAgent: proxyAgent, proxy: false };
}

async function mtcGet(path, extraHeaders = {}) {
  try {
    return await axios.get(`${MTC}${path}`, {
      timeout: config.httpTimeoutMs,
      headers: { ...UA, ...extraHeaders },
      ...mtcProxyOptions(),
    });
  } catch (err) {
    console.warn(`MTC ${path.split('?')[0]}: ${err.response ? `HTTP ${err.response.status}` : err.code || 'error de red'}`);
    throw err;
  }
}

// Pide un captcha nuevo al MTC y devuelve la cookie ASP.NET + la imagen en base64
async function fetchCaptchaSession() {
  let response;
  try {
    response = await mtcGet('/CITV/refrescarCaptcha');
  } catch (err) {
    if (isRateBlock(err)) {
      blockedUntil = Date.now() + BLOCK_MS;
      const e = new Error('MTC: rate limit');
      e.blocked = true;
      throw e;
    }
    throw err;
  }
  const data = response.data;
  const setCookie = response.headers['set-cookie'] || [];
  const cookie = setCookie.map((c) => String(c)).find((c) => c.startsWith('ASP.NET_SessionId='));
  const sessionCookie = cookie && cookie.split(';')[0].split('=')[1];
  if (!data || data.orStatus !== true || !data.orResult || !sessionCookie) {
    console.warn(`MTC /CITV/refrescarCaptcha: respuesta inesperada (orStatus=${data && data.orStatus}, cookie=${Boolean(sessionCookie)})`);
    const error = new Error('MTC captcha: respuesta inesperada');
    error.statusCode = 502;
    throw error;
  }
  return { cookie: sessionCookie, imageBase64: data.orResult };
}

/**
 * GET /v2/peru/mtc/citv/captcha
 * Paso 1: emite una sesión de consulta CITV y la imagen captcha para mostrar al usuario final.
 */
router.get('/citv/captcha', captchaLimit, async (req, res) => {
  if (Date.now() < blockedUntil) return sendBlocked(res);
  try {
    const { cookie, imageBase64 } = await fetchCaptchaSession();
    const sessionId = crypto.randomUUID();
    await sessionStore.set(sessionId, cookie);
    return responseHandler(req.headers.accept, res, {
      sessionId,
      image: `data:image/jpeg;base64,${imageBase64}`,
      expiresIn: 300,
    }, 'captcha');
  } catch (err) {
    if (err && err.blocked) return sendBlocked(res);
    return statusCodeHandler({ statusCode: 502 }, res);
  }
});

// "DD/MM/YYYY" -> "YYYY-MM-DD"; null si no se puede interpretar
function parseDate(s) {
  const m = String(s ?? '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

// MTC sends some names HTML-escaped (e.g. "ALFA &amp; OMEGA")
const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const decodeEntities = (s) => s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return ENTITIES[e.toLowerCase()] ?? m;
});

const trimOrNull = (v) => {
  const s = decodeEntities(String(v ?? '')).trim();
  return s === '' ? null : s;
};

function mapCertificate(r) {
  const validFrom = parseDate(r.REVISIONVIGENCIAINICIO);
  const validTo = parseDate(r.REVISIONVIGENCIAFINAL);
  const out = {
    company: trimOrNull(r.SRAZONSOCENTCER),
    address: trimOrNull(r.DIRECCION),
    plate: trimOrNull(r.PLACA),
    certificateNumber: trimOrNull(r.NRO_CERTI),
    validFrom: validFrom ?? trimOrNull(r.REVISIONVIGENCIAINICIO),
    validTo: validTo ?? trimOrNull(r.REVISIONVIGENCIAFINAL),
    result: trimOrNull(r.RESULTADO),
    status: trimOrNull(r.ESTADO),
    scope: trimOrNull(r.TIPO_AMBITO),
    serviceType: trimOrNull(r.TIPO_SERVICIO),
    observations: trimOrNull(r.OBSERVACION),
    documentType: trimOrNull(r.TIPODOCUMENTO),
  };
  if (!validFrom) out.validFromRaw = trimOrNull(r.REVISIONVIGENCIAINICIO);
  if (!validTo) out.validToRaw = trimOrNull(r.REVISIONVIGENCIAFINAL);
  return out;
}

// Ejecuta la consulta CITV contra el MTC -> { rows } | { error: <statusCode> | 'blocked' }
// Solo cachea resultados reales (filas o "no encontrado"), nunca errores.
async function runCitvQuery(filtro, placa, certificado, cookie, captcha) {
  let data;
  try {
    const params = encodeURIComponent(`${filtro}|${placa}|${certificado}|${captcha}`);
    const response = await mtcGet(`/CITV/JrCITVConsultarFiltro?pArrParametros=${params}`, {
      Cookie: `ASP.NET_SessionId=${cookie}`,
    });
    data = response.data;
  } catch (err) {
    if (isRateBlock(err)) {
      blockedUntil = Date.now() + BLOCK_MS;
      return { error: 'blocked' };
    }
    return { error: 502 };
  }

  if (!data || data.orStatus !== true) {
    if (data && String(data.orCodigo) === '-1') {
      return { error: 19002 };
    }
    return { error: 502 };
  }

  let rows;
  try {
    rows = JSON.parse(data.orResult[0]);
  } catch {
    return { error: 502 };
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    if (Array.isArray(rows)) {
      const key = citvCacheKey(filtro, placa, certificado);
      await citvCache.set(key, [], 3600);
      citvCacheKeys.add(key);
    }
    return { error: 404 };
  }
  const key = citvCacheKey(filtro, placa, certificado);
  await citvCache.set(key, rows);
  citvCacheKeys.add(key);
  return { rows };
}

// Respuesta desde el caché CITV (filas -> 200, [] -> 404); true si se respondió
async function sendCitvCached(req, res, filtro, placa, certificado) {
  const cached = await citvCache.get(citvCacheKey(filtro, placa, certificado));
  if (cached === null) return false;
  if (!Array.isArray(cached) || cached.length === 0) {
    statusCodeHandler({ statusCode: 404 }, res);
    return true;
  }
  sendCitvResult(req, res, filtro, placa, certificado, cached);
  return true;
}

function sendCitvResult(req, res, filtro, placa, certificado, rows) {
  const type = filtro === '1' ? 'placa' : 'certificado';
  return responseHandler(req.headers.accept, res, {
    query: { type, value: filtro === '1' ? placa : certificado },
    certificates: rows.map(mapCertificate),
  }, 'citv');
}

async function citvQuery(filtro, placa, certificado, sessionId, captcha, req, res) {
  if (!SESSION_RE.test(sessionId ?? '') || !CAPTCHA_RE.test(captcha ?? '')) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  if (await sendCitvCached(req, res, filtro, placa, certificado)) return;
  if (Date.now() < blockedUntil) return sendBlocked(res);
  const sessionCookie = await sessionStore.get(sessionId);
  if (!sessionCookie) {
    return statusCodeHandler({ statusCode: 19001 }, res);
  }
  if (!takeQueryToken()) return sendBlocked(res, queryRetryAfterSeconds());
  // Las sesiones son de un solo uso: MTC regenera el captcha tras cada consulta
  await sessionStore.delete(sessionId);

  const result = await runCitvQuery(filtro, placa, certificado, sessionCookie, captcha);
  if (result.error === 'blocked') return sendBlocked(res);
  if (result.error) return statusCodeHandler({ statusCode: result.error }, res);
  return sendCitvResult(req, res, filtro, placa, certificado, result.rows);
}

// Resuelve el captcha automáticamente: primero OCR local gratuito (hasta
// LOCAL_ATTEMPTS captchas) y luego, si está configurado, OCR de IA (hasta
// AI_ATTEMPTS). Cada intento pide un captcha nuevo al MTC.
async function citvQueryAuto(filtro, placa, certificado, req, res) {
  if (await sendCitvCached(req, res, filtro, placa, certificado)) return;
  if (Date.now() < blockedUntil) return sendBlocked(res);

  // queriesUsed cuenta solo las consultas reales al MTC (todas las fases)
  let queriesUsed = 0;
  const runQuery = async (cookie, captcha) => {
    if (!takeQueryToken()) return sendBlocked(res, queryRetryAfterSeconds());
    queriesUsed++;
    const result = await runCitvQuery(filtro, placa, certificado, cookie, captcha);
    if (result.error === 19002) return 'retry'; // captcha mal leído: captcha nuevo
    if (result.error === 'blocked') return sendBlocked(res);
    if (result.error) return statusCodeHandler({ statusCode: result.error }, res);
    return sendCitvResult(req, res, filtro, placa, certificado, result.rows);
  };

  // Fase 1: motor local (dígitos). Resultados que no son 6 dígitos o errores del
  // OCR no se consultan al MTC: simplemente cuentan como intento fallido.
  for (let attempt = 0; attempt < LOCAL_ATTEMPTS && queriesUsed < MAX_AUTO_QUERIES; attempt++) {
    let session;
    try {
      session = await fetchCaptchaSession();
    } catch (err) {
      if (err && err.blocked) return sendBlocked(res);
      return statusCodeHandler({ statusCode: 502 }, res);
    }
    let captcha;
    try {
      const recognized = await ocr.recognizeLocal(`data:image/jpeg;base64,${session.imageBase64}`, {
        mode: 'digits',
        validate: CAPTCHA_DIGITS_RE,
      });
      captcha = recognized.text;
    } catch {
      continue;
    }
    if (!CAPTCHA_DIGITS_RE.test(captcha)) continue;
    const out = await runQuery(session.cookie, captcha);
    if (out === 'retry') continue;
    return out;
  }

  // Fase 2: motor de IA (alfanumérico), solo si el servidor lo tiene configurado
  if (ocr.isOcrConfigured()) {
    for (let attempt = 0; attempt < AI_ATTEMPTS && queriesUsed < MAX_AUTO_QUERIES; attempt++) {
      let session;
      try {
        session = await fetchCaptchaSession();
      } catch (err) {
        if (err && err.blocked) return sendBlocked(res);
        return statusCodeHandler({ statusCode: 502 }, res);
      }
      let captcha;
      try {
        const recognized = await ocr.recognizeAi(`data:image/jpeg;base64,${session.imageBase64}`, { mode: 'alphanumeric' });
        captcha = recognized.text;
      } catch {
        continue; // fallo del OCR de IA: cuenta como intento y sigue
      }
      if (!CAPTCHA_RE.test(captcha)) continue;
      const out = await runQuery(session.cookie, captcha);
      if (out === 'retry') continue;
      return out;
    }
  }

  return statusCodeHandler({ statusCode: 19003 }, res);
}

function citvHandler(filtro, placa, certificado, req, res) {
  const { session, captcha } = req.query;
  if (session !== undefined && captcha !== undefined) {
    return citvQuery(filtro, placa, certificado, session, captcha, req, res);
  }
  if (session === undefined && captcha === undefined) {
    return citvQueryAuto(filtro, placa, certificado, req, res);
  }
  return statusCodeHandler({ statusCode: 400 }, res);
}

/**
 * GET /v2/peru/mtc/citv/placa/:placa?session=&captcha=
 * Paso 2 (placa): consulta CITV por placa con la respuesta captcha del usuario.
 * Sin session/captcha resuelve el captcha automáticamente (OCR local; OCR de IA si está configurado).
 */
router.get('/citv/placa/:placa', queryLimit, async (req, res) => {
  const placa = String(req.params.placa ?? '').toUpperCase().replace(/[-\s]/g, '');
  if (!PLACA_RE.test(placa)) return statusCodeHandler({ statusCode: 400 }, res);
  return citvHandler('1', placa, '', req, res);
});

/**
 * GET /v2/peru/mtc/citv/certificado/:numero?session=&captcha=
 * Paso 2 (certificado): consulta CITV por número de certificado.
 * Sin session/captcha resuelve el captcha automáticamente (OCR local; OCR de IA si está configurado).
 */
router.get('/citv/certificado/:numero', queryLimit, async (req, res) => {
  const numero = String(req.params.numero ?? '').toUpperCase().replace(/\s/g, '');
  if (!CERTIFICADO_RE.test(numero)) return statusCodeHandler({ statusCode: 400 }, res);
  return citvHandler('2', '', numero, req, res);
});

async function mtcList(path) {
  const cached = await ubigeoCache.get(path);
  if (cached) return cached;
  const response = await mtcGet(path);
  const data = response.data;
  // Las respuestas ubigeo vienen como string JSON (doble codificado)
  const parsed = typeof data === 'string' ? JSON.parse(data) : data;
  if (!Array.isArray(parsed)) {
    const e = new Error('MTC ubigeo: respuesta inesperada');
    e.statusCode = 502;
    throw e;
  }
  await ubigeoCache.set(path, parsed);
  return parsed;
}

// Resuelve departamento/provincia/distrito a los códigos internos del MTC.
// Acepta código INEI (departamento) o nombres (insensibles a tildes).
async function resolveUbigeo({ departamento, provincia, distrito }) {
  let depCode = '';
  let provCode = '';
  let distCode = '';

  if (departamento !== undefined && departamento !== '') {
    const dep = String(departamento).trim();
    if (/^\d{1,2}$/.test(dep) && DEPARTAMENTOS[dep.padStart(2, '0')]) {
      depCode = DEPARTAMENTOS[dep.padStart(2, '0')].code;
    } else {
      const match = ubigeo.departamentos.find((d) => norm(d.name) === norm(dep));
      if (!match) {
        const e = new Error('departamento desconocido');
        e.statusCode = 400;
        throw e;
      }
      depCode = DEPARTAMENTOS[match.code].code;
    }
  }

  if (provincia !== undefined && provincia !== '') {
    if (!depCode) {
      const e = new Error('provincia requiere departamento');
      e.statusCode = 400;
      throw e;
    }
    const provs = await mtcList(`/Ubigeo/JrSINAR_Provincia_Obtener?pDepartamentoCodigo=${depCode}`);
    const prov = String(provincia).trim();
    const match = /^\d+$/.test(prov)
      ? provs.find((p) => String(p.NUM_COD_PROVINCIA) === prov)
      : provs.find((p) => norm(p.VAR_NOM_PROVINCIA) === norm(prov));
    if (!match) {
      const e = new Error('provincia desconocida');
      e.statusCode = 400;
      throw e;
    }
    provCode = String(match.NUM_COD_PROVINCIA);
  }

  if (distrito !== undefined && distrito !== '') {
    if (!provCode) {
      const e = new Error('distrito requiere provincia');
      e.statusCode = 400;
      throw e;
    }
    const dists = await mtcList(`/Ubigeo/JrSINAR_Distrito_Obtener?pDepartamentoCodigo=${depCode}&pProvinciaCodigo=${provCode}`);
    const dist = String(distrito).trim();
    const match = /^\d+$/.test(dist)
      ? dists.find((d) => String(d.NUM_COD_DISTRITO) === dist)
      : dists.find((d) => norm(d.VAR_NOM_DISTRITO) === norm(dist));
    if (!match) {
      const e = new Error('distrito desconocido');
      e.statusCode = 400;
      throw e;
    }
    distCode = String(match.NUM_COD_DISTRITO);
  }

  return { depCode, provCode, distCode };
}

async function fetchCentros({ depCode, provCode, distCode }) {
  const key = `${depCode}|${provCode}|${distCode}`;
  const cached = await centrosCache.get(key);
  if (cached) return cached;

  const centros = [];
  const fetchPage = async (page) => {
    const response = await mtcGet(`/CentroInspeccionTecnicoVehicular/JrCITVConsultar?pArrParametros=${depCode}|${provCode}|${distCode}|${page}`);
    const data = response.data;
    if (!data || data.orStatus !== true || !Array.isArray(data.orResult)) {
      const e = new Error('MTC centros: error');
      e.statusCode = 502;
      throw e;
    }
    let rows;
    try {
      rows = JSON.parse(data.orResult[0]);
    } catch {
      const e = new Error('MTC centros: respuesta inesperada');
      e.statusCode = 502;
      throw e;
    }
    return { rows, pages: parseInt(data.orResult[1], 10) || 1 };
  };

  const first = await fetchPage(0);
  centros.push(...first.rows);
  for (let page = 1; page < first.pages; page++) {
    const next = await fetchPage(page);
    centros.push(...next.rows);
  }

  const payload = {
    total: centros.length,
    centros: centros.map((r) => ({
      name: trimOrNull(r.NOM_ENTIDAD),
      address: trimOrNull(r.DIRECCION),
      schedule: trimOrNull(r.HORARIO),
      departamento: trimOrNull(r.NOM_DEPARTAMENTO),
      provincia: trimOrNull(r.NOM_PROVINCIA),
      distrito: trimOrNull(r.NOM_DISTRITO),
      phones: String(r.TELEFONO ?? '').split('/').map((t) => t.trim()).filter(Boolean),
      resolution: { number: trimOrNull(r.NUM_RESOLUCION), date: parseDate(r.FECHA_RD_VAR) ?? trimOrNull(r.FECHA_RD_VAR) },
      operationStart: { document: trimOrNull(r.DOC_INICIO_OPERACION), date: parseDate(r.FECHA_INICIO_OPERACION_VAR) ?? trimOrNull(r.FECHA_INICIO_OPERACION_VAR) },
      lines: { number: trimOrNull(r.NUM_LINEA), type: trimOrNull(r.TIPO_LINEA), total: trimOrNull(r.TOTAL) },
      sanctionUit: trimOrNull(r.SANCION_UIT),
    })),
  };
  await centrosCache.set(key, payload);
  return payload;
}

/**
 * GET /v2/peru/mtc/citv/centros?departamento=&provincia=&distrito=
 * Centros de inspección técnica vehicular autorizados (sin captcha).
 */
router.get('/citv/centros', centrosLimit, async (req, res) => {
  try {
    const { departamento, provincia, distrito } = req.query;
    const codes = await resolveUbigeo({ departamento, provincia, distrito });
    const payload = await fetchCentros(codes);
    return responseHandler(req.headers.accept, res, payload, 'centros');
  } catch (error) {
    return statusCodeHandler({ statusCode: error.statusCode || 502 }, res);
  }
});

// Solo para tests: reinicia el breaker, el presupuesto de consultas y el caché CITV
router._test = {
  resetMtcGuards: async () => {
    blockedUntil = 0;
    queryWindow.length = 0;
    for (const key of citvCacheKeys) await citvCache.delete(key);
    citvCacheKeys.clear();
  },
  takeQueryToken,
};

module.exports = router;
