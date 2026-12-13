const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'Peru – MTC';
const SRC = {
  en: 'Data from the Ministerio de Transportes y Comunicaciones (MTC) of Peru.',
  es: 'Datos del Ministerio de Transportes y Comunicaciones (MTC) de Perú.',
};
const FLOW = {
  en: 'Querying a certificate is a 2-step flow. Step 1: call `GET /citv/captcha` and show the returned image to your end user — they must read the code in the image. Step 2: call this endpoint with the user\'s answer plus the `sessionId` from step 1, within 5 minutes. Sessions are single-use: request a new captcha after every query, whether it succeeded or failed. Alternatively, if you omit both `session` and `captcha`, the captcha is solved automatically with a free OCR engine (up to 5 attempts), falling back to an AI OCR engine when the server has it configured (up to 3 more attempts). Successful results are cached for 12 hours and "not found" answers for 1 hour, so repeated queries for the same plate or certificate are served without contacting the MTC again.',
  es: 'Consultar un certificado es un flujo de 2 pasos. Paso 1: llama a `GET /citv/captcha` y muestra la imagen devuelta a tu usuario final — debe leer el código de la imagen. Paso 2: llama a este endpoint con la respuesta del usuario y el `sessionId` del paso 1, dentro de 5 minutos. Las sesiones son de un solo uso: solicita un captcha nuevo después de cada consulta, haya funcionado o no. Alternativamente, si omites `session` y `captcha`, el captcha se resuelve automáticamente con un motor OCR gratuito (hasta 5 intentos), con respaldo de un motor OCR de IA cuando el servidor lo tiene configurado (hasta 3 intentos más). Los resultados se cachean 12 horas y los "no encontrado" 1 hora, así que consultas repetidas de la misma placa o certificado se responden sin contactar de nuevo al MTC.',
};

const SESSION_PARAMS = [
  { ...queryParam('session', 'Session id returned by `GET /citv/captcha` (expires in 5 minutes, single-use). Required together with `captcha`; omit both to let the server solve the captcha automatically.', 'Id de sesión devuelto por `GET /citv/captcha` (expira en 5 minutos, de un solo uso). Requerido junto con `captcha`; omite ambos para que el servidor resuelva el captcha automáticamente.', { type: 'string', format: 'uuid' }), required: false },
  { ...queryParam('captcha', 'The code your end user read from the captcha image. Required together with `session`; omit both for automatic solving.', 'El código que tu usuario final leyó en la imagen captcha. Requerido junto con `session`; omite ambos para la resolución automática.', { type: 'string', pattern: '^[A-Za-z0-9]{4,6}$' }), required: false },
];

const QUERY_ERRORS = errors([
  [400, 'Invalid parameters, session format or captcha format. Also returned when only one of `session`/`captcha` is sent.', 'Parámetros, formato de sesión o formato de captcha inválidos. También cuando se envía solo uno de `session`/`captcha`.'],
  [400, 'Captcha session not found or expired (code 19001). Request a new captcha.', 'Sesión de captcha no encontrada o expirada (código 19001). Solicita un captcha nuevo.'],
  [400, 'Invalid captcha answer (code 19002). The session was consumed; request a new captcha.', 'Respuesta captcha incorrecta (código 19002). La sesión se consumió; solicita un captcha nuevo.'],
  [404, 'No certificates found.', 'No se encontraron certificados.'],
  [502, 'MTC data source error, OCR service error, or the captcha could not be solved automatically (code 19003).', 'Error de la fuente de datos del MTC, error del servicio OCR, o el captcha no pudo resolverse automáticamente (código 19003).'],
  [503, 'The MTC temporarily rate-limited this server (code 19004). Honor the `Retry-After` response header before retrying.', 'El MTC limitó temporalmente a este servidor (código 19004). Respeta la cabecera `Retry-After` antes de reintentar.'],
]);

const CERT_200 = ok(
  'Certificates for the vehicle (latest first): `{ query: { type, value }, certificates: [{ company, address, plate, certificateNumber, validFrom, validTo (ISO YYYY-MM-DD), result, status, scope, serviceType, observations, documentType }] }`.',
  'Certificados del vehículo (más reciente primero): `{ query: { type, value }, certificates: [{ company, address, plate, certificateNumber, validFrom, validTo (ISO YYYY-MM-DD), result, status, scope, serviceType, observations, documentType }] }`.',
);

module.exports = {
  '/v2/peru/mtc/citv/captcha': {
    get: {
      operationId: 'getPeruMtcCitvCaptcha', tags: [TAG],
      summary: L('Start a CITV query (captcha image)', 'Iniciar una consulta CITV (imagen captcha)'),
      description: L(
        `${SRC.en} Step 1 of a certificate query: returns a captcha image (data URI JPEG) and a ` + '`sessionId`' + `. Show ` + '`image`' + ` to your end user — they must read the code — then send their answer with the ` + '`sessionId`' + ` to \`/citv/placa/{placa}\` or \`/citv/certificado/{numero}\` within 5 minutes. Sessions are single-use: request a new captcha after every query, whether it succeeded or failed.`,
        `${SRC.es} Paso 1 de una consulta de certificado: devuelve una imagen captcha (data URI JPEG) y un ` + '`sessionId`' + `. Muestra ` + '`image`' + ` a tu usuario final — debe leer el código — y envía su respuesta con el ` + '`sessionId`' + ` a \`/citv/placa/{placa}\` o \`/citv/certificado/{numero}\` dentro de 5 minutos. Las sesiones son de un solo uso: solicita un captcha nuevo después de cada consulta, haya funcionado o no.`,
      ),
      responses: {
        200: ok('`{ sessionId, image: "data:image/jpeg;base64,…", expiresIn: 300 }`', '`{ sessionId, image: "data:image/jpeg;base64,…", expiresIn: 300 }`'),
        ...errors([
          [502, 'MTC data source error.', 'Error de la fuente de datos del MTC.'],
          [503, 'The MTC temporarily rate-limited this server (code 19004). Honor the `Retry-After` response header.', 'El MTC limitó temporalmente a este servidor (código 19004). Respeta la cabecera `Retry-After`.'],
        ]),
      },
      'x-sample': { path: '/v2/peru/mtc/citv/captcha' },
    },
  },
  '/v2/peru/mtc/citv/placa/{placa}': {
    get: {
      operationId: 'getPeruMtcCitvPlaca', tags: [TAG],
      summary: L('CITV certificates by plate', 'Certificados CITV por placa'),
      description: L(
        `Looks up the vehicle inspection certificates (CITV) registered for a Peruvian plate. ${FLOW.en}`,
        `Consulta los certificados de inspección técnica vehicular (CITV) registrados para una placa peruana. ${FLOW.es}`,
      ),
      parameters: [
        pathParam('placa', 'License plate, e.g. `ABC123` (case-insensitive, dashes and spaces ignored).', 'Placa vehicular, ej. `ABC123` (sin distinción de mayúsculas; guiones y espacios se ignoran).', { pattern: '^[A-Za-z0-9-]{5,10}$' }),
        ...SESSION_PARAMS,
      ],
      responses: { 200: CERT_200, ...QUERY_ERRORS },
    },
  },
  '/v2/peru/mtc/citv/certificado/{numero}': {
    get: {
      operationId: 'getPeruMtcCitvCertificado', tags: [TAG],
      summary: L('CITV certificates by certificate number', 'Certificados CITV por número de certificado'),
      description: L(
        `Looks up vehicle inspection certificates (CITV) by certificate number. ${FLOW.en}`,
        `Consulta certificados de inspección técnica vehicular (CITV) por número de certificado. ${FLOW.es}`,
      ),
      parameters: [
        pathParam('numero', 'Certificate number (letters, digits, dashes).', 'Número de certificado (letras, dígitos, guiones).', { pattern: '^[A-Z0-9-]{5,40}$' }),
        ...SESSION_PARAMS,
      ],
      responses: { 200: CERT_200, ...QUERY_ERRORS },
    },
  },
  '/v2/peru/mtc/citv/centros': {
    get: {
      operationId: 'getPeruMtcCitvCentros', tags: [TAG],
      summary: L('Authorized inspection centers', 'Centros de inspección autorizados'),
      description: L(
        `${SRC.en} Lists the authorized vehicle inspection centers (CITV). Optional filters: \`departamento\` accepts an INEI ubigeo code (01–25) or a department name; \`provincia\` and \`distrito\` accept names and require the previous level. Data is refreshed at most every 24 h.`,
        `${SRC.es} Lista los centros de inspección técnica vehicular (CITV) autorizados. Filtros opcionales: \`departamento\` acepta un código de ubigeo INEI (01–25) o el nombre del departamento; \`provincia\` y \`distrito\` aceptan nombres y requieren el nivel anterior. Los datos se actualizan como máximo cada 24 h.`,
      ),
      parameters: [
        queryParam('departamento', 'INEI ubigeo code (01–25) or department name, e.g. `15` or `Lima`.', 'Código de ubigeo INEI (01–25) o nombre del departamento, ej. `15` o `Lima`.', { type: 'string' }),
        queryParam('provincia', 'Province name, e.g. `Barranca`. Requires `departamento`.', 'Nombre de la provincia, ej. `Barranca`. Requiere `departamento`.', { type: 'string' }),
        queryParam('distrito', 'District name, e.g. `Miraflores`. Requires `provincia`.', 'Nombre del distrito, ej. `Miraflores`. Requiere `provincia`.', { type: 'string' }),
      ],
      responses: {
        200: ok(
          '`{ total, centros: [{ name, address, schedule, departamento, provincia, distrito, phones, resolution: { number, date }, operationStart: { document, date }, lines: { number, type, total }, sanctionUit }] }`',
          '`{ total, centros: [{ name, address, schedule, departamento, provincia, distrito, phones, resolution: { number, date }, operationStart: { document, date }, lines: { number, type, total }, sanctionUit }] }`',
        ),
        ...errors([[400, 'Unknown departamento/provincia/distrito, or missing parent filter.', 'Departamento/provincia/distrito desconocido, o falta el filtro padre.'], [502, 'MTC data source error.', 'Error de la fuente de datos del MTC.']]),
      },
      'x-sample': { path: '/v2/peru/mtc/citv/centros?departamento=15&provincia=Lima&distrito=Los Olivos' },
    },
  },
};
