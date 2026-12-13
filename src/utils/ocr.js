const path = require('path');
const axios = require('axios');
const { createCanvas, Image } = require('@napi-rs/canvas');
const { createWorker } = require('tesseract.js');
const config = require('../config');
const { onShutdown } = require('./lifecycle');

const MAX_IMAGE_BYTES = 1024 * 1024;
const DEFAULT_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
const LOCAL_MODEL = 'tesseract.js';
const LOCAL_LANG_PATH = path.join(path.dirname(require.resolve('@tesseract.js-data/eng')), '4.0.0_best_int');

const MODES = ['text', 'digits', 'alphanumeric'];
const ENGINES = ['local', 'ai'];

const SYSTEM = 'You are an OCR engine. Output only the transcribed characters found in the image. No explanations, no quotes, no markdown.';

const INSTRUCTIONS = {
    text: 'Transcribe all the text in the image exactly, preserving line breaks.',
    digits: 'This is a captcha containing only digits on a dotted/noisy background. Ignore the dots and noise. Reply with only the digits.',
    alphanumeric: 'This is a captcha containing only letters and digits on a dotted/noisy background. Ignore the dots and noise. Reply with only the letters and digits, case-sensitive.',
};

const WHITELIST = {
    digits: '0123456789',
    alphanumeric: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
};

const POSTPROCESS = {
    digits: (s) => s.replace(/[^0-9]/g, ''),
    alphanumeric: (s) => s.replace(/[^A-Za-z0-9]/g, ''),
    text: (s) => s.trim(),
};

// Los captchas del MTC usan dígitos itálicos: se prueban varias inclinaciones
const SHEARS = [0.35, 0, -0.35, 0.55, -0.55];
const SCALE = 3;
const PAD = 14;
const MIN_COMPONENT = 15;
const MAX_PIXELS = 4_000_000;
const MAX_DIMENSION = 4096;

const DATA_URI_RE = /^data:image\/(?:png|jpe?g|gif|webp);base64,(.+)$/is;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function ocrError(statusCode, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function isOcrConfigured() {
    const accountId = process.env.CF_ACCOUNT_ID || '';
    const token = process.env.CF_AI_TOKEN || '';
    return /^[0-9a-f]{32}$/i.test(accountId) && token.length > 0;
}

// Detecta el mime real a partir de los magic bytes; no confiar en el data URI
function detectMime(buffer) {
    if (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
        return 'image/png';
    }
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return 'image/jpeg';
    }
    if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'GIF8') {
        return 'image/gif';
    }
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
        return 'image/webp';
    }
    return null;
}

// Acepta "data:image/...;base64,..." o base64 crudo -> { mime, base64 } | null
function parseImage(input) {
    if (typeof input !== 'string') return null;
    const match = input.trim().match(DATA_URI_RE);
    const base64 = (match ? match[1] : input.trim()).replace(/\s/g, '');
    if (!base64 || base64.length % 4 !== 0 || !BASE64_RE.test(base64)) return null;
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null;
    const mime = detectMime(buffer);
    if (!mime) return null;
    return { mime, base64 };
}

// --- Motor local: tesseract.js (sin red: traineddata vendored en node_modules) ---

function otsu(gray) {
    const hist = new Array(256).fill(0);
    for (const g of gray) hist[g]++;
    const total = gray.length;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0;
    let wB = 0;
    let best = 0;
    let threshold = 128;
    for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        const wF = total - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sum - sumB) / wF;
        const between = wB * wF * (mB - mF) ** 2;
        if (between > best) {
            best = between;
            threshold = t;
        }
    }
    return threshold;
}

// Elimina componentes conexas (8-vecindad) con menos de minSize píxeles (el grid de puntos)
function removeSmallComponents(dark, w, h, minSize) {
    const label = new Int32Array(w * h).fill(-1);
    const sizes = [];
    const stack = [];
    for (let i = 0; i < w * h; i++) {
        if (!dark[i] || label[i] !== -1) continue;
        const id = sizes.length;
        let size = 0;
        stack.push(i);
        label[i] = id;
        while (stack.length) {
            const p = stack.pop();
            size++;
            const x = p % w;
            const y = (p / w) | 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (!dx && !dy) continue;
                    const nx = x + dx;
                    const ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                    const ni = ny * w + nx;
                    if (dark[ni] && label[ni] === -1) {
                        label[ni] = id;
                        stack.push(ni);
                    }
                }
            }
        }
        sizes.push(size);
    }
    const keep = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
        if (dark[i] && sizes[label[i]] >= minSize) keep[i] = 1;
    }
    return keep;
}

// Shear horizontal x' = x + k*(h-y): corrige la inclinación itálica de los dígitos
function shearImage(keep, w, h, k) {
    const off = Math.ceil(Math.abs(k) * h);
    const w2 = w + off;
    const out = new Uint8Array(w2 * h);
    for (let y = 0; y < h; y++) {
        const nx0 = Math.round(k * (h - y)) + (k < 0 ? off : 0);
        for (let x = 0; x < w; x++) {
            if (keep[y * w + x]) {
                const nx = x + nx0;
                if (nx >= 0 && nx < w2) out[y * w2 + nx] = 1;
            }
        }
    }
    return { keep: out, w: w2, h };
}

function renderPng(keep, w, h, scale = SCALE, pad = PAD) {
    const bin = createCanvas(w, h);
    const bctx = bin.getContext('2d');
    const out = bctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
        const v = keep[i] ? 0 : 255;
        out.data[i * 4] = v;
        out.data[i * 4 + 1] = v;
        out.data[i * 4 + 2] = v;
        out.data[i * 4 + 3] = 255;
    }
    bctx.putImageData(out, 0, 0);
    const big = createCanvas(w * scale + pad * 2, h * scale + pad * 2);
    const bigCtx = big.getContext('2d');
    bigCtx.fillStyle = '#ffffff';
    bigCtx.fillRect(0, 0, big.width, big.height);
    bigCtx.imageSmoothingEnabled = true;
    bigCtx.imageSmoothingQuality = 'high';
    bigCtx.drawImage(bin, pad, pad, w * scale, h * scale);
    return big.toBuffer('image/png');
}

// imagen -> bitmap binario limpio (grises -> Otsu -> quita componentes pequeños)
// dropSmall=false para 'text': el filtro se llevaría puntuación y texto pequeño
function binarize(buffer, { dropSmall = true } = {}) {
    const img = new Image();
    img.src = buffer;
    const w = img.width;
    const h = img.height;
    // Un PNG de <=1 MB puede decodificar a gigabytes de píxeles: cortar antes de reservar
    if (!w || !h || w > MAX_DIMENSION || h > MAX_DIMENSION || w * h > MAX_PIXELS) {
        throw ocrError(400, 'invalid image');
    }
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, w, h);
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
        gray[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
    }
    const t = otsu(gray);
    const dark = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) dark[i] = gray[i] < t ? 1 : 0;
    const keep = dropSmall ? removeSmallComponents(dark, w, h, MIN_COMPONENT) : dark;
    return { keep, w, h };
}

let workerPromise = null;
let queue = Promise.resolve();

function getWorker() {
    if (!workerPromise) {
        workerPromise = createWorker('eng', 1, {
            langPath: LOCAL_LANG_PATH,
            gzip: true,
            cacheMethod: 'none',
        }).then((w) => {
            // Permite que el proceso termine aunque el worker siga vivo (tests)
            if (w.worker && typeof w.worker.unref === 'function') w.worker.unref();
            return w;
        });
    }
    return workerPromise;
}

onShutdown('ocr-tesseract-worker', async () => {
    if (!workerPromise) return;
    const worker = await workerPromise.catch(() => null);
    workerPromise = null;
    if (worker) await worker.terminate();
});

// Trabajos serializados: setParameters por job para no cruzar whitelists
async function runLocal(bin, variants, mode, validate, scale) {
    const job = queue.then(async () => {
        const worker = await getWorker();
        const params = {};
        if (WHITELIST[mode]) params.tessedit_char_whitelist = WHITELIST[mode];
        if (mode !== 'text') params.tessedit_pageseg_mode = '7';
        await worker.setParameters(params);
        let best = '';
        for (const k of variants) {
            const s = k ? shearImage(bin.keep, bin.w, bin.h, k) : bin;
            const png = renderPng(s.keep, s.w, s.h, scale);
            const { data } = await worker.recognize(png);
            const text = POSTPROCESS[mode](data.text);
            if (validate && text && validate.test(text)) return text;
            if (text.length > best.length) best = text;
        }
        return best;
    });
    queue = job.catch(() => {});
    return job;
}

async function recognizeLocal(input, { mode = 'text', validate } = {}) {
    if (!MODES.includes(mode)) {
        throw ocrError(400, 'invalid mode');
    }
    const image = parseImage(input);
    if (!image) {
        throw ocrError(400, 'invalid image');
    }
    const variants = mode === 'text' ? [0] : SHEARS;
    const bin = binarize(Buffer.from(image.base64, 'base64'), { dropSmall: mode !== 'text' });
    // 'text' escala solo lo necesario: a lo sumo MAX_PIXELS píxeles de salida
    const scale = mode === 'text'
        ? Math.min(SCALE, Math.max(1, Math.floor(Math.sqrt(MAX_PIXELS / (bin.w * bin.h)))))
        : SCALE;
    const text = await runLocal(bin, variants, mode, validate, scale);
    if (!text) {
        throw ocrError(502, 'ocr empty result');
    }
    return { text, engine: 'local', model: LOCAL_MODEL };
}

// --- Motor remoto: Workers AI (fallback cuando el local no basta) ---

async function recognizeAi(input, { mode = 'text' } = {}) {
    if (!MODES.includes(mode)) {
        throw ocrError(400, 'invalid mode');
    }
    const image = parseImage(input);
    if (!image) {
        throw ocrError(400, 'invalid image');
    }
    if (!isOcrConfigured()) {
        throw ocrError(503, 'ocr not configured');
    }

    const accountId = process.env.CF_ACCOUNT_ID;
    const token = process.env.CF_AI_TOKEN;
    const model = process.env.CF_AI_OCR_MODEL || DEFAULT_MODEL;

    let data;
    try {
        const response = await axios.post(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
            {
                messages: [
                    { role: 'system', content: SYSTEM },
                    {
                        role: 'user',
                        content: [
                            { type: 'text', text: INSTRUCTIONS[mode] },
                            { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } },
                        ],
                    },
                ],
                max_tokens: mode === 'text' ? 1024 : 32,
                temperature: 0,
            },
            {
                timeout: config.httpTimeoutMs,
                headers: { Authorization: `Bearer ${token}` },
            },
        );
        data = response.data;
    } catch {
        throw ocrError(502, 'ocr upstream error');
    }

    const raw = data && data.result && data.result.response;
    if (typeof raw !== 'string') {
        throw ocrError(502, 'ocr empty result');
    }

    const text = POSTPROCESS[mode](raw);
    if (!text) {
        throw ocrError(502, 'ocr empty result');
    }
    return { text, engine: 'ai', model };
}

async function recognizeImage(input, { mode = 'text', engine = 'local', validate } = {}) {
    if (!ENGINES.includes(engine)) {
        throw ocrError(400, 'invalid engine');
    }
    // Se despacha via module.exports para que los tests puedan mockear los motores
    if (engine === 'ai') return module.exports.recognizeAi(input, { mode });
    return module.exports.recognizeLocal(input, { mode, validate });
}

module.exports = {
    MODES,
    ENGINES,
    isOcrConfigured,
    parseImage,
    recognizeImage,
    recognizeLocal,
    recognizeAi,
};
