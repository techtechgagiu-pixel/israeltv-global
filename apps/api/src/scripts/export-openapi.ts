/** Writes the OpenAPI document generated from the route schemas to docs/openapi.json. */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../app';

const app = await buildApp();
await app.ready();
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../docs/openapi.json');
writeFileSync(out, JSON.stringify(app.swagger(), null, 2) + '\n');
console.log(`wrote ${out}`);
await app.close();
process.exit(0);
