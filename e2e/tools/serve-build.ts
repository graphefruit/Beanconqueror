import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { buildProblem, createBuildServer } from './build-server.ts';
import { formProblem, TESTED_BUILD } from './new-brew.ts';

// The web server of `pnpm e2e`: serves the build of `pnpm run build` instead of compiling the app
// again for every run.
const repo = fileURLToPath(new URL('../..', import.meta.url));
const { folder, command } = TESTED_BUILD;
const root = `${repo}${folder}/browser`;
const port = Number(process.env['E2E_PORT'] ?? 4300);

/** The files that went into the build. */
function inputs(): string[] {
  const report = readFileSync(`${root}-stats.json`, 'utf8');
  return Object.keys((JSON.parse(report) as { inputs: object }).inputs);
}

const problem =
  buildProblem(
    root,
    [`${repo}src`, `${repo}angular.json`, `${repo}package.json`],
    command,
  ) ?? formProblem(inputs(), TESTED_BUILD);
if (problem) {
  console.error(problem);
  process.exit(1);
}
createBuildServer(root).listen(port, 'localhost');
