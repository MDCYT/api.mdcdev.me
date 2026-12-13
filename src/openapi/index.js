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
  require('./paths/peru-mtc'),
  require('./paths/sunat'),
  require('./paths/ocr'),
  require('./paths/trucky'),
];

const TAGS = [
  { name: 'Meta', 'x-slug': 'meta', 'x-displayName': L('Meta', 'Meta'), description: L('Service metadata, health checks and module listings.', 'Metadatos del servicio, chequeos de estado y listados de módulos.') },
  { name: 'Discord', 'x-slug': 'discord', 'x-displayName': L('Discord', 'Discord'), description: L('Public Discord data: users, guilds, invites, applications, experiments and user presence (via Lanyard).', 'Datos públicos de Discord: usuarios, servidores, invites, aplicaciones, experiments y presencia de usuario (vía Lanyard).') },
  { name: 'Discord (v1, legacy)', 'x-slug': 'discord-v1', 'x-displayName': L('Discord (v1, legacy)', 'Discord (v1, obsoleto)'), description: L('Deprecated v1 endpoints kept for compatibility. Use the v2 equivalents.', 'Endpoints v1 obsoletos mantenidos por compatibilidad. Usa los equivalentes v2.') },
  { name: 'GitHub', 'x-slug': 'github', 'x-displayName': L('GitHub', 'GitHub'), description: L('Public GitHub data: users, organizations, repositories, releases, commits, issues, pull requests and contribution calendars.', 'Datos públicos de GitHub: usuarios, organizaciones, repositorios, releases, commits, issues, pull requests y calendarios de contribuciones.') },
  { name: 'Twitter', 'x-slug': 'twitter', 'x-displayName': L('Twitter', 'Twitter'), description: L('Public Twitter/X data: users and tweets.', 'Datos públicos de Twitter/X: usuarios y tweets.') },
  { name: 'Toyhouse', 'x-slug': 'toyhouse', 'x-displayName': L('Toyhouse', 'Toyhouse'), description: L('Public Toyhouse data aggregated from user and character pages.', 'Datos públicos de Toyhouse agregados a partir de páginas de usuarios y personajes.') },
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
  { name: 'Peru – MTC', 'x-slug': 'peru-mtc', 'x-displayName': L('Peru – MTC', 'Perú – MTC'), description: L('Vehicle inspection (CITV) certificates and authorized inspection centers from the Ministerio de Transportes y Comunicaciones (MTC).', 'Certificados de inspección técnica vehicular (CITV) y centros de inspección autorizados del Ministerio de Transportes y Comunicaciones (MTC).') },
  { name: 'SUNAT', 'x-slug': 'sunat', 'x-displayName': L('SUNAT', 'SUNAT'), description: L('RUC (taxpayer registry) lookups against the SUNAT registry.', 'Consultas de RUC (registro de contribuyentes) contra el padrón de SUNAT.') },
  { name: 'OCR', 'x-slug': 'ocr', 'x-displayName': L('OCR', 'OCR'), description: L('Text recognition (OCR) over images, including captchas.', 'Reconocimiento de texto (OCR) sobre imágenes, incluidos captchas.') },
  { name: 'PeruServer Trucky', 'x-slug': 'peruserver-trucky', 'x-displayName': L('PeruServer Trucky', 'PeruServer Trucky'), description: L('Trucky job tracking for the PeruServer ETS2 community.', 'Seguimiento de trabajos de Trucky para la comunidad PeruServer de ETS2.') },
];

const components = {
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
    'Public REST API that aggregates public data for Discord, GitHub, Twitter/X, Toyhouse, Peru public institutions (IGP, INDECI, Bomberos, INEI, SENAMHI, BCRP, SUNAT), PeruServer Trucky and an avatar generator.\n\n'
    + '**Base URL:** `https://api.mdcdev.me`\n\n'
    + '**Rate limits:** 50 requests per 15 minutes per route per IP by default, unless the route states otherwise. Exceeding the limit returns HTTP 429 with code 10001.\n\n'
    + '**Response formats:** pick with the `Accept` header — JSON by default (`application/json`, `text/json`), XML (`application/xml`, `text/xml` and friends), YAML (`application/yaml`, `text/yaml` and friends), or plain text (`text/plain`). Comma-separated Accept lists fall through to the first supported type. Easter eggs: `text/miau` and `country/peru`. Image and redirect endpoints are not affected.\n\n'
    + '**Errors:** `{ "message": string, "code": number }` — HTTP status codes double as error codes; domain errors use custom codes listed in `x-error-codes`.',
    'API REST pública que agrega datos públicos de Discord, GitHub, Twitter/X, Toyhouse, instituciones públicas de Perú (IGP, INDECI, Bomberos, INEI, SENAMHI, BCRP, SUNAT), PeruServer Trucky y un generador de avatares.\n\n'
    + '**URL base:** `https://api.mdcdev.me`\n\n'
    + '**Límites de peticiones:** 50 peticiones cada 15 minutos por ruta e IP por defecto, salvo que la ruta indique lo contrario. Al exceder el límite se responde HTTP 429 con código 10001.\n\n'
    + '**Formatos de respuesta:** se eligen con la cabecera `Accept` — JSON por defecto (`application/json`, `text/json`), XML (`application/xml`, `text/xml` y afines), YAML (`application/yaml`, `text/yaml` y afines) o texto plano (`text/plain`). Las listas Accept separadas por comas se resuelven al primer tipo soportado. Easter eggs: `text/miau` y `country/peru`. Los endpoints de imágenes y redirecciones no se ven afectados.\n\n'
    + '**Errores:** `{ "message": string, "code": number }` — los códigos de estado HTTP también sirven como código de error; los errores de dominio usan códigos personalizados listados en `x-error-codes`.',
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

  for (const [path, item] of Object.entries(paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (operation['x-internal']) delete item[method];
    }
    if (Object.keys(item).length === 0) delete paths[path];
  }

  const resolved = resolveLang({
    openapi: '3.1.0',
    'x-lang': lang,
    'x-response-formats': [
      { name: 'JSON', mediaTypes: ['application/json', 'text/json', 'text/x-json', 'text/javascript'], default: true },
      { name: 'XML', mediaTypes: ['application/xml', 'text/xml', 'application/x-xml', 'text/x-xml', 'text/xsl', 'text/xsl+xml'] },
      { name: 'YAML', mediaTypes: ['application/yaml', 'text/yaml', 'application/x-yaml', 'application/x-yml', 'text/x-yaml', 'text/x-yml', 'text/yml'] },
      { name: 'Plain text', mediaTypes: ['text/plain', 'text/*'] },
    ],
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
      attachExample(operation);
    }
  }

  return resolved;
}

module.exports = { buildSpec, getRawPaths };
