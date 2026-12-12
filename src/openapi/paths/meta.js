const { L, errors, ok } = require('../helpers');

module.exports = {
  '/': {
    get: {
      operationId: 'getWelcome',
      tags: ['Meta'],
      summary: L('API welcome', 'Bienvenida de la API'),
      description: L('Returns the welcome message and a link to the documentation.', 'Devuelve el mensaje de bienvenida y un enlace a la documentación.'),
      responses: { 200: ok(L('Welcome object.', 'Objeto de bienvenida.')) },
      'x-sample': { path: '/' },
    },
  },
  '/health': {
    get: {
      operationId: 'getHealth',
      tags: ['Meta'],
      summary: L('Health check', 'Chequeo de estado'),
      description: L('Returns { ok: true, timestamp } when the service is up.', 'Devuelve { ok: true, timestamp } cuando el servicio está activo.'),
      responses: { 200: ok(L('Service is healthy.', 'El servicio está saludable.')) },
      'x-sample': { path: '/health' },
    },
  },
  '/openapi.json': {
    get: {
      operationId: 'getOpenApiSpec',
      tags: ['Meta'],
      summary: L('OpenAPI 3.1 document', 'Documento OpenAPI 3.1'),
      description: L('This OpenAPI document, bilingual. Use ?lang=en (default) or ?lang=es.', 'Este documento OpenAPI, bilingüe. Usa ?lang=en (por defecto) o ?lang=es.'),
      parameters: [{
        name: 'lang', in: 'query', required: false,
        schema: { type: 'string', enum: ['en', 'es'], default: 'en' },
        description: L('Language for summaries and descriptions.', 'Idioma de los resúmenes y descripciones.'),
      }],
      responses: {
        200: ok(L('The OpenAPI document.', 'El documento OpenAPI.')),
        ...errors([[400, 'Invalid lang value (only en|es).', 'Valor de lang inválido (solo en|es).']]),
      },
      'x-sample': { path: '/openapi.json' },
    },
  },
  '/v2/discord': {
    get: {
      operationId: 'getDiscordIndex',
      tags: ['Meta'],
      summary: L('Discord module index', 'Índice del módulo Discord'),
      description: L('Lists the Discord endpoints with examples.', 'Lista los endpoints de Discord con ejemplos.'),
      responses: { 200: ok(L('Module listing.', 'Listado del módulo.')) },
      'x-sample': { path: '/v2/discord' },
    },
  },
  '/v2/github': {
    get: {
      operationId: 'getGithubIndex',
      tags: ['Meta'],
      summary: L('GitHub module index', 'Índice del módulo GitHub'),
      description: L('Lists the GitHub endpoints with examples.', 'Lista los endpoints de GitHub con ejemplos.'),
      responses: { 200: ok(L('Module listing.', 'Listado del módulo.')) },
      'x-sample': { path: '/v2/github' },
    },
  },
  '/v2/twitter': {
    get: {
      operationId: 'getTwitterIndex',
      tags: ['Meta'],
      summary: L('Twitter module index', 'Índice del módulo Twitter'),
      description: L('Lists the Twitter endpoints with examples.', 'Lista los endpoints de Twitter con ejemplos.'),
      responses: { 200: ok(L('Module listing.', 'Listado del módulo.')) },
      'x-sample': { path: '/v2/twitter' },
    },
  },
  '/v2/toyhouse': {
    get: {
      operationId: 'getToyhouseIndex',
      tags: ['Meta'],
      summary: L('Toyhouse module index', 'Índice del módulo Toyhouse'),
      description: L('Lists the Toyhouse endpoints with examples.', 'Lista los endpoints de Toyhouse con ejemplos.'),
      responses: { 200: ok(L('Module listing.', 'Listado del módulo.')) },
      'x-sample': { path: '/v2/toyhouse' },
    },
  },
  '/v2/sunat': {
    get: {
      operationId: 'getSunatIndex',
      tags: ['Meta'],
      summary: L('SUNAT module index', 'Índice del módulo SUNAT'),
      description: L('Lists the SUNAT endpoints with examples.', 'Lista los endpoints de SUNAT con ejemplos.'),
      responses: { 200: ok(L('Module listing.', 'Listado del módulo.')) },
      'x-sample': { path: '/v2/sunat' },
    },
  },
  '/v2/peru': {
    get: {
      operationId: 'getPeruIndex',
      tags: ['Meta'],
      summary: L('Peru module index', 'Índice del módulo Perú'),
      description: L('Lists the Peru sub-modules (IGP, INDECI, Bomberos, INEI, cameras, BCRP, holidays, ubigeo, SENAMHI).', 'Lista los sub-módulos de Perú (IGP, INDECI, Bomberos, INEI, cámaras, BCRP, feriados, ubigeo, SENAMHI).'),
      responses: { 200: ok(L('Module listing.', 'Listado del módulo.')) },
      'x-sample': { path: '/v2/peru' },
    },
  },
  '/v2/peruserver/trucky': {
    get: {
      operationId: 'getTruckyIndex',
      tags: ['Meta'],
      summary: L('Trucky module index', 'Índice del módulo Trucky'),
      description: L('Lists the PeruServer Trucky sub-modules.', 'Lista los sub-módulos de PeruServer Trucky.'),
      responses: { 200: ok(L('Module listing.', 'Listado del módulo.')) },
      'x-sample': { path: '/v2/peruserver/trucky' },
    },
  },
  '/v2/avatar-generator': {
    get: {
      operationId: 'getAvatarGeneratorIndex',
      tags: ['Meta'],
      summary: L('Avatar generator index', 'Índice del generador de avatares'),
      description: L('Lists the avatar generator endpoint and its parameters.', 'Lista el endpoint del generador de avatares y sus parámetros.'),
      responses: { 200: ok(L('Module listing.', 'Listado del módulo.')) },
      'x-sample': { path: '/v2/avatar-generator' },
    },
  },
};
