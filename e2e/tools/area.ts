import { spawnSync } from 'node:child_process';

import { specsOf, type Area } from './areas.ts';

// `pnpm e2e:area <@area> [<@area> …] [playwright options]`: runs the specs of these areas, e.g. the
// date specs in UTC: `TZ=UTC pnpm e2e:area @date --project='*-chromium'`.
const given = process.argv.slice(2);
const firstOption = given.findIndex((argument) => !argument.startsWith('@'));
const areas = firstOption < 0 ? given : given.slice(0, firstOption);
const options = given.slice(areas.length);
const unknown = areas.filter((area) => specsOf(area as Area).length === 0);
if (areas.length === 0 || unknown.length > 0) {
  console.error(
    `No spec has the area "${unknown.join(' ')}" (e2e/tools/areas.ts).`,
  );
  process.exit(1);
}
const specs = new Set(areas.flatMap((area) => specsOf(area as Area)));
const run = spawnSync(
  'pnpm',
  ['exec', 'playwright', 'test', ...specs, ...options],
  { stdio: 'inherit' },
);
process.exit(run.status ?? 1);
