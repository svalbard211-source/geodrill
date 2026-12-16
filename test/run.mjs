// `npm test`: unit tests (logic + generated data), then the end-to-end test in headless Chrome.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome } from './cdp.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const units = fs.readdirSync(path.join(dir, 'unit')).filter((f) => f.endsWith('.test.mjs')).map((f) => path.join(dir, 'unit', f));
const step = (args) => spawnSync(process.execPath, args, { stdio: 'inherit' }).status;
let code = step(['--test', ...units]);
if (findChrome() && !process.env.SKIP_E2E) code = step([path.join(dir, 'e2e.mjs'), ...process.argv.slice(2)]) || code;
else console.log('Chrome not found: end-to-end test skipped (set CHROME=/path/to/chrome).');
process.exit(code);
