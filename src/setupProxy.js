const { createProxyMiddleware } = require('http-proxy-middleware');

/**
 * Custom Create React App proxy configuration.
 * Replaces package.json "proxy" so static files in public/ with spaces
 * (e.g. "/god img/..." and "/varansi/Assi Ghat Varanasi/...") are served cleanly
 * by Webpack without being misrouted to Express on %20 mismatch.
 */
module.exports = function (app) {
    app.use(
        createProxyMiddleware('/api', {
            target: 'http://localhost:5000',
            changeOrigin: true
        })
    );
};
