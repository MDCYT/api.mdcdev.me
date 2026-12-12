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
onShutdown('bomberos-mysql-pool', () => pool.end());


let schemaPromise = null;

/**
 * Detecta el esquema real de `bomberos_incidentes` para soportar tanto:
 * - Esquema VPS actual: id (INT AI), incident_id, incident_type, address, district, ...
 * - Esquema init_mariadb.sql: id (VARCHAR), report_number, type, location, district, ...
 */
async function getBomberosSchema(connection) {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const [cols] = await connection.query('SHOW COLUMNS FROM bomberos_incidentes');
      const colNames = new Set(cols.map((c) => c.Field));
      const usesIncidentSchema = colNames.has('address') && !colNames.has('location');

      return {
        usesIncidentSchema,
        locationCol: usesIncidentSchema ? 'address' : 'location',
        typeCol: colNames.has('incident_type') && !colNames.has('type') ? 'incident_type' : 'type',
        reportCol: colNames.has('incident_id') && !colNames.has('report_number') ? 'incident_id' : 'report_number',
        hasRaw: colNames.has('raw'),
      };
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }

  return schemaPromise;
}

function normalizeRow(row) {
  if (!row) return row;
  return {
    ...row,
    report_number: row.report_number ?? row.incident_id ?? null,
    type: row.type ?? row.incident_type ?? null,
    location: row.location ?? row.address ?? null,
  };
}

/**
 * Convierte fecha ISO 8601 a formato MySQL DATETIME
 * @param {string} isoDate - Fecha en formato ISO (ej: "2026-02-24T05:39:52.000Z")
 * @returns {string|null} Fecha en formato MySQL DATETIME (ej: "2026-02-24 05:39:52")
 */
function convertToMySQLDatetime(isoDate) {
  if (!isoDate) return null;

  try {
    const date = new Date(isoDate);
    if (isNaN(date.getTime())) return null;

    // Formato: YYYY-MM-DD HH:MM:SS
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

/**
 * Obtiene todos los incidentes de la BD
 */
async function getIncidentes() {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query('SELECT * FROM bomberos_incidentes ORDER BY occurred_at DESC LIMIT 1000');
    return rows.map(normalizeRow);
  } finally {
    connection.release();
  }
}

/**
 * Obtiene incidentes con coordenadas faltantes o invalidas
 */
async function getIncidentesMissingGeo(limit = 50) {
  const connection = await pool.getConnection();
  try {
    const schema = await getBomberosSchema(connection);
    const [rows] = await connection.query(
      `
        SELECT id, \`${schema.locationCol}\` AS location, district, latitude, longitude
        FROM bomberos_incidentes
        WHERE latitude IS NULL
          OR longitude IS NULL
          OR (latitude = 0 AND longitude = 0)
          OR \`${schema.locationCol}\` REGEXP '\\([^)]*\\)'
        ORDER BY occurred_at DESC
        LIMIT ?
      `,
      [limit]
    );
    return rows;
  } finally {
    connection.release();
  }
}

/**
 * Actualiza coordenadas y ubicacion de un incidente
 */
async function updateIncidenteGeo(id, latitude, longitude, location) {
  const connection = await pool.getConnection();
  try {
    const schema = await getBomberosSchema(connection);
    await connection.query(
      `
        UPDATE bomberos_incidentes
        SET \`${schema.locationCol}\` = COALESCE(NULLIF(?, ''), \`${schema.locationCol}\`),
            latitude = COALESCE(?, latitude),
            longitude = COALESCE(?, longitude)
        WHERE id = ?
      `,
      [location, latitude, longitude, id]
    );
    return true;
  } finally {
    connection.release();
  }
}

/**
 * Obtiene un incidente por ID
 */
async function getIncidenteById(id) {
  const connection = await pool.getConnection();
  try {
    const schema = await getBomberosSchema(connection);
    const query = schema.usesIncidentSchema
      ? 'SELECT * FROM bomberos_incidentes WHERE id = ? OR incident_id = ? LIMIT 1'
      : 'SELECT * FROM bomberos_incidentes WHERE id = ? LIMIT 1';
    const params = schema.usesIncidentSchema ? [id, id] : [id];

    const [rows] = await connection.query(query, params);
    return rows.length > 0 ? normalizeRow(rows[0]) : null;
  } finally {
    connection.release();
  }
}

async function runUpsert(connection, schema, incidente) {
  const incidentId = incidente.numparte || incidente.report_number || incidente.incident_id || incidente.id;
  const incidentType = incidente.tipo || incidente.type || incidente.incident_type || null;
  const district = incidente.distrito || incidente.district || null;
  const location = incidente.ubicacion || incidente.location || incidente.address || null;
  const occurredAt = convertToMySQLDatetime(incidente.hora || incidente.occurred_at);
  const latitude = incidente.latitud !== undefined ? incidente.latitud : (incidente.latitude ?? null);
  const longitude = incidente.longitud !== undefined ? incidente.longitud : (incidente.longitude ?? null);

  if (schema.usesIncidentSchema) {
    const cols = ['incident_id', 'incident_type', 'district', 'address', 'occurred_at', 'latitude', 'longitude'];
    const values = [incidentId, incidentType, district, location, occurredAt, latitude, longitude];

    if (schema.hasRaw) {
      cols.push('raw');
      values.push(JSON.stringify(incidente));
    }

    const placeholders = cols.map(() => '?').join(', ');
    const query = `
      INSERT INTO bomberos_incidentes (${cols.join(', ')})
      VALUES (${placeholders})
      ON DUPLICATE KEY UPDATE
        incident_type = VALUES(incident_type),
        district = VALUES(district),
        address = VALUES(address),
        occurred_at = VALUES(occurred_at),
        latitude = COALESCE(VALUES(latitude), latitude),
        longitude = COALESCE(VALUES(longitude), longitude)
        ${schema.hasRaw ? ', raw = VALUES(raw)' : ''}
    `;

    await connection.query(query, values);
    return;
  }

  const query = `
    INSERT INTO bomberos_incidentes (id, report_number, type, district, location, occurred_at, latitude, longitude)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      report_number = VALUES(report_number),
      type = VALUES(type),
      district = VALUES(district),
      location = VALUES(location),
      occurred_at = VALUES(occurred_at),
      latitude = COALESCE(VALUES(latitude), latitude),
      longitude = COALESCE(VALUES(longitude), longitude)
  `;

  const values = [
    incidente.id || incidentId,
    incidentId,
    incidentType,
    district,
    location,
    occurredAt,
    latitude,
    longitude,
  ];

  await connection.query(query, values);
}

/**
 * Inserta un nuevo incidente o actualiza si ya existe
 */
async function upsertIncidente(incidente) {
  const connection = await pool.getConnection();
  try {
    const schema = await getBomberosSchema(connection);
    await runUpsert(connection, schema, incidente);
    return true;
  } finally {
    connection.release();
  }
}

/**
 * Inserta múltiples incidentes
 */
async function batchUpsertIncidentes(incidentes) {
  const connection = await pool.getConnection();
  try {
    const schema = await getBomberosSchema(connection);
    for (const incidente of incidentes) {
      await runUpsert(connection, schema, incidente);
    }
    return true;
  } finally {
    connection.release();
  }
}

/**
 * Obtiene incidentes dentro de un rango de horas
 */
async function getIncidentesByHoursRange(hours = 24) {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      'SELECT * FROM bomberos_incidentes WHERE occurred_at >= DATE_SUB(NOW(), INTERVAL ? HOUR) ORDER BY occurred_at DESC LIMIT 2000',
      [hours]
    );
    return rows.map(normalizeRow);
  } finally {
    connection.release();
  }
}

/**
 * Obtiene incidentes dentro de un rango de días
 */
async function getIncidentesByDaysRange(days = 1) {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      'SELECT * FROM bomberos_incidentes WHERE occurred_at >= DATE_SUB(NOW(), INTERVAL ? DAY) ORDER BY occurred_at DESC LIMIT 5000',
      [days]
    );
    return rows.map(normalizeRow);
  } finally {
    connection.release();
  }
}

/**
 * Obtiene incidentes por distrito
 */
async function getIncidentesByDistrito(distrito) {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      'SELECT * FROM bomberos_incidentes WHERE district LIKE ? ORDER BY occurred_at DESC LIMIT 1000',
      [`%${distrito}%`]
    );
    return rows.map(normalizeRow);
  } finally {
    connection.release();
  }
}

/**
 * Obtiene el estado de la última actualización
 */
async function getLastUpdateStatus() {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      'SELECT MAX(created_at) as last_update, COUNT(*) as total_records FROM bomberos_incidentes'
    );
    return rows[0] || { last_update: null, total_records: 0 };
  } finally {
    connection.release();
  }
}

module.exports = {
  pool,
  convertToMySQLDatetime,
  getIncidentes,
  getIncidentesMissingGeo,
  getIncidenteById,
  upsertIncidente,
  batchUpsertIncidentes,
  getIncidentesByHoursRange,
  getIncidentesByDaysRange,
  getIncidentesByDistrito,
  getLastUpdateStatus,
  updateIncidenteGeo,
};
