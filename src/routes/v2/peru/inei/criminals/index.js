const { Router } = require('express');
const {
  initializeDatabase,
  upsertCrimePoints,
  getCrimePoints,
  getCrimeStats,
  countCrimePoints,
  getCrimeTypes,
} = require('../../../../../utils/inei-crime-db');
const {
  fetchAllCrimePoints,
  fetchCrimePointsByBounds,
} = require('../../../../../utils/inei-crime-scraper');

const router = Router();

const UPDATE_INTERVAL = parseInt(process.env.INEI_UPDATE_INTERVAL, 10) || 24 * 60 * 60 * 1000; // 24 horas
let isUpdating = false;

async function syncIneiCrimeData(force = false) {
  if (isUpdating) return;
  isUpdating = true;

  try {
    await initializeDatabase();
    const existingCount = await countCrimePoints();

    if (!force && existingCount > 0) {
      console.log(`INEI: tabla crime_points ya cuenta con ${existingCount} registros`);
      return;
    }

    console.log('INEI: iniciando descarga de puntos de delitos...');
    const points = await fetchAllCrimePoints();
    if (points.length === 0) {
      console.warn('INEI: no se obtuvieron puntos de delitos desde DATACRIM');
      return;
    }

    const result = await upsertCrimePoints(points);
    console.log(
      `INEI: actualizacion completada (${result.inserted} insertados, ${result.duplicated} duplicados, ${result.failed} fallidos)`
    );
  } catch (error) {
    console.error('INEI: error durante la actualizacion:', error.message);
  } finally {
    isUpdating = false;
  }
}

if (!global.ineiCrimeUpdateStarted) {
  global.ineiCrimeUpdateStarted = true;
  console.log(`INEI: actualizaciones cada ${Math.round(UPDATE_INTERVAL / 3600000)} horas`);

  // Si la tabla esta vacia al arrancar, poblarla en segundo plano
  syncIneiCrimeData(false);

  const timer = setInterval(() => {
    syncIneiCrimeData(true);
  }, UPDATE_INTERVAL);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
}

async function fetchLiveBboxFallback(filters) {
  if (
    !Number.isFinite(filters.minLat) ||
    !Number.isFinite(filters.maxLat) ||
    !Number.isFinite(filters.minLon) ||
    !Number.isFinite(filters.maxLon)
  ) {
    return null;
  }

  try {
    const livePoints = await fetchCrimePointsByBounds(
      filters.minLat,
      filters.maxLat,
      filters.minLon,
      filters.maxLon
    );

    if (!livePoints || livePoints.length === 0) {
      return null;
    }

    // Guardar en segundo plano para futuras consultas
    upsertCrimePoints(livePoints).catch((err) => {
      console.warn('INEI: error guardando fallback bbox en BD:', err.message);
    });

    const filtered = livePoints.filter((p) => {
      const attrs = p.attributes || {};
      if (filters.crimeType && !String(attrs.DELITO_ESP || '').toLowerCase().includes(filters.crimeType.toLowerCase())) {
        return false;
      }
      if (filters.deptCode && String(attrs.CCDD || '') !== String(filters.deptCode)) return false;
      if (filters.provCode && String(attrs.CCPP || '') !== String(filters.provCode)) return false;
      if (filters.distCode && String(attrs.CCDI || '') !== String(filters.distCode)) return false;
      if (filters.ubigeo && String(attrs.UBIGEO || '') !== String(filters.ubigeo)) return false;
      return true;
    });

    return filtered.map((p) => ({
      source_id: p.attributes?.OBJECTID ?? null,
      ubigeo_code: p.attributes?.UBIGEO ?? null,
      longitude: p.longitude,
      latitude: p.latitude,
      crime_type: p.attributes?.DELITO_ESP ?? null,
      dept_code: p.attributes?.CCDD ?? null,
      dept_name: p.attributes?.NOMBDEP ?? null,
      prov_code: p.attributes?.CCPP ?? null,
      prov_name: p.attributes?.NOMBPROV ?? null,
      dist_code: p.attributes?.CCDI ?? null,
      dist_name: p.attributes?.NOMBDIST ?? null,
      capital_name: p.attributes?.CAPITAL ?? null,
      origin_desc: p.attributes?.PROCEDEN_D ?? null,
      urban_nucleus: p.attributes?.NUCLEO_URB ?? null,
      influence_zone: p.attributes?.ZONA__INFL ?? null,
    }));
  } catch (error) {
    console.warn('INEI: fallback WFS en vivo fallido:', error.message);
    return null;
  }
}

/**
 * GET /v2/peru/inei/criminals
 * Obtiene puntos de delitos con filtros
 */
router.get('/', async (req, res) => {
  try {
    const {
      limit = 100,
      offset = 0,
      crime_type,
      dept_code,
      prov_code,
      dist_code,
      ubigeo,
      min_lat,
      max_lat,
      min_lon,
      max_lon,
    } = req.query;

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 1000);
    const parsedOffset = Math.max(parseInt(offset, 10) || 0, 0);

    const filters = {
      limit: parsedLimit,
      offset: parsedOffset,
    };

    if (crime_type) filters.crimeType = crime_type;
    if (dept_code) filters.deptCode = dept_code;
    if (prov_code) filters.provCode = prov_code;
    if (dist_code) filters.distCode = dist_code;
    if (ubigeo) filters.ubigeo = ubigeo;

    if (min_lat && max_lat && min_lon && max_lon) {
      filters.minLat = parseFloat(min_lat);
      filters.maxLat = parseFloat(max_lat);
      filters.minLon = parseFloat(min_lon);
      filters.maxLon = parseFloat(max_lon);
    }

    let points = await getCrimePoints(filters);
    let total = await countCrimePoints(filters);

    if (total === 0 && filters.minLat !== undefined) {
      const liveRows = await fetchLiveBboxFallback(filters);
      if (liveRows && liveRows.length > 0) {
        total = liveRows.length;
        points = liveRows.slice(parsedOffset, parsedOffset + parsedLimit);
      }
    }

    res.json({
      success: true,
      data: points,
      pagination: {
        total,
        limit: parsedLimit,
        offset: parsedOffset,
        returned: points.length,
      },
      filters: {
        crime_type: crime_type || null,
        dept_code: dept_code || null,
        prov_code: prov_code || null,
        dist_code: dist_code || null,
        ubigeo: ubigeo || null,
        bbox: min_lat && max_lat && min_lon && max_lon ? { min_lat, max_lat, min_lon, max_lon } : null,
      },
    });
  } catch (error) {
    console.error('Error obteniendo puntos de delitos:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener puntos de delitos',
      message: error.message,
    });
  }
});

/**
 * GET /v2/peru/inei/criminals/stats
 * Obtiene estadísticas de delitos
 */
router.get('/stats', async (req, res) => {
  try {
    const stats = await getCrimeStats();

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    console.error('Error obteniendo estadísticas de delitos:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener estadísticas',
      message: error.message,
    });
  }
});

/**
 * GET /v2/peru/inei/criminals/types
 * Obtiene tipos de delitos disponibles
 */
router.get('/types', async (req, res) => {
  try {
    const types = await getCrimeTypes();

    res.json({
      success: true,
      data: types,
      total: types.length,
    });
  } catch (error) {
    console.error('Error obteniendo tipos de delitos:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener tipos de delitos',
      message: error.message,
    });
  }
});

/**
 * GET /v2/peru/inei/criminals/heatmap
 * Obtiene datos optimizados para mapa de calor
 */
router.get('/heatmap', async (req, res) => {
  try {
    const {
      limit = 5000,
      offset = 0,
      crime_type,
      dept_code,
      prov_code,
      dist_code,
      min_lat,
      max_lat,
      min_lon,
      max_lon,
    } = req.query;

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 5000, 1), 20000);
    const parsedOffset = Math.max(parseInt(offset, 10) || 0, 0);

    const filters = {
      limit: parsedLimit,
      offset: parsedOffset,
    };

    if (crime_type) filters.crimeType = crime_type;
    if (dept_code) filters.deptCode = dept_code;
    if (prov_code) filters.provCode = prov_code;
    if (dist_code) filters.distCode = dist_code;

    if (min_lat && max_lat && min_lon && max_lon) {
      filters.minLat = parseFloat(min_lat);
      filters.maxLat = parseFloat(max_lat);
      filters.minLon = parseFloat(min_lon);
      filters.maxLon = parseFloat(max_lon);
    }

    let points = await getCrimePoints(filters);
    let total = await countCrimePoints(filters);

    if (total === 0 && filters.minLat !== undefined) {
      const liveRows = await fetchLiveBboxFallback(filters);
      if (liveRows && liveRows.length > 0) {
        total = liveRows.length;
        points = liveRows.slice(parsedOffset, parsedOffset + parsedLimit);
      }
    }

    const heatmapData = points.map((p) => ({
      lat: Number(p.latitude),
      lon: Number(p.longitude),
      type: p.crime_type,
      intensity: 1,
    }));

    res.json({
      success: true,
      data: heatmapData,
      pagination: {
        total,
        limit: parsedLimit,
        offset: parsedOffset,
        returned: heatmapData.length,
      },
      filters: {
        crime_type: crime_type || null,
        dept_code: dept_code || null,
        prov_code: prov_code || null,
        dist_code: dist_code || null,
        bbox: min_lat && max_lat && min_lon && max_lon ? { min_lat, max_lat, min_lon, max_lon } : null,
      },
    });
  } catch (error) {
    console.error('Error obteniendo datos de heatmap:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener datos de heatmap',
      message: error.message,
    });
  }
});

/**
 * GET /v2/peru/inei/criminals/by-location
 * Obtiene delitos por ubicación (departamento, provincia, distrito)
 */
router.get('/by-location', async (req, res) => {
  try {
    const { dept_code, prov_code, dist_code, limit = 100 } = req.query;

    if (!dept_code) {
      return res.status(400).json({
        success: false,
        error: 'Parámetro dept_code es requerido',
      });
    }

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 1000);

    const filters = {
      deptCode: dept_code,
      limit: parsedLimit,
      offset: 0,
    };

    if (prov_code) filters.provCode = prov_code;
    if (dist_code) filters.distCode = dist_code;

    const points = await getCrimePoints(filters);
    const total = await countCrimePoints(filters);

    res.json({
      success: true,
      data: points,
      total,
      location: {
        dept_code: dept_code,
        prov_code: prov_code || null,
        dist_code: dist_code || null,
      },
    });
  } catch (error) {
    console.error('Error obteniendo delitos por ubicación:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener delitos por ubicación',
      message: error.message,
    });
  }
});

module.exports = router;
