const axios = require('axios');

const DEFAULT_INDECI_URL =
  'https://coen.indeci.gob.pe/api/v2/mer/emergencies/geojson-last-emergencies?daysAgo=7';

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
  if (fenomenoUpper.includes('INCENDIO FORESTAL')) return 'INCENDIO FORESTAL';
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

function parseGeoJsonFeature(feature, idx, now) {
  const props = feature.properties || {};
  const coords = Array.isArray(feature.geometry?.coordinates) ? feature.geometry.coordinates : [];
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);

  const sinpadRaw = props['Código SINPAD'] ?? props['Codigo SINPAD'] ?? props.IDE_SINPAD;
  const coenId = props.id != null ? `COEN-${props.id}` : `INDECI-${idx}`;
  const uniqueCode = sinpadRaw ? String(sinpadRaw).trim() : coenId;

  const rawDate =
    props['Fecha de ocurrencia'] ||
    props['Fecha de registro'] ||
    props['Fecha de actualización'] ||
    null;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const occurredAtIso = parsedDate && !isNaN(parsedDate.getTime())
    ? parsedDate.toISOString()
    : now.toISOString();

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
      FECHA: parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate.getTime() : null,
      NUM_POSY: Number.isFinite(lat) ? lat : 0,
      NUM_POSX: Number.isFinite(lon) ? lon : 0,
    },
  };

  return {
    id: uniqueCode,
    sinpad_code: uniqueCode,
    type: getEmergenciaTypeIndeci(dangerLabel),
    fenomeno: dangerLabel,
    description: hechos || dangerLabel || 'Sin descripcion',
    location,
    district,
    province,
    region: department,
    occurred_at: occurredAtIso,
    latitude: Number.isFinite(lat) ? lat : 0,
    longitude: Number.isFinite(lon) ? lon : 0,
    affected_people: 0,
    object_id: props.id ?? null,
    raw_timestamp_ms: parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate.getTime() : null,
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

async function fetchIndeciEmergencias() {
  const url = resolveIndeciUrl();

  let response;
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: 'https://geo.indeci.gob.pe/visorindeci/',
          Accept: 'application/json',
          ...(attempt > 1 ? { 'Accept-Encoding': 'identity', Connection: 'close' } : {}),
        },
        timeout: 30000,
        responseType: 'json',
        validateStatus: () => true,
      });
      break;
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  if (!response) {
    throw lastError || new Error('No se pudo conectar con la API de INDECI');
  }

  if (response.status < 200 || response.status >= 300) {
    throw new Error(`INDECI API error: ${response.status}`);
  }

  const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
  if (data?.error) {
    throw new Error(`INDECI API error ${data.error.code || ''}: ${data.error.message || JSON.stringify(data.error)}`.trim());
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
