const config = require('./config');
const { runShutdownHooks } = require('./utils/lifecycle');
const { stopAllJobs } = require('./utils/scheduler');

let shuttingDown = false;

function start(app) {
    const server = app.listen(config.port, () => {
        console.log(`API listening on port ${config.port}!`);
    });

    server.on('error', (error) => {
        console.error('Error al iniciar el servidor:', error);
        process.exit(1);
    });

    const shutdown = (signal) => {
        if (shuttingDown) {
            process.exit(1);
        }
        shuttingDown = true;
        console.log(`Recibida señal ${signal}, apagando...`);

        const forceExit = setTimeout(() => {
            console.error('Apagado forzado tras 10s');
            process.exit(1);
        }, 10000);
        if (typeof forceExit.unref === 'function') forceExit.unref();

        stopAllJobs();
        server.close(() => {
            runShutdownHooks()
                .catch((error) => console.error('Error en hooks de apagado:', error))
                .finally(() => process.exit(0));
        });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    return server;
}

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// Se mantiene el comportamiento actual de producción: loguear la excepción y
// seguir corriendo en lugar de tumbar el proceso completo.
process.on('uncaughtException', (err, origin) => {
    console.error(`Caught exception: ${err}\nException origin: ${origin}`);
});

if (require.main === module) {
    start(require('./app').createApp());
}

module.exports = {
    start,
};
