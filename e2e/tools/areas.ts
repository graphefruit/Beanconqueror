/**
 * Areas of the app and the E2E specs that cover them, so a local run can stay with the specs of
 * the changed area (`pnpm e2e:affected`). CI still runs the full suite in Berlin time, and the
 * `@date` specs in UTC as well (`pnpm e2e:area`).
 *
 * The tags live here rather than in the specs: most specs have no describe block of their own,
 * and wrapping them in one would re-indent every file.
 */
export type Area =
  | '@a11y'
  | '@app'
  | '@barista'
  | '@bean'
  | '@brew'
  | '@data'
  // Not an area of the app: specs that read or show dates, ages, date sorting, daily statistics
  // or Excel files. CI runs them in UTC as well (`pnpm e2e:area @date`).
  | '@date'
  | '@graph'
  | '@import'
  | '@info'
  | '@layout'
  | '@mill'
  | '@overlay'
  | '@preparation'
  | '@profile'
  | '@roasting'
  | '@settings'
  | '@statistic'
  | '@water';

export const SMOKE_SPEC = 'e2e/smoke.spec.ts';

export const SPEC_AREAS: Readonly<Record<string, readonly Area[]>> = {
  'e2e/a11y-bean-chooser.new.spec.ts': ['@a11y', '@bean', '@brew'],
  'e2e/a11y-bean-filter.spec.ts': ['@a11y', '@bean', '@date'],
  'e2e/a11y-brew-form.spec.ts': ['@a11y', '@brew'],
  'e2e/a11y-brew-grind-sizes.new.spec.ts': ['@a11y', '@brew'],
  'e2e/a11y-brew-leaving.new.spec.ts': ['@a11y', '@brew'],
  'e2e/a11y-brew-live.new.spec.ts': ['@a11y', '@brew'],
  'e2e/a11y-brew-results.new.spec.ts': ['@a11y', '@brew'],
  'e2e/a11y-brew-saving.new.spec.ts': ['@a11y', '@bean', '@brew'],
  'e2e/a11y-brew-screens.new.spec.ts': ['@a11y', '@barista', '@brew'],
  'e2e/a11y-brew-sources.new.spec.ts': ['@a11y', '@brew'],
  'e2e/a11y-forms.spec.ts': ['@a11y', '@bean', '@brew', '@date'],
  'e2e/a11y-headings.spec.ts': ['@a11y'],
  'e2e/a11y-tabs.spec.ts': ['@a11y', '@date'],
  'e2e/a11y-texts.spec.ts': ['@a11y', '@date'],
  'e2e/accessibility.spec.ts': ['@a11y'],
  'e2e/announcements.spec.ts': ['@a11y', '@brew'],
  'e2e/baristamode.spec.ts': ['@barista', '@date'],
  'e2e/bean-add.spec.ts': ['@bean', '@date'],
  'e2e/bean-archive.spec.ts': ['@bean'],
  'e2e/bean-blend.spec.ts': ['@bean'],
  'e2e/bean-card-levels.spec.ts': ['@a11y', '@bean', '@profile', '@date'],
  'e2e/bean-delete.spec.ts': ['@bean', '@data'],
  'e2e/bean-detail.spec.ts': ['@bean', '@date'],
  'e2e/bean-edit.spec.ts': ['@bean'],
  'e2e/bean-freeze.spec.ts': ['@bean', '@date'],
  'e2e/bean-freezing-off.spec.ts': ['@bean', '@date'],
  'e2e/bean-join.spec.ts': ['@a11y', '@bean', '@date', '@overlay'],
  'e2e/bean-list.spec.ts': ['@bean', '@date'],
  'e2e/bean-list.tablet.spec.ts': ['@bean', '@layout'],
  'e2e/bean-packs-page.spec.ts': ['@a11y', '@bean', '@date', '@overlay'],
  'e2e/bean-packs.spec.ts': ['@bean', '@date'],
  'e2e/bean-photo.spec.ts': ['@bean', '@overlay'],
  'e2e/bean-rebuy.spec.ts': ['@bean', '@date', '@overlay'],
  'e2e/bean-scan.spec.ts': ['@bean', '@overlay', '@a11y'],
  'e2e/bean-select.spec.ts': ['@bean'],
  'e2e/bean-share-code.spec.ts': ['@bean', '@overlay', '@a11y'],
  'e2e/bean-varieties.spec.ts': ['@bean'],
  'e2e/brew-add-button.spec.ts': ['@brew', '@layout'],
  'e2e/brew-card-actions.spec.ts': ['@brew', '@date'],
  'e2e/brew-detail-graph.spec.ts': ['@brew', '@graph'],
  'e2e/brew-form-graph.spec.ts': ['@brew'],
  'e2e/brew-form-keyboard-focus.new.spec.ts': ['@a11y', '@brew'],
  'e2e/brew-form-methods.spec.ts': ['@brew', '@preparation'],
  'e2e/brew-cut.spec.ts': ['@brew', '@a11y'],
  'e2e/brew-foreign-tools.spec.ts': ['@brew', '@preparation', '@data'],
  'e2e/brew-journey.spec.ts': ['@brew', '@date'],
  'e2e/brew-list-toolbar.spec.ts': ['@brew', '@date'],
  'e2e/brew-list.spec.ts': ['@brew', '@date'],
  'e2e/brew-machine.new.spec.ts': ['@brew', '@preparation'],
  'e2e/brew-parameters.spec.ts': ['@brew'],
  'e2e/brew-quick-action.spec.ts': ['@brew'],
  'e2e/brew-several-beans.spec.ts': ['@brew', '@bean', '@a11y'],
  'e2e/brew-settings-combinations.spec.ts': ['@brew', '@settings'],
  'e2e/brew-shot-import.spec.ts': ['@brew', '@preparation', '@date'],
  'e2e/brew-source.spec.ts': ['@brew', '@a11y'],
  'e2e/brew-timer.spec.ts': ['@brew'],
  'e2e/brew-unsaved.spec.ts': ['@brew', '@preparation'],
  'e2e/brew-values.spec.ts': ['@brew'],
  'e2e/brew-vessel.spec.ts': ['@brew', '@profile', '@date'],
  'e2e/brews-with-missing-references.spec.ts': ['@brew', '@data'],
  'e2e/card-level.spec.ts': ['@brew', '@bean', '@date'],
  'e2e/card-views.spec.ts': ['@a11y', '@brew', '@preparation'],
  'e2e/change-info.spec.ts': ['@data'],
  'e2e/cupping.spec.ts': ['@brew', '@bean'],
  'e2e/dashboard.spec.ts': ['@app', '@brew', '@date'],
  'e2e/deeplink.spec.ts': ['@app', '@mill', '@brew'],
  'e2e/delete-interrupted.spec.ts': ['@data', '@mill'],
  'e2e/delete-with-brews.spec.ts': [
    '@bean',
    '@data',
    '@mill',
    '@preparation',
    '@roasting',
  ],
  'e2e/deletion-journal.spec.ts': ['@brew', '@data'],
  'e2e/device-identity.spec.ts': ['@data'],
  'e2e/duplicate-entries.spec.ts': ['@brew', '@data'],
  'e2e/extraction-chart.spec.ts': ['@brew'],
  'e2e/fields-beans.spec.ts': ['@bean', '@profile', '@date'],
  'e2e/fields-entry.spec.ts': ['@a11y', '@bean', '@brew', '@profile'],
  'e2e/first-run-dialogs.spec.ts': ['@app', '@date'],
  'e2e/fonts.spec.ts': ['@layout'],
  'e2e/form-controls.spec.ts': ['@a11y', '@bean', '@settings'],
  'e2e/graph-actions.spec.ts': ['@graph'],
  'e2e/graph-add.spec.ts': ['@graph'],
  'e2e/graph-card.spec.ts': ['@brew', '@graph'],
  'e2e/graph-detail.spec.ts': ['@brew', '@graph'],
  'e2e/graph-edit.spec.ts': ['@graph'],
  'e2e/graph-library.spec.ts': ['@brew'],
  'e2e/graph-list.spec.ts': ['@graph', '@profile'],
  'e2e/green-bean-edit.spec.ts': ['@roasting', '@date'],
  'e2e/green-coffee.spec.ts': ['@roasting', '@bean', '@date'],
  'e2e/green-coffee.tablet.spec.ts': ['@roasting', '@layout'],
  'e2e/helper.spec.ts': ['@app'],
  'e2e/import-backup.spec.ts': ['@import', '@overlay', '@settings'],
  'e2e/import-sheet.layout.spec.ts': ['@import', '@layout', '@date'],
  'e2e/info.spec.ts': ['@info'],
  'e2e/keyboard-focus.spec.ts': ['@a11y', '@settings'],
  'e2e/language.spec.ts': ['@a11y', '@settings'],
  'e2e/list-add-button.spec.ts': ['@a11y', '@bean', '@brew'],
  'e2e/list-bar-title.spec.ts': ['@layout', '@a11y', '@bean', '@brew'],
  'e2e/list-dialog-head.spec.ts': ['@layout', '@bean', '@brew'],
  'e2e/list-head-phone-landscape.spec.ts': [
    '@layout',
    '@a11y',
    '@bean',
    '@brew',
  ],
  'e2e/list-head.spec.ts': ['@brew', '@layout'],
  'e2e/list-turn.spec.ts': ['@layout', '@bean', '@brew'],
  'e2e/loading-card.spec.ts': ['@a11y', '@overlay'],
  'e2e/machine-pages.spec.ts': ['@preparation', '@a11y', '@layout'],
  'e2e/machine-pages.tablet.spec.ts': ['@preparation', '@layout'],
  'e2e/mill-a11y.spec.ts': ['@mill', '@a11y', '@brew', '@date'],
  'e2e/mill-actions.spec.ts': ['@mill', '@settings', '@brew', '@date'],
  'e2e/mill-add.spec.ts': ['@mill'],
  'e2e/mill-detail.spec.ts': ['@mill', '@brew', '@date'],
  'e2e/mill-edit.spec.ts': ['@mill'],
  'e2e/mill-journey.spec.ts': ['@mill', '@brew', '@date'],
  'e2e/mill-list.spec.ts': ['@mill', '@profile', '@date'],
  'e2e/mill-merge.spec.ts': ['@mill', '@brew', '@data', '@a11y'],
  'e2e/mill-select.spec.ts': ['@mill', '@brew', '@date'],
  'e2e/nav-rail.spec.ts': ['@layout', '@a11y', '@app'],
  'e2e/navigation.spec.ts': ['@app', '@profile'],
  'e2e/overlay-stack-a11y.spec.ts': ['@a11y'],
  'e2e/overlays.spec.ts': ['@a11y'],
  'e2e/phone-landscape.spec.ts': ['@layout'],
  'e2e/photo-row.layout.spec.ts': ['@layout', '@mill', '@bean'],
  'e2e/preparation-actions.spec.ts': ['@preparation', '@date'],
  'e2e/preparation-add.spec.ts': ['@preparation'],
  'e2e/preparation-detail.spec.ts': ['@preparation', '@brew', '@date'],
  'e2e/preparation-edit.spec.ts': ['@preparation'],
  'e2e/preparation-list.spec.ts': ['@preparation', '@profile', '@date'],
  'e2e/preparation-select.spec.ts': ['@preparation', '@brew', '@date'],
  'e2e/preparation-tools.spec.ts': ['@preparation', '@brew', '@data'],
  'e2e/profile.spec.ts': ['@profile'],
  'e2e/profile-hub.spec.ts': ['@profile', '@settings', '@a11y'],
  'e2e/reading-order.spec.ts': ['@a11y', '@brew'],
  'e2e/reduce-motion.spec.ts': ['@a11y', '@layout'],
  'e2e/roasting-machine-select.spec.ts': ['@roasting', '@bean'],
  'e2e/roasting-machines.spec.ts': ['@roasting', '@bean', '@date'],
  'e2e/sections.spec.ts': ['@profile', '@settings'],
  'e2e/settings-data.spec.ts': ['@settings', '@import', '@date'],
  'e2e/sanremo-profiles.spec.ts': ['@preparation', '@data'],
  'e2e/settings-devices.spec.ts': ['@settings', '@brew', '@date'],
  'e2e/settings-page.spec.ts': ['@settings', '@date'],
  'e2e/shared-overlays.spec.ts': ['@overlay', '@brew', '@settings'],
  'e2e/sheet-close.spec.ts': ['@a11y', '@bean', '@brew'],
  'e2e/share-bean-image.spec.ts': ['@bean', '@date'],
  'e2e/share-brew-image.spec.ts': ['@brew', '@date'],
  'e2e/start-failure.spec.ts': ['@app'],
  'e2e/small-screen.layout.spec.ts': [
    '@layout',
    '@app',
    '@bean',
    '@brew',
    '@info',
    '@settings',
    '@date',
  ],
  'e2e/share-logs.spec.ts': ['@info'],
  [SMOKE_SPEC]: ['@app'],
  'e2e/speech-settings.spec.ts': ['@a11y', '@brew', '@settings'],
  'e2e/standard-mill.spec.ts': ['@mill', '@data'],
  'e2e/statistic-pages.spec.ts': ['@statistic', '@date'],
  'e2e/statistic.spec.ts': ['@statistic', '@date'],
  'e2e/suggestion-list.spec.ts': ['@bean'],
  'e2e/system-bars.spec.ts': ['@layout', '@settings'],
  'e2e/tablet.spec.ts': ['@layout'],
  'e2e/two-scales.spec.ts': ['@settings', '@brew', '@profile', '@date'],
  'e2e/typography.spec.ts': ['@layout', '@date'],
  'e2e/unwrapped.spec.ts': ['@statistic', '@date'],
  'e2e/update-from-8-8.spec.ts': ['@data', '@app'],
  'e2e/vessel-list.spec.ts': ['@profile', '@brew', '@data'],
  'e2e/water-actions.spec.ts': ['@water', '@date'],
  'e2e/water-add.spec.ts': ['@water'],
  'e2e/water-detail.spec.ts': ['@water', '@brew', '@date'],
  'e2e/water-edit.spec.ts': ['@water'],
  'e2e/water-list.spec.ts': ['@water', '@profile', '@date'],
  'e2e/water-select.spec.ts': ['@water', '@brew'],
  'e2e/webview-unsupported.spec.ts': ['@app'],
  'e2e/whats-new.spec.ts': ['@app', '@info'],
};

/** The specs of one area, e.g. `@date`. */
export function specsOf(area: Area): string[] {
  return Object.keys(SPEC_AREAS)
    .filter((spec) => SPEC_AREAS[spec]?.includes(area))
    .sort();
}

/** Source paths that belong to one area. A path not listed here or below runs the full suite. */
export const SOURCE_AREAS: Readonly<Record<string, readonly Area[]>> = {
  'e2e/accessibility-baseline.json': ['@a11y'],
  'src/app/app.component.html': ['@app'],
  'src/app/app.component.ts': ['@app'],
  'src/app/app.routes.ts': ['@app'],
  'src/app/baristamode/': ['@app', '@barista'],
  'src/app/beans/': ['@bean'],
  'src/app/brew/': ['@brew'],
  'src/app/dashboard/': ['@app'],
  'src/app/fields/': ['@bean', '@brew', '@profile'],
  'src/app/graph-section/': ['@graph'],
  'src/app/helper/': ['@app'],
  'src/app/home/': ['@app'],
  'src/app/info/': ['@info'],
  'src/app/mill/': ['@mill'],
  'src/app/preparation/': ['@preparation'],
  'src/app/sanremo/': ['@preparation'],
  'src/app/profile/': ['@profile'],
  'src/app/profile/data/': ['@profile', '@settings', '@import'],
  'src/app/green-beans/': ['@roasting', '@profile'],
  'src/app/roasting-section/': ['@app', '@bean', '@roasting'],
  'src/app/settings/': ['@settings'],
  'src/app/statistic/': ['@app', '@statistic'],
  'src/app/unwrapped/': ['@app', '@statistic'],
  'src/app/vessel/': ['@app', '@profile'],
  'src/app/water-section/': ['@app', '@profile', '@water'],
  'src/brew-session/': ['@barista', '@brew'],
  'src/classes/bean/': ['@bean'],
  'src/classes/brew/': ['@brew'],
  'src/classes/changeTracking/': ['@data'],
  'src/classes/green-bean/': ['@roasting', '@bean'],
  'src/classes/mill/': ['@mill'],
  'src/classes/preparation/': ['@preparation'],
  'src/classes/preparationDevice/': ['@preparation'],
  'src/classes/roasting-machine/': ['@roasting', '@bean'],
  'src/classes/settings/': ['@settings'],
  'src/classes/water/': ['@water'],
  'src/components/baristamode-brew-information/': ['@barista'],
  'src/components/bean-information/': ['@bean'],
  'src/components/beans/': ['@bean'],
  'src/components/brew-information/': ['@brew'],
  'src/components/brew-timer/': ['@barista', '@brew'],
  'src/components/brews/': ['@barista', '@brew'],
  'src/components/cloud-model-picker/': ['@overlay', '@settings'],
  'src/app/cupping/': ['@brew', '@bean'],
  'src/components/brews/reference-choice/': ['@brew', '@graph'],
  'src/components/photo-add/': ['@bean', '@mill', '@layout'],
  'src/components/roast-history/': ['@roasting'],
  'src/components/ui/': [
    '@bean',
    '@mill',
    '@preparation',
    '@settings',
    '@water',
  ],
  'src/directive/entity-picker.directive.ts': [
    '@bean',
    '@mill',
    '@preparation',
    '@roasting',
    '@water',
  ],
  'src/mapper/bean/': ['@bean'],
  'src/models/bean/': ['@bean'],
  'src/pipes/bean/': ['@bean'],
  'src/pipes/brew/': ['@brew'],
  'src/pipes/mill/': ['@mill'],
  'src/pipes/preparation/': ['@preparation'],
  // The dialogs that the start, the welcome and the devices open are left to the full suite.
  'src/popover/datetime-popover/': ['@overlay', '@brew'],
  'src/popover/filesystem-error-popover/': ['@overlay'],
  'src/popover/photo-popover/': ['@overlay', '@bean', '@mill'],
  'src/popover/settings-choose-automatic-backup-to-import/': [
    '@overlay',
    '@import',
  ],
  'src/popover/start-data/': ['@overlay'],
  'src/services/a11y/': ['@a11y'],
  'src/services/changeTracking/': ['@data'],
  'src/services/deletionJournal/': ['@data'],
  'src/services/discardGuard/': ['@bean', '@brew'],
  'src/services/deviceIdentity/': ['@data'],
  'src/services/entity-chooser.ts': [
    '@bean',
    '@brew',
    '@mill',
    '@preparation',
    '@water',
  ],
  'src/services/preImportBackup/': ['@import'],
  'src/services/statistic/': ['@statistic'],
  'src/services/textToSpeech/': ['@brew', '@settings'],
  'src/services/unwrapped/': ['@statistic'],
  'src/stores/accessories/': ['@app', '@profile'],
  'src/stores/baristamode/': ['@barista'],
  'src/stores/beans/': ['@bean'],
  'src/stores/brews/': ['@brew'],
  'src/stores/core/': ['@data'],
  'src/stores/delete-commands.ts': ['@data'],
  'src/stores/photo-rules.ts': ['@bean', '@mill'],
  'src/stores/preparations/': ['@preparation'],
  'src/stores/sanremo/': ['@barista', '@brew', '@preparation'],
  'src/stores/statistics/': ['@app', '@statistic'],
};

/** Paths that the browser E2E specs do not exercise. */
const WITHOUT_E2E = [
  '.github/',
  'android/',
  'demo/',
  'docs/',
  'e2e/device/',
  'e2e/perf/',
  'e2e/screens/',
  'e2e/tools/affected.ts',
  'e2e/tools/area.ts',
  'e2e/tools/areas.ts',
  'fastlane/',
  'ios/',
  'playwright.device.config.ts',
  'playwright.perf.config.ts',
  'playwright.screens.config.ts',
  'resources/',
  'store_screens/',
  'tools/',
];

/** The areas a changed file belongs to: none for files without E2E, undefined when unknown. */
export function areasOf(path: string): readonly Area[] | undefined {
  if (
    WITHOUT_E2E.some((prefix) => path.startsWith(prefix)) ||
    path.endsWith('.md') ||
    path.endsWith('.check.ts') ||
    (path.startsWith('src/') &&
      (path.includes('/__tests__/') || path.endsWith('.spec.ts')))
  ) {
    return [];
  }
  const prefix = Object.keys(SOURCE_AREAS)
    .filter((source) => path.startsWith(source))
    .sort((a, b) => b.length - a.length)[0];
  return prefix === undefined ? undefined : SOURCE_AREAS[prefix];
}

export type Selection =
  | { readonly all: true; readonly cause: string }
  | { readonly all: false; readonly specs: readonly string[] };

/**
 * The specs to run for the changed files: the changed specs, the specs of the changed areas and
 * the smoke test. A file of no known area selects the full suite.
 */
export function selectSpecs(
  changed: readonly string[],
  specs: readonly string[],
): Selection {
  const selected = new Set([SMOKE_SPEC]);
  const areas = new Set<Area>();
  for (const path of changed) {
    if (/^e2e\/[^/]+\.spec\.ts$/.test(path)) {
      // A deleted spec is gone from the list and has nothing left to run.
      if (specs.includes(path)) {
        selected.add(path);
      }
      continue;
    }
    const found = areasOf(path);
    if (found === undefined) {
      return { all: true, cause: path };
    }
    found.forEach((area) => areas.add(area));
  }
  for (const spec of specs) {
    if (SPEC_AREAS[spec]?.some((area) => areas.has(area))) {
      selected.add(spec);
    }
  }
  return { all: false, specs: [...selected].sort() };
}
