// Try the whole app on your computer with a throwaway in-memory database:
//   npm run build:web && npm run local
// Then open http://localhost:8787. Data is lost when you stop it.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { handle } from '../server/routes.ts';

const root = join(import.meta.dirname, '..');
const pg = new PGlite();
await pg.exec(readFileSync(join(root, 'server/schema.sql'), 'utf8'));
const db = { query: async (t: string, p?: unknown[]) => (await pg.query(t, p as any[])).rows as any };
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.ttf': 'font/ttf' };

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://localhost:8787');
  if (url.pathname.startsWith('/api')) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const r = await handle(new Request(url, { method: req.method, headers: req.headers as any, body: ['GET', 'DELETE'].includes(req.method!) ? undefined : Buffer.concat(chunks) }), { db, jwtSecret: 'dev' });
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(await r.text());
    return;
  }
  let f = join(root, 'dist', url.pathname);
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(root, 'dist/index.html');
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' });
  res.end(readFileSync(f));
}).listen(8787, () => console.log('ready'));
