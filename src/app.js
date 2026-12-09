const express = require('express');
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const swaggerUi = require('swagger-ui-express');
const { HttpError, errorHandler } = require('./http');
const routes = require('./routes');

function createApp({ photoDir }) {
    const app = express();
    app.locals.photoDir = photoDir;

    app.use(express.json({ limit: '10kb' }));

    const spec = YAML.parse(fs.readFileSync(path.join(__dirname, '..', 'openapi.yaml'), 'utf8'));
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(spec));

    app.use(routes);

    app.use((req, res, next) => next(new HttpError(404, 'route_not_found', 'Маршрут не знайдено')));
    app.use(errorHandler);
    return app;
}

module.exports = createApp;