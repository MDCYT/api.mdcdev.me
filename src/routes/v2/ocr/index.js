const { Router } = require('express');
const router = Router();

const RateLimit = require('../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../utils/status-code-handler');
const { responseHandler } = require('../../../utils/utils');
const ocr = require('../../../utils/ocr');

const ocrLimit = RateLimit(15, 20, 'v2-ocr');

router.get('/', (req, res) => {
  res.json({
    message: 'API de OCR',
    description: 'Reconocimiento de texto en imágenes (PNG, JPEG, GIF, WebP; máx. 1 MB).',
    endpoints: {
      'POST /': 'Transcribe el texto de una imagen. Body JSON: { image: "data:image/png;base64,…" o base64 crudo, mode?: "text" | "digits" | "alphanumeric", engine?: "local" (gratis, por defecto) | "ai" }',
    },
  });
});

/**
 * POST /v2/ocr
 * Transcribe texto de una imagen enviada en base64 (data URI o crudo).
 * engine "local" (por defecto, gratuito) o "ai" (requiere configuración del servidor).
 */
router.post('/', ocrLimit, async (req, res) => {
  const { image, mode = 'text', engine = 'local' } = req.body || {};
  if (!ocr.ENGINES.includes(engine)) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  if (!ocr.MODES.includes(mode)) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  if (typeof image !== 'string' || !ocr.parseImage(image)) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  if (engine === 'ai' && !ocr.isOcrConfigured()) {
    return statusCodeHandler({ statusCode: 503 }, res);
  }
  try {
    const { text, model } = await ocr.recognizeImage(image, { mode, engine });
    return responseHandler(req.headers.accept, res, { text, mode, engine, model }, 'ocr');
  } catch (error) {
    const statusCode = [400, 502, 503].includes(error.statusCode) ? error.statusCode : 502;
    return statusCodeHandler({ statusCode }, res);
  }
});

module.exports = router;
