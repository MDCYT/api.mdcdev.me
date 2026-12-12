const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'PeruServer Trucky';
const DOWN = {
  en: 'Feeds the PeruServer ETS2 community. **Note:** the Trucky upstream feed is currently down, so data endpoints may return stale or empty snapshots.',
  es: 'Alimenta la comunidad PeruServer de ETS2. **Nota:** el feed de origen de Trucky está caído actualmente, por lo que los endpoints de datos pueden devolver snapshots vacíos o desactualizados.',
};
const PAGE_PARAMS = [
  queryParam('page', 'Page number.', 'Número de página.', { type: 'integer', minimum: 1, default: 1 }),
  queryParam('limit', 'Items per page.', 'Elementos por página.', { type: 'integer', minimum: 1 }),
];

module.exports = {
  '/v2/peruserver/trucky/health': {
    get: {
      operationId: 'getTruckyHealth', tags: [TAG],
      summary: L('Trucky service health', 'Salud del servicio Trucky'),
      description: L('Returns { status, uptime, timestamp }.', 'Devuelve { status, uptime, timestamp }.'),
      responses: { 200: ok('Health object.', 'Objeto de salud.') },
      'x-sample': { path: '/v2/peruserver/trucky/health' },
    },
  },
  '/v2/peruserver/trucky/webhook': {
    post: {
      operationId: 'postTruckyWebhook', tags: [TAG],
      summary: L('Job ingest webhook', 'Webhook de ingesta de trabajos'),
      description: L('Receives Trucky job payloads. If TRUCKY_WEBHOOK_SECRET is configured, the `x-webhook-secret` header (or `?secret=`) must match.', 'Recibe payloads de trabajos de Trucky. Si TRUCKY_WEBHOOK_SECRET está configurado, la cabecera `x-webhook-secret` (o `?secret=`) debe coincidir.'),
      responses: {
        200: ok('Ingest result.', 'Resultado de la ingesta.'),
        ...errors([[401, 'Missing/invalid webhook secret.', 'Secreto de webhook ausente/inválido.'], [500, 'Storage error.', 'Error de almacenamiento.']]),
      },
    },
  },
  '/v2/peruserver/trucky/live-jobs': {
    get: {
      operationId: 'getTruckyLiveJobs', tags: [TAG],
      summary: L('Live jobs snapshot', 'Snapshot de trabajos en vivo'),
      description: L(`Returns { ok, jobs: [...] } of currently tracked live jobs. ${DOWN.en}`, `Devuelve { ok, jobs: [...] } de los trabajos en vivo rastreados. ${DOWN.es}`),
      responses: { 200: ok('Live jobs.', 'Trabajos en vivo.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/live-jobs/summary': {
    get: {
      operationId: 'getTruckyLiveJobsSummary', tags: [TAG],
      summary: L('Live jobs summary', 'Resumen de trabajos en vivo'),
      description: L(`Aggregated stats over live jobs. ${DOWN.en}`, `Estadísticas agregadas de los trabajos en vivo. ${DOWN.es}`),
      responses: { 200: ok('Summary object.', 'Objeto de resumen.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/live-jobs/jobs': {
    get: {
      operationId: 'getTruckyLiveJobsList', tags: [TAG],
      summary: L('Live jobs (filtered)', 'Trabajos en vivo (filtrados)'),
      description: L(`Live jobs with query filtering. ${DOWN.en}`, `Trabajos en vivo con filtrado por query. ${DOWN.es}`),
      responses: { 200: ok('Filtered jobs.', 'Trabajos filtrados.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/live-jobs/geo': {
    get: {
      operationId: 'getTruckyLiveJobsGeo', tags: [TAG],
      summary: L('Live jobs geo data', 'Datos geográficos de trabajos en vivo'),
      description: L(`Geographic data for live jobs; ?includePoints=false omits track points. ${DOWN.en}`, `Datos geográficos de los trabajos en vivo; ?includePoints=false omite los puntos de recorrido. ${DOWN.es}`),
      parameters: [queryParam('includePoints', 'Include track points (default true).', 'Incluir puntos de recorrido (por defecto true).', { type: 'boolean', default: true })],
      responses: { 200: ok('Geo data.', 'Datos geográficos.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/public': {
    get: {
      operationId: 'getTruckyPublic', tags: [TAG],
      summary: L('Public summary', 'Resumen público'),
      description: L(`Aggregated public data for companies/users. ${DOWN.en}`, `Datos públicos agregados de empresas/usuarios. ${DOWN.es}`),
      responses: { 200: ok('Public summary.', 'Resumen público.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/public/companies': {
    get: {
      operationId: 'getTruckyPublicCompanies', tags: [TAG],
      summary: L('Companies (paginated)', 'Empresas (paginado)'),
      description: L(`Lists tracked VTC companies. ${DOWN.en}`, `Lista las empresas VTC rastreadas. ${DOWN.es}`),
      parameters: [...PAGE_PARAMS,
        queryParam('companyIds', 'CSV list of company IDs to filter.', 'Lista CSV de IDs de empresa a filtrar.'),
        queryParam('search', 'Name substring filter.', 'Filtro por subcadena de nombre.')],
      responses: { 200: ok('Companies list.', 'Lista de empresas.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/public/companies/{companyId}': {
    get: {
      operationId: 'getTruckyPublicCompany', tags: [TAG],
      summary: L('Company by ID', 'Empresa por ID'),
      description: L(`Returns a single company. ${DOWN.en}`, `Devuelve una empresa. ${DOWN.es}`),
      parameters: [pathParam('companyId', 'Company ID.', 'ID de la empresa.', { pattern: '^\\d+$' })],
      responses: { 200: ok('Company object.', 'Objeto de empresa.'), ...errors([[404, 'Company not found.', 'Empresa no encontrada.']]) },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/public/users/ranking': {
    get: {
      operationId: 'getTruckyPublicUsersRanking', tags: [TAG],
      summary: L('Users ranking', 'Ranking de usuarios'),
      description: L(`Driver ranking by accumulated km. ${DOWN.en}`, `Ranking de conductores por km acumulados. ${DOWN.es}`),
      parameters: [PAGE_PARAMS[1], queryParam('status', 'Status filter.', 'Filtro de estado.'), queryParam('companyIds', 'CSV company filter.', 'Filtro CSV de empresas.')],
      responses: { 200: ok('Ranking list.', 'Lista de ranking.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/public/users/top': {
    get: {
      operationId: 'getTruckyPublicUsersTop', tags: [TAG],
      summary: L('Top users by company', 'Top de usuarios por empresa'),
      description: L(`Top drivers grouped by company. ${DOWN.en}`, `Top de conductores agrupados por empresa. ${DOWN.es}`),
      parameters: [queryParam('usersLimit', 'Users per company.', 'Usuarios por empresa.', { type: 'integer', minimum: 1 }), queryParam('companiesLimit', 'Max companies.', 'Máx. empresas.', { type: 'integer', minimum: 1 })],
      responses: { 200: ok('Top users.', 'Top de usuarios.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/public/routes': {
    get: {
      operationId: 'getTruckyPublicRoutes', tags: [TAG],
      summary: L('Popular routes', 'Rutas populares'),
      description: L(`Aggregated popular routes with jobs. ${DOWN.en}`, `Rutas populares agregadas con trabajos. ${DOWN.es}`),
      parameters: [queryParam('routesLimit', 'Max routes.', 'Máx. rutas.', { type: 'integer', minimum: 1 }), queryParam('jobsLimit', 'Jobs per route.', 'Trabajos por ruta.', { type: 'integer', minimum: 1 }), queryParam('includeCoordinates', 'Include route coordinates.', 'Incluir coordenadas de ruta.', { type: 'boolean', default: false })],
      responses: { 200: ok('Routes list.', 'Lista de rutas.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/top-km': {
    get: {
      operationId: 'getTruckyTopKm', tags: [TAG],
      summary: L('Top km by company', 'Top de km por empresa'),
      description: L(`Accumulated kilometers ranking per company. ${DOWN.en}`, `Ranking de kilómetros acumulados por empresa. ${DOWN.es}`),
      responses: { 200: ok('Top km list.', 'Lista de top km.') },
      'x-example-source': 'fixture',
    },
  },
  '/v2/peruserver/trucky/top-km/monthly': {
    get: {
      operationId: 'getTruckyTopKmMonthly', tags: [TAG],
      summary: L('Monthly top km', 'Top mensual de km'),
      description: L(`Monthly kilometers ranking per company. ${DOWN.en}`, `Ranking mensual de kilómetros por empresa. ${DOWN.es}`),
      responses: { 200: ok('Monthly top km.', 'Top mensual de km.') },
      'x-example-source': 'fixture',
    },
  },
};
