require('./load-env');
require('./utils/instrument');

const express = require('express');
const fs = require('node:fs');
const { join } = require('node:path');
const morgan = require('morgan');
const helmet = require('helmet');
const cors = require('cors');
const axios = require('axios');

const config = require('./config');
const pkg = require('../package.json');
const { Sentry, sentryEnabled } = require('./utils/instrument');
const { statusCodeHandler } = require('./utils/status-code-handler');
const errorHandler = require('./middleware/error-handler');
const { buildSpec } = require('./openapi');

axios.defaults.timeout = config.httpTimeoutMs;

// Registry of every router mounted via app.use(prefix, router) — used by test/openapi.test.js
const routeRegistry = [];
function getRouteRegistry() {
    return routeRegistry;
}

//We have a folder called "routes", and inside that folder we have a folders called "v1", "v2", "v3" and more, inside those folders we have a folder called "users", "guilds" and more, inside those folders we have a file called "@me.js", "index.js" and more
//This is how we require all the files in the "routes" folder
//The route is the path to the file, and the file is the file that we require
function requireRoutes(app, path, fullpath = '') {
    fs.readdirSync(join(__dirname, path)).forEach(file => {
        if (file.endsWith('.js')) {
            let routePath = '';
            if (file === 'index.js') {
                routePath = `${fullpath.replace('~', ':')}`;
            } else {
                routePath = `${fullpath.replace('.js', '').replace('~', ':')}/${file.replace('.js', '')}`;
            }

            // Verificar si la ruta esta deshabilitada
            const isDisabled = config.disabledRoutes.some(disabled => routePath.includes(disabled));

            if (isDisabled) {
                console.log(`Ruta deshabilitada (saltada): ${routePath}`);
            } else {
                if (file === 'index.js') {
                    const router = require(join(__dirname, path, file));
                    const prefix = `${fullpath.replace('~', ':')}`;
                    app.use(prefix, router);
                    routeRegistry.push({ prefix, router });
                    console.log(`Ruta cargada: ${prefix}`);
                } else {
                    const router = require(join(__dirname, path, file));
                    const prefix = `${fullpath.replace('.js', '').replace('~', ':')}/${file.replace('.js', '')}`;
                    app.use(prefix, router);
                    routeRegistry.push({ prefix, router });
                    console.log(`Ruta cargada: ${prefix}`);
                }
            }
        } else {
            requireRoutes(app, join(path, file), `${fullpath}/${file}`);
        }
    });
}

function createApp() {
    const app = express();

    app.disable('x-powered-by');
    app.set('trust proxy', config.trustProxy);
    app.set('query parser', 'extended');

    if (!config.isTest) {
        app.use(morgan('dev', {
            skip: (req, res) => res.statusCode < 400,
        }));
    }

    app.use(helmet({
        crossOriginResourcePolicy: { policy: 'cross-origin' },
    }));

    // Replace the X-Powered-By header with our own
    app.use((req, res, next) => {
        res.setHeader('X-Powered-By', 'Any Dev Code');
        res.setHeader('X-Developer', 'MDCDEV');
        res.setHeader('X-Developer-Website', 'https://mdcdev.me');
        res.setHeader('X-Developer-Github', 'https://github.com/MDCYT');
        res.setHeader('X-Developer-Twitter', 'https://twitter.com/MDC_DEV');
        res.setHeader('X-Developer-Discord', 'https://discord.gg/dae');
        next();
    });

    // Allow CORS
    app.use(cors({
        origin: '*',
        methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        exposedHeaders: ['RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After'],
        maxAge: 86400,
        optionsSuccessStatus: 204,
    }));

    app.use(express.json({ limit: config.jsonBodyLimit }));

    app.get('/health', (req, res) => {
        res.status(200).json({
            status: 'ok',
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
            version: pkg.version,
        });
    });

    requireRoutes(app, 'routes');

    const specCache = {};
    app.get('/openapi.json', (req, res) => {
        const lang = req.query.lang || 'en';
        if (lang !== 'en' && lang !== 'es') {
            return statusCodeHandler({ statusCode: 400 }, res);
        }
        if (!specCache[lang]) specCache[lang] = buildSpec(lang);
        res.setHeader('Cache-Control', 'public, max-age=300');
        return res.json(specCache[lang]);
    });

    app.get('/', (req, res) => res.json({ message: 'Welcome to the MDCDEV API', documentation: 'https://docs.api.mdcdev.me', openapi: 'https://api.mdcdev.me/openapi.json' }));

    app.use((req, res) => {
        statusCodeHandler({ statusCode: 10005 }, res);
    });

    if (sentryEnabled) {
        Sentry.setupExpressErrorHandler(app);
    }

    app.use(errorHandler);

    return app;
}

// No se usa require.main: bajo ts-node --esm (Pterodactyl) apunta al entrypoint
// de ts-node. Los tests cargan la app con NODE_ENV=test y no deben levantarla.
if (!config.isTest) {
    require('./server').start(createApp());
}

module.exports = {
    createApp,
    getRouteRegistry,
};
