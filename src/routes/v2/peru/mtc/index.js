const { Router } = require('express');
const axios = require('axios');
const crypto = require('crypto');
const router = Router();

const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const config = require('../../../../config');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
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

const captchaLimit = RateLimit(15, 30, 'v2-peru-mtc-citv-captcha');
const queryLimit = RateLimit(15, 30, 'v2-peru-mtc-citv-query');
const centrosLimit = RateLimit(15, 50, 'v2-peru-mtc-centros');

const SESSION_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAPTCHA_RE = /^[A-Za-z0-9]{4,6}$/;
const PLACA_RE = /^[A-Z0-9]{5,8}$/;
const CERTIFICADO_RE = /^[A-Z0-9-]{5,40}$/;

const norm = (s) => String(s ?? '').trim().toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '');

async function mtcGet(path, extraHeaders = {}) {
  const response = await axios.get(`${MTC}${path}`, {
    timeout: config.httpTimeoutMs,
    headers: { ...UA, ...extraHeaders },
  });
  return response;
}

/**
 * GET /v2/peru/mtc/citv/captcha
 * Paso 1: emite una sesión de consulta CITV y la imagen captcha para mostrar al usuario final.
 */
router.get('/citv/captcha', captchaLimit, async (req, res) => {
  try {
    const response = await mtcGet('/CITV/refrescarCaptcha');
    const data = response.data;
    const setCookie = response.headers['set-cookie'] || [];
    const cookie = setCookie.map((c) => String(c)).find((c) => c.startsWith('ASP.NET_SessionId='));
    const sessionCookie = cookie && cookie.split(';')[0].split('=')[1];
    if (!data || data.orStatus !== true || !data.orResult || !sessionCookie) {
      return statusCodeHandler({ statusCode: 502 }, res);
    }
    const sessionId = crypto.randomUUID();
    await sessionStore.set(sessionId, sessionCookie);
    return responseHandler(req.headers.accept, res, {
      sessionId,
      image: `data:image/jpeg;base64,${data.orResult}`,
      expiresIn: 300,
    }, 'captcha');
  } catch {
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

async function citvQuery(filtro, placa, certificado, sessionId, captcha, req, res) {
  if (!SESSION_RE.test(sessionId ?? '') || !CAPTCHA_RE.test(captcha ?? '')) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  const sessionCookie = await sessionStore.get(sessionId);
  if (!sessionCookie) {
    return statusCodeHandler({ statusCode: 19001 }, res);
  }
  // Las sesiones son de un solo uso: MTC regenera el captcha tras cada consulta
  await sessionStore.delete(sessionId);

  let data;
  try {
    const params = encodeURIComponent(`${filtro}|${placa}|${certificado}|${captcha}`);
    const response = await mtcGet(`/CITV/JrCITVConsultarFiltro?pArrParametros=${params}`, {
      Cookie: `ASP.NET_SessionId=${sessionCookie}`,
    });
    data = response.data;
  } catch {
    return statusCodeHandler({ statusCode: 502 }, res);
  }

  if (!data || data.orStatus !== true) {
    if (data && String(data.orCodigo) === '-1') {
      return statusCodeHandler({ statusCode: 19002 }, res);
    }
    return statusCodeHandler({ statusCode: 502 }, res);
  }

  let rows;
  try {
    rows = JSON.parse(data.orResult[0]);
  } catch {
    return statusCodeHandler({ statusCode: 502 }, res);
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    return statusCodeHandler({ statusCode: 404 }, res);
  }

  const type = filtro === '1' ? 'placa' : 'certificado';
  return responseHandler(req.headers.accept, res, {
    query: { type, value: filtro === '1' ? placa : certificado },
    certificates: rows.map(mapCertificate),
  }, 'citv');
}

/**
 * GET /v2/peru/mtc/citv/placa/:placa?session=&captcha=
 * Paso 2 (placa): consulta CITV por placa con la respuesta captcha del usuario.
 */
router.get('/citv/placa/:placa', queryLimit, async (req, res) => {
  const placa = String(req.params.placa ?? '').toUpperCase().replace(/[-\s]/g, '');
  if (!PLACA_RE.test(placa)) return statusCodeHandler({ statusCode: 400 }, res);
  return citvQuery('1', placa, '', req.query.session, req.query.captcha, req, res);
});

/**
 * GET /v2/peru/mtc/citv/certificado/:numero?session=&captcha=
 * Paso 2 (certificado): consulta CITV por número de certificado.
 */
router.get('/citv/certificado/:numero', queryLimit, async (req, res) => {
  const numero = String(req.params.numero ?? '').toUpperCase().replace(/\s/g, '');
  if (!CERTIFICADO_RE.test(numero)) return statusCodeHandler({ statusCode: 400 }, res);
  return citvQuery('2', '', numero, req.query.session, req.query.captcha, req, res);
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

module.exports = router;
