const mysql = require('mysql2/promise');

// Crear pool de conexiones a MariaDB (igual que en igp-db.js)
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
onShutdown('inei-crime-mysql-pool', () => pool.end());


function truncate(value, maxLen) {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (!str) return null;
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

/**
 * Inicializa la base de datos creando las tablas necesarias
 */
async function initializeDatabase() {
  const connection = await pool.getConnection();
  try {
    const [tables] = await connection.query(`
      SELECT COUNT(*) as count
      FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = 'crime_points'
    `);

    const tableExists = tables[0].count > 0;

    if (!tableExists) {
      await connection.query(`
        CREATE TABLE crime_points (
          id                  INT AUTO_INCREMENT PRIMARY KEY,
          source_id           INT,
          ubigeo_code         VARCHAR(10),
          longitude           DECIMAL(10, 7) NOT NULL,
          latitude            DECIMAL(10, 7) NOT NULL,
          crime_type          VARCHAR(100),
          dept_code           VARCHAR(5),
          dept_name           VARCHAR(50),
          prov_code           VARCHAR(5),
          prov_name           VARCHAR(50),
          dist_code           VARCHAR(5),
          dist_name           VARCHAR(50),
          capital_name        VARCHAR(50),
          geom_area           DECIMAL(15, 8),
          geom_length         DECIMAL(15, 8),
          origin_desc         VARCHAR(100),
          urban_nucleus       VARCHAR(100),
          influence_zone      VARCHAR(100),
          INDEX idx_crime_type (crime_type),
          INDEX idx_ubigeo (ubigeo_code),
          INDEX idx_dept (dept_code),
          INDEX idx_location (longitude, latitude),
          INDEX idx_source (source_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await connection.query(`
        CREATE UNIQUE INDEX idx_unique_crime
        ON crime_points(longitude, latitude, crime_type(50), urban_nucleus(50))
      `);

      console.log('INEI: tabla crime_points creada');
    }
  } finally {
    connection.release();
  }
}

/**
 * Inserta puntos de delitos en lotes usando INSERT IGNORE
 * @param {Array} crimePoints - Array de puntos de delitos
 * @returns {Promise<Object>} Resultado con contadores
 */
async function upsertCrimePoints(crimePoints) {
  if (!crimePoints || crimePoints.length === 0) {
    return { inserted: 0, updated: 0, duplicated: 0, failed: 0 };
  }

  const connection = await pool.getConnection();
  const BATCH_SIZE = 500;
  let inserted = 0;
  let duplicated = 0;
  let failed = 0;

  try {
    const validRows = [];
    for (const point of crimePoints) {
      const attrs = point.attributes || {};
      const lon = Number(point.longitude ?? point.x);
      const lat = Number(point.latitude ?? point.y);

      if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
        failed++;
        continue;
      }

      const sourceIdNum = attrs.OBJECTID != null ? parseInt(attrs.OBJECTID, 10) : null;
      validRows.push([
        Number.isFinite(sourceIdNum) ? sourceIdNum : null,
        truncate(attrs.UBIGEO, 10),
        lon,
        lat,
        truncate(attrs.DELITO_ESP, 100),
        truncate(attrs.CCDD, 5),
        truncate(attrs.NOMBDEP, 50),
        truncate(attrs.CCPP, 5),
        truncate(attrs.NOMBPROV, 50),
        truncate(attrs.CCDI, 5),
        truncate(attrs.NOMBDIST, 50),
        truncate(attrs.CAPITAL, 50),
        attrs.geom_STAre ?? null,
        attrs.geom_STLen ?? null,
        truncate(attrs.PROCEDEN_D, 100),
        truncate(attrs.NUCLEO_URB, 100),
        truncate(attrs.ZONA__INFL, 100),
      ]);
    }

    const query = `
      INSERT IGNORE INTO crime_points (
        source_id, ubigeo_code, longitude, latitude, crime_type,
        dept_code, dept_name, prov_code, prov_name, dist_code,
        dist_name, capital_name, geom_area, geom_length, origin_desc,
        urban_nucleus, influence_zone
      ) VALUES ?
    `;

    for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
      const batch = validRows.slice(i, i + BATCH_SIZE);
      try {
        const [result] = await connection.query(query, [batch]);
        const batchInserted = result.affectedRows || 0;
        inserted += batchInserted;
        duplicated += Math.max(0, batch.length - batchInserted);
      } catch (error) {
        failed += batch.length;
        console.error('INEI: error insertando lote de puntos:', error.message);
      }
    }

    return { inserted, updated: 0, duplicated, failed };
  } finally {
    connection.release();
  }
}

function buildWhereClause(filters = {}) {
  const {
    crimeType,
    deptCode,
    provCode,
    distCode,
    ubigeo,
    minLat,
    maxLat,
    minLon,
    maxLon,
  } = filters;

  let where = 'WHERE 1=1';
  const params = [];

  if (crimeType) {
    where += ' AND crime_type LIKE ?';
    params.push(`%${crimeType}%`);
  }

  if (deptCode) {
    where += ' AND dept_code = ?';
    params.push(deptCode);
  }

  if (provCode) {
    where += ' AND prov_code = ?';
    params.push(provCode);
  }

  if (distCode) {
    where += ' AND dist_code = ?';
    params.push(distCode);
  }

  if (ubigeo) {
    where += ' AND ubigeo_code = ?';
    params.push(ubigeo);
  }

  if (
    Number.isFinite(minLat) &&
    Number.isFinite(maxLat) &&
    Number.isFinite(minLon) &&
    Number.isFinite(maxLon)
  ) {
    where += ' AND latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?';
    params.push(minLat, maxLat, minLon, maxLon);
  }

  return { where, params };
}

/**
 * Obtiene puntos de delitos con filtros
 */
async function getCrimePoints(filters = {}) {
  const connection = await pool.getConnection();
  try {
    const { limit = 100, offset = 0 } = filters;
    const { where, params } = buildWhereClause(filters);
    const query = `SELECT * FROM crime_points ${where} ORDER BY id DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const [rows] = await connection.query(query, params);
    return rows || [];
  } finally {
    connection.release();
  }
}

/**
 * Obtiene estadísticas de delitos
 */
async function getCrimeStats() {
  const connection = await pool.getConnection();
  try {
    const [statsRows] = await connection.query(`
      SELECT
        COUNT(*) as total_points,
        COUNT(DISTINCT crime_type) as total_crime_types,
        COUNT(DISTINCT dept_code) as total_departments,
        COUNT(DISTINCT ubigeo_code) as total_locations,
        MIN(id) as first_id,
        MAX(id) as last_id
      FROM crime_points
    `);

    const [crimeTypes] = await connection.query(`
      SELECT crime_type, COUNT(*) as count
      FROM crime_points
      GROUP BY crime_type
      ORDER BY count DESC
      LIMIT 10
    `);

    return {
      ...statsRows[0],
      top_crime_types: crimeTypes,
    };
  } finally {
    connection.release();
  }
}

/**
 * Cuenta puntos de delitos con filtros (incluyendo bbox si se especifica)
 */
async function countCrimePoints(filters = {}) {
  const connection = await pool.getConnection();
  try {
    const { where, params } = buildWhereClause(filters);
    const [rows] = await connection.query(`SELECT COUNT(*) as count FROM crime_points ${where}`, params);
    return rows[0].count || 0;
  } finally {
    connection.release();
  }
}

/**
 * Obtiene tipos de delitos únicos
 */
async function getCrimeTypes() {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(`
      SELECT DISTINCT crime_type, COUNT(*) as count
      FROM crime_points
      WHERE crime_type IS NOT NULL
      GROUP BY crime_type
      ORDER BY count DESC
    `);
    return rows || [];
  } finally {
    connection.release();
  }
}

/**
 * Limpia registros antiguos (basado en ID, no en fecha)
 * Mantiene solo los últimos N registros
 */
async function cleanOldRecords(keepCount = 10000) {
  const connection = await pool.getConnection();
  try {
    const [result] = await connection.query(
      `DELETE FROM crime_points
       WHERE id NOT IN (
         SELECT id FROM (
           SELECT id FROM crime_points ORDER BY id DESC LIMIT ?
         ) AS keep_ids
       )`,
      [keepCount]
    );
    return result.affectedRows;
  } finally {
    connection.release();
  }
}

module.exports = {
  pool,
  initializeDatabase,
  upsertCrimePoints,
  getCrimePoints,
  getCrimeStats,
  countCrimePoints,
  getCrimeTypes,
  cleanOldRecords,
};
