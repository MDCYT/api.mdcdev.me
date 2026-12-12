const axios = require('axios');
const { HttpsProxyAgent } = require('https-proxy-agent');
const {
  fetchProxiesFromAPI,
  getRandomProxy,
  getCachedProxies,
} = require('./proxy-manager');

const DEFAULT_INDECI_URL =
  'https://coen.indeci.gob.pe/api/v2/mer/emergencies/geojson-last-emergencies?daysAgo=7';
const FALLBACK_INDECI_24H_URL =
  'https://coen.indeci.gob.pe/api/v2/mer/emergencies/geojson-last-twenty-four';

function stripHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function uniqueLocation(...parts) {
  const seen = new Set();
  const result = [];
  for (const part of parts) {
    const clean = String(part || '').trim();
    if (!clean) continue;
    const key = clean.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result.join(', ');
}

/**
 * Determina el tipo de emergencia normalizado para INDECI
 */
function getEmergenciaTypeIndeci(fenomeno) {
  const cleaned = String(fenomeno || '').replace(/^\d+\s+/, '').trim();
  const fenomenoUpper = cleaned.toUpperCase();

  if (fenomenoUpper.includes('INUNDA')) return 'INUNDACION';
  if (fenomenoUpper.includes('HUAYCO') || fenomenoUpper.includes('HUAICO') || fenomenoUpper.includes('ALUVI')) return 'HUAYCO';
  if (fenomenoUpper.includes('DESLIZA') || fenomenoUpper.includes('DERRUMBE') || fenomenoUpper.includes('REPTACI')) return 'DESLIZAMIENTO';
  if (fenomenoUpper.includes('LLUVIA') || fenomenoUpper.includes('TORMENTA') || fenomenoUpper.includes('PRECIPITA')) return 'LLUVIA INTENSA';
  if (fenomenoUpper.includes('VIENTO') || fenomenoUpper.includes('VENDAVAL')) return 'VIENTOS FUERTES';
  if (fenomenoUpper.includes('GRANIZ')) return 'GRANIZADA';
  if (fenomenoUpper.includes('NEVADA')) return 'NEVADA';
  if (fenomenoUpper.includes('SISMO') || fenomenoUpper.includes('TERREMOTO')) return 'SISMO';
  if (fenomenoUpper.includes('HELADA') || fenomenoUpper.includes('FRIAJE') || fenomenoUpper.includes('FRIO')) return 'HELADA';
  if (fenomenoUpper.includes('SEQUIA') || fenomenoUpper.includes('DEFICIT') || fenomenoUpper.includes('DÉFICIT')) return 'SEQUIA';
  if (fenomenoUpper.includes('INCENDIO') && fenomenoUpper.includes('FORESTAL')) return 'INCENDIO FORESTAL';
  if (fenomenoUpper.includes('INCENDIO') || fenomenoUpper.includes('FUEGO')) return 'INCENDIO';
  if (fenomenoUpper.includes('OLEAJE')) return 'OLEAJE ANOMALO';
  if (fenomenoUpper.includes('VANDALISMO')) return 'VANDALISMO';
  if (fenomenoUpper.includes('ACCIDENTE')) return 'ACCIDENTE';

  return cleaned || 'OTRO';
}

function getPeruDateParts(date) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  return map;
}

/**
 * La API legacy de ArcGIS retorna la fecha sin hora.
 * Esta funcion combina la fecha con la hora actual de Peru.
 */
function mergeIndeciDateWithCurrentPeruTime(timestampMs, now = new Date()) {
  if (!timestampMs) return null;

  const dateFromIndeci = new Date(timestampMs);
  if (isNaN(dateFromIndeci.getTime())) return null;

  const indeciParts = getPeruDateParts(dateFromIndeci);
  const nowParts = getPeruDateParts(now);

  const isoPeru = `${indeciParts.year}-${indeciParts.month}-${indeciParts.day}T${nowParts.hour}:${nowParts.minute}:${nowParts.second}-05:00`;
  return new Date(isoPeru).toISOString();
}

function pickMostRecentDate(candidates, fallback) {
  let best = null;
  for (const raw of candidates) {
    if (!raw) continue;
    const d = new Date(raw);
    if (!isNaN(d.getTime()) && (!best || d.getTime() > best.getTime())) {
      best = d;
    }
  }
  return best || fallback;
}

function parseGeoJsonFeature(feature, idx, now) {
  const props = feature.properties || {};
  const coords = Array.isArray(feature.geometry?.coordinates) ? feature.geometry.coordinates : [];
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);

  const sinpadRaw = props['Código SINPAD'] ?? props['Codigo SINPAD'] ?? props.IDE_SINPAD;
  const coenId = props.id != null ? `COEN-${props.id}` : `INDECI-${idx}`;
  const uniqueCode = sinpadRaw ? String(sinpadRaw).trim() : coenId;

  // COEN publica reportes sobre eventos ocurridos horas antes; usar la fecha mas reciente
  // entre actualizacion/registro/ocurrencia para que aparezcan en la ventana de 24h
  const effectiveDate = pickMostRecentDate(
    [
      props['Fecha de actualización'],
      props['Fecha de registro'],
      props['Fecha de ocurrencia'],
    ],
    now
  );
  const occurredAtIso = effectiveDate.toISOString();

  const rawDanger = props['Tipo de peligro'] || props.FENOMENO || '';
  const dangerLabel = String(rawDanger).replace(/^\d+\s+/, '').trim() || 'EMERGENCIA';
  const hechos = stripHtml(props.Hechos || props.DESCRIPCION || '');
  const district = String(props.Distrito || '').trim();
  const province = String(props.Provincia || '').trim();
  const department = String(props.Departamento || '').trim();
  const location = uniqueLocation(district, province, department) || 'Ubicacion desconocida';

  const enrichedRaw = {
    ...feature,
    // Compatibilidad con clientes que leen raw.attributes del formato anterior de ArcGIS
    attributes: {
      IDE_SINPAD: uniqueCode,
      OBJECTID: props.id ?? null,
      FENOMENO: dangerLabel,
      DESCRIPCION: hechos || dangerLabel,
      DISTRITO: district,
      PROVINCIA: province,
      DEPARTAMENTO: department,
      REGION: department,
      FECHA: effectiveDate.getTime(),
      NUM_POSY: Number.isFinite(lat) ? lat : 0,
      NUM_POSX: Number.isFinite(lon) ? lon : 0,
    },
  };

  return {
    id: uniqueCode,
    sinpad_code: uniqueCode,
    type: getEmergenciaTypeIndeci(dangerLabel),
    fenomeno: dangerLabel,
    description: dangerLabel || 'Sin descripcion',
    hechos: hechos || dangerLabel || 'Sin descripcion',
    location,
    district,
    province,
    region: department,
    occurred_at: occurredAtIso,
    latitude: Number.isFinite(lat) ? lat : 0,
    longitude: Number.isFinite(lon) ? lon : 0,
    affected_people: 0,
    object_id: props.id ?? null,
    raw_timestamp_ms: effectiveDate.getTime(),
    raw: enrichedRaw,
  };
}

function parseArcGisFeature(feature, idx, now) {
  const attrs = feature.attributes || {};
  const geom = feature.geometry || {};
  const ideSinpad = attrs.IDE_SINPAD ? String(attrs.IDE_SINPAD) : (attrs.OBJECTID ? `OBJECTID-${attrs.OBJECTID}` : `INDECI-${idx}`);
  const occurredAtIso = mergeIndeciDateWithCurrentPeruTime(attrs.FECHA, now) || now.toISOString();

  return {
    id: ideSinpad,
    sinpad_code: ideSinpad,
    type: getEmergenciaTypeIndeci(attrs.FENOMENO),
    description: attrs.DESCRIPCION || attrs.FENOMENO || 'Sin descripcion',
    location: attrs.DISTRITO || 'Ubicacion desconocida',
    district: attrs.DISTRITO || '',
    province: attrs.PROVINCIA || '',
    region: attrs.REGION || attrs.DEPARTAMENTO || '',
    occurred_at: occurredAtIso,
    latitude: geom.y || attrs.NUM_POSY || 0,
    longitude: geom.x || attrs.NUM_POSX || 0,
    affected_people: attrs.PERSONAS_AFECTADAS || attrs.SAFECTA || 0,
    object_id: attrs.OBJECTID || null,
    raw_timestamp_ms: attrs.FECHA || null,
    raw: feature,
  };
}

function resolveIndeciUrl() {
  const configured = process.env.INDECI_API_URL ? process.env.INDECI_API_URL.trim() : '';
  if (!configured) return DEFAULT_INDECI_URL;

  // Ignorar el endpoint legacy de GeoSINPAD que dejo de actualizarse / deshabilito FeatureServer
  if (/geosinpad\.indeci\.gob\.pe\/.*EMERGENCIAS_SINPAD/i.test(configured)) {
    console.warn('INDECI: INDECI_API_URL apunta al servicio legacy de GeoSINPAD; usando COEN GeoJSON en tiempo real.');
    return DEFAULT_INDECI_URL;
  }

  return configured;
}

async function requestJson(url, { proxyUrl = null, timeout = 12000, noCompress = false } = {}) {
  const options = {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Referer: 'https://geo.indeci.gob.pe/visorindeci/',
      Accept: 'application/json',
      ...(noCompress ? { 'Accept-Encoding': 'identity', Connection: 'close' } : {}),
    },
    timeout,
    responseType: 'json',
    validateStatus: () => true,
  };

  if (proxyUrl) {
    const normalizedProxy = /^(http|https):\/\//i.test(proxyUrl) ? proxyUrl : `http://${proxyUrl}`;
    options.httpsAgent = new HttpsProxyAgent(normalizedProxy);
    options.proxy = false;
  }

  const response = await axios.get(url, options);
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`INDECI API error: ${response.status}`);
  }

  const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
  if (data?.error) {
    throw new Error(`INDECI API error ${data.error.code || ''}: ${data.error.message || JSON.stringify(data.error)}`.trim());
  }

  return data;
}

async function fetchJsonWithProxyFallback(url) {
  let lastError = null;
  const directTimeout = parseInt(process.env.INDECI_DIRECT_TIMEOUT_MS, 10) || 12000;
  const proxyTimeout = parseInt(process.env.INDECI_PROXY_TIMEOUT_MS, 10) || 12000;
  const maxProxyAttempts = parseInt(process.env.INDECI_MAX_PROXY_RETRIES, 10) || 6;

  // 1. Si hay proxy dedicado configurado en .env, usarlo primero
  if (process.env.INDECI_PROXY) {
    try {
      return await requestJson(url, { proxyUrl: process.env.INDECI_PROXY.trim(), timeout: 20000 });
    } catch (error) {
      lastError = error;
      console.warn('INDECI: fallo con INDECI_PROXY:', error.message);
    }
  }

  // 2. Intento directo
  try {
    return await requestJson(url, { timeout: directTimeout });
  } catch (error) {
    lastError = error;
    console.warn(`INDECI: conexion directa fallida (${error.message}), intentando con proxies...`);
  }

  // 3. Fallback con proxies de proxy-manager (solo http/https compatibles con HttpsProxyAgent)
  let cached = getCachedProxies();
  if (cached.length === 0) {
    try {
      cached = await fetchProxiesFromAPI();
    } catch {
      cached = [];
    }
  }

  const httpProxies = cached.filter((p) => !/^socks/i.test(p));
  const used = new Set();

  for (let i = 0; i < Math.min(maxProxyAttempts, httpProxies.length); i++) {
    let proxy = null;
    for (let tries = 0; tries < 10 && !proxy; tries++) {
      const candidate = httpProxies[Math.floor(Math.random() * httpProxies.length)] || getRandomProxy();
      if (candidate && !/^socks/i.test(candidate) && !used.has(candidate)) {
        proxy = candidate;
        used.add(candidate);
      }
    }
    if (!proxy) break;

    try {
      const data = await requestJson(url, { proxyUrl: proxy, timeout: proxyTimeout, noCompress: true });
      console.log(`INDECI: datos obtenidos via proxy (${proxy})`);
      return data;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error('No se pudo conectar con la API de INDECI');
}

async function fetchIndeciEmergencias() {
  const primaryUrl = resolveIndeciUrl();
  let data;

  try {
    data = await fetchJsonWithProxyFallback(primaryUrl);
  } catch (primaryError) {
    if (primaryUrl !== FALLBACK_INDECI_24H_URL) {
      console.warn(`INDECI: fallo endpoint principal (${primaryError.message}), probando endpoint 24h...`);
      data = await fetchJsonWithProxyFallback(FALLBACK_INDECI_24H_URL);
    } else {
      throw primaryError;
    }
  }

  const features = Array.isArray(data?.features) ? data.features : [];
  if (features.length === 0) {
    return [];
  }

  const now = new Date();
  const isGeoJson = data.type === 'FeatureCollection' || features[0]?.type === 'Feature' || Boolean(features[0]?.properties);

  return features.map((feature, idx) =>
    isGeoJson ? parseGeoJsonFeature(feature, idx, now) : parseArcGisFeature(feature, idx, now)
  );
}

module.exports = {
  fetchIndeciEmergencias,
  getEmergenciaTypeIndeci,
  mergeIndeciDateWithCurrentPeruTime,
  stripHtml,
};
