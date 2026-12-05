/// <reference types="node" />
// Vercel Function: every /api/* request is routed here (see vercel.json).
import { neonDb, type Db } from '../server/db';
import { handle } from '../server/routes';

let db: Promise<Db> | null = null;

async function run(request: Request): Promise<Response> {
  const url = process.env.DATABASE_URL;
  const jwtSecret = process.env.JWT_SECRET;
  if (!url || !jwtSecret) {
    return Response.json({ error: 'Server is not configured: set DATABASE_URL and JWT_SECRET' }, { status: 500 });
  }
  db ??= neonDb(url);
  const res = await handle(request, { db: await db, jwtSecret });
  res.headers.set('cache-control', 'no-store');
  return res;
}

export const GET = run;
export const POST = run;
export const PUT = run;
export const PATCH = run;
export const DELETE = run;
export function OPTIONS() {
  return new Response(null, { status: 204 });
}
