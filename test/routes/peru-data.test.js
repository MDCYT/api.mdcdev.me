const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { readFileSync } = require('fs');
const { join } = require('path');
const { createApp } = require('../helpers/setup');

const app = createApp();

const BCRP = 'https://estadisticas.bcrp.gob.pe';
const SENAMHI = 'https://www.senamhi.gob.pe';
const fixture = (name) => readFileSync(join(__dirname, '..', 'fixtures', 'peru', name), 'utf8');

const BCRP_EXCHANGE = {
    config: {
        title: 'Tipo de cambio',
        series: [
            { name: 'TC Sistema bancario SBS (S/ por US$) - Compra', dec: 3 },
            { name: 'TC Sistema bancario SBS (S/ por US$) - Venta', dec: 3 },
        ],
    },
    periods: [
        { name: '10.Dic.26', values: ['3.460', '3.470'] },
        { name: '11.Dic.26', values: ['3.465', 'n.d.'] },
        { name: '12.Dic.26', values: ['3.468', '3.475'] },
    ],
};

const BCRP_SERIE = {
    config: {
        title: 'Producto Bruto Interno',
        series: [{ name: 'PBI (índice)', dec: 1 }],
    },
    periods: [
        { name: 'Ene.2025', values: ['100.5'] },
        { name: 'Feb.2025', values: ['n.d.'] },
    ],
};

test('peru/bcrp/exchange-rate devuelve el ultimo dia con ambos valores', async () => {
    nock(BCRP).get(/\/estadisticas\/series\/api\/PD04639PD-PD04640PD\/json\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}/)
        .reply(200, BCRP_EXCHANGE);
    const res = await request(app).get('/v2/peru/bcrp/exchange-rate');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.date, '2026-12-12');
    assert.equal(root.buy, 3.468);
    assert.equal(root.sell, 3.475);
    assert.equal(root.source, 'BCRP - TC Sistema bancario SBS');
});

test('peru/bcrp/exchange-rate?from&to devuelve rango de tasas', async () => {
    nock(BCRP).get('/estadisticas/series/api/PD04639PD-PD04640PD/json/2026-12-01/2026-12-15')
        .reply(200, BCRP_EXCHANGE);
    const res = await request(app).get('/v2/peru/bcrp/exchange-rate?from=2026-12-01&to=2026-12-15');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.from, '2026-12-01');
    assert.equal(root.rates.length, 2); // 11.Dic filtrado (venta n.d.)
    assert.equal(root.rates[0].date, '2026-12-10');
});

test('peru/bcrp/exchange-rate valida parametros', async () => {
    for (const q of ['from=2026-12-01', 'to=2026-12-15', 'from=01-12-2026&to=2026-12-15',
        'from=2026-12-15&to=2026-12-01', 'from=2025-01-01&to=2026-12-31']) {
        const res = await request(app).get(`/v2/peru/bcrp/exchange-rate?${q}`);
        assert.equal(res.status, 400, q);
    }
});

test('peru/bcrp/series/:code devuelve datos de la serie', async () => {
    nock(BCRP).get('/estadisticas/series/api/PD04639PD/json/2025-01/2025-12')
        .reply(200, BCRP_SERIE);
    const res = await request(app).get('/v2/peru/bcrp/series/PD04639PD?from=2025-01&to=2025-12');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.code, 'PD04639PD');
    assert.equal(root.title, 'Producto Bruto Interno');
    assert.equal(root.name, 'PBI (índice)');
    assert.equal(root.data[0].period, '2025-01');
    assert.equal(root.data[0].label, 'Ene.2025');
    assert.equal(root.data[0].value, 100.5);
    assert.equal(root.data[1].value, null);
});

test('peru/bcrp/series/:code valida codigo y codigo inexistente -> 404', async () => {
    const bad = await request(app).get('/v2/peru/bcrp/series/xx');
    assert.equal(bad.status, 400);
    nock(BCRP).get(/\/estadisticas\/series\/api\/NOEXISTE1\/json/).reply(200, '<html><body>challenge</body></html>');
    const missing = await request(app).get('/v2/peru/bcrp/series/NOEXISTE1');
    assert.equal(missing.status, 404);
});

test('peru/bcrp/series/:code valida rango incompleto', async () => {
    const res = await request(app).get('/v2/peru/bcrp/series/PD04639PD?from=2025-01');
    assert.equal(res.status, 400);
});

test('peru/feriados devuelve los 16 feriados del anio actual ordenados', async () => {
    const res = await request(app).get('/v2/peru/feriados');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.holidays.length, 16);
    const dates = root.holidays.map((h) => h.date);
    assert.deepEqual(dates, [...dates].sort());
    assert.ok(root.holidays.every((h) => h.date.startsWith(`${root.year}-`)));
});

test('peru/feriados?year=2026 incluye Jueves y Viernes Santo correctos', async () => {
    const res = await request(app).get('/v2/peru/feriados?year=2026');
    assert.equal(res.status, 200);
    const root = res.body;
    const jueves = root.holidays.find((h) => h.name === 'Jueves Santo');
    const viernes = root.holidays.find((h) => h.name === 'Viernes Santo');
    assert.equal(jueves.date, '2026-04-02');
    assert.equal(viernes.date, '2026-04-03');
    assert.equal(viernes.weekday, 'viernes');
});

test('peru/feriados?year valida rango', async () => {
    for (const y of ['2023', 'abc', '202', '2099']) {
        const res = await request(app).get(`/v2/peru/feriados?year=${y}`);
        assert.equal(res.status, 400, y);
    }
});

test('peru/feriados/next devuelve el proximo feriado', async () => {
    const res = await request(app).get('/v2/peru/feriados/next');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.match(root.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(root.daysUntil >= 0);
    assert.ok(root.name.length > 0);
});

test('peru/ubigeo/departamentos devuelve 25', async () => {
    const res = await request(app).get('/v2/peru/ubigeo/departamentos');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.departamentos.length, 25);
    assert.ok(root.departamentos.some((d) => d.code === '07' && d.name === 'Callao'));
});

test('peru/ubigeo/departamentos/:code/provincias', async () => {
    const res = await request(app).get('/v2/peru/ubigeo/departamentos/15/provincias');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.departamento.name, 'Lima');
    assert.ok(root.provincias.length > 0);
    assert.ok(root.provincias.every((p) => p.departamento === '15'));

    const notFound = await request(app).get('/v2/peru/ubigeo/departamentos/99/provincias');
    assert.equal(notFound.status, 404);
    const bad = await request(app).get('/v2/peru/ubigeo/departamentos/xx/provincias');
    assert.equal(bad.status, 400);
});

test('peru/ubigeo/provincias/:code/distritos', async () => {
    const res = await request(app).get('/v2/peru/ubigeo/provincias/1501/distritos');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.provincia.name, 'Lima');
    assert.ok(root.distritos.length > 0);
    assert.ok(root.distritos.some((d) => d.code === '150101'));
});

test('peru/ubigeo/search encuentra distritos sin importar acentos', async () => {
    const res = await request(app).get('/v2/peru/ubigeo/search?q=miraflores');
    assert.equal(res.status, 200);
    const root = res.body;
    const mir = root.results.find((r) => r.code === '150122');
    assert.ok(mir);
    assert.equal(mir.type, 'distrito');
    assert.equal(mir.path, 'Lima / Lima / Miraflores');

    const accented = await request(app).get('/v2/peru/ubigeo/search?q=apurímac');
    const aroot = accented.body;
    assert.ok(aroot.results.some((r) => r.code === '03' && r.type === 'departamento'));

    const short = await request(app).get('/v2/peru/ubigeo/search?q=l');
    assert.equal(short.status, 400);
});

test('peru/ubigeo/:code resuelve los 3 niveles', async () => {
    const dep = await request(app).get('/v2/peru/ubigeo/15');
    assert.equal(dep.status, 200);
    let root = dep.body;
    assert.equal(root.type, 'departamento');
    assert.equal(root.name, 'Lima');

    const prov = await request(app).get('/v2/peru/ubigeo/1501');
    root = prov.body;
    assert.equal(root.type, 'provincia');
    assert.equal(root.departamento.code, '15');
    assert.equal(root.provincia.code, '1501');

    const dist = await request(app).get('/v2/peru/ubigeo/150101');
    root = dist.body;
    assert.equal(root.type, 'distrito');
    assert.equal(root.departamento.name, 'Lima');
    assert.equal(root.provincia.name, 'Lima');

    assert.equal((await request(app).get('/v2/peru/ubigeo/999999')).status, 404);
    assert.equal((await request(app).get('/v2/peru/ubigeo/123')).status, 400);
});

test('peru/senamhi/avisos devuelve avisos activos con departamentos', async () => {
    nock(SENAMHI).get('/').query({ p: 'aviso-meteorologico' })
        .reply(200, fixture('senamhi-avisos.html'));
    nock(SENAMHI).get('/').query({ p: 'aviso-meteorologico-vigente', a: '2026', b: '29443', c: '00', d: 'SENA' })
        .reply(200, fixture('senamhi-aviso-detalle.html'));
    nock(SENAMHI).get('/').query({ p: 'aviso-meteorologico-vigente', a: '2026', b: '29445', c: '00', d: 'SENA' })
        .reply(200, fixture('senamhi-aviso-detalle.html'));

    const res = await request(app).get('/v2/peru/senamhi/avisos');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.avisos.length, 2); // solo 'v' y 'e'
    const aviso = root.avisos[0];
    assert.equal(aviso.id, '29443');
    assert.equal(aviso.type, 'vigente');
    assert.equal(aviso.level, 'naranja');
    assert.ok(aviso.departamentos.includes('ANCASH'));
    assert.ok(aviso.url.includes('aviso-meteorologico-vigente'));
});

test('peru/senamhi/pronostico lista departamentos y valida slug', async () => {
    const res = await request(app).get('/v2/peru/senamhi/pronostico');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.departamentos.length, 24);
    assert.ok(root.departamentos.some((d) => d.slug === 'lima'));

    const bad = await request(app).get('/v2/peru/senamhi/pronostico/marte');
    assert.equal(bad.status, 404);
});

test('peru/senamhi/pronostico/lima devuelve dias', async () => {
    nock(SENAMHI).get('/').query({ p: 'pronostico-detalle', dp: '15', localidad: '0001' })
        .reply(200, fixture('senamhi-pronostico.html'));
    const res = await request(app).get('/v2/peru/senamhi/pronostico/lima');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.departamento, 'Lima / Callao');
    assert.equal(root.days.length, 2);
    assert.match(root.days[0].date, /^\d{4}-\d{2}-12$/);
    assert.equal(root.days[0].max, 30);
    assert.equal(root.days[0].min, 25);
    assert.ok(root.days[0].description.length > 0);
});

test('peru/senamhi/avisos cache hit no repite peticion', async () => {
    // sin mocks: la cache del test anterior debe responder sin tocar la red
    nock.cleanAll();
    const res = await request(app).get('/v2/peru/senamhi/avisos');
    assert.equal(res.status, 200);
    const root = res.body;
    assert.equal(root.avisos.length, 2);
});
