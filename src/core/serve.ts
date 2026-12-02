import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { AGENTPROOF_DIR } from './init.js';
import { writeReport, REPORT_HTML, REPORT_MD, REPORT_JSON } from './report.js';

export const DEFAULT_PORT = 4173;
export const HOST = '127.0.0.1';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

export interface ServeOptions {
  cwd?: string;
  port?: number;
  host?: string;
}

export interface ServeHandle {
  server: Server;
  url: string;
  port: number;
  close: () => Promise<void>;
}

export async function startServer(opts: ServeOptions = {}): Promise<ServeHandle> {
  const cwd = opts.cwd ?? process.cwd();
  const host = opts.host ?? HOST;
  const port = opts.port ?? DEFAULT_PORT;
  // Ensure the report exists so the viewer always has something to show.
  await writeReport(cwd);
  const dir = path.join(cwd, AGENTPROOF_DIR);

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${host}`);
      let file = REPORT_HTML;
      if (url.pathname === '/' || url.pathname === '/index.html') file = REPORT_HTML;
      else if (url.pathname === '/report.html') file = REPORT_HTML;
      else if (url.pathname === '/report.md') file = REPORT_MD;
      else if (url.pathname === '/report.json') file = REPORT_JSON;
      else {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const body = await readFile(path.join(dir, file));
      res.writeHead(200, {
        'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:",
      });
      res.end(body);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}/`;
  return {
    server,
    url,
    port: actualPort,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}
