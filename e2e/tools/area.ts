import { spawnSync } from 'node:child_process';

import { specsOf, type Area } from './areas.ts';

// `pnpm e2e:area <@area> [playwright options]`: runs the specs of one area, e.g. the date specs
// in UTC: `TZ=UTC pnpm e2e:area @date --project='*-chromium'`.
const [area, ...options] = process.argv.slice(2);
const specs = specsOf(area as Area);
if (specs.length === 0) {
  console.error(`No spec has the area "${area}" (e2e/tools/areas.ts).`);
  process.exit(1);
}
const run = spawnSync(
  'pnpm',
  ['exec', 'playwright', 'test', ...specs, ...options],
  { stdio: 'inherit' },
);
process.exit(run.status ?? 1);
