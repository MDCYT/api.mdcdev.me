const { L, errors, pathParam, ok } = require('../helpers');

const TAG = 'Peru – SENAMHI';
const SRC = {
  en: 'Public weather warnings and forecasts published by SENAMHI (senamhi.gob.pe); data is refreshed at most every 30 min.',
  es: 'Avisos meteorológicos y pronósticos públicos publicados por SENAMHI (senamhi.gob.pe); los datos se actualizan como máximo cada 30 min.',
};

module.exports = {
  '/v2/peru/senamhi/avisos': {
    get: {
      operationId: 'getPeruSenamhiAvisos', tags: [TAG],
      summary: L('Active weather warnings', 'Avisos meteorológicos activos'),
      description: L(`Returns { avisos: [{ id, number, title, level, type, issuedAt, validFrom, validTo, departamentos, url }] } for vigente/emitido warnings (levels: amarillo/naranja/rojo/nivel 1). ${SRC.en}`, `Devuelve { avisos: [{ id, number, title, level, type, issuedAt, validFrom, validTo, departamentos, url }] } de avisos vigentes/emitidos (niveles: amarillo/naranja/rojo/nivel 1). ${SRC.es}`),
      responses: { 200: ok('Warnings list.', 'Lista de avisos.'), ...errors([[502, 'SENAMHI data temporarily unavailable.', 'Datos de SENAMHI no disponibles temporalmente.']]) },
      'x-sample': { path: '/v2/peru/senamhi/avisos' },
    },
  },
  '/v2/peru/senamhi/pronostico': {
    get: {
      operationId: 'getPeruSenamhiPronosticoList', tags: [TAG],
      summary: L('Valid forecast departments', 'Departamentos válidos para pronóstico'),
      description: L(`Returns { departamentos: [{ slug, label, city }] } accepted by /pronostico/{departamento}. ${SRC.en}`, `Devuelve { departamentos: [{ slug, label, city }] } aceptados por /pronostico/{departamento}. ${SRC.es}`),
      responses: { 200: ok('Departments list.', 'Lista de departamentos.') },
      'x-sample': { path: '/v2/peru/senamhi/pronostico' },
    },
  },
  '/v2/peru/senamhi/pronostico/{departamento}': {
    get: {
      operationId: 'getPeruSenamhiPronostico', tags: [TAG],
      summary: L('5-day forecast by department', 'Pronóstico de 5 días por departamento'),
      description: L(`Returns { departamento, city, days: [{ date, label, min, max, description }] } for the department capital city (e.g. lima, cusco — Callao is included in lima). ${SRC.en}`, `Devuelve { departamento, city, days: [{ date, label, min, max, description }] } de la ciudad capital del departamento (ej. lima, cusco — Callao se incluye en lima). ${SRC.es}`),
      parameters: [pathParam('departamento', 'Department slug (see GET /v2/peru/senamhi/pronostico).', 'Slug del departamento (ver GET /v2/peru/senamhi/pronostico).')],
      responses: { 200: ok('Forecast days.', 'Días de pronóstico.'), ...errors([[404, 'Unknown department slug.', 'Slug de departamento desconocido.'], [502, 'SENAMHI data temporarily unavailable.', 'Datos de SENAMHI no disponibles temporalmente.']]) },
      'x-sample': { path: '/v2/peru/senamhi/pronostico/lima' },
    },
  },
};
