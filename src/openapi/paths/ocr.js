const { L, errors, ok } = require('../helpers');

const TAG = 'OCR';

module.exports = {
  '/v2/ocr': {
    get: {
      operationId: 'getOcrIndex', tags: [TAG],
      summary: L('OCR module index', 'Índice del módulo OCR'),
      description: L('Lists the OCR endpoint and its parameters.', 'Lista el endpoint de OCR y sus parámetros.'),
      responses: { 200: ok('Module listing.', 'Listado del módulo.') },
      'x-sample': { path: '/v2/ocr' },
    },
    post: {
      operationId: 'postOcrRecognize', tags: [TAG],
      summary: L('Recognize text in an image', 'Reconocer texto en una imagen'),
      description: L(
        'Transcribes the text of an image. Send the image in the JSON body as a base64 data URI (`data:image/png;base64,…`) or raw base64 (PNG, JPEG, GIF or WebP, max 1 MB decoded). `mode` selects the post-processing: `text` returns the transcription verbatim, `digits` keeps only digits and `alphanumeric` keeps only letters and digits — the last two are meant for captchas. `engine` picks the recognizer: `local` (free, always available, default) or `ai` (requires the server to have the AI engine configured).',
        'Transcribe el texto de una imagen. Envía la imagen en el body JSON como data URI base64 (`data:image/png;base64,…`) o base64 crudo (PNG, JPEG, GIF o WebP, máx. 1 MB decodificado). `mode` elige el post-procesado: `text` devuelve la transcripción literal, `digits` conserva solo dígitos y `alphanumeric` conserva solo letras y dígitos — los dos últimos pensados para captchas. `engine` elige el reconocedor: `local` (gratuito, siempre disponible, por defecto) o `ai` (requiere que el servidor tenga el motor de IA configurado).',
      ),
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['image'],
              properties: {
                image: {
                  type: 'string',
                  description: L('Image as a base64 data URI or raw base64.', 'Imagen como data URI base64 o base64 crudo.'),
                },
                mode: {
                  type: 'string',
                  enum: ['text', 'digits', 'alphanumeric'],
                  default: 'text',
                  description: L('Recognition mode.', 'Modo de reconocimiento.'),
                },
                engine: {
                  type: 'string',
                  enum: ['local', 'ai'],
                  default: 'local',
                  description: L('OCR engine: free local recognizer or the AI engine.', 'Motor OCR: reconocedor local gratuito o el motor de IA.'),
                },
              },
            },
          },
        },
      },
      responses: {
        200: ok('`{ text, mode, engine, model }` — the transcribed text.', '`{ text, mode, engine, model }` — el texto transcrito.'),
        ...errors([
          [400, 'Invalid mode, engine or image (bad base64, unsupported format, over 1 MB).', 'Modo, motor o imagen inválidos (base64 incorrecto, formato no soportado, más de 1 MB).'],
          [502, 'OCR service error or empty result.', 'Error del servicio OCR o resultado vacío.'],
          [503, 'The AI engine is not configured on this server (only for `engine: "ai"`).', 'El motor de IA no está configurado en este servidor (solo para `engine: "ai"`).'],
        ]),
      },
      'x-example-source': 'fixture',
    },
  },
};
