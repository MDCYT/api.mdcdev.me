const axios = require('axios');

const DATACRIM_PROXY_URL =
  process.env.INEI_DATACRIM_URL || 'https://datacrim.inei.gob.pe/ciudadano/api/v1/datacrim';
const DEFAULT_DATASET = process.env.INEI_DATACRIM_DATASET || 'cb_delitos_2025';

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Referer: 'https://datacrim.inei.gob.pe/ciudadano/',
  Accept: 'application/json',
};

// Coordenadas aproximadas (WGS84: [minLon, minLat, maxLon, maxLat]) por departamento
const DEPARTMENT_BOUNDS = {
  '01': [-78.7, -6.9, -77.1, -3.0], // Amazonas
  '02': [-78.7, -10.8, -76.7, -8.0], // Ancash
  '03': [-73.9, -14.8, -72.0, -13.1], // Apurimac
  '04': [-75.1, -17.3, -70.8, -14.6], // Arequipa
  '05': [-75.2, -15.6, -72.8, -12.1], // Ayacucho
  '06': [-79.5, -7.8, -77.7, -4.6], // Cajamarca
  '07': [-77.22, -12.09, -77.08, -11.82], // Callao
  '08': [-73.9, -15.4, -70.3, -11.2], // Cusco
  '09': [-75.8, -14.1, -74.2, -11.9], // Huancavelica
  '10': [-77.3, -10.5, -74.6, -8.3], // Huanuco
  '11': [-76.5, -15.5, -74.6, -13.0], // Ica
  '12': [-76.5, -12.7, -73.4, -10.6], // Junin
  '13': [-79.7, -9.0, -76.9, -6.9], // La Libertad
  '14': [-80.7, -7.2, -79.1, -5.5], // Lambayeque
  '15': [-77.22, -12.35, -76.72, -11.75], // Lima Metropolitana y Callao
  '16': [-77.8, -8.7, -69.9, -0.04], // Loreto
  '17': [-72.4, -13.4, -68.6, -9.8], // Madre de Dios
  '18': [-71.5, -17.9, -70.0, -15.9], // Moquegua
  '19': [-76.7, -11.1, -74.1, -9.4], // Pasco
  '20': [-81.4, -6.4, -79.2, -4.1], // Piura
  '21': [-71.2, -17.3, -68.8, -13.0], // Puno
  '22': [-77.8, -8.8, -75.5, -5.4], // San Martin
  '23': [-71.2, -18.4, -69.4, -16.8], // Tacna
  '24': [-81.1, -4.2, -80.1, -3.4], // Tumbes
  '25': [-76.0, -11.5, -70.5, -7.3], // Ucayali
};

/**
 * Convierte coordenadas Web Mercator (EPSG:3857) a WGS84 (EPSG:4326)
 */
function webMercatorToWGS84(x, y) {
  const earthRadius = 6378137.0;
  const longitude = (x / earthRadius) * (180 / Math.PI);
  const latitude = (Math.atan(Math.exp(y / earthRadius)) * 2 - Math.PI / 2) * (180 / Math.PI);
  return { longitude, latitude };
}

function extractCoordinates(feature) {
  const geom = feature?.geometry;
  if (!geom || !geom.coordinates) return null;

  let lon = null;
  let lat = null;

  if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
    [lon, lat] = geom.coordinates;
  } else if (geom.type === 'MultiPoint' && Array.isArray(geom.coordinates[0])) {
    [lon, lat] = geom.coordinates[0];
  }

  if (typeof lon !== 'number' || typeof lat !== 'number' || Number.isNaN(lon) || Number.isNaN(lat)) {
    return null;
  }

  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
    const converted = webMercatorToWGS84(lon, lat);
    lon = converted.longitude;
    lat = converted.latitude;
  }

  return { longitude: lon, latitude: lat };
}

function normalizeFeature(feature) {
  const coords = extractCoordinates(feature);
  if (!coords) return null;

  const props = feature.properties || {};
  const crimeType = props.especifico || props.DELITO_ESP || props.modalidad || props.generico || null;
  const deptCode = props.ccdd || props.CCDD || props.cod_depart || null;
  const provCode = props.ccpp || props.CCPP || props.cod_provin || null;
  const distCode = props.ccdi || props.CCDI || props.cod_distri || null;
  const ubigeo = props.ubigeo_hecho || props.UBIGEO || props.ubigeo || null;

  return {
    x: coords.longitude,
    y: coords.latitude,
    longitude: coords.longitude,
    latitude: coords.latitude,
    attributes: {
      OBJECTID: props.id_denuncia || props.objectid_1 || props.OBJECTID || props.id_denunci || null,
      UBIGEO: ubigeo,
      DELITO_ESP: crimeType,
      CCDD: deptCode,
      NOMBDEP: props.nombdep || props.NOMBDEP || null,
      CCPP: provCode,
      NOMBPROV: props.nombprov || props.NOMBPROV || null,
      CCDI: distCode,
      NOMBDIST: props.nombdist || props.NOMBDIST || null,
      CAPITAL: props.via || props.CAPITAL || null,
      geom_STAre: null,
      geom_STLen: null,
      PROCEDEN_D: props.fuente || props.PROCEDEN_D || null,
      NUCLEO_URB: props.ubicacion || props.NUCLEO_URB || null,
      ZONA__INFL: props.modalidad || props.ZONA__INFL || null,
    },
  };
}

/**
 * Consulta puntos de delitos desde el proxy WFS de DATACRIM INEI
 * @param {Object} options
 * @param {string} [options.bbox] - "minLon,minLat,maxLon,maxLat" en WGS84
 * @param {string} [options.dataset] - Dataset GeoServer (default: cb_delitos_2025)
 * @returns {Promise<{points: Array, totalFeatures: number}>}
 */
async function queryDatacrimWfs(options = {}) {
  const { bbox = null, dataset = DEFAULT_DATASET, timeout = 30000 } = options;

  const params = new URLSearchParams({
    tipo: 'wfs',
    dataset,
  });

  if (bbox) {
    params.set('bbox', bbox);
  }

  const url = `${DATACRIM_PROXY_URL}?${params.toString()}`;

  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await axios.get(url, {
        timeout,
        headers: {
          ...DEFAULT_HEADERS,
          ...(attempt > 1 ? { 'Accept-Encoding': 'identity', Connection: 'close' } : {}),
        },
        responseType: 'json',
        validateStatus: () => true,
      });

      if (response.status < 200 || response.status >= 300) {
        throw new Error(`INEI DATACRIM retorno status ${response.status}`);
      }

      const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
      if (data?.error) {
        throw new Error(`INEI DATACRIM error: ${typeof data.error === 'string' ? data.error : JSON.stringify(data.error)}`);
      }

      const features = Array.isArray(data?.features) ? data.features : [];
      const points = features.map(normalizeFeature).filter(Boolean);

      return {
        points,
        totalFeatures: Number(data?.totalFeatures ?? data?.numberMatched ?? points.length),
      };
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  throw lastError;
}

/**
 * Obtiene puntos de delitos (compatible con llamadas existentes)
 */
async function fetchCrimePoints(options = {}) {
  const { bbox = null, dataset = DEFAULT_DATASET } = options;
  const { points } = await queryDatacrimWfs({ bbox, dataset });
  return points;
}

/**
 * Obtiene puntos de delitos por bounding box en WGS84
 */
async function fetchCrimePointsByBounds(minLat, maxLat, minLon, maxLon, options = {}) {
  const bbox = `${minLon},${minLat},${maxLon},${maxLat}`;
  const { points } = await queryDatacrimWfs({ bbox, dataset: options.dataset || DEFAULT_DATASET });
  return points;
}

/**
 * Obtiene puntos dividiendo un bounding box en una cuadricula (evita el tope de 5000 del proxy WFS)
 */
async function fetchCrimePointsByGrid([minLon, minLat, maxLon, maxLat], gridSize = 4, options = {}) {
  const dataset = options.dataset || DEFAULT_DATASET;
  const delayMs = options.delayMs ?? 300;
  const lonStep = (maxLon - minLon) / gridSize;
  const latStep = (maxLat - minLat) / gridSize;
  const allPoints = [];

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const cellMinLon = minLon + col * lonStep;
      const cellMaxLon = cellMinLon + lonStep;
      const cellMinLat = minLat + row * latStep;
      const cellMaxLat = cellMinLat + latStep;
      const bbox = `${cellMinLon.toFixed(6)},${cellMinLat.toFixed(6)},${cellMaxLon.toFixed(6)},${cellMaxLat.toFixed(6)}`;

      try {
        const { points } = await queryDatacrimWfs({ bbox, dataset });
        if (points.length > 0) {
          allPoints.push(...points);
        }
      } catch (error) {
        console.warn(`INEI: error consultando celda ${row},${col}:`, error.message);
      }

      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  return allPoints;
}

/**
 * Obtiene puntos de delitos por codigo de departamento (ej: '15' para Lima)
 */
async function fetchCrimePointsByDepartment(deptCode, options = {}) {
  const code = String(deptCode).padStart(2, '0');
  const bounds = DEPARTMENT_BOUNDS[code];

  if (!bounds) {
    console.warn(`INEI: codigo de departamento no reconocido (${code}), consultando muestra nacional`);
    return fetchCrimePoints(options);
  }

  // Lima tiene gran densidad: usar cuadricula 4x4 por defecto (hasta 80k puntos)
  const gridSize = options.gridSize || (code === '15' ? 4 : 2);
  console.log(`INEI: descargando delitos para departamento ${code} (cuadricula ${gridSize}x${gridSize})...`);

  const points = await fetchCrimePointsByGrid(bounds, gridSize, options);
  const filtered = points.filter((p) => !p.attributes?.CCDD || String(p.attributes.CCDD).padStart(2, '0') === code || (code === '15' && p.attributes.CCDD === '07'));

  console.log(`INEI: ${filtered.length} puntos obtenidos para departamento ${code}`);
  return filtered;
}

/**
 * Obtiene puntos de delitos filtrados por tipo de delito
 */
async function fetchCrimePointsByCrimeType(crimeType, options = {}) {
  const points = await fetchCrimePoints(options);
  const target = String(crimeType || '').toLowerCase();
  return points.filter((p) => String(p.attributes?.DELITO_ESP || '').toLowerCase().includes(target));
}

/**
 * Obtiene todos los puntos configurados (por departamentos o nacional)
 */
async function fetchAllCrimePoints(options = {}) {
  const rawDepts = options.departments || process.env.INEI_DEPARTMENTS || '15';
  const depts = Array.isArray(rawDepts)
    ? rawDepts
    : String(rawDepts).split(',').map((d) => d.trim()).filter(Boolean);

  if (depts.length === 1 && depts[0] === '*') {
    const allCodes = Object.keys(DEPARTMENT_BOUNDS);
    const allPoints = [];
    for (const code of allCodes) {
      const pts = await fetchCrimePointsByDepartment(code, { ...options, gridSize: code === '15' ? 4 : 1 });
      allPoints.push(...pts);
    }
    console.log(`INEI: total de ${allPoints.length} puntos obtenidos (nacional)`);
    return allPoints;
  }

  const allPoints = [];
  for (const code of depts) {
    const pts = await fetchCrimePointsByDepartment(code, options);
    allPoints.push(...pts);
  }

  console.log(`INEI: total de ${allPoints.length} puntos obtenidos`);
  return allPoints;
}

module.exports = {
  fetchCrimePoints,
  fetchCrimePointsByDepartment,
  fetchCrimePointsByCrimeType,
  fetchCrimePointsByBounds,
  fetchCrimePointsByGrid,
  fetchAllCrimePoints,
  queryDatacrimWfs,
  webMercatorToWGS84,
  DATACRIM_PROXY_URL,
  DEFAULT_DATASET,
  DEPARTMENT_BOUNDS,
};
