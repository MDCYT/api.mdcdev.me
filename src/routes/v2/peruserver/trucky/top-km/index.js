const { Router } = require('express');
const axios = require('axios');

const router = Router();

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const CACHE_TTL_CURRENT_MONTH_MS = 30 * 60 * 1000;

const accumulatedCache = new Map();

const nowUtc = () => new Date();

const formatTimestampHuman = (date) => {
  const pad = (num) => String(num).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
};

const getSupabaseBaseUrl = () => (
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  ''
).replace(/\/+$/, '');

const getSupabaseKey = () => (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_KEY ||
  ''
);

const getSupabaseHeaders = () => {
  const url = getSupabaseBaseUrl();
  const key = getSupabaseKey();
  if (!url || !key) {
    throw new Error('Falta configurar SUPABASE_URL o SUPABASE_ANON_KEY');
  }

  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
};

const getSupabaseCacheEnv = () => {
  const url = getSupabaseBaseUrl();
  const key = getSupabaseKey();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || key;

  if (!url || !key) return null;

  return {
    url,
    anonKey: key,
    key,
    serviceRoleKey,
  };
};

const parseStartMonthYear = (query) => {
  const currentDate = nowUtc();
  const currentMonth = currentDate.getUTCMonth() + 1;
  const currentYear = currentDate.getUTCFullYear();
  const rawMonth = query.month ?? query.mes;
  const rawYear = query.year ?? query.anio ?? query.año;
  const month = parseInt(rawMonth, 10);

  if (Number.isNaN(month)) {
    return { error: 'El parametro month es obligatorio y debe ser un numero entre 1 y 12' };
  }

  if (month < 1 || month > 12) {
    return { error: 'El parametro month debe estar entre 1 y 12' };
  }

  let year = parseInt(rawYear, 10);
  if (Number.isNaN(year)) {
    year = month > currentMonth ? currentYear - 1 : currentYear;
  }

  if (year < 2000 || year > currentYear + 20) {
    return { error: `El parametro year debe estar entre 2000 y ${currentYear + 20}` };
  }

  return { month, year };
};

const parseLimit = (rawLimit) => {
  const parsed = parseInt(rawLimit, 10);
  if (Number.isNaN(parsed)) return DEFAULT_LIMIT;
  if (parsed < 1) return 1;
  if (parsed > MAX_LIMIT) return MAX_LIMIT;
  return parsed;
};

const parseBoolean = (rawValue, defaultValue) => {
  if (rawValue == null) return defaultValue;
  const value = String(rawValue).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on'].includes(value)) return true;
  if (['0', 'false', 'no', 'n', 'off'].includes(value)) return false;
  return defaultValue;
};

const generateMonthRanges = (startMonth, startYear, endMonth, endYear) => {
  const ranges = [];
  let currentMonth = startMonth;
  let currentYear = startYear;

  while (currentYear < endYear || (currentYear === endYear && currentMonth <= endMonth)) {
    ranges.push({ month: currentMonth, year: currentYear });
    currentMonth += 1;
    if (currentMonth > 12) {
      currentMonth = 1;
      currentYear += 1;
    }
  }

  return ranges;
};

const chunkArray = (items, size) => {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};

const fetchAllJobsFromStart = async (startDateIso) => {
  const supabaseUrl = getSupabaseBaseUrl();
  const headers = getSupabaseHeaders();
  const pageSize = 1000;
  const jobs = [];
  let offset = 0;

  while (true) {
    const response = await axios.get(
      `${supabaseUrl}/rest/v1/jobs_webhooks?created_at=gte.${startDateIso}&select=company_id,driven_distance_km,real_driven_distance_km,job_id,created_at,status,event_type&order=created_at.asc&limit=${pageSize}&offset=${offset}`,
      {
        headers,
        timeout: 30000,
      }
    );

    const rows = Array.isArray(response.data) ? response.data : [];
    jobs.push(...rows);

    if (rows.length < pageSize) {
      break;
    }

    offset += pageSize;
  }

  return jobs;
};

const fetchCompaniesMap = async (companyIds = null) => {
  const supabaseUrl = getSupabaseBaseUrl();
  const headers = getSupabaseHeaders();
  const companiesMap = new Map();

  const batches = companyIds == null ? [null] : chunkArray(companyIds, 150);

  for (const batch of batches) {
    const response = await axios.get(
      batch == null
        ? `${supabaseUrl}/rest/v1/trucky_companies?select=company_id,name,tag,members_count&order=company_id.asc`
        : `${supabaseUrl}/rest/v1/trucky_companies?company_id=in.(${batch.join(',')})&select=company_id,name,tag,members_count`,
      {
        headers,
        timeout: 15000,
      }
    );

    const rows = Array.isArray(response.data) ? response.data : [];
    for (const row of rows) {
      companiesMap.set(Number(row.company_id), row);
    }
  }

  return companiesMap;
};

const buildAccumulatedResponse = async ({ startMonth, startYear, limit }) => {
  const currentDate = nowUtc();
  const currentMonth = currentDate.getUTCMonth() + 1;
  const currentYear = currentDate.getUTCFullYear();
  const monthRanges = generateMonthRanges(startMonth, startYear, currentMonth, currentYear);
  const startDate = new Date(Date.UTC(startYear, startMonth - 1, 1));
  const companiesMap = await fetchCompaniesMap();
  const jobs = await fetchAllJobsFromStart(startDate.toISOString());
  const rankingMap = new Map(
    [...companiesMap.values()].map((company) => [Number(company.company_id), {
      id: Number(company.company_id),
      total_distance: 0,
      total_jobs: 0,
      months_processed: monthRanges.length,
      months_with_errors: 0,
    }])
  );

  for (const job of jobs) {
    const companyId = Number(job.company_id);
    if (!Number.isFinite(companyId) || companyId <= 0) continue;

    if (!rankingMap.has(companyId)) {
      rankingMap.set(companyId, {
        id: companyId,
        total_distance: 0,
        total_jobs: 0,
        months_processed: monthRanges.length,
        months_with_errors: 0,
      });
    }

    const item = rankingMap.get(companyId);
    const distance = Number(job.driven_distance_km ?? job.real_driven_distance_km) || 0;
    item.total_distance += distance;
    const eventType = String(job.event_type || '').trim().toLowerCase();
    if (eventType === 'job_completed') {
      item.total_jobs += 1;
    }
  }

  const items = [...rankingMap.values()]
    .map((item) => {
      const company = companiesMap.get(item.id) || {};
      return {
        ...item,
        total_distance: Math.floor(Number(item.total_distance) || 0),
        name: company.name || `Empresa ${item.id}`,
        tag: company.tag || '',
        members: Number.isFinite(Number(company.members_count)) ? Number(company.members_count) : null,
      };
    })
    .sort((a, b) => b.total_distance - a.total_distance)
    .slice(0, limit);

  const generatedAt = nowUtc();

  return {
    ok: true,
    limit,
    period: {
      from: { month: startMonth, year: startYear },
      to: { month: currentMonth, year: currentYear },
      total_months: monthRanges.length,
    },
    count_companies_total: rankingMap.size,
    count_companies_processed: items.length,
    items,
    timestamp: Math.floor(generatedAt.getTime() / 1000),
    timestamp_human: formatTimestampHuman(generatedAt),
    note: 'Kilometros acumulados desde el mes/anio inicial hasta el mes actual',
  };
};

const getAccumulatedCacheKey = ({ startMonth, startYear, limit }) => `accumulated-${startYear}-${startMonth}-${limit}`;
const getBackupCacheKey = ({ startMonth, startYear, limit }) => `accumulated-${startYear}-${startMonth}-${limit}`;

const fetchBackupPayload = async ({ startMonth, startYear, limit }) => {
  const env = getSupabaseCacheEnv();
  const readKey = (env && (env.anonKey || env.key)) || '';

  if (!env || !readKey) return null;

  try {
    const response = await axios.get(
      `${env.url}/rest/v1/trucky_top_km_cache?select=payload,updated_at&cache_key=eq.${encodeURIComponent(getBackupCacheKey({ startMonth, startYear, limit }))}&limit=1`,
      {
        headers: {
          apikey: readKey,
          Authorization: `Bearer ${readKey}`,
        },
        timeout: 8000,
      }
    );

    const rows = Array.isArray(response.data) ? response.data : [];
    const row = rows[0] || null;
    if (!row || !row.payload || typeof row.payload !== 'object') return null;

    return {
      payload: row.payload,
      updatedAt: row.updated_at || null,
    };
  } catch (error) {
    return null;
  }
};

const saveBackupPayload = async ({ startMonth, startYear, limit }, payload) => {
  const env = getSupabaseCacheEnv();
  if (!env || !env.serviceRoleKey) return;

  try {
    await axios.post(
      `${env.url}/rest/v1/trucky_top_km_cache`,
      [{
        cache_key: getBackupCacheKey({ startMonth, startYear, limit }),
        payload,
        updated_at: new Date().toISOString(),
      }],
      {
        headers: {
          apikey: env.serviceRoleKey,
          Authorization: `Bearer ${env.serviceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        timeout: 10000,
      }
    );
  } catch (error) {
    // No bloquear respuesta principal por fallo de backup.
  }
};

const getCacheEntry = (cacheKey) => {
  if (!accumulatedCache.has(cacheKey)) {
    accumulatedCache.set(cacheKey, {
      payload: null,
      payloadSource: 'memory',
      nextRefreshAt: 0,
      inFlight: null,
      lastError: null,
    });
  }

  return accumulatedCache.get(cacheKey);
};

const refreshCacheEntry = async (entry, params) => {
  try {
    const payload = await buildAccumulatedResponse(params);
    entry.payload = payload;
    entry.payloadSource = 'memory';
    entry.nextRefreshAt = Date.now() + CACHE_TTL_CURRENT_MONTH_MS;
    entry.lastError = null;

    await saveBackupPayload(params, payload);
  } catch (error) {
    entry.lastError = {
      message: error.message || 'Error desconocido al actualizar cache',
      at: new Date().toISOString(),
    };
    entry.nextRefreshAt = Date.now() + CACHE_TTL_CURRENT_MONTH_MS;
    throw error;
  }
};

router.get('/', async (req, res) => {
  try {
    const parsedStartMonthYear = parseStartMonthYear(req.query);
    if (parsedStartMonthYear.error) {
      return res.status(400).json({
        ok: false,
        error: parsedStartMonthYear.error,
        timestamp: Math.floor(Date.now() / 1000),
      });
    }

    const { month: startMonth, year: startYear } = parsedStartMonthYear;
    const limit = parseLimit(req.query.limit);
    const cacheKey = getAccumulatedCacheKey({ startMonth, startYear, limit });
    const entry = getCacheEntry(cacheKey);
    const forceRefresh = parseBoolean(req.query.refresh, false);
    const shouldRefresh = forceRefresh || !entry.payload || Date.now() >= entry.nextRefreshAt;

    if (shouldRefresh && !entry.inFlight) {
      entry.inFlight = refreshCacheEntry(entry, { startMonth, startYear, limit })
        .finally(() => {
          entry.inFlight = null;
        });
    }

    if (entry.inFlight && !entry.payload) {
      try {
        await entry.inFlight;
      } catch (error) {
        const backup = await fetchBackupPayload({ startMonth, startYear, limit });
        if (backup && backup.payload) {
          entry.payload = backup.payload;
          entry.payloadSource = 'backup';
          entry.nextRefreshAt = Date.now() + CACHE_TTL_CURRENT_MONTH_MS;
        } else {
          throw error;
        }
      }
    }

    if (!entry.payload) {
      throw new Error('No se pudo generar el top acumulado');
    }

    return res.json({
      ...entry.payload,
      cache: {
        source: entry.payloadSource,
        stale: shouldRefresh && Boolean(entry.lastError),
        next_refresh_at: entry.nextRefreshAt,
        last_error: entry.lastError,
      },
    });
  } catch (error) {
    console.error('Error en /top-km:', error.message);
    return res.status(500).json({
      ok: false,
      error: error.message || 'Error interno',
      timestamp: Math.floor(Date.now() / 1000),
    });
  }
});

module.exports = router;
