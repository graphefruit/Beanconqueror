/**
 * The form of a brew that is built anew, beside the one of today. The build says which of the two an
 * app holds: "new-brew" in angular.json takes the files that end in `.new.ts` in place of their
 * siblings. With E2E_BREW=new the browser tests run on that build. All of it goes with the form of
 * today.
 */
export const NEW_BREW = process.env['E2E_BREW'] === 'new';

/**
 * What only one of the two forms brings into an app, below src/: folders, and a component alone where
 * something beside it serves both. A part that both are to use lies outside of the folders of the new
 * one, as long as there are two.
 */
export const PARTS = {
  today: [
    'app/baristamode/barista/',
    'app/brew/brew-add/',
    'app/brew/brew-edit/',
    'app/brew/brew-flow/brew-flow.component.ts',
    'app/brew/brew-maximize-controls/',
    'app/settings/settings-popover-bluetooth-actions/',
    'app/vessel/vessel-field/',
    'components/brew-timer/',
    'components/brews/brew-bean-parts/',
    'components/brews/brew-brewing/',
    'components/brews/brew-brewing-graph/brew-brewing-graph.component.ts',
    'components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component.ts',
    'components/brews/brew-device-chip/',
    'components/brews/brew-scale-row/',
    'components/brews/brew-unused-devices/',
    'components/brews/graph/graph-mark-button/',
    'components/parameter/brew-field-preview/',
    'components/suggestion-list/',
    'components/timer/',
    'popover/datetime-popover/',
  ],
  new: [
    'app/baristamode/barista-live/',
    'app/brew/brew-form/',
    'app/brew/live/',
    'app/brew/machines/',
    'app/brew/sheets/',
    'components/brews/devices-sheet/',
    'components/brews/live/',
    'components/parameter/brew-form-preview/',
    'test-utils/',
  ],
} as const;

type Form = keyof typeof PARTS;

interface TestedBuild {
  readonly folder: string;
  /** Makes it. */
  readonly command: string;
  readonly form: Form;
}

/** The build that the browser tests run on. */
export const TESTED_BUILD: TestedBuild = NEW_BREW
  ? { folder: 'www-new', command: 'pnpm run build:new-brew', form: 'new' }
  : { folder: 'www', command: 'pnpm run build', form: 'today' };

/** Whether a file of a build is code that only this form brings along. */
function isPartOf(form: Form, path: string): boolean {
  return (
    path.endsWith('.ts') &&
    PARTS[form].some((part) => path.startsWith(`src/${part}`))
  );
}

/**
 * Why a build does not hold its form of a brew and only that, undefined when it does. `inputs` are
 * the files that went into it, as its report names them (browser-stats.json).
 */
export function formProblem(
  inputs: readonly string[],
  { folder, command, form }: TestedBuild,
): string | undefined {
  const other = form === 'new' ? 'today' : 'new';
  const lacks = !inputs.some((path) => isPartOf(form, path));
  const strange = inputs.find((path) => isPartOf(other, path));
  if (!lacks && !strange) {
    return undefined;
  }
  const what = lacks ? 'lacks its form of a brew' : `also holds ${strange}`;
  return `The build in ${folder} ${what}. Run "${command}" again.`;
}

/**
 * The unit tests of whole brews and of the form that the new form cannot pass yet. Whoever builds
 * what one of them asks for moves it to the tests "new-brew" in angular.json: this list only gets
 * shorter.
 */
export const WAITING_SPECS: readonly string[] = [
  'src/app/brew/__tests__/brew-form-fields.spec.ts',
  'src/app/brew/__tests__/brew-form-machine.spec.ts',
  'src/app/brew/__tests__/brew-form-place.spec.ts',
  'src/app/brew/__tests__/brew-form-rating.spec.ts',
  'src/app/brew/__tests__/brew-form-running.spec.ts',
  'src/app/brew/__tests__/brew-form-stored.spec.ts',
  'src/app/brew/__tests__/brew-form-times.spec.ts',
  'src/app/brew/__tests__/brew-form-ways-in.spec.ts',
  'src/app/brew/brew-add/__tests__/brew-add-prefill.spec.ts',
  'src/app/brew/brew-add/__tests__/brew-add-save-by-hand.spec.ts',
  'src/app/brew/brew-add/__tests__/brew-add-save-by-itself.spec.ts',
  'src/app/brew/brew-add/__tests__/brew-add-save-repeated.spec.ts',
  'src/app/brew/brew-edit/__tests__/brew-edit-save.spec.ts',
  'src/brew-session/__tests__/barista-cup.characterization.spec.ts',
  'src/brew-session/__tests__/barista-devices.characterization.spec.ts',
  'src/brew-session/__tests__/barista-page.characterization.spec.ts',
  'src/brew-session/__tests__/barista-phone.characterization.spec.ts',
  'src/brew-session/__tests__/barista-shot-end.characterization.spec.ts',
  'src/brew-session/__tests__/barista-shot.characterization.spec.ts',
  'src/brew-session/__tests__/brew-amount.spec.ts',
  'src/brew-session/__tests__/brew-end-reason.spec.ts',
  'src/brew-session/__tests__/brew-end.spec.ts',
  'src/brew-session/__tests__/brew-feedback.characterization.spec.ts',
  'src/brew-session/__tests__/brew-in-browser.characterization.spec.ts',
  'src/brew-session/__tests__/brew-leaving.characterization.spec.ts',
  'src/brew-session/__tests__/brew-measured.characterization.spec.ts',
  'src/brew-session/__tests__/brew-readings.characterization.spec.ts',
  'src/brew-session/__tests__/brew-reset.characterization.spec.ts',
  'src/brew-session/__tests__/brew-resume.characterization.spec.ts',
  'src/brew-session/__tests__/brew-screen-reader.characterization.spec.ts',
  'src/brew-session/__tests__/brew-session.characterization.spec.ts',
  'src/brew-session/__tests__/brew-start.spec.ts',
  'src/brew-session/__tests__/brew-timer.characterization.spec.ts',
  'src/brew-session/__tests__/brew-wait.spec.ts',
  'src/brew-session/__tests__/device-messages.characterization.spec.ts',
  'src/brew-session/__tests__/dry-coffee.spec.ts',
  'src/brew-session/__tests__/late-machine.characterization.spec.ts',
  'src/brew-session/__tests__/machine-at-filter.characterization.spec.ts',
  'src/brew-session/__tests__/machine-end.spec.ts',
  'src/brew-session/__tests__/meticulous-and-devices.characterization.spec.ts',
  'src/brew-session/__tests__/meticulous-shot.characterization.spec.ts',
  'src/brew-session/__tests__/move2-shot.characterization.spec.ts',
  'src/brew-session/__tests__/one-supplier.characterization.spec.ts',
  'src/brew-session/__tests__/pressure-sensor.characterization.spec.ts',
  'src/brew-session/__tests__/refractometer.characterization.spec.ts',
  'src/brew-session/__tests__/sanremo-and-scale.characterization.spec.ts',
  'src/brew-session/__tests__/sanremo-shot.characterization.spec.ts',
  'src/brew-session/__tests__/scale-buttons.characterization.spec.ts',
  'src/brew-session/__tests__/scale-commands.characterization.spec.ts',
  'src/brew-session/__tests__/scale-connection.characterization.spec.ts',
  'src/brew-session/__tests__/scale-leaving.characterization.spec.ts',
  'src/brew-session/__tests__/scale-silence.spec.ts',
  'src/brew-session/__tests__/scale-tare.characterization.spec.ts',
  'src/brew-session/__tests__/sensors-beside-machine.characterization.spec.ts',
  'src/brew-session/__tests__/sensors-leaving.characterization.spec.ts',
  'src/brew-session/__tests__/start-causes.spec.ts',
  'src/brew-session/__tests__/thermometer.characterization.spec.ts',
  'src/brew-session/__tests__/webhook-stop.spec.ts',
  'src/brew-session/__tests__/xenia-errors.characterization.spec.ts',
  'src/brew-session/__tests__/xenia-shot.characterization.spec.ts',
  'src/brew-session/__tests__/youmod-shot.characterization.spec.ts',
  'src/components/brews/brew-brewing/__tests__/brew-brewing-one-of-two-cups.spec.ts',
  'src/stores/baristamode/__tests__/barista-shot-kept.characterization.spec.ts',
  'src/test-utils/__tests__/brew-form-harness.spec.ts',

  // These read the views of today by their markup, or compare with them, and go with them.
  'src/brew-session/__tests__/rendered-brew-driver.spec.ts',
  'src/components/brews/brew-brewing-graph/__tests__/brew-brewing-graph-live-tiles.spec.ts',
  'src/components/brews/brew-brewing-graph/__tests__/brew-brewing-graph-reads-the-brew.spec.ts',
  'src/components/brews/brew-brewing/__tests__/brew-brewing-live-view.spec.ts',
  'src/components/brews/brew-brewing/__tests__/brew-brewing-shown-devices.spec.ts',
  'src/components/brews/brew-brewing/__tests__/brew-brewing-value-sources.spec.ts',
  'src/components/brews/live/live-chart/__tests__/live-chart-same-picture.spec.ts',
  'src/stores/baristamode/__tests__/barista-shot-recorder-as-page.spec.ts',
  'src/stores/brews/__tests__/brew-entry-open-as-today.spec.ts',
  'src/stores/brews/__tests__/brew-entry-save-as-today.spec.ts',
  'src/brew-session/__tests__/brew-events.spec.ts',
  'src/brew-session/__tests__/brew-import.spec.ts',
  'src/brew-session/__tests__/machine-connecting.characterization.spec.ts',
  'src/brew-session/__tests__/machine-connections.service.spec.ts',
  'src/brew-session/__tests__/standing-readings.spec.ts',
  'src/brew-session/__tests__/start-taken-back.spec.ts',
  'src/components/brews/brew-brewing/__tests__/brew-brewing-first-drip.spec.ts',
  'src/components/brews/brew-brewing/__tests__/brew-brewing-graph-reset.spec.ts',
  'src/components/brews/brew-brewing/__tests__/brew-brewing-webhook-target.spec.ts',
];

/** The same for the browser tests, by file: one test in it that needs the form is enough. */
export const WAITING_BROWSER_SPECS: readonly string[] = [
  'e2e/a11y-bean-filter.spec.ts',
  'e2e/a11y-forms.spec.ts',
  'e2e/a11y-headings.spec.ts',
  'e2e/a11y-tabs.spec.ts',
  'e2e/announcements.spec.ts',
  'e2e/baristamode.spec.ts',
  'e2e/bean-add.spec.ts',
  'e2e/bean-freeze.spec.ts',
  'e2e/brew-add-button.spec.ts',
  'e2e/brew-detail-graph.spec.ts',
  'e2e/brew-form-methods.spec.ts',
  'e2e/brew-journey.spec.ts',
  'e2e/brew-list.spec.ts',
  'e2e/brew-parameters.spec.ts',
  'e2e/brew-quick-action.spec.ts',
  'e2e/brew-settings-combinations.spec.ts',
  'e2e/brew-several-beans.spec.ts',
  'e2e/brew-shot-import.spec.ts',
  'e2e/brew-timer.spec.ts',
  'e2e/brew-unsaved.spec.ts',
  'e2e/brew-values.spec.ts',
  'e2e/brew-vessel.spec.ts',
  'e2e/change-info.spec.ts',
  'e2e/dashboard.spec.ts',
  'e2e/list-dialog-head.spec.ts',
  'e2e/mill-a11y.spec.ts',
  'e2e/mill-journey.spec.ts',
  'e2e/mill-select.spec.ts',
  'e2e/overlay-stack-a11y.spec.ts',
  'e2e/preparation-detail.spec.ts',
  'e2e/preparation-select.spec.ts',
  'e2e/preparation-tools.spec.ts',
  'e2e/settings-devices.spec.ts',
  'e2e/shared-overlays.spec.ts',
  'e2e/sheet-close.spec.ts',
  'e2e/small-screen.layout.spec.ts',
  'e2e/speech-settings.spec.ts',
  'e2e/suggestion-list.spec.ts',
  'e2e/tablet.spec.ts',
  'e2e/two-scales.spec.ts',
  'e2e/update-from-8-8.spec.ts',
  'e2e/water-select.spec.ts',

  // These read the form of today by its markup and go with it.
  'e2e/a11y-brew-form.spec.ts',
  'e2e/brew-form-graph.spec.ts',
  'e2e/graph-library.spec.ts',
  'e2e/reading-order.spec.ts',
];
