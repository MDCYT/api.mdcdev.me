const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');
const ocr = require('../../src/utils/ocr');

process.env.CF_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
process.env.CF_AI_TOKEN = 'test-token';

const app = createApp();

const CF = 'https://api.cloudflare.com';
const RUN_RE = /\/client\/v4\/accounts\/0123456789abcdef0123456789abcdef\/ai\/run\//;

// PNG de 1x1 válido
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const cfReply = (body, status = 200) => nock(CF).post(RUN_RE).reply(status, body);

test('ocr: GET / devuelve el índice del módulo', async () => {
    const res = await request(app).get('/v2/ocr');
    assert.equal(res.status, 200);
    assert.equal(res.body.message, 'API de OCR');
});

test('ocr: engine por defecto es local', async (t) => {
    t.mock.method(ocr, 'recognizeLocal', async () => ({ text: '123456', engine: 'local', model: 'tesseract.js' }));
    const res = await request(app).post('/v2/ocr').send({ image: PNG, mode: 'digits' });
    assert.equal(res.status, 200);
    assert.equal(res.body.text, '123456');
    assert.equal(res.body.engine, 'local');
    assert.equal(res.body.model, 'tesseract.js');
});

test('ocr: engine local funciona sin configurar CF_*', async (t) => {
    const accountId = process.env.CF_ACCOUNT_ID;
    const token = process.env.CF_AI_TOKEN;
    delete process.env.CF_ACCOUNT_ID;
    delete process.env.CF_AI_TOKEN;
    t.mock.method(ocr, 'recognizeLocal', async () => ({ text: 'hola', engine: 'local', model: 'tesseract.js' }));
    try {
        const res = await request(app).post('/v2/ocr').send({ image: PNG, engine: 'local' });
        assert.equal(res.status, 200);
        assert.equal(res.body.engine, 'local');
    } finally {
        process.env.CF_ACCOUNT_ID = accountId;
        process.env.CF_AI_TOKEN = token;
    }
});

test('ocr: engine inválido -> 400', async () => {
    const res = await request(app).post('/v2/ocr').send({ image: PNG, engine: 'quantum' });
    assert.equal(res.status, 400);
});

// Tesseract real (sin mocks ni red) sobre un captcha MTC verificado contra el oráculo
test('ocr (local): resuelve el captcha MTC del fixture', async () => {
    const b64 = fs.readFileSync(path.join(__dirname, '../fixtures/peru/mtc-captcha.jpg')).toString('base64');
    const res = await request(app).post('/v2/ocr').send({ image: `data:image/jpeg;base64,${b64}`, mode: 'digits', engine: 'local' });
    assert.equal(res.status, 200);
    assert.equal(res.body.engine, 'local');
    assert.equal(res.body.model, 'tesseract.js');
    assert.equal(res.body.text, '001370');
});

test('ocr (ai): modo text devuelve la transcripción y envía la imagen como data URI', async () => {
    let seenAuth = null;
    let seenBody = null;
    nock(CF).post(RUN_RE).reply(function (uri, body) {
        seenAuth = this.req.headers.authorization;
        seenBody = body;
        return [200, { success: true, result: { response: 'Hola mundo' } }];
    });

    const res = await request(app).post('/v2/ocr').send({ image: `data:image/png;base64,${PNG}`, engine: 'ai' });
    assert.equal(res.status, 200);
    assert.equal(res.body.text, 'Hola mundo');
    assert.equal(res.body.mode, 'text');
    assert.equal(res.body.engine, 'ai');
    assert.equal(res.body.model, '@cf/meta/llama-4-scout-17b-16e-instruct');
    assert.equal(seenAuth, 'Bearer test-token');
    const imagePart = seenBody.messages[1].content.find((c) => c.type === 'image_url');
    assert.equal(imagePart.image_url.url, `data:image/png;base64,${PNG}`);
});

test('ocr (ai): modo digits conserva solo dígitos', async () => {
    cfReply({ success: true, result: { response: 'Code: 007050' } });
    const res = await request(app).post('/v2/ocr').send({ image: PNG, mode: 'digits', engine: 'ai' });
    assert.equal(res.status, 200);
    assert.equal(res.body.text, '007050');
});

test('ocr (ai): modo alphanumeric conserva letras y dígitos', async () => {
    cfReply({ success: true, result: { response: 'aB-12 cd!' } });
    const res = await request(app).post('/v2/ocr').send({ image: PNG, mode: 'alphanumeric', engine: 'ai' });
    assert.equal(res.status, 200);
    assert.equal(res.body.text, 'aB12cd');
});

test('ocr: modo inválido -> 400', async () => {
    const res = await request(app).post('/v2/ocr').send({ image: PNG, mode: 'emojis' });
    assert.equal(res.status, 400);
});

test('ocr: imagen ausente o inválida -> 400', async () => {
    let res = await request(app).post('/v2/ocr').send({});
    assert.equal(res.status, 400);

    res = await request(app).post('/v2/ocr').send({ image: '!!!not-base64!!!' });
    assert.equal(res.status, 400);

    // base64 válido pero no es una imagen soportada
    res = await request(app).post('/v2/ocr').send({ image: Buffer.from('hello world, not an image').toString('base64') });
    assert.equal(res.status, 400);
});

test('ocr: imagen mayor a 1 MB -> 400', async () => {
    const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(1024 * 1024)]);
    const res = await request(app).post('/v2/ocr').send({ image: big.toString('base64') });
    assert.equal(res.status, 400);
});

// PNG pequeño que decodifica a 5 MP: se rechaza antes de reservar memoria / llamar a tesseract
test('ocr (local): imagen gigante decodificada -> 400', async () => {
    const canvas = createCanvas(5000, 1000);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 5000, 1000);
    const b64 = canvas.toBuffer('image/png').toString('base64');
    const t0 = Date.now();
    const res = await request(app).post('/v2/ocr').send({ image: `data:image/png;base64,${b64}`, mode: 'digits', engine: 'local' });
    assert.equal(res.status, 400);
    assert.ok(Date.now() - t0 < 5000);
});

test('ocr (ai): sin configurar -> 503', async () => {
    const accountId = process.env.CF_ACCOUNT_ID;
    delete process.env.CF_ACCOUNT_ID;
    try {
        const res = await request(app).post('/v2/ocr').send({ image: PNG, engine: 'ai' });
        assert.equal(res.status, 503);
    } finally {
        process.env.CF_ACCOUNT_ID = accountId;
    }
});

test('ocr (ai): error upstream -> 502', async () => {
    cfReply({ success: false, errors: [{ message: 'boom' }] }, 500);
    const res = await request(app).post('/v2/ocr').send({ image: PNG, engine: 'ai' });
    assert.equal(res.status, 502);
});

test('ocr (ai): respuesta vacía -> 502', async () => {
    cfReply({ success: true, result: { response: '   ' } });
    let res = await request(app).post('/v2/ocr').send({ image: PNG, engine: 'ai' });
    assert.equal(res.status, 502);

    cfReply({ success: true, result: {} });
    res = await request(app).post('/v2/ocr').send({ image: PNG, engine: 'ai' });
    assert.equal(res.status, 502);
});
