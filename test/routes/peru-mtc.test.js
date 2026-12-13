const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');
const ocr = require('../../src/utils/ocr');
const mtcRouter = require('../../src/routes/v2/peru/mtc');

const app = createApp();

beforeEach(async () => {
    await mtcRouter._test.resetMtcGuards();
});

const MTC = 'https://rec.mtc.gob.pe';
const SESSION_COOKIE = 'mtc-session-abc123';

const CAPTCHA_BODY = { orStatus: true, orResult: '/9j/4AAQSkZJRgABAQEAYABgAAA=' };

const CERT_ROW = {
    SRAZONSOCENTCER: '  EMPRESA DE PRUEBA S.A.C.  ',
    DIRECCION: 'AV. FICTICIA 123 ',
    PLACA: 'ABC123',
    NRO_CERTI: 'C-999999',
    REVISIONVIGENCIAINICIO: '01/02/2025',
    REVISIONVIGENCIAFINAL: '01/02/2026',
    RESULTADO: 'APROBADO',
    ESTADO: 'VIGENTE',
    TIPO_AMBITO: 'NACIONAL',
    TIPO_SERVICIO: 'PRIVADO',
    OBSERVACION: '',
    TIPODOCUMENTO: 'CERTIFICADO',
};

const CENTRO_ROW = {
    RN: 1,
    NOM_ENTIDAD: 'CENTRO DE PRUEBA S.A.C.',
    DIRECCION: 'AV. PRUEBA 456',
    HORARIO: 'LU-VI 08:00-17:00',
    NOM_DEPARTAMENTO: 'LIMA',
    NOM_PROVINCIA: 'LIMA',
    NOM_DISTRITO: 'MIRAFLORES',
    TELEFONO: '987654321/2345678',
    NUM_RESOLUCION: '0553-2026-MTC/17.03',
    FECHA_RD_VAR: '25/09/2026',
    DOC_INICIO_OPERACION: '502-2021',
    FECHA_INICIO_OPERACION_VAR: '10/09/2021',
    NUM_LINEA: '1',
    TIPO_LINEA: 'MIXTO (1)',
    TOTAL: '10',
    SANCION_UIT: '0',
};

const mockCaptcha = () =>
    nock(MTC).get('/CITV/refrescarCaptcha')
        .reply(200, CAPTCHA_BODY, { 'Set-Cookie': `ASP.NET_SessionId=${SESSION_COOKIE}; path=/; HttpOnly` });

const getSession = async () => {
    const res = await request(app).get('/v2/peru/mtc/citv/captcha');
    assert.equal(res.status, 200);
    return res.body.sessionId;
};

test('mtc/citv/captcha devuelve sessionId e imagen y guarda la sesión', async () => {
    mockCaptcha();
    const res = await request(app).get('/v2/peru/mtc/citv/captcha');
    assert.equal(res.status, 200);
    assert.match(res.body.sessionId, /^[0-9a-f-]{36}$/);
    assert.match(res.body.image, /^data:image\/jpeg;base64,/);
    assert.equal(res.body.expiresIn, 300);
});

test('mtc/citv/captcha: fallo upstream -> 502', async () => {
    nock(MTC).get('/CITV/refrescarCaptcha').reply(200, { orStatus: false });
    const res = await request(app).get('/v2/peru/mtc/citv/captcha');
    assert.equal(res.status, 502);
});

test('mtc/citv/placa: envía la cookie de sesión almacenada y mapea el resultado', async () => {
    mockCaptcha();
    const sessionId = await getSession();

    let seenCookie = null;
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(function () {
            seenCookie = this.req.headers.cookie;
            return [200, { orStatus: true, orResult: [JSON.stringify([CERT_ROW])] }];
        });

    const res = await request(app).get(`/v2/peru/mtc/citv/placa/abc-123?session=${sessionId}&captcha=AB12CD`);
    assert.equal(res.status, 200);
    assert.equal(seenCookie, `ASP.NET_SessionId=${SESSION_COOKIE}`);
    assert.deepEqual(res.body.query, { type: 'placa', value: 'ABC123' });
    assert.equal(res.body.certificates.length, 1);
    const c = res.body.certificates[0];
    assert.equal(c.company, 'EMPRESA DE PRUEBA S.A.C.');
    assert.equal(c.validFrom, '2025-02-01');
    assert.equal(c.validTo, '2026-02-01');
    assert.equal(c.observations, null);
    assert.equal(c.status, 'VIGENTE');
});

test('mtc/citv: sesión desconocida -> 400 con código 19001', async () => {
    const res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123?session=11111111-1111-4111-8111-111111111111&captcha=AB12CD');
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 19001);
});

test('mtc/citv: captcha incorrecto -> 400 con código 19002', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(200, { orStatus: false, orResult: null, orCodigo: '-1' });
    const res = await request(app).get(`/v2/peru/mtc/citv/placa/ABC123?session=${sessionId}&captcha=ZZZZZZ`);
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 19002);
});

test('mtc/citv: las sesiones son de un solo uso', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(200, { orStatus: false, orResult: null, orCodigo: '-1' });
    const first = await request(app).get(`/v2/peru/mtc/citv/placa/ABC123?session=${sessionId}&captcha=ZZZZZZ`);
    assert.equal(first.body.code, 19002);
    const second = await request(app).get(`/v2/peru/mtc/citv/placa/ABC123?session=${sessionId}&captcha=ZZZZZZ`);
    assert.equal(second.status, 400);
    assert.equal(second.body.code, 19001);
});

test('mtc/citv: sin resultados -> 404', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(200, { orStatus: true, orResult: [JSON.stringify([])] });
    const res = await request(app).get(`/v2/peru/mtc/citv/placa/ABC123?session=${sessionId}&captcha=AB12CD`);
    assert.equal(res.status, 404);
});

test('mtc/citv: error upstream genérico -> 502', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(200, { orStatus: false, orResult: null, orCodigo: '-9' });
    const res = await request(app).get(`/v2/peru/mtc/citv/placa/ABC123?session=${sessionId}&captcha=AB12CD`);
    assert.equal(res.status, 502);
});

test('mtc/citv: validación 400 (placa, session, captcha)', async () => {
    let res = await request(app).get('/v2/peru/mtc/citv/placa/A1');
    assert.equal(res.status, 400);

    res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123?captcha=AB12CD');
    assert.equal(res.status, 400);

    res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123?session=not-a-uuid&captcha=AB12CD');
    assert.equal(res.status, 400);

    res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123?session=11111111-1111-4111-8111-111111111111&captcha=!!');
    assert.equal(res.status, 400);
});

test('mtc/citv/certificado: consulta por número de certificado', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    let seenParams = null;
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(function () {
            seenParams = decodeURIComponent(this.req.path || '');
            return [200, { orStatus: true, orResult: [JSON.stringify([CERT_ROW])] }];
        });
    const res = await request(app).get(`/v2/peru/mtc/citv/certificado/c-999999?session=${sessionId}&captcha=AB12CD`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.query, { type: 'certificado', value: 'C-999999' });
    assert.match(seenParams || '', /2\|\|C-999999\|AB12CD/); // filtro|placa|certificado|captcha
});

test('mtc/citv/centros: sin filtros, paginación completa y mapeo', async () => {
    nock(MTC).get('/CentroInspeccionTecnicoVehicular/JrCITVConsultar?pArrParametros=|||0')
        .reply(200, { orStatus: true, orResult: [JSON.stringify([CENTRO_ROW]), '2'] });
    nock(MTC).get('/CentroInspeccionTecnicoVehicular/JrCITVConsultar?pArrParametros=|||1')
        .reply(200, { orStatus: true, orResult: [JSON.stringify([{ ...CENTRO_ROW, NOM_ENTIDAD: 'OTRO CENTRO' }]), '2'] });

    const res = await request(app).get('/v2/peru/mtc/citv/centros');
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 2);
    const c = res.body.centros[0];
    assert.equal(c.name, 'CENTRO DE PRUEBA S.A.C.');
    assert.equal(c.distrito, 'MIRAFLORES');
    assert.deepEqual(c.phones, ['2345678', '987654321']); // responseHandler ordena arrays
    assert.deepEqual(c.resolution, { number: '0553-2026-MTC/17.03', date: '2026-09-25' });
    assert.deepEqual(c.operationStart, { document: '502-2021', date: '2021-09-10' });
    assert.deepEqual(c.lines, { number: '1', type: 'MIXTO (1)', total: '10' });
    assert.equal(c.sanctionUit, '0');
});

test('mtc/citv/centros: filtro por departamento (código INEI)', async () => {
    nock(MTC).get('/CentroInspeccionTecnicoVehicular/JrCITVConsultar?pArrParametros=15|||0')
        .reply(200, { orStatus: true, orResult: [JSON.stringify([CENTRO_ROW]), '1'] });
    const res = await request(app).get('/v2/peru/mtc/citv/centros?departamento=15');
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 1);
});

test('mtc/citv/centros: filtro por nombre de departamento, provincia y distrito', async () => {
    nock(MTC).get('/Ubigeo/JrSINAR_Provincia_Obtener?pDepartamentoCodigo=15')
        .reply(200, JSON.stringify([{ NUM_COD_PROVINCIA: 1, VAR_NOM_PROVINCIA: 'LIMA' }]));
    nock(MTC).get('/Ubigeo/JrSINAR_Distrito_Obtener?pDepartamentoCodigo=15&pProvinciaCodigo=1')
        .reply(200, JSON.stringify([{ NUM_COD_DISTRITO: 17, VAR_NOM_DISTRITO: 'MIRAFLORES' }]));
    nock(MTC).get('/CentroInspeccionTecnicoVehicular/JrCITVConsultar?pArrParametros=15|1|17|0')
        .reply(200, { orStatus: true, orResult: [JSON.stringify([CENTRO_ROW]), '1'] });

    const res = await request(app).get('/v2/peru/mtc/citv/centros?departamento=Lima&provincia=Lima&distrito=Miraflores');
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 1);
});

test('mtc/citv/centros: caché de 24h (segunda llamada sin upstream)', async () => {
    nock(MTC).get('/CentroInspeccionTecnicoVehicular/JrCITVConsultar?pArrParametros=7|||0')
        .reply(200, { orStatus: true, orResult: [JSON.stringify([CENTRO_ROW]), '1'] });
    const first = await request(app).get('/v2/peru/mtc/citv/centros?departamento=07');
    assert.equal(first.status, 200);
    const second = await request(app).get('/v2/peru/mtc/citv/centros?departamento=07');
    assert.equal(second.status, 200);
    assert.equal(second.body.total, 1);
});

test('mtc/citv/centros: filtros inválidos -> 400', async () => {
    let res = await request(app).get('/v2/peru/mtc/citv/centros?departamento=Nubelandia');
    assert.equal(res.status, 400);

    res = await request(app).get('/v2/peru/mtc/citv/centros?provincia=Lima');
    assert.equal(res.status, 400);

    res = await request(app).get('/v2/peru/mtc/citv/centros?distrito=Miraflores');
    assert.equal(res.status, 400);
});

test('mtc/citv auto: OCR local resuelve al primer intento y nunca llama a la IA', async (t) => {
    t.mock.method(ocr, 'isOcrConfigured', () => true);
    t.mock.method(ocr, 'recognizeLocal', async () => ({ text: '123456', engine: 'local', model: 'tesseract.js' }));
    t.mock.method(ocr, 'recognizeAi', async () => ({ text: 'XXXXXX', engine: 'ai', model: 'm' }));

    mockCaptcha();
    let seenCookie = null;
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(function () {
            seenCookie = this.req.headers.cookie;
            return [200, { orStatus: true, orResult: [JSON.stringify([CERT_ROW])] }];
        });

    const res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123');
    assert.equal(res.status, 200);
    assert.equal(seenCookie, `ASP.NET_SessionId=${SESSION_COOKIE}`);
    assert.deepEqual(res.body.query, { type: 'placa', value: 'ABC123' });
    assert.equal(res.body.certificates.length, 1);

    const call = ocr.recognizeLocal.mock.calls[0];
    assert.match(call.arguments[0], /^data:image\/jpeg;base64,/);
    assert.equal(call.arguments[1].mode, 'digits');
    assert.equal(ocr.recognizeAi.mock.calls.length, 0);
});

test('mtc/citv auto: tope de 4 consultas reales (19002) -> 19003 sin llamar a la IA', async (t) => {
    t.mock.method(ocr, 'isOcrConfigured', () => true);
    t.mock.method(ocr, 'recognizeLocal', async () => ({ text: '000000', engine: 'local', model: 'tesseract.js' }));
    t.mock.method(ocr, 'recognizeAi', async () => ({ text: 'AB12CD', engine: 'ai', model: 'm' }));

    for (let i = 0; i < 4; i++) {
        mockCaptcha();
        nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
            .reply(200, { orStatus: false, orResult: null, orCodigo: '-1' });
    }

    const res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 19003);
    assert.equal(ocr.recognizeLocal.mock.calls.length, 4);
    assert.equal(ocr.recognizeAi.mock.calls.length, 0);
});

test('mtc/citv auto: resultado local que no son 6 dígitos no consulta al MTC', async (t) => {
    t.mock.method(ocr, 'isOcrConfigured', () => false);
    t.mock.method(ocr, 'recognizeLocal', async () => ({ text: '12345', engine: 'local', model: 'tesseract.js' }));

    // Solo se interceptan los captcha: cualquier consulta a JrCITVConsultarFiltro
    // sería un request no mockeado y el handler respondería 502 en vez de 19003.
    for (let i = 0; i < 5; i++) mockCaptcha();

    const res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 19003);
    assert.equal(ocr.recognizeLocal.mock.calls.length, 5);
});

test('mtc/citv auto: OCR local falla 5 veces y sin IA -> 502 código 19003', async (t) => {
    t.mock.method(ocr, 'isOcrConfigured', () => false);
    t.mock.method(ocr, 'recognizeLocal', async () => {
        const e = new Error('local down');
        e.statusCode = 502;
        throw e;
    });
    for (let i = 0; i < 5; i++) mockCaptcha();

    const res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 19003);
    assert.equal(ocr.recognizeLocal.mock.calls.length, 5);
});

test('mtc/citv auto: fallos de OCR en ambas fases -> 502 código 19003', async (t) => {
    t.mock.method(ocr, 'isOcrConfigured', () => true);
    t.mock.method(ocr, 'recognizeLocal', async () => ({ text: '12345', engine: 'local', model: 'tesseract.js' }));
    t.mock.method(ocr, 'recognizeAi', async () => ({ text: 'ZZ', engine: 'ai', model: 'm' }));

    for (let i = 0; i < 5 + 3; i++) mockCaptcha();

    const res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 19003);
    assert.equal(ocr.recognizeLocal.mock.calls.length, 5);
    assert.equal(ocr.recognizeAi.mock.calls.length, 3);
});

test('mtc/citv auto: con un solo param -> 400', async () => {
    let res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123?captcha=AB12CD');
    assert.equal(res.status, 400);

    res = await request(app).get('/v2/peru/mtc/citv/placa/ABC123?session=11111111-1111-4111-8111-111111111111');
    assert.equal(res.status, 400);
});

test('mtc/citv caché: resultado cacheado se sirve sin llamar al MTC (auto)', async (t) => {
    t.mock.method(ocr, 'isOcrConfigured', () => false);
    t.mock.method(ocr, 'recognizeLocal', async () => ({ text: '123456', engine: 'local', model: 'tesseract.js' }));
    mockCaptcha();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(200, { orStatus: true, orResult: [JSON.stringify([CERT_ROW])] });

    const first = await request(app).get('/v2/peru/mtc/citv/placa/ZZZ999');
    assert.equal(first.status, 200);

    // Sin nocks: cualquier llamada al MTC fallaría -> el 200 sale del caché
    const second = await request(app).get('/v2/peru/mtc/citv/placa/ZZZ999');
    assert.equal(second.status, 200);
    assert.equal(second.body.certificates.length, 1);
    assert.equal(ocr.recognizeLocal.mock.calls.length, 1);
});

test('mtc/citv caché: resultado cacheado no consume la sesión (manual)', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(200, { orStatus: true, orResult: [JSON.stringify([CERT_ROW])] });

    const first = await request(app).get(`/v2/peru/mtc/citv/placa/YYY888?session=${sessionId}&captcha=AB12CD`);
    assert.equal(first.status, 200);

    mockCaptcha();
    const sessionId2 = await getSession();
    // Hit de caché: no hay nock de consulta; el 200 viene del caché
    const second = await request(app).get(`/v2/peru/mtc/citv/placa/YYY888?session=${sessionId2}&captcha=AB12CD`);
    assert.equal(second.status, 200);
    assert.equal(second.body.certificates.length, 1);

    // La sesión sigue viva: reutilizarla en otra placa sí llega al MTC
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(200, { orStatus: true, orResult: [JSON.stringify([CERT_ROW])] });
    const third = await request(app).get(`/v2/peru/mtc/citv/placa/WWW666?session=${sessionId2}&captcha=AB12CD`);
    assert.equal(third.status, 200);
});

test('mtc/citv caché: 404 cacheado se sirve sin llamar al MTC', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(200, { orStatus: true, orResult: [JSON.stringify([])] });

    const first = await request(app).get(`/v2/peru/mtc/citv/placa/XXX777?session=${sessionId}&captcha=AB12CD`);
    assert.equal(first.status, 404);

    const second = await request(app).get('/v2/peru/mtc/citv/placa/XXX777');
    assert.equal(second.status, 404);
});

test('mtc/citv: 429 del MTC -> 503 código 19004 con Retry-After y fail-fast', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(429, 'error code: 1015');

    const res = await request(app).get(`/v2/peru/mtc/citv/placa/BAN111?session=${sessionId}&captcha=AB12CD`);
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 19004);
    assert.match(res.headers['retry-after'] ?? '', /^\d+$/);

    // Bloqueado: ni el captcha ni la consulta vuelven a tocar el MTC (sin nocks)
    const captcha = await request(app).get('/v2/peru/mtc/citv/captcha');
    assert.equal(captcha.status, 503);
    assert.equal(captcha.body.code, 19004);

    const query = await request(app).get('/v2/peru/mtc/citv/placa/BAN222');
    assert.equal(query.status, 503);
    assert.equal(query.body.code, 19004);
});

test('mtc/citv: 403 con error 1015 del MTC -> 503 código 19004', async () => {
    mockCaptcha();
    const sessionId = await getSession();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(403, '<html>error code: 1015</html>');

    const res = await request(app).get(`/v2/peru/mtc/citv/placa/BAN333?session=${sessionId}&captcha=AB12CD`);
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 19004);
    assert.match(res.headers['retry-after'] ?? '', /^\d+$/);
});

test('mtc/citv: presupuesto global de consultas agotado -> 503 código 19004', async () => {
    for (let i = 0; i < 20; i++) assert.equal(mtcRouter._test.takeQueryToken(), true);
    assert.equal(mtcRouter._test.takeQueryToken(), false);

    mockCaptcha();
    const sessionId = await getSession();
    const res = await request(app).get(`/v2/peru/mtc/citv/placa/BUD111?session=${sessionId}&captcha=AB12CD`);
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 19004);
    const wait = parseInt(res.headers['retry-after'] ?? '0', 10);
    assert.ok(wait >= 1 && wait <= 60);
});

test('mtc/citv auto: 429 a mitad del bucle -> 503 código 19004 inmediato', async (t) => {
    t.mock.method(ocr, 'isOcrConfigured', () => false);
    t.mock.method(ocr, 'recognizeLocal', async () => ({ text: '123456', engine: 'local', model: 'tesseract.js' }));
    mockCaptcha();
    nock(MTC).get(/\/CITV\/JrCITVConsultarFiltro\?pArrParametros=/)
        .reply(429, 'error code: 1015');

    const res = await request(app).get('/v2/peru/mtc/citv/placa/BAN444');
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 19004);
    assert.equal(ocr.recognizeLocal.mock.calls.length, 1);
});
