const { existsSync, readFileSync } = require('fs');
const { join } = require('path');
const pkg = require('../../package.json');
const { L } = require('./helpers');
const { customErrorCodes } = require('../utils/error-codes');

const EXAMPLES_DIR = join(__dirname, 'examples');

const pathModules = [
  require('./paths/meta'),
  require('./paths/discord'),
  require('./paths/discord-v1'),
  require('./paths/github'),
  require('./paths/twitter'),
  require('./paths/toyhouse'),
  require('./paths/avatar-generator'),
  require('./paths/peru'),
  require('./paths/peru-bomberos'),
  require('./paths/peru-indeci'),
  require('./paths/peru-igp'),
  require('./paths/peru-inei'),
  require('./paths/peru-cameras'),
  require('./paths/peru-bcrp'),
  require('./paths/peru-feriados'),
  require('./paths/peru-ubigeo'),
  require('./paths/peru-senamhi'),
  require('./paths/sunat'),
  require('./paths/trucky'),
];

const TAGS = [
  { name: 'Meta', 'x-slug': 'meta', 'x-displayName': L('Meta', 'Meta'), description: L('Service metadata, health checks and module listings.', 'Metadatos del servicio, chequeos de estado y listados de módulos.') },
  { name: 'Discord', 'x-slug': 'discord', 'x-displayName': L('Discord', 'Discord'), description: L('Public Discord data: users, guilds, invites, applications, experiments and user presence (via Lanyard).', 'Datos públicos de Discord: usuarios, servidores, invites, aplicaciones, experiments y presencia de usuario (vía Lanyard).') },
  { name: 'Discord (v1, legacy)', 'x-slug': 'discord-v1', 'x-displayName': L('Discord (v1, legacy)', 'Discord (v1, obsoleto)'), description: L('Deprecated v1 endpoints kept for compatibility. Use the v2 equivalents.', 'Endpoints v1 obsoletos mantenidos por compatibilidad. Usa los equivalentes v2.') },
  { name: 'GitHub', 'x-slug': 'github', 'x-displayName': L('GitHub', 'GitHub'), description: L('Public GitHub data: users, organizations, repositories, releases, commits, issues, pull requests and contribution calendars.', 'Datos públicos de GitHub: usuarios, organizaciones, repositorios, releases, commits, issues, pull requests y calendarios de contribuciones.') },
  { name: 'Twitter', 'x-slug': 'twitter', 'x-displayName': L('Twitter', 'Twitter'), description: L('Public Twitter/X data: users and tweets.', 'Datos públicos de Twitter/X: usuarios y tweets.') },
  { name: 'Toyhouse', 'x-slug': 'toyhouse', 'x-displayName': L('Toyhouse', 'Toyhouse'), description: L('Public Toyhouse data scraped from user and character pages. Requires a server-side session cookie.', 'Datos públicos de Toyhouse extraídos de páginas de usuarios y personajes. Requiere una cookie de sesión en el servidor.') },
  { name: 'Avatar generator', 'x-slug': 'avatar-generator', 'x-displayName': L('Avatar generator', 'Generador de avatares'), description: L('Simple PNG avatar generation from text.', 'Generación de avatares PNG simples a partir de texto.') },
  { name: 'Peru', 'x-slug': 'peru', 'x-displayName': L('Peru', 'Perú'), description: L('Module index for Peru-related APIs.', 'Índice del módulo de APIs relacionadas con Perú.') },
  { name: 'Peru – IGP', 'x-slug': 'peru-igp', 'x-displayName': L('Peru – IGP', 'Perú – IGP'), description: L('Earthquakes reported by the Instituto Geofísico del Perú (IGP).', 'Sismos reportados por el Instituto Geofísico del Perú (IGP).') },
  { name: 'Peru – INDECI', 'x-slug': 'peru-indeci', 'x-displayName': L('Peru – INDECI', 'Perú – INDECI'), description: L('Emergencies reported by INDECI.', 'Emergencias reportadas por INDECI.') },
  { name: 'Peru – Bomberos', 'x-slug': 'peru-bomberos', 'x-displayName': L('Peru – Bomberos', 'Perú – Bomberos'), description: L('Incidents reported by the firefighters of Peru (CGBVP).', 'Incidentes reportados por los bomberos del Perú (CGBVP).') },
  { name: 'Peru – INEI', 'x-slug': 'peru-inei', 'x-displayName': L('Peru – INEI', 'Perú – INEI'), description: L('Crime statistics and geographic data from INEI.', 'Estadísticas de criminalidad y datos geográficos del INEI.') },
  { name: 'Peru – Cameras', 'x-slug': 'peru-cameras', 'x-displayName': L('Peru – Cameras', 'Perú – Cámaras'), description: L('Public traffic/security camera streams in Peru.', 'Streams de cámaras públicas de tráfico/seguridad en Perú.') },
  { name: 'Peru – BCRP', 'x-slug': 'peru-bcrp', 'x-displayName': L('Peru – BCRP', 'Perú – BCRP'), description: L('Exchange rates and economic series from the Banco Central de Reserva del Perú (BCRP).', 'Tipo de cambio y series económicas del Banco Central de Reserva del Perú (BCRP).') },
  { name: 'Peru – Holidays', 'x-slug': 'peru-holidays', 'x-displayName': L('Peru – Holidays', 'Perú – Feriados'), description: L('National holidays of Peru computed locally.', 'Feriados nacionales de Perú calculados localmente.') },
  { name: 'Peru – Ubigeo', 'x-slug': 'peru-ubigeo', 'x-displayName': L('Peru – Ubigeo', 'Perú – Ubigeo'), description: L('INEI ubigeo codes: departments, provinces and districts of Peru.', 'Códigos de ubigeo INEI: departamentos, provincias y distritos del Perú.') },
  { name: 'Peru – SENAMHI', 'x-slug': 'peru-senamhi', 'x-displayName': L('Peru – SENAMHI', 'Perú – SENAMHI'), description: L('Weather warnings and forecasts from SENAMHI.', 'Avisos meteorológicos y pronósticos del SENAMHI.') },
  { name: 'SUNAT', 'x-slug': 'sunat', 'x-displayName': L('SUNAT', 'SUNAT'), description: L('RUC (taxpayer registry) lookups against the SUNAT registry.', 'Consultas de RUC (registro de contribuyentes) contra el padrón de SUNAT.') },
  { name: 'PeruServer Trucky', 'x-slug': 'peruserver-trucky', 'x-displayName': L('PeruServer Trucky', 'PeruServer Trucky'), description: L('Trucky job tracking for the PeruServer ETS2 community.', 'Seguimiento de trabajos de Trucky para la comunidad PeruServer de ETS2.') },
];

const components = {
  securitySchemes: {
    ApiKey: { type: 'apiKey', in: 'header', name: 'x-api-key', description: L('Admin API key. Bypasses rate limits and unlocks admin routes.', 'Clave de API de administrador. Omite los límites de peticiones y desbloquea rutas de administración.') },
  },
  schemas: {
    Error: {
      type: 'object',
      required: ['message', 'code'],
      properties: {
        message: { type: 'string', description: L('Human-readable error message.', 'Mensaje de error legible.') },
        code: { type: 'integer', description: L('Error code. HTTP status codes (400, 401, 404, 429, 500, 502, 503) are used as-is; domain errors use custom codes >= 10000.', 'Código de error. Se usan los códigos de estado HTTP (400, 401, 404, 429, 500, 502, 503) tal cual; los errores de dominio usan códigos personalizados >= 10000.') },
      },
    },
  },
  parameters: {
    Page: {
      name: 'page', in: 'query', required: false,
      schema: { type: 'integer', minimum: 1, default: 1 },
      description: L('Page number.', 'Número de página.'),
    },
    PerPage: {
      name: 'per_page', in: 'query', required: false,
      schema: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
      description: L('Items per page.', 'Elementos por página.'),
    },
  },
};

const info = {
  title: 'MDCDEV API',
  version: pkg.version,
  description: L(
    'Public REST API exposing scraped/proxied data for Discord, GitHub, Twitter/X, Toyhouse, Peru public institutions (IGP, INDECI, Bomberos, INEI, SENAMHI, BCRP, SUNAT), PeruServer Trucky and an avatar generator.\n\n' +
    '**Base URL:** `https://api.mdcdev.me`\n\n' +
    '**Rate limits:** 50 requests per 15 minutes per route per IP by default, unless the route states otherwise (a few routes use custom limits). Exceeding the limit returns HTTP 429 with code 10001.\n\n' +
    '**API key:** the `x-api-key` header bypasses rate limits and unlocks admin routes (marked with a security requirement).\n\n' +
    '**Response formats:** JSON by default. Send `Accept: application/xml` for XML output.\n\n' +
    '**Errors:** `{ "message": string, "code": number }`. HTTP status codes double as error codes; domain errors use custom codes (10001 rate limit, 11001 Discord user not found, 11004 no banner, 12001 invalid invite code, 12002 invite not found, 13001 guild not found, 14001 application not found, 15001 Twitter user not found, 15003 tweets fetch error, 16001 GitHub user not found, 17001 tweet not found, 18001 repository not found).',
    'API REST pública que expone datos extraídos/proxy de Discord, GitHub, Twitter/X, Toyhouse, instituciones públicas de Perú (IGP, INDECI, Bomberos, INEI, SENAMHI, BCRP, SUNAT), PeruServer Trucky y un generador de avatares.\n\n' +
    '**URL base:** `https://api.mdcdev.me`\n\n' +
    '**Límites de peticiones:** 50 peticiones cada 15 minutos por ruta e IP por defecto, salvo que la ruta indique lo contrario (algunas usan límites propios). Al exceder el límite se responde HTTP 429 con código 10001.\n\n' +
    '**Clave de API:** la cabecera `x-api-key` omite los límites y desbloquea rutas de administración (marcadas con requisito de seguridad).\n\n' +
    '**Formatos de respuesta:** JSON por defecto. Envía `Accept: application/xml` para salida XML.\n\n' +
    '**Errores:** `{ "message": string, "code": number }`. Los códigos de estado HTTP también sirven como código de error; los errores de dominio usan códigos personalizados (10001 límite de peticiones, 11001 usuario de Discord no encontrado, 11004 sin banner, 12001 código de invite inválido, 12002 invite no encontrado, 13001 servidor no encontrado, 14001 aplicación no encontrada, 15001 usuario de Twitter no encontrado, 15003 error al obtener tweets, 16001 usuario de GitHub no encontrado, 17001 tweet no encontrado, 18001 repositorio no encontrado).',
  ),
};

function isLangPair(node) {
  return node && typeof node === 'object' && !Array.isArray(node)
    && Object.keys(node).length === 2 && typeof node.en === 'string' && typeof node.es === 'string';
}

function resolveLang(node, lang) {
  if (isLangPair(node)) return node[lang];
  if (Array.isArray(node)) return node.map((item) => resolveLang(item, lang));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      out[key] = resolveLang(value, lang);
    }
    return out;
  }
  return node;
}

function attachExample(operation) {
  const opId = operation.operationId;
  if (!opId) return;
  const file = join(EXAMPLES_DIR, `${opId}.json`);
  if (!existsSync(file)) return;
  try {
    const example = JSON.parse(readFileSync(file, 'utf8'));
    const ok = operation.responses && (operation.responses['200'] || operation.responses[200]);
    if (ok && ok.content && ok.content['application/json']) {
      ok.content['application/json'].example = example;
    }
  } catch {
    // ejemplo corrupto: se ignora, el test de cobertura no depende de él
  }
}

function getRawPaths() {
  const paths = {};
  for (const mod of pathModules) {
    for (const [path, item] of Object.entries(mod)) {
      paths[path] = { ...(paths[path] || {}), ...item };
    }
  }
  return paths;
}

function buildSpec(lang = 'en') {
  const paths = getRawPaths();

  const resolved = resolveLang({
    openapi: '3.1.0',
    'x-lang': lang,
    'x-error-codes': Object.entries(customErrorCodes)
      .map(([code, e]) => ({ code: Number(code), status: e.code, message: e.message }))
      .sort((a, b) => a.code - b.code),
    info,
    servers: [{ url: 'https://api.mdcdev.me' }],
    tags: TAGS,
    components,
    paths,
  }, lang);

  for (const item of Object.values(resolved.paths)) {
    for (const operation of Object.values(item)) {
      delete operation['x-sample'];
      attachExample(operation);
    }
  }

  return resolved;
}

module.exports = { buildSpec, getRawPaths };
