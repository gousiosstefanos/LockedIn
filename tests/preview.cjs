'use strict';
// Run with node tests/preview.cjs <LAN IPv4 address> on a trusted network.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const host = process.argv[2];
if (!require('node:net').isIPv4(host) || host === '0.0.0.0') throw Error('Specify a local IPv4 address');
const files = new Set([
  'index.html',
  'style.css',
  'dashboard.css',
  'validation.js',
  'storage.js',
  'archive-store.js',
  'backups.js',
  'history.js',
  'plans.js',
  'session.js',
  'timer.js',
  'insights.js',
  'reports.js',
  'charts.js',
  'home.js',
  'picker.js',
  'app.js',
  'workout.js',
  'training.js',
  'rest-push.js',
  'stats.js',
  'settings.js',
  'icon.png',
  'icon-512.png',
  'lock.wav',
]);
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.wav': 'audio/wav',
};

http
  .createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; worker-src 'none'; frame-ancestors 'none'"
    );
    const file = req.url.split('?')[0].slice(1) || 'index.html';
    if (
      req.headers.host !== host + ':8000' ||
      !files.has(file) ||
      !['GET', 'HEAD'].includes(req.method)
    ) {
      return res.writeHead(404).end();
    }
    try {
      let data = await fs.readFile(path.join(__dirname, '..', file));
      if (file === 'index.html') {
        data = data
          .toString()
          .replace(/<script src="cloud(?:-config)?\.js"><\/script>/g, '')
          .replace('<link rel="manifest" href="manifest.json">', '')
          .replace('<body class="cloud-locked">', '<body>')
          .replace('<header>', '<header><small>Local preview</small>');
      } else if (file === 'storage.js') {
        data = data.toString().replace('lockedin-v1', 'lockedin-preview-v1');
      } else if (file === 'settings.js') {
        data = data
          .toString()
          .replace(
            'Data is stored on this device and synchronised when signed in and online. Export backups regularly.',
            'Preview data stays in this browser. Cloud sync is off.'
          );
      }
      res.setHeader('Content-Type', types[path.extname(file)]);
      res.end(data);
    } catch {
      res.writeHead(500).end();
    }
  })
  .listen(8000, host, () => console.log('Preview running at http://' + host + ':8000'));
