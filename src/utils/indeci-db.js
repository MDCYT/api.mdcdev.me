const mysql = require('mysql2/promise');

// Crear pool de conexiones a MariaDB
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
});
const { onShutdown } = require('./lifecycle');
onShutdown('indeci-mysql-pool', () => pool.end());


let schemaPromise = null;

/**
 * Detecta el esquema real de `indeci_incidentes` para soportar tanto:
 * - Esquema init_mariadb.sql / VPS: id (INT AI), sinpad_id, event_type, description, department, province, district, latitude, longitude, occurred_at, raw
 * - Esquema legacy: id (VARCHAR), sinpad_code, type, description, location, district, province, region, occurred_at, latitude, longitude, affected_people, object_id, raw_timestamp_ms, raw
 */
async function getIndeciSchema(connection) {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const [cols] = await connection.query('SHOW COLUMNS FROM indeci_incidentes');
      const colNames = new Set(cols.map((c) => c.Field));
      const usesSinpadIdSchema = colNames.has('sinpad_id') && !colNames.has('sinpad_code');
      return { usesSinpadIdSchema };
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }

  return schemaPromise;
}

function extractRawUniqueId(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.properties?.id != null) return `COEN-${raw.properties.id}`;
  if (raw.properties?.['Código SINPAD']) return String(raw.properties['Código SINPAD']);
  if (raw.attributes?.IDE_SINPAD != null) return String(raw.attributes.IDE_SINPAD);
  return null;
}

function uniqueLocationParts(...parts) {
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const clean = String(p || '').trim();
    if (!clean) continue;
    const key = clean.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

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

function normalizeRow(row) {
  if (!row) return row;

  let parsedRaw = row.raw;
  if (typeof parsedRaw === 'string') {
    try {
      parsedRaw = JSON.parse(parsedRaw);
    } catch {
      parsedRaw = row.raw;
    }
  }

  const props = parsedRaw && typeof parsedRaw === 'object' ? parsedRaw.properties : null;
  const rawDanger = props?.['Tipo de peligro'] || parsedRaw?.attributes?.FENOMENO || null;
  const fenomeno = rawDanger ? String(rawDanger).replace(/^\d+\s+/, '').trim() : (row.event_type ?? row.type ?? null);
  const hechos = stripHtml(props?.Hechos) || parsedRaw?.attributes?.DESCRIPCION || row.description || fenomeno;
  const locationParts = uniqueLocationParts(row.district, row.province, row.department ?? row.region);

  // Asegurar compatibilidad de raw.attributes si vino de COEN GeoJSON
  if (parsedRaw && typeof parsedRaw === 'object' && props) {
    parsedRaw = {
      ...parsedRaw,
      attributes: {
        ...(parsedRaw.attributes || {}),
        IDE_SINPAD: row.sinpad_id ?? row.sinpad_code ?? null,
        OBJECTID: props.id ?? null,
        FENOMENO: fenomeno,
        DESCRIPCION: hechos,
        DISTRITO: row.district ?? '',
        PROVINCIA: row.province ?? '',
        DEPARTAMENTO: row.department ?? row.region ?? '',
        REGION: row.department ?? row.region ?? '',
      },
    };
  }

  return {
    ...row,
    raw: parsedRaw,
    sinpad_code: row.sinpad_code ?? row.sinpad_id ?? null,
    type: row.type ?? row.event_type ?? null,
    fenomeno,
    // Mantener description con el nombre corto del fenomeno (como en la API original de ArcGIS)
    // y exponer el detalle narrativo en `hechos` y `raw.attributes.DESCRIPCION`
    description: fenomeno || row.description || null,
    hechos,
    region: row.region ?? row.department ?? null,
    location: row.location ?? (locationParts.length > 0 ? locationParts.join(', ') : null),
    ...(props?.document ? { document: props.document } : {}),
    ...(props?.documentName ? { document_name: props.documentName } : {}),
    ...(props?.Icono ? { icon: props.Icono } : {}),
  };
}

/**
 * Convierte fecha ISO 8601 a formato MySQL DATETIME
 */
function convertToMySQLDatetime(isoDate) {
  if (!isoDate) return null;

  try {
    const date = new Date(isoDate);
    if (isNaN(date.getTime())) return null;

    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hours = String(date.getUTCHours()).padStart(2, '0');
    const minutes = String(date.getUTCMinutes()).padStart(2, '0');
    const seconds = String(date.getUTCSeconds()).padStart(2, '0');

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  } catch (error) {
    console.error('Error convirtiendo fecha:', error);
    return null;
  }
}

async function deduplicateIndeciRecords() {
  const connection = await pool.getConnection();
  try {
    // Obtener todos los registros con su created_at para preservar el más viejo
    const [rows] = await connection.query('SELECT id, raw, created_at FROM indeci_incidentes WHERE raw IS NOT NULL');

    const ideMap = {}; // IDE_SINPAD -> {id, created_at}
    const allIdsByIde = {}; // IDE_SINPAD -> array de todos los IDs

    // Agrupar por IDE_SINPAD extraído del raw
    for (const row of rows) {
      try {
        const raw = typeof row.raw === 'string' ? JSON.parse(row.raw) : row.raw;
        const ideSinpad = extractRawUniqueId(raw);

        if (ideSinpad) {
          // Trackear todos los IDs para este IDE_SINPAD
          if (!allIdsByIde[ideSinpad]) {
            allIdsByIde[ideSinpad] = [];
          }
          allIdsByIde[ideSinpad].push(row.id);

          // Mantener el registro más viejo
          if (!ideMap[ideSinpad]) {
            ideMap[ideSinpad] = row;
          } else {
            const existingDate = new Date(ideMap[ideSinpad].created_at);
            const currentDate = new Date(row.created_at);

            if (currentDate < existingDate) {
              ideMap[ideSinpad] = row;
            }
          }
        }
      } catch (e) {
        // Saltar si hay error parseando raw
      }
    }

    // Identificar IDs a ELIMINAR (solo de los grupos que tienen duplicados)
    const idsToDelete = [];
    for (const ideSinpad in allIdsByIde) {
      if (allIdsByIde[ideSinpad].length > 1) {
        // Hay duplicados, eliminar todos excepto el más viejo
        const keepId = ideMap[ideSinpad].id;
        const otherIds = allIdsByIde[ideSinpad].filter(id => id !== keepId);
        idsToDelete.push(...otherIds);
      }
    }

    // Eliminar solo los IDs duplicados identificados
    let totalDeleted = 0;
    if (idsToDelete.length > 0) {
      const placeholders = idsToDelete.map(() => '?').join(',');
      const deleteQuery = `DELETE FROM indeci_incidentes WHERE id IN (${placeholders})`;
      const result = await connection.query(deleteQuery, idsToDelete);
      totalDeleted = result[0]?.affectedRows || 0;
    }

    console.log(`INDECI: eliminados ${totalDeleted} registros duplicados (mantenidos los más viejos por IDE_SINPAD)`);
    return totalDeleted;
  } finally {
    connection.release();
  }
}

async function countIndeciDuplicates() {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query('SELECT id, raw, created_at FROM indeci_incidentes WHERE raw IS NOT NULL');

    const ideMap = {}; // IDE_SINPAD -> array de {id, created_at}

    // Agrupar por IDE_SINPAD extraído del raw
    for (const row of rows) {
      try {
        const raw = typeof row.raw === 'string' ? JSON.parse(row.raw) : row.raw;
        const ideSinpad = extractRawUniqueId(raw);

        if (ideSinpad) {
          if (!ideMap[ideSinpad]) {
            ideMap[ideSinpad] = [];
          }
          ideMap[ideSinpad].push(row);
        }
      } catch (e) {
        // Saltar si hay error parseando raw
      }
    }

    // Retornar solo los que tienen duplicados con detalles
    return Object.entries(ideMap)
      .filter(([_, records]) => records.length > 1)
      .map(([ideSinpad, records]) => ({
        ide_sinpad: ideSinpad,
        count: records.length,
        records: records.map(r => ({ id: r.id, created_at: r.created_at }))
      }));
  } finally {
    connection.release();
  }
}

async function batchUpsertIndeci(incidentes) {
  const connection = await pool.getConnection();
  try {
    const schema = await getIndeciSchema(connection);

    for (const incidente of incidentes) {
      if (schema.usesSinpadIdSchema) {
        const query = `
          INSERT INTO indeci_incidentes (
            sinpad_id, event_type, description, department, province, district,
            occurred_at, latitude, longitude, raw
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            event_type = VALUES(event_type),
            description = VALUES(description),
            department = VALUES(department),
            province = VALUES(province),
            district = VALUES(district),
            occurred_at = VALUES(occurred_at),
            latitude = VALUES(latitude),
            longitude = VALUES(longitude),
            raw = VALUES(raw)
        `;

        const values = [
          incidente.sinpad_code || incidente.id,
          incidente.type || incidente.event_type,
          incidente.description,
          incidente.region || incidente.department || null,
          incidente.province || null,
          incidente.district || null,
          convertToMySQLDatetime(incidente.occurred_at),
          incidente.latitude,
          incidente.longitude,
          JSON.stringify(incidente.raw || {}),
        ];

        await connection.query(query, values);
      } else {
        const query = `
          INSERT INTO indeci_incidentes (
            id, sinpad_code, type, description, location, district, province, region,
            occurred_at, latitude, longitude, affected_people, object_id, raw_timestamp_ms, raw
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            sinpad_code = VALUES(sinpad_code),
            type = VALUES(type),
            description = VALUES(description),
            location = VALUES(location),
            district = VALUES(district),
            province = VALUES(province),
            region = VALUES(region),
            latitude = VALUES(latitude),
            longitude = VALUES(longitude),
            affected_people = CASE
              WHEN VALUES(affected_people) <> 0 AND affected_people <> VALUES(affected_people)
                THEN VALUES(affected_people)
              ELSE affected_people
            END,
            object_id = VALUES(object_id),
            raw_timestamp_ms = VALUES(raw_timestamp_ms),
            raw = VALUES(raw)
        `;

        const values = [
          incidente.id,
          incidente.sinpad_code,
          incidente.type,
          incidente.description,
          incidente.location,
          incidente.district,
          incidente.province,
          incidente.region,
          convertToMySQLDatetime(incidente.occurred_at),
          incidente.latitude,
          incidente.longitude,
          incidente.affected_people,
          incidente.object_id,
          incidente.raw_timestamp_ms,
          JSON.stringify(incidente.raw || {}),
        ];

        await connection.query(query, values);
      }
    }
    return true;
  } finally {
    connection.release();
  }
}

async function getIndeciByHoursRange(hours = 24) {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      'SELECT * FROM indeci_incidentes WHERE occurred_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? HOUR) ORDER BY occurred_at DESC LIMIT 2000',
      [hours]
    );
    return rows.map(normalizeRow);
  } finally {
    connection.release();
  }
}

async function getIndeciByDaysRange(days = 1) {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      'SELECT * FROM indeci_incidentes WHERE occurred_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY) ORDER BY occurred_at DESC LIMIT 5000',
      [days]
    );
    return rows.map(normalizeRow);
  } finally {
    connection.release();
  }
}

async function getIndeciByDistrito(distrito) {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      'SELECT * FROM indeci_incidentes WHERE district LIKE ? ORDER BY occurred_at DESC LIMIT 1000',
      [`%${distrito}%`]
    );
    return rows.map(normalizeRow);
  } finally {
    connection.release();
  }
}

async function getIndeciLastUpdateStatus() {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      'SELECT MAX(created_at) as last_update, COUNT(*) as total_records FROM indeci_incidentes'
    );
    return rows[0] || { last_update: null, total_records: 0 };
  } finally {
    connection.release();
  }
}

module.exports = {
  pool,
  convertToMySQLDatetime,
  batchUpsertIndeci,
  deduplicateIndeciRecords,
  countIndeciDuplicates,
  getIndeciByHoursRange,
  getIndeciByDaysRange,
  getIndeciByDistrito,
  getIndeciLastUpdateStatus,
};
