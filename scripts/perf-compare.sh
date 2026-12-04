#!/usr/bin/env bash
# Measures the key figures (e2e/perf/key-metrics.perf.ts) of several app versions on the same
# machine, see DEVELOPING.md "Comparing versions".
#
#   scripts/perf-compare.sh [--repeat N] [--tiers 7000,15000,30000] [--out DIR] [--no-build] \
#     <label>=<git ref or worktree path> ...
#
# A git ref (e.g. develop for 8.8.2) gets a detached worktree in $PERF_WORKTREES/perf-<label>;
# a path is used as it is. Each one is installed and built with its own tools
# (ng build --configuration production), nothing is committed there. The specs of this checkout
# then run against each build's www folder (PERF_WWW), one version after the other per round, so
# a slower phase of the machine hits every version. Output: DIR/<label>.log with everything and
# DIR/perf.jsonl with one PERF line per measurement plus its label and round.
# The caller takes care of an idle machine and the e2e lock.
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
repeat=1
tiers=7000,15000,30000
out="$here/test-results/perf-compare/$(date +%Y%m%d-%H%M)"
build=1
worktrees=${PERF_WORKTREES:-$(cd "$here/.." && pwd)}
targets=()
while [ $# -gt 0 ]; do
  case $1 in
    --repeat) repeat=$2; shift 2 ;;
    --tiers) tiers=$2; shift 2 ;;
    --out) out=$2; shift 2 ;;
    --no-build) build=0; shift ;;
    *=*) targets+=("$1"); shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ ${#targets[@]} -gt 0 ] || { echo "no <label>=<ref or path> given" >&2; exit 2; }
mkdir -p "$out"

labels=()
dirs=()
for target in "${targets[@]}"; do
  label=${target%%=*}
  source=${target#*=}
  if [ -d "$source" ]; then
    dir=$(cd "$source" && pwd)
  else
    dir="$worktrees/perf-$label"
    git -C "$here" fetch -q origin 2>/dev/null || true
    commit=$(git -C "$here" rev-parse --verify "$source^{commit}")
    if [ -d "$dir" ]; then
      # Only reuse a worktree this script made: a detached one; never move a checked-out branch.
      git -C "$dir" symbolic-ref -q HEAD >/dev/null &&
        { echo "$dir has a branch checked out, pick another label" >&2; exit 1; }
      git -C "$dir" checkout -q --detach "$commit"
    else
      git -C "$here" worktree add -q --detach "$dir" "$commit"
    fi
  fi
  if [ $build = 1 ]; then
    echo "== build $label ($(git -C "$dir" log -1 --format='%h %s'))"
    (cd "$dir" && pnpm install --frozen-lockfile >/dev/null &&
      pnpm exec ng build --configuration production >"$out/$label.build.log" 2>&1) ||
      { echo "build of $label failed, see $out/$label.build.log" >&2; exit 1; }
  fi
  [ -f "$dir/www/browser/index.html" ] || { echo "no build in $dir/www" >&2; exit 1; }
  echo "$label $(git -C "$dir" rev-parse HEAD) $dir" >>"$out/versions.txt"
  labels+=("$label")
  dirs+=("$dir")
done

for round in $(seq 1 "$repeat"); do
  for i in "${!labels[@]}"; do
    label=${labels[$i]}
    echo "== round $round: $label"
    (cd "$here" && PERF_KEY=1 PERF_WWW="${dirs[$i]}/www" PERF_TIERS="$tiers" pnpm exec playwright test \
      --config playwright.perf.config.ts e2e/perf/key-metrics.perf.ts) 2>&1 |
      tee -a "$out/$label.log" |
      grep --line-buffered '^PERF {' |
      sed -u "s/^PERF {/{\"label\":\"$label\",\"round\":$round,/" >>"$out/perf.jsonl" || true
  done
done
# Median per version, measurement and number of brews: visible and settled in ms.
node - "$out/perf.jsonl" >"$out/summary.tsv" <<'JS'
const lines = require('node:fs').readFileSync(process.argv[2], 'utf8').split('\n');
const groups = new Map();
for (const line of lines.filter(Boolean)) {
  const e = JSON.parse(line);
  const key = [e.name, e.brews, e.label].join('\t');
  groups.set(key, [...(groups.get(key) ?? []), e]);
}
// Runs on a busy machine (machineBusy in percent, BUSY_LIMIT 30 in e2e/perf/perf.ts) do not count.
const BUSY_LIMIT = 30;
for (const [key, e] of groups) {
  groups.set(key, { all: e.length, ok: e.filter((x) => (x.machineBusy ?? 0) <= BUSY_LIMIT) });
}
const median = (values) => {
  const s = values.filter((v) => v !== undefined).sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : '';
};
console.log('name\tbrews\tlabel\truns\tbusyRuns\tvisible\tsettled\tlongTasksTotal');
for (const [key, { all, ok: e }] of [...groups].sort()) {
  const m = (k) => median(e.map((x) => x[k]));
  console.log([key, e.length, all - e.length, m('visible'), m('settled'), m('longTasksTotal')].join('\t'));
}
JS
echo "== results in $out (summary.tsv: medians)"
