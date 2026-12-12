const { Router } = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const router = Router();

const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const config = require('../../../../config');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');

const SENAMHI = 'https://www.senamhi.gob.pe';

const AVISO_LEVELS = { 1: 'nivel 1', 2: 'amarillo', 3: 'naranja', 4: 'rojo' };
const AVISO_STATUS = { v: 'vigente', e: 'emitido' };

// Departamento (slug del selector SENAMHI) -> pronostico detalle de su ciudad capital
// dp=07 (Callao) no existe como opcion; Callao se incluye en Lima
const DEPARTAMENTOS = {
  amazonas: { label: 'Amazonas', dp: '01', localidad: '0012', city: 'Chachapoyas' },
  ancash: { label: 'Áncash', dp: '02', localidad: '0013', city: 'Huaraz' },
  apurimac: { label: 'Apurímac', dp: '03', localidad: '0031', city: 'Abancay' },
  arequipa: { label: 'Arequipa', dp: '04', localidad: '0018', city: 'Arequipa' },
  ayacucho: { label: 'Ayacucho', dp: '05', localidad: '0017', city: 'Ayacucho' },
  cajamarca: { label: 'Cajamarca', dp: '06', localidad: '0011', city: 'Cajamarca' },
  cusco: { label: 'Cusco', dp: '08', localidad: '0019', city: 'Cusco' },
  huancavelica: { label: 'Huancavelica', dp: '09', localidad: '0016', city: 'Huancavelica' },
  huanuco: { label: 'Huánuco', dp: '10', localidad: '0014', city: 'Huanuco' },
  ica: { label: 'Ica', dp: '11', localidad: '0029', city: 'Ica' },
  junin: { label: 'Junín', dp: '12', localidad: '0028', city: 'Huancayo' },
  'la-libertad': { label: 'La Libertad', dp: '13', localidad: '0005', city: 'Trujillo' },
  lambayeque: { label: 'Lambayeque', dp: '14', localidad: '0004', city: 'Chiclayo' },
  lima: { label: 'Lima / Callao', dp: '15', localidad: '0001', city: 'Lima Oeste' },
  loreto: { label: 'Loreto', dp: '16', localidad: '0021', city: 'Iquitos' },
  'madre-de-dios': { label: 'Madre de Dios', dp: '17', localidad: '0027', city: 'Puerto Maldonado' },
  moquegua: { label: 'Moquegua', dp: '18', localidad: '0035', city: 'Moquegua' },
  pasco: { label: 'Pasco', dp: '19', localidad: '0060', city: 'Cerro de Pasco' },
  piura: { label: 'Piura', dp: '20', localidad: '0003', city: 'Piura' },
  puno: { label: 'Puno', dp: '21', localidad: '0030', city: 'Puno' },
  'san-martin': { label: 'San Martín', dp: '22', localidad: '0059', city: 'Moyobamba' },
  tacna: { label: 'Tacna', dp: '23', localidad: '0010', city: 'Tacna' },
  tumbes: { label: 'Tumbes', dp: '24', localidad: '0002', city: 'Tumbes' },
  ucayali: { label: 'Ucayali', dp: '25', localidad: '0024', city: 'Pucallpa' },
};

const avisosCache = new Cache('peru-senamhi-avisos', 0, 60 * 30);
const pronosticoCache = new Cache('peru-senamhi-pronostico', 0, 60 * 30);

const avisosLimit = RateLimit(15, 50, 'v2-peru-senamhi-avisos');
const pronosticoLimit = RateLimit(15, 50, 'v2-peru-senamhi-pronostico');
const departamentosLimit = RateLimit(15, 50, 'v2-peru-senamhi-departamentos');

async function fetchPage(query) {
  const response = await axios.get(`${SENAMHI}/?${query}`, {
    timeout: config.httpTimeoutMs,
    responseType: 'text',
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; api.mdcdev.me)' },
  });
  if (response.status !== 200) {
    const e = new Error(`SENAMHI: HTTP ${response.status}`);
    e.statusCode = 502;
    throw e;
  }
  return String(response.data);
}

function avisoDetailUrl(row) {
  const page = row[0] === 'v' || row[0] === 'e' ? 'aviso-meteorologico-vigente' : 'aviso-meteorologico-detalle';
  return `${SENAMHI}/?p=${page}&a=${row[2]}&b=${row[1]}&c=00&d=SENA`;
}

async function fetchAvisoDepartamentos(row) {
  try {
    const html = await fetchPage(`p=aviso-meteorologico-${row[0] === 'v' || row[0] === 'e' ? 'vigente' : 'detalle'}&a=${row[2]}&b=${row[1]}&c=00&d=SENA`);
    const $ = cheerio.load(html);
    const deps = new Set();
    $('a.avmet-dep').each((_, el) => {
      const name = $(el).text().trim();
      if (name) deps.add(name);
    });
    return [...deps];
  } catch {
    return [];
  }
}

function parseAvisos(html) {
  const match = html.match(/AVMET_FILAS\s*=\s*(\[[\s\S]*?\]);/);
  if (!match) return null;
  let rows;
  try {
    rows = JSON.parse(match[1]);
  } catch {
    return null;
  }
  return rows.filter((r) => r[0] === 'v' || r[0] === 'e');
}

/**
 * GET /v2/peru/senamhi/avisos
 * Avisos meteorologicos vigentes/emitidos (SENAMHI)
 */
router.get('/avisos', avisosLimit, async (req, res) => {
  try {
    const cached = await avisosCache.get('list');
    if (cached) return responseHandler(req.headers.accept, res, cached, 'avisos');

    const html = await fetchPage('p=aviso-meteorologico');
    const active = parseAvisos(html);
    if (!active) return statusCodeHandler({ statusCode: 502 }, res);

    const avisos = [];
    for (const row of active) {
      const departamentos = await fetchAvisoDepartamentos(row);
      avisos.push({
        id: row[1],
        number: row[4],
        title: row[3],
        level: AVISO_LEVELS[row[9]] || null,
        type: AVISO_STATUS[row[0]] || row[0],
        issuedAt: row[5],
        validFrom: row[6],
        validTo: row[7],
        departamentos,
        url: avisoDetailUrl(row),
      });
    }

    const payload = { avisos };
    await avisosCache.set('list', payload);
    return responseHandler(req.headers.accept, res, payload, 'avisos');
  } catch (error) {
    return statusCodeHandler({ statusCode: error.statusCode || 502 }, res);
  }
});

/**
 * GET /v2/peru/senamhi/pronostico
 * Lista de departamentos validos para /pronostico/:departamento
 */
router.get('/pronostico', departamentosLimit, (req, res) => {
  const departamentos = Object.entries(DEPARTAMENTOS).map(([slug, d]) => ({
    slug,
    label: d.label,
    city: d.city,
  }));
  return responseHandler(req.headers.accept, res, { departamentos }, 'departamentos');
});

// "Sábado 12" -> YYYY-MM-DD usando la fecha actual en Lima
function resolveDay(dayNumber) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  let year = get('year');
  let month = get('month');
  if (dayNumber < get('day')) {
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
}

function parsePronostico(html) {
  const $ = cheerio.load(html);
  const days = [];
  $('.bg-gris').each((_, el) => {
    const $el = $(el);
    const label = $el.find('strong').first().text().trim();
    const dayMatch = label.match(/(\d{1,2})/);
    if (!dayMatch) return;
    const maxText = $el.find('.text-max, .text-danger').first().text().trim();
    const minText = $el.find('.text-min, .text-primary').first().text().trim();
    const max = parseFloat(maxText.replace(',', '.').replace(/[^\d.-]/g, ''));
    const min = parseFloat(minText.replace(',', '.').replace(/[^\d.-]/g, ''));
    if (!Number.isFinite(max) && !Number.isFinite(min)) return;
    const description = $el.find('p.desc, .desc').first().text().replace(/\s+/g, ' ').trim();
    days.push({
      date: resolveDay(Number(dayMatch[1])),
      label,
      min: Number.isFinite(min) ? min : null,
      max: Number.isFinite(max) ? max : null,
      description,
    });
  });
  return days;
}

/**
 * GET /v2/peru/senamhi/pronostico/:departamento
 * Pronostico de 5 dias de la ciudad capital del departamento (ver GET /pronostico para slugs)
 */
router.get('/pronostico/:departamento', pronosticoLimit, async (req, res) => {
  try {
    const slug = req.params.departamento.toLowerCase();
    const dep = DEPARTAMENTOS[slug];
    if (!dep) return statusCodeHandler({ statusCode: 404 }, res);

    const cached = await pronosticoCache.get(slug);
    if (cached) return responseHandler(req.headers.accept, res, cached, 'pronostico');

    const html = await fetchPage(`p=pronostico-detalle&dp=${dep.dp}&localidad=${dep.localidad}`);
    const days = parsePronostico(html);
    if (!days.length) return statusCodeHandler({ statusCode: 502 }, res);

    const payload = { departamento: dep.label, city: dep.city, days };
    await pronosticoCache.set(slug, payload);
    return responseHandler(req.headers.accept, res, payload, 'pronostico');
  } catch (error) {
    return statusCodeHandler({ statusCode: error.statusCode || 502 }, res);
  }
});

module.exports = router;
