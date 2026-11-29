// Prints how many components are still Eager: the suppressed errors of
// prefer-on-push-component-change-detection. The number only shrinks, as the
// rule fails every new component that is not OnPush.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULE = '@angular-eslint/prefer-on-push-component-change-detection';

export function countEagerComponents(suppressions) {
  return Object.values(suppressions).reduce(
    (sum, rules) => sum + (rules[RULE]?.count ?? 0),
    0,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../eslint-suppressions.json', import.meta.url);
  console.log(countEagerComponents(JSON.parse(readFileSync(file, 'utf8'))));
}
