const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'Peru – Ubigeo';
const SRC = {
  en: 'Bundled INEI ubigeo dataset (25 departments, 196 provinces, 1892 districts), derived from an MIT-licensed INEI/RENIEC equivalence dataset.',
  es: 'Dataset INEI de ubigeo incluido (25 departamentos, 196 provincias, 1892 distritos), derivado de un dataset de equivalencia INEI/RENIEC con licencia MIT.',
};

module.exports = {
  '/v2/peru/ubigeo/departamentos': {
    get: {
      operationId: 'getPeruUbigeoDepartamentos', tags: [TAG],
      summary: L('All departments', 'Todos los departamentos'),
      description: L(`Returns { departamentos: [{ code, name }] }. ${SRC.en}`, `Devuelve { departamentos: [{ code, name }] }. ${SRC.es}`),
      responses: { 200: ok('Departments list.', 'Lista de departamentos.') },
      'x-sample': { path: '/v2/peru/ubigeo/departamentos' },
    },
  },
  '/v2/peru/ubigeo/departamentos/{code}/provincias': {
    get: {
      operationId: 'getPeruUbigeoDepartamentoProvincias', tags: [TAG],
      summary: L('Provinces of a department', 'Provincias de un departamento'),
      description: L(`Returns { departamento, provincias } for a 2-digit department code. ${SRC.en}`, `Devuelve { departamento, provincias } para un código de departamento de 2 dígitos. ${SRC.es}`),
      parameters: [pathParam('code', 'Department ubigeo code (2 digits).', 'Código ubigeo de departamento (2 dígitos).', { pattern: '^\\d{2}$' })],
      responses: { 200: ok('Provinces list.', 'Lista de provincias.'), ...errors([[400, 'Invalid code format.', 'Formato de código inválido.'], [404, 'Department not found.', 'Departamento no encontrado.']]) },
      'x-sample': { path: '/v2/peru/ubigeo/departamentos/15/provincias' },
    },
  },
  '/v2/peru/ubigeo/provincias/{code}/distritos': {
    get: {
      operationId: 'getPeruUbigeoProvinciaDistritos', tags: [TAG],
      summary: L('Districts of a province', 'Distritos de una provincia'),
      description: L(`Returns { provincia, distritos } for a 4-digit province code. ${SRC.en}`, `Devuelve { provincia, distritos } para un código de provincia de 4 dígitos. ${SRC.es}`),
      parameters: [pathParam('code', 'Province ubigeo code (4 digits).', 'Código ubigeo de provincia (4 dígitos).', { pattern: '^\\d{4}$' })],
      responses: { 200: ok('Districts list.', 'Lista de distritos.'), ...errors([[400, 'Invalid code format.', 'Formato de código inválido.'], [404, 'Province not found.', 'Provincia no encontrada.']]) },
      'x-sample': { path: '/v2/peru/ubigeo/provincias/1501/distritos' },
    },
  },
  '/v2/peru/ubigeo/search': {
    get: {
      operationId: 'getPeruUbigeoSearch', tags: [TAG],
      summary: L('Search by name', 'Búsqueda por nombre'),
      description: L(`Case/accent-insensitive substring search over all levels; returns { query, results: [{ code, name, type, path }] } with max 50 results. ${SRC.en}`, `Búsqueda por subcadena insensible a mayúsculas/acentos en todos los niveles; devuelve { query, results: [{ code, name, type, path }] } con máx. 50 resultados. ${SRC.es}`),
      parameters: [queryParam('q', 'Search text (min 2 chars).', 'Texto de búsqueda (mín. 2 caracteres).', { minLength: 2 })],
      responses: { 200: ok('Search results.', 'Resultados de búsqueda.'), ...errors([[400, 'Missing or too-short q.', 'q ausente o demasiado corto.']]) },
      'x-sample': { path: '/v2/peru/ubigeo/search?q=miraflores' },
    },
  },
  '/v2/peru/ubigeo/{code}': {
    get: {
      operationId: 'getPeruUbigeoCode', tags: [TAG],
      summary: L('Entity by ubigeo code', 'Entidad por código ubigeo'),
      description: L(`Resolves a 2/4/6-digit INEI code to its entity { code, name, type, departamento, provincia } including parents. ${SRC.en}`, `Resuelve un código INEI de 2/4/6 dígitos a su entidad { code, name, type, departamento, provincia } incluyendo padres. ${SRC.es}`),
      parameters: [pathParam('code', 'Ubigeo code (2, 4 or 6 digits).', 'Código ubigeo (2, 4 o 6 dígitos).', { pattern: '^\\d{2}$|^\\d{4}$|^\\d{6}$' })],
      responses: { 200: ok('Entity object.', 'Objeto de entidad.'), ...errors([[400, 'Invalid code length.', 'Longitud de código inválida.'], [404, 'Code not found.', 'Código no encontrado.']]) },
      'x-sample': { path: '/v2/peru/ubigeo/150122' },
    },
  },
};
