const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const portArg = process.argv.find(arg => arg.startsWith('--port='));
const port = Number(portArg ? portArg.slice(7) : process.env.PORT || 5173);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Choose a port between 1 and 65535.');
  process.exit(1);
}
const url = `http://localhost:${port}/`;
const shouldOpen = process.argv.includes('--open');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

function openBrowser() {
  if (!shouldOpen) return;
  const command = process.platform === 'win32' ? 'rundll32.exe'
    : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => console.log(`Open ${url} in your browser.`));
  child.unref();
}

const server = http.createServer(async (req, res) => {
  const reply = (status, body, type = 'text/plain; charset=utf-8') => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return reply(405, 'Method not allowed');
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url, url).pathname);
    if (pathname === '/__kalima/status') {
      return reply(200, JSON.stringify({ app: 'kalima' }), 'application/json; charset=utf-8');
    }
    const segments = pathname.split(/[\\/]/).filter(Boolean);
    if (segments.some(segment => segment.startsWith('.') || segment.includes(':'))) {
      return reply(403, 'Forbidden');
    }
    const relativeFile = segments.length ? segments.join(path.sep) : 'index.html';
    if (!['index.html', 'README.md', 'buddy-sheet.html'].includes(relativeFile)
      && !['css', 'js', 'docs'].includes(segments[0])) {
      return reply(404, 'Not found');
    }
    const filename = await fs.realpath(path.resolve(root, relativeFile));
    const relative = path.relative(root, filename);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return reply(403, 'Forbidden');
    const contents = await fs.readFile(filename);
    reply(200, contents, types[path.extname(filename).toLowerCase()] || 'application/octet-stream');
  } catch (error) {
    reply(error instanceof URIError || error.code === 'ERR_INVALID_URL' ? 400 : 404, 'Not found');
  }
});

server.on('error', error => {
  if (error.code !== 'EADDRINUSE') {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  const request = http.get(`${url}__kalima/status`, response => {
    let body = '';
    response.on('data', chunk => { body += chunk; });
    response.on('end', () => {
      if (response.statusCode === 200 && body === JSON.stringify({ app: 'kalima' })) {
        console.log(`Kalima is already running: ${url}`);
        openBrowser();
      } else {
        console.error(`Port ${port} is in use. Close the other server or pass --port=5174.`);
        process.exitCode = 1;
      }
    });
  });
  request.setTimeout(3000, () => request.destroy(new Error('Server did not respond.')));
  request.on('error', error => {
    console.error(error.message);
    process.exitCode = 1;
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Kalima: ${url}\nKeep this window open while using the app. Press Ctrl+C to stop.`);
  openBrowser();
});
