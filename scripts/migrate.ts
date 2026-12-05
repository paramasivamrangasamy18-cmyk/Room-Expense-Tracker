/// <reference types="node" />
// Creates the tables in Neon. Run once: DATABASE_URL=... npm run db:migrate
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL to your Neon connection string first.');
  process.exit(1);
}
async function main(url: string) {
  const sql = neon(url);
  const schema = readFileSync(join(__dirname, '../server/schema.sql'), 'utf8');
  const statements = schema
  .split(/;\s*$/m)
  .map((s: string) => s.replace(/^\s*--.*$/gm, '').trim())
  .filter(Boolean);
  for (const stmt of statements) await sql.query(stmt);
  console.log(`Schema applied (${statements.length} statements).`);
}

main(url).catch((e) => {
  console.error(e);
  process.exit(1);
});
