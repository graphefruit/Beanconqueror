# Developer Instructions

This file contains instructions on how to perform Beanconqueror development work.
The instructions given are very brief, but should show you how to get started.

Make yourself familiar with our tech stack, which uses [Ionic](https://ionicframework.com/), [Angular](https://angular.dev/), and [Capacitor](https://capacitorjs.com/).
How the app is structured, and the rules for new code and tests, are described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Prerequisites

You need to have the following prerequisites

- Git
- Node.js 24.15 or later in the 24 line (see `.nvmrc`; `nvm use` picks it up). Angular 22 supports
  Node.js 22.22.3+, 24.15+ and 26+; odd versions such as 25 are not supported.
- `pnpm` (tested with version 10.33.0)
- Android Studio (if you want to work on the Android App)
- Xcode (if you want to work on the iOS App)

## Installing Dependencies

After cloning the repository, you need to install `pnpm` dependencies:

```shell
pnpm install --frozen-lockfile
```

### Updating Angular

Update Angular with `ng update`, which also runs Angular's migrations. With pnpm it needs a few
workarounds:

- `ng update` looks packages up with `npm`, which refuses this project because `devEngines`
  requires pnpm. `npm_config_force=true` lets it continue.
- When the installed CLI is older than the target version, `ng update` installs a temporary CLI
  inside the workspace and writes it into `pnpm-lock.yaml`. Run the target CLI with `pnpm dlx`
  and skip that step with `NG_DISABLE_VERSION_CHECK=1` instead.
- pnpm only installs versions that are at least seven days old (`minimumReleaseAge` in
  `pnpm-workspace.yaml`), so name versions that old explicitly.
- Update the packages whose peer dependencies follow Angular's major version in the same call.
- Each Angular major can raise its minimum browser versions; `ng build` then warns that browsers
  in `.browserslistrc` "fall outside Angular's browser support". Raise `.browserslistrc` and the
  native minimums with it (see "Supported platforms" in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).

```shell
NG_DISABLE_VERSION_CHECK=1 npm_config_force=true pnpm dlx @angular/cli@22.2.6 update \
  @angular/core@22.2.5 @angular/cli@22.2.6 @angular/cdk@22.2.6 angular-eslint@22.6.0
```

Optional migrations run with the installed CLI, e.g.
`pnpm exec ng generate @angular/core:self-closing-tags-migration`.

## Running tests

Run unit tests through pnpm. CI runs them with coverage:

```shell
pnpm test
pnpm test:coverage # as in CI; the HTML report lands in coverage/
```

`pnpm test:coverage` fails when a TypeScript file under `src/` has less than 80 % of its statements
or lines covered, or when no unit test loads it. New files need no list entry. Only the old code in
`tools/coverage-old-code.json` is exempt, and that list may only shrink: an entry that reaches 80 %
or no longer exists fails the run until it is removed, and `pnpm check:ratchets` fails a new entry.
New code in an old file needs tests, too: `tools/coverage-floor.json` holds how many statements of
each may lack one, and a run with more fails.
Spec files, `__tests__` folders and files without code of their own (only types, re-exports or an
`export default` value without functions) are skipped. The rules are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#coverage).

Unit tests run zoneless (the TestBed default), as the app does. Do not add
`provideZoneChangeDetection()` to a spec. Render with `await fixture.whenStable()` instead of
`fixture.detectChanges()`, so a value that changes without a signal or `markForCheck` fails in the
test, as it would in the app.

Let no case wait in real time where it need not: a second in one case is a second of every run. What
helps, all in `src/test-utils`:

- `useRunningClock()` (`fake-clock.ts`) in a describe lets the pauses of the app pass at once. A case
  awaits what comes after them as if it had waited. A case that moves the time itself uses
  `installFakeClock()` and `advance()`.
- `runFramesAtOnce()` (`frames-at-once.ts`) in a `beforeEach` runs animation frames without the
  screen, for cases that only wait until Ionic has drawn or an element takes the focus. What a
  `ResizeObserver` or an `IntersectionObserver` tells comes with real frames only.
- `stepFrames()` (`stepped-frames.ts`) in a `beforeEach` holds the frames back until the case lets one
  come, for what gathers all that happens between two of them; also later, in a case that began with
  `runFramesAtOnce()`. A frame that never comes stops Ionic in all cases after it, so never hold
  them back by hand.
- `drainMicrotasks()` lets promise callbacks run. A chain of `setTimeout(resolve)` does so too, but
  the browser holds each of them back for 4 ms.

What the app loads only when it needs it takes real time all the same: load it before the case
(`beforeAll`), or wait for what it brings, not for a number of frames.

Karma shows the specs in a window that lies on its side and is lower than most phones. Where a part
has media queries or sizes in `vw` and `vh`, `useScreen(390, 844)` (`src/test-utils/screen-size.ts`)
in its describe gives it the screen of a device.

Compare places in a page by their numbers. What `getBoundingClientRect()` gives has no properties of its
own, so `toEqual()` finds any two of them equal.

A part or a page that shows a running brew is tested on a `StandInSession`
(`src/test-utils/stand-in-session.ts`), which `provideStandIn()` gives to whoever opens a brew
session. The case says where the brew stands, what it offers and what is measured. Steps such as
`start()` and `stop()` do what a session does then, its event included; what the screen has asked for
is only noted, in `pressed`. `measuredBy()` gives the sources of a brew with some devices, `shotOf()`
a shot.

A part whose looks follow a rule, such as that nothing is cut with large text, is measured as it is
drawn. `DrawnPart` (`src/test-utils/drawn-part.ts`) puts it on a page of any width, with the words and
the fonts of the app, in German or English and in any size of text. The component of the case has
`drawn-part.scss` and the files of the tokens and blocks among its `styleUrls`. `SheetOnPhone`
(`src/test-utils/sheet-on-phone.ts`) opens a whole sheet on a phone of any size.

What a sheet of the new brew form does to the brew is tested on the whole form (`OpenedForm`), with
`DrawnSheets` (`src/app/brew/sheets/__tests__/drawn-sheets.ts`) as its `ModalController`: it draws
what an opener opens, which a case then taps, or swipes away with `close()`.

The specs run in Chromium, which leaves a field before it is moved or taken away, so that what is
typed there still counts. WebKit does not, and so no iPhone. `useSilentMoves()`
(`src/test-utils/silent-moves.ts`) makes Chromium as silent, for a case in which something moves while
somebody types.

Whether a rule walks through a long list once is asked with `countedReads()`
(`src/test-utils/counted-reads.ts`): it counts each entry that is taken out of the list, in whatever
way the rule does that.

In a git worktree, Angular keeps the build cache in the main checkout, so all worktrees share it.
Its entries are keyed by file content, but code instrumented for coverage contains the file path:
another worktree with the same file would report coverage under its own path, and new code would
show as "not loaded". A patch of `@angular/build` in `patches/` adds the path to the key of
instrumented code, and `pnpm test:coverage` first checks that the patch works
(`tools/tests/coverage-cache-key.test.mjs`). When `@angular/build` is updated, carry the patch over
with `pnpm patch`, or drop it once Angular keys instrumented code by path itself.

Run the linter. It also runs in CI. Existing errors are recorded in `eslint-suppressions.json`,
so only new errors fail. If you fix existing errors, shrink the file and commit it:

```shell
pnpm lint
pnpm exec eslint "src/**/*.ts" "src/**/*.html" "e2e/**/*.ts" --prune-suppressions
```

Do not regenerate the file with `--suppress-all` to hide new errors. Suppressions may only shrink;
freezing happens only in the separate commit of a newly enabled rule:

```shell
pnpm exec eslint "src/**/*.ts" "src/**/*.html" "e2e/**/*.ts" --suppress-rule <rule id>
```

`pnpm lint` also runs `pnpm lint:clones`: jscpd fails on any block of 60 tokens or more that occurs
twice in the folders of `.jscpd.json`, among them `src/stores`, `src/brew-session` and those of the
brew screens; test files and the older ones of these screens are left out. Move the shared part into
a function both use; add a new folder of new code to that file.

`pnpm lint` also fails on references to private notes in comments and test titles
(`tools/private-ids.mjs`): concept versions and frames, bundle names, names of people and dates of
notes. The repository is public, so a comment states its reason in its own words. Examples of what
the app shows stand in quotes. `tools/private-ids.json` lists the files that still hold some; its
numbers may only fall.

`pnpm check:ratchets` (also in CI) compares the file with the commit where the branch left
`origin/feature/redesign` and fails when a rule has more suppressions, unless that commit did not
report the rule as an error yet.

Every new component must be `OnPush`: `@angular-eslint/prefer-on-push-component-change-detection`
fails a component with `ChangeDetectionStrategy.Eager`, and the existing ones are suppressed.
`pnpm -s count:eager` prints how many are left (the sum of that rule's counts in
`eslint-suppressions.json`); state the number in every report of a migration step. It falls
only when a migrated component's suppression is pruned.

`pnpm lint` also runs Stylelint on `src/**/*.scss`: `font`, `font-size` and `line-height` must not use `px`
(use the `--bq-type-*` tokens, `rem` or `em`); an exception needs a
`stylelint-disable-next-line … -- <reason>` comment. Empty stylesheets and empty blocks fail as well
(drop the file and its `styleUrls` entry instead), and so do selectors that can never match:
`ion-slides` (gone since Ionic 7) and `.icon-inner` (inside the shadow root of `ion-icon`).

Old styling may only shrink. `pnpm check:ratchets` counts `!important` declarations, `style="…"` in
templates, `px` in `margin`, `padding` and `gap`, the lines of `src/app/app.scss` and the
`stylelint-disable` comments in SCSS, and fails when a count differs from `tools/style-ratchet.json`. When a count falls, lower it there in the same commit;
the file may not raise a value of the commit where the branch left `feature/redesign`.

### Browser end-to-end tests

Playwright runs user journeys against the real app in an emulated Pixel 7 (Chromium). The
accessibility, focus and announcement specs also run in an emulated iPhone 15 (WebKit), as VoiceOver
reads what Safari exposes. These run in CI.

The tests run against the development build in `www/browser`: build it with `pnpm run build`
first, and again after changing the app. Playwright serves the build on port 4300
(`e2e/tools/serve-build.ts`) and stops with a message when there is no build, when it is a
production build (the tests use Angular's development hooks such as `ng.getComponent`) or when a
file in `src` changed after it. Set `E2E_PORT` to use another port, e.g. to run two worktrees side
by side (`E2E_PORT=4310 pnpm e2e`).

```shell
pnpm exec playwright install chromium webkit # once
pnpm run build
pnpm e2e
pnpm e2e --repeat-each=5              # check a new test for flakiness
pnpm exec playwright show-report      # inspect traces and screenshots of failures
pnpm e2e:affected                     # only the specs of the areas changed since feature/redesign
TZ=UTC pnpm e2e:area @date --project='*-chromium'  # the date specs in UTC, as CI runs them
```

`pnpm e2e:affected` compares the branch, including uncommitted and new files, with
`origin/feature/redesign` and runs the smoke test plus the specs of the changed areas; it passes
further options on to Playwright. The areas of the specs and of the source folders are listed in
`e2e/tools/areas.ts`; a changed file outside those folders (shared components, styles,
translations, test support) runs the full suite. A new spec needs an entry there, which
`pnpm test:e2e-tools` checks in CI.

CI runs the suite in Berlin time and, in Chromium, the specs tagged `@date` in
`e2e/tools/areas.ts` in UTC as well; the nightly run covers the full suite in UTC
(`TZ=UTC pnpm e2e --project='*-chromium'`). Tag a spec `@date` when it reads or shows a date or
time, a bean's age, a sort by date, the daily statistics or an Excel file. `pnpm test:e2e-tools`
fails for a spec with a typical date hint (for example `support/local-time.ts` or a
`DD.MM.YYYY` text) that lacks the tag.

- Import `test`/`expect` from `e2e/fixtures.ts`. Each test starts with empty storage, `en-US`
  locale and no permissions. Page errors, console errors and requests leaving the app fail the
  test; mock required external calls with `page.route`.
- Locate elements by role and accessible name and assert what a user can observe. Avoid CSS
  selectors and fixed waits.
- Only the overlay on top is in the accessibility tree: the page and every dialog below it are
  inert and aria-hidden until it starts to close. Role locators therefore find only the top
  dialog's controls; `includeHidden: true` reaches one below it on purpose.
- Toasts and loading messages are announced from a visually hidden live region
  (`.cdk-live-announcer-element`), which holds their text for a while, so `getByText` finds a
  toast's text twice. Use `toast()` from `e2e/support/toast.ts`.
- Lists render only the rows near the screen (`app-virtual-list`, see `docs/ARCHITECTURE.md`):
  a row out of sight is not in the page. Find a list by `VIRTUAL_LIST` and scroll it with
  `scrollToEnd()` from `e2e/support/virtual-list.ts`; the scroller is the `ion-content` around
  it. Each row is a `listitem` with `aria-setsize` and `aria-posinset` of the whole list.
- Use synthetic data only; never real user exports. Traces and screenshots are uploaded as CI
  artifacts.
- In WebKit, Tab passes over buttons and links as in Safari; press `tabKey(page)` from
  `e2e/support/keyboard.ts` to move focus like a keyboard user.
- Browser emulation does not replace testing on a real device (BLE, NFC, camera, filesystem).

#### Test API

Roles and accessible names are the interface between the app and its tests: a screen may change
its markup and styles freely as long as they stay. `pnpm lint` checks `e2e/` with
`eslint-plugin-playwright` and fails new CSS locators, fixed waits, forced clicks, element handles
and unawaited Playwright calls; the existing ones are frozen in `eslint-suppressions.json`. A
locator by tag or class that a test still needs lives in `e2e/support`, next to the screen's other
helpers, until the screen gives the element a role and name.

A brew is run through `e2e/support/brew-form.ts`, the only file with the names of the buttons for it:
`openAddBrew()` opens the form, `expectBrewFormOpen()` waits for one that opens another way, and
`startBrew()`, `finishBrew()`, `resumeBrew()`, `resetBrew()`, `openLiveView()` and `leaveLiveView()`
each wait for what the tap leads to. Where a test has to look at a button itself, `startButton()` and
its siblings give it.

`expectScreenContract(page, { heading, items })` from `e2e/support/a11y-contract.ts` checks the
view on top against the contract every screen keeps, and runs axe on it, which must find nothing:

- exactly one level-1 heading, the screen's name;
- each entry of a list is a `listitem` of a `list`, with a button "Options for <name>";
- a chip that does something is a named button reached with Tab (`chipButton`); a chip that only
  shows information has no role;
- whatever opens and closes (`aria-expanded`) is a button.

The rules are pure functions in `e2e/support/a11y-contract-rules.ts`, tested by
`e2e/a11y-contract.check.ts`. Call it in the list test of a new or redesigned screen.

#### The brew form that is built anew

The form of a brew, its live view and the page of the barista mode are being built anew beside those
of today, in `src/app/brew/brew-form/` and the folders that `BREW_PARTS` in `eslint.config.mjs`
names. An app holds one of the two forms and never both, and its build decides which: only
`src/app/brew/brew-screens.ts` says which screens the app opens, and the configurations `new-brew`
of `angular.json` take `brew-screens.new.ts` in its place. In the same way
`src/components/parameter/form-preview.ts` says which form the page of the fields previews. The app
has no switch, and nothing of the swap is left once the form of today goes (R6).

| To                                                      | Command                                                         |
| ------------------------------------------------------- | --------------------------------------------------------------- |
| look at the new form                                    | `pnpm exec ng serve --configuration new-brew`                   |
| run the browser tests on it                             | `pnpm run build:new-brew`, then `E2E_BREW=new pnpm e2e`         |
| run the unit tests of whole brews and of the form on it | `pnpm test:new-brew`                                            |
| put it on a phone or measure it                         | `pnpm run build:new-brew:release`, which writes into `www`, too |

In a browser, which has no Bluetooth, a brew is recorded with readings that are made up
(`src/brew-session/made-up-readings.ts`), and these devices count as connected.

A new part of the form is a component with data as its inputs and `told` as its output, the rule
that makes this data in a file beside it, one line in `BrewFormView` and its place in
`brew-form.component.html`. A new sheet is a name in `BrewSheet`, a file in `src/app/brew/sheets/`
that exports `open`, and one line in `brew-form-sheets.ts`. A chooser only tells `BrewEntryEditor`
what was chosen: once it has closed, what that has changed is shown by itself. Whatever chooses
without a sheet calls `BrewFormSheets.tellOfChoice()`. A spec has the whole form on a stand-in
for its session with `OpenedForm`, and its brew alone with `HeldBrew`
(`src/app/brew/brew-form/__tests__/`). What is stored of a brew, and what follows, is tested with
the storages of the app: `new BrewSaveHarness(NewBrewForm)` has the new form in any build, on a
`BrewingSession` that does what the keys of the bar ask for.

The unit tests of whole brews and of the form, and the browser tests, hold for both forms.
`WAITING_SPECS` and `WAITING_BROWSER_SPECS` in `e2e/tools/new-brew.ts` name those that the new form
cannot pass yet; whoever builds what one of them asks for lets it run there as well, so both lists
only get shorter. A browser test for the new form alone ends in `.new.spec.ts`. The web server of
the browser tests refuses a build that holds a part of the other form; `PARTS` in the same file
names them, so a new folder that only one of the two forms uses belongs there.

The unit tests reach a field by the name that it has in the form of today; `NewBrewFields`
(`src/test-utils/new-brew-fields.ts`) knows how the new form names it and how it is worked there,
and fails with a word for what is still to be built.

#### Accessibility baseline

`e2e/accessibility.spec.ts` runs axe (WCAG 2.2 AA and best practices) on the main areas in light
and dark. Known violations are listed per area and theme in `e2e/accessibility-baseline.json` as
`<rule id> | <selector>`. Like the lint suppressions, the file may only shrink. Entries are added
only in the own commit of a newly checked rule, or when a known violation moves (see below):

- A violation not in the baseline fails the test. Fix it rather than adding it.
- A baseline entry that no longer occurs fails the test as well ("please remove from
  `e2e/accessibility-baseline.json`"), so a fixed issue cannot return unnoticed.

After fixing violations, or when a markup change moves a known violation to a new selector,
regenerate the file and review the diff before committing:

```shell
A11Y_UPDATE_BASELINE=1 pnpm e2e e2e/accessibility.spec.ts --project=pixel-7-chromium
git diff e2e/accessibility-baseline.json
```

axe cannot check everything; the screen reader acceptance on a device is still required.

#### Announcements

Status messages that should be spoken without moving focus, such as toasts and loading messages,
go through `Announcer` (`src/services/a11y/announcer.service.ts`), not through live regions of
their own. A second live region makes screen readers speak a message twice, and VoiceOver ignores
live regions outside an open dialog unless they are stacked above it.

A toast that says what was done stays 4 s, one with "Undo" 8 s, one with two keys 20 s, a long text
90 ms for each letter; while VoiceOver or TalkBack is on at least 7 and 15 s
(`@capacitor/screen-reader`, read once at start and kept current through its `stateChange` event by
`ScreenReaderState`, `src/services/a11y/screen-reader-state.service.ts`; native only). It never goes
from under a finger, the mouse or the focus, and its time stands still while a newer one lies over it.
An error (`showErrorToast()`) stays until it is closed
and is the only one that is announced at once. `src/services/toast-place.ts` keeps all of them 12
above the tab bar, a "+", the foot of the page or dialog on top and the keyboard.

The spoken brew values (text to speech on iOS and Android: weight every
`text_to_speech_interval_rate` ms, time every `text_to_speech_brew_time_interval` s, brew start and
end, each with its own switch;
`src/services/textToSpeech/text-to-speech.service.ts`) take one of three ways:

|                            | Screen reader off                     | Screen reader on                                          |
| -------------------------- | ------------------------------------- | --------------------------------------------------------- |
| iOS                        | `@capacitor-community/text-to-speech` | VoiceOver, through `ScreenReader.speak`                   |
| Android                    | `@capacitor-community/text-to-speech` | TalkBack, from the live region of `Announcer` (assertive) |
| Browser (web build, tests) | `speechSynthesis`                     | `speechSynthesis` (the state is not known there)          |

- `BrewVoice` (`src/components/brews/brew-voice.ts`) says the weight (needs a scale or a machine that
  weighs), the time and the brew start and end; `BrewFeedback.follow(session, mode)` begins it, and it ends
  with the session. The time comes from the ticks of the clock (`brewTimeToSay`), also without a scale,
  so the time said is the one shown and falls on the multiples of the interval. The weight has one
  decimal; "Speak whole grams" drops it, as the Android voice service needs noticeably longer for a
  decimal (`spokenWeight` in `speech-options.ts`). Before the brew the weight on the scale is
  said (`onScale` of `readings.latest()`), to weigh the beans; while it runs the one that counts for it
  (`counted`): that of a Meticulous, not of the scale beside it, nothing that the user ignores or the
  filter refuses, and no cup in the wait for a machine.
  `spokenWeight` also writes the decimal separator of the app language (German "18,3"). Settings of
  "Speak the brew time only" are moved to the switches by `migrateSpeechSettings`.
- Values never pile up: a weight or time due while the last one is still said replaces the one
  waiting (`enqueueAnnouncement`), in the native queue and in the live region; other messages are
  all said, in order.
- The native plugin gets the app language as a BCP 47 tag (`zh_TW` → `zh-TW`). Without a voice for
  it (`isLanguageSupported`), it speaks in the system language (`navigator.language`). A failed
  call is skipped and logged once, without the text or device details. `end()` calls its `stop()`.
- Rate and pitch keep the scale of the settings sliders, which was the scale of `speechSynthesis`
  (rate 0.1–10, pitch 0–2). Android takes them as they are. On iOS the plugin maps the rate
  differently from WebKit (`adjustRate` in its iOS source against `mapSpeechRateToPlatformRate` in
  WebKit), so `pluginSpeechRate` converts it (`speech-options.ts`) and iOS sounds as before. Pitch
  is kept within 0.5–2, where both platforms follow it; the settings default of 3 was spoken as 2
  before, too.
- Android never calls the screen reader plugin's `speak`, which starts a new TTS engine on every
  call. TalkBack reads from the app's one live region; `Announcer` drops the same text within
  `REPEAT_WINDOW_MS` (2 s), so an unchanged weight is heard every 2 s instead of every interval,
  while a changed weight is announced at once.
- A screen reader taking over during a brew stops what the app's own voice still has to say.
- The plugin's Android `stop()` (8.0.2) cleared the pending requests without settling them, so a
  `speak` cut off by the next one (`QueueStrategy.Flush`) or by `stop()` stayed in the Capacitor
  bridge until the app restarted. `patches/@capacitor-community__text-to-speech@8.0.2.patch`
  resolves them, as iOS does (`didCancel`). After a plugin update, check whether the patch is still
  needed; a changed patch changes the plugin path in `capacitor.settings.gradle` and `ios/App/CapApp-SPM/Package.swift`
  (`pnpm exec cap sync android` and `… ios`).
- The plugin binds the system TTS service when Capacitor loads it at app start (`load()` creates
  `android.speech.tts.TextToSpeech`), for every Android user, also with text to speech off; the
  plugin cannot start it later. Depending on the device this starts the TTS engine's process.
  Start time and memory have to be checked on a device.

VoiceOver announcements carry no queue attribute and TalkBack gets them assertive, so a new one
cuts off what the screen reader is still speaking. That keeps the weight current, but has two
costs:

- The time and "brew started" go through `speakInFull`, which holds back the weight for
  `SCREEN_READER_HOLD_MS` (1.5 s) so they are heard in full. At a slow speaking rate they can still
  be cut off.
- During a brew, an announcement every 250–1000 ms also cuts off what the screen reader reads while
  the user navigates (the focused element, the stop button) and messages from `Announcer`. Turning
  text to speech off ends both.

`ScreenReaderState` reads the state again on every return to the foreground, as `stateChange` can
get lost while the screen reader is switched in the system settings. Whether announcements are cut
off or dropped, whether the time is heard in full, and whether the native voice is heard with the
silent switch on, have to be checked on a device.

#### Native plugins

The app runs as the `web` platform, so Capacitor plugins use their web implementations and
`platform.is('capacitor')` branches are skipped. The `native` fixture (`e2e/support/native.ts`)
sits at the plugin boundary, below all app code; nothing of it is part of the app build.

- Every test attaches a `native-calls` trace to the report: Capacitor plugin calls and reads of
  Cordova plugin globals (`ble`, `TTS`, …).
- Mock a Capacitor plugin only when a journey needs it, before `page.goto`, typed against the
  plugin's interface. Throw `NativeError` to simulate cancellation or a denied permission;
  `native.emit()` fires plugin events and `native.activeListeners()` checks listener cleanup.

  ```ts
  await native.mockCapacitor<CameraPlugin>('Camera', {
    getPhoto: () => {
      throw new NativeError('User denied access to camera');
    },
  });
  ```

- A mocked plugin has no defaults: a call without a handler is rejected and fails the test.
- Cordova plugins (e.g. BLE) are globals and can be replaced the same way once a feature needs
  it. Flows guarded by `platform.is('capacitor')` are not reachable in the browser.
- Browser tests prove how the app reacts to plugin results. They do not prove real Bluetooth
  devices, native storage/SQLite, file system paths, OS permission dialogs, background timing or
  plugin behavior on Android/iOS; check those on a device for the relevant feature.

#### Device ports

Capacitor plugins mostly need no port: unit tests replace them through a token like
`THEME_PLUGINS` or `SCAN_PLUGINS`, and E2E tests through the `native` fixture above. Cordova
plugins are globals, so each gets a port; BLE follows with the brew session. NFC keeps its port
although its plugin (`@capgo/capacitor-nfc`) is a Capacitor plugin: the adapter holds the rules
of a reading session that every caller would otherwise repeat.

- `NFC_PORT` (`src/services/ports/nfc-port.ts`) is the app's only way to NFC. Its default,
  `CapacitorNfcAdapter`, is the only code that calls the plugin. The plugin keeps an event that
  finds no listener and hands it to the next one, so the adapter keeps its listeners for the
  lifetime of the app and passes events only to the reading or writing that runs. Failures
  arrive as a `PortResult`; messages and explanations stay with the caller ("Scan pack", "Code
  for the tin").
- Unit tests provide `FakeNfcPort` (`src/test-utils/`, not part of the app build) for
  `NFC_PORT`. The contract in `src/test-utils/contracts/nfc-port.contract.ts` runs against the
  fake and against the adapter over a plugin stub, so both answer alike.
- E2E tests fake `CapacitorNfc` and `CameraPreview` with the `native` fixture and choose the
  platform by the user agent (`e2e/bean-scan.spec.ts`). Reading real tags, the Android reader
  mode beside the camera and opening the app from a tag are checked on a device (see
  [Device tests](#device-tests)).
- A tag of our `NDEF_DISCOVERED` filter (AndroidManifest) reaches the app also when "Scan pack"
  is closed or the app was not running: `MainActivity.onNewIntent` turns it into a `VIEW`
  intent, which the App plugin hands to `appUrlOpen` like any other link. On iOS the system
  opens the tag's universal link.

### Synthetic test data

`e2e/support/synthetic-data.ts` generates the data of a long-time user: 1,000 beans (about 40 %
archived, a quarter of them blends), seven preparation methods (espresso and filter, two of them
archived), four grinders, three waters and any number of brews over five years, with ratings,
notes and references to the beans, grinders, tools and water in use at the time. The same seed
and end date always produce the same data. Field names and stored values follow the model
classes; `src/test-utils/__tests__/synthetic-data.spec.ts` compares them with real instances, so
a model change that the generator does not follow fails the unit tests.

The data is that of an installation whose data migrations have all run: every entry carries the
change info (`created_at`, `updated_at`, `rev`, `updated_by`) that the change info migration
fills in for entries from before change tracking, and the settings hold the user profile of an
existing installation. The unit test runs the app's start-up update check and
`fillMissingChangeInfo()` against the data, so a new migration or change info field that the
generator does not follow fails it. Device id, deletion journal and attachment manifest are not
generated; they belong to one installation and the app creates them itself.

To get a backup file that the app imports under Settings > Import:

```shell
pnpm generate-test-data --brews 15000   # dist/test-data/Beanconqueror-15000-brews-seed-1.zip
pnpm generate-test-data --brews 7000 --seed 2 --end-date 2026-11-01 --out /tmp/backup.zip
```

`--file-references` adds photo and flow profile paths without the files, to check how the app
handles missing files. Without `--end-date` the data ends at the current full hour.

The command runs the TypeScript file directly in Node. That needs Node 22.18 or later (23.6 or
later in the 23 line), such as the Node 24 from `.nvmrc`; older versions cannot load the file.

### Screenshot comparison

A rebuild that must not change how a screen looks is checked with pictures taken before and after
it (`e2e/screens/*.screens.ts`, `playwright.screens.config.ts`). The pictures depend on the
machine's fonts and graphics, so they stay outside the repository and outside CI; take both sets
on the same machine and build type:

```shell
pnpm run build
SCREENS_DIR=/tmp/screens pnpm e2e:screens --update-snapshots   # before the change
SCREENS_DIR=/tmp/screens pnpm e2e:screens                      # after it: fails on any pixel
```

### Performance budgets

`pnpm e2e:perf` measures the app with 7,000, 15,000 and 30,000 brews
(`e2e/perf/large-data.perf.ts`) and fails when a value exceeds its budget in
`e2e/perf/budgets.ts`; `PERF_TIERS=50000 pnpm e2e:perf` measures other numbers of brews without
budgets. `e2e/perf/baristamode.perf.ts` measures the barista mode's start, shot list and
statistics only when `PERF_SHOTS` is set, so a plain run and the nightly run leave it out until
its budgets are confirmed: `PERF_SHOTS=10000,30000 pnpm e2e:perf` checks 10,000 and 30,000 shots
against their budgets, other numbers (`PERF_SHOTS=50000`) only measure. A run takes several minutes,
so it is not part of `pnpm e2e` or CI; run it before and after changes to storage, lists,
statistics, start-up or backups.

- It runs the production build (`ng serve --configuration production`) in an emulated Pixel 2 XL
  with the CPU throttled 4x (`Emulation.setCPUThrottlingRate`) as an approximation of an older
  Android phone. `PERF_CPU_THROTTLING=1` turns throttling off; budgets are only checked at 4x.
- The data is written into the app's IndexedDB before the app starts, as on an existing
  installation. All data migrations are marked as applied and the entries carry their change
  info, so the start includes the migration check but no migration. The import writes entries
  that already have their change info as well. The import test goes through Settings > Import with the generated ZIP.
- Measured: start until the home screen is interactive, opening the brew list and scrolling it
  300 screen heights (time per screen height scrolled, slow frames, longest frame), search in the brew list,
  opening the brew form from Home (until its fields show and the main thread is quiet, and the
  longest frame from the tap), opening the bean list
  (also sorted by last use), opening its sheet "Sort and filter" (also its longest frame),
  deleting a bean with 200 brews, deleting the grinder with the most brews, deleting the water with the most brews, statistics with the brew charts, the bean page of the statistics (in the period and the available beans) and the table of the brews per day over all time, export (from the tap until the app hands the ZIP to the
  browser; the test waits for the download at most 10 s beyond the budget) and import (from the moment the app gets the file until the success message).
- Saving a new and an edited brew (from the tap on Save until the toast and a quiet main thread)
  is measured with every tier but has no budget yet; its `PERF` lines (`brew save`, `brew edit`)
  set it once there are runs on an idle machine. `work` of `brew save` leaves out the form's fixed
  50 ms before it stores.
- Changing the preparation or the grinder in the open brew form, which starts with the values of
  the last brew, is measured with every tier as well (from the tap that takes the choice until its
  chooser is gone and the form is quiet; `preparation change`, `grinder change`). No budget yet.
- `e2e/perf/transitions.perf.ts` measures transitions between screens with 30,000 brews: from the
  tap until the next screen is shown and quiet, and the frames in between (longest frame, frames
  over 50 ms; `measureTap` in `perf.ts`; the first frame runs from the tap itself). Today: switching
  between the tabs after each was built once, the grinder form and the grinder detail. No budgets
  yet; they follow from the first runs on an idle machine.
- The production build fails when the initial bundle (main script and styles) grows more than
  20 % over 3,701,650 bytes, measured on 2026-12-18, and warns at 10 % (`budgets` in
  `angular.json`). Set both again from a new measurement when the bundle shrinks.
- `e2e/perf/live-graph.perf.ts` measures the live graph while a brew runs, in the brew form and
  maximized: the browser build simulates a value every 100 ms after the timer starts, and two
  30 s windows record frame times, long tasks and how long the graph showed old values
  (`LIVE_GRAPH_BUDGETS`). Run it alone with `pnpm e2e:perf e2e/perf/live-graph.perf.ts`.
- The same spec measures the start that opens the live view by itself, also with milliseconds, and
  the way back into the form after "Done" (`live view …`, `-g "live view"` runs them alone): from the
  tap until the view draws the first reading, the longest frame, the long tasks and the longest time
  the view then shows old readings. No budgets yet, but a run fails when a reading of the simulation
  is missing in the saved brew.
- The longest frame and the frames over 50 ms are those from the tap until it has settled. The start
  into the live view, the way back and a changed field also count the frames of the quiet second
  after it: there the drawing begins only once the content is shown, and holds up frames with work
  too short for a long task. `e2e/perf/measure-tap.perf.ts` checks the measuring itself on a page
  whose frames are known.
- The charts of the statistics and of the barista statistics are cards of text and CSS: they count
  as drawn when their cards are shown and the main thread is quiet.
- Fixed waits of the app (the search field's 750 ms debounce and 250 ms before the export
  download) are taken off before a value is compared with its budget
  (`FIXED_DELAYS` in `budgets.ts`), so budgets and their reserve cover the app's work. The
  `PERF` lines show both, e.g. `settled` and `work` for the search.
- Times come from the page's own clock: from navigation start, the tap or the file input's
  `change` event until the page itself sees the result, checked every frame, so Playwright's
  round trips and polling are not part of them. "Settled" means the content is on screen and the
  main thread had no long task for one second. Every value is printed as a `PERF {…}` line.
- Times depend on the machine and on what else runs on it. The budgets are set on an Apple M2 Max
  (see `budgets.ts`). Run on an otherwise idle machine: no other test runs (also not `pnpm e2e` or
  `pnpm test` in another worktree), builds, emulators or indexing, and a laptop on power. Other
  load slows the throttled page down further; with parallel test runs values were up to 2.3 times
  the median on a quiet machine (the longest frame almost five times) and failed their budgets.
  Before and after each measurement the run checks how busy the machine is (`machineBusy` in the
  `PERF` lines, percent of all cores); above 30 % it prints a `PERF-WARNING`, and a failed budget
  mentions it.
- Look at a few runs before judging a change (the `grep` also keeps the warnings):

  ```shell
  pnpm e2e:perf --repeat-each=3 | grep '^PERF'
  ```

When a budget fails, run again on an idle machine and compare with a run of the previous commit on
the same machine before concluding that the change made the app slower. When a change makes the
app faster, lower the budget. Raise a budget only with a reason in the commit message. `budgets.ts`
notes the measured values and their spread the budgets are based on.

### Comparing versions

`e2e/perf/key-metrics.perf.ts` measures key figures without budgets, so that versions can be
compared: the start, the brew form for a new and for an existing brew (from the tap until the form
is shown and the main thread is quiet) and opening Brews, Beans, Preparation methods, Grinders,
Water, Statistics, Settings and Profile, with 7,000, 15,000 and 30,000 brews. It is left out of `pnpm e2e:perf` and the nightly run;
`PERF_KEY=1 pnpm e2e:perf e2e/perf/key-metrics.perf.ts` runs it alone. The same specs run
against another production build: `PERF_WWW=<worktree>/www` serves that build instead of
`ng serve` (`e2e/perf/serve-www.mjs`). `scripts/perf-compare.sh` builds each version in its
own worktree (a git ref gets a detached worktree next to this one) and runs the specs
against each in turn per round:

```shell
scripts/perf-compare.sh --repeat 3 --tiers 7000,15000,30000 \
  release=develop redesign=origin/feature/redesign other=../path/to/worktree
```

It writes the logs, `perf.jsonl` (each `PERF` line with its label and round) and `summary.tsv`
(medians) to `test-results/perf-compare/<time>`. Differences to 8.8.2 (`develop`):

- 8.8.2 has Preparation methods and Grinders as tabs and opens Water, Statistics and Settings
  from the side menu; the redesign opens them from the Profile tab. The time starts with the tap
  on the tab or entry, so opening the menu or the Profile hub is not part of it. 8.8.2 has no
  Profile page.
- The same data set seeds both: 8.8.2 knows the first 15 data migrations, the rest are ignored,
  and the settings mark the welcome and analytics questions as answered, so no dialog opens.
- The specs use plain Playwright without the e2e harness, whose checks are written for the
  relaunch; requests leaving the app are blocked and page errors are printed as `PERF-WARNING`.

### Measuring on a Pixel 2 XL

Browser throttling only approximates an older phone; the reference device is a Pixel 2 XL.
Measure the same flows there:

1. Build the production web bundle into a debug app (debug builds allow WebView debugging):
   `pnpm run -- build --configuration production && pnpm run -- cap run android`.
   Use an installation without personal data: the import replaces all data.
2. Generate the data and copy it to the phone:
   `pnpm generate-test-data --brews 15000`, then
   `adb push dist/test-data/Beanconqueror-15000-brews-seed-1.zip /sdcard/Download/`.
3. In the app, open Settings > Import and pick the file. Note the time until "Import successful".
4. Enable USB debugging on the phone, open `chrome://inspect` in desktop Chrome and click
   _inspect_ on the Beanconqueror WebView. Keep CPU throttling in the Performance panel off.
5. Record each flow separately:
   - Start: _Record and reload_ in the Performance panel (WebView start without the native
     splash screen); stop when the home screen shows the brew count. For the native cold start,
     `adb shell am force-stop com.beanconqueror.app` followed by
     `adb shell am start -W -n com.beanconqueror.app/com.beanconqueror.MainActivity` prints
     `TotalTime`. It ends with the app's first frame, which the splash screen holds back until
     the app hides it: once the start page is rendered (or a dialog of the start opens, at the
     latest after 20 s, `StartSplashService`), so the value includes the web start up to the
     start page.
   - Brews tab, then scroll down about 300 screens (the distance `pnpm e2e:perf` measures).
   - Search for `syrupy` in the brew list (the word occurs only in brew notes).
   - Beans tab; Profile > Statistics, then the page Brews.
   - Settings > Export.
6. Read the long tasks (red corners in the Main track), the Frames track (dropped frames) and the
   time until the screen is complete. Note app version, data set and values together with the
   `pnpm e2e:perf` values of the same commit. The search on the phone includes the app's fixed
   wait (`FIXED_DELAYS`), so compare it with `settled` in the `search` line, not `work`. The
   250 ms before the export download only exists in the web build, so compare the export with
   `work` in the `export` line.

### Device tests

`pnpm e2e:device` measures start, lists, saving a brew, export and import automatically on a
phone connected over ADB (`e2e/device/`, `playwright.device.config.ts`). It is not part of
`pnpm e2e`: the specs end in `.device.ts`. Use a phone without personal Beanconqueror data: the
run deletes the app's data.

1. Enable USB debugging, connect the phone (`adb devices`; with several devices set
   `ANDROID_SERIAL`), unlock it and keep the screen on during the run. While the lock screen
   shows, the app is not shown and its WebView draws nothing, so the run stops with a message
   before each start if the lock screen is there.
2. Build the app with the production web bundle (needs JDK 21 as `JAVA_HOME` and the Android
   SDK), the debug build, the release build or both:

   ```shell
   pnpm e2e:device:build           # debug
   pnpm e2e:device:build:release   # release (build type measure)
   ```

3. Run the measurements (several minutes; `ANDROID_HOME` or `ADB` must point to `adb`), then
   remove the app again:

   ```shell
   pnpm e2e:device | grep '^DEVICE'
   DEVICE_TIERS=7000 DEVICE_RUNS=3 pnpm e2e:device   # one data set, three runs
   DEVICE_BUILDS=release pnpm e2e:device             # the release build
   DEVICE_BUILDS=debug,release pnpm e2e:device       # both, alternating
   adb uninstall com.beanconqueror.app
   ```

`pnpm e2e:device live-graph` (`e2e/device/live-graph.device.ts`) takes the measurement of
`e2e/perf/live-graph.perf.ts` on the phone: the live graph in the brew form and maximized while
the browser's simulation feeds it (the test hides Capacitor from Ionic's platform detection for
this, so no scale is needed), two 30 s windows each, `DEVICE_RUNS` runs (default 3) after a
warm-up run. It also takes the start that opens the live view by itself, without and with
milliseconds, and the way back into the form after a brew of 30 s; `-g "live view"` runs these
alone. Their brews are saved to count the readings, and a lost reading fails the run. No budget is
checked: the `DEVICE` lines are the baseline for changes to the graph.

Three more specs check what only a phone shows; they pass or fail instead of measuring:

- `pnpm e2e:device keyboard` (`e2e/device/keyboard.device.ts`): a field in the lower part of the
  brew form is focused, and once the on-screen keyboard is open the field lies above it.
- `pnpm e2e:device scale` (`e2e/device/scale.device.ts`): what a brew does with a real scale, see
  [below](#device-test-with-a-scale).
- `pnpm e2e:device update` (`e2e/device/update.device.ts`): the update over the installed previous
  release. It removes the app, installs the debug build of the last release tag, writes data as
  8.8 stores it, then installs the new debug build over it with `adb install -r`. Every bean,
  brew, grinder, preparation and water is still there afterwards, the data updates have run and
  the WebView's origin is the same. Build the previous release once in a worktree of its tag
  (same debug key, so the update is allowed) and name its APK; without `DEVICE_APK_PREVIOUS` the
  spec is skipped:

  ```shell
  git worktree add --detach /tmp/bq-previous v8.8.2
  cd /tmp/bq-previous && pnpm install --frozen-lockfile && pnpm exec ng build --configuration production \
    && pnpm exec cap sync android && cd android && ./gradlew assembleDebug
  DEVICE_APK_PREVIOUS=/tmp/bq-previous/android/app/build/outputs/apk/debug/app-debug.apk pnpm e2e:device update
  ```

The release build is the build type `measure` in `android/app/build.gradle`: the `release`
build type (R8, resource shrinking) signed with the debug key, so no release key is needed. The
test needs WebView debugging, which only debug builds switch on by themselves. The measure build
gets its own `capacitor.config.json` with `android.webContentsDebuggingEnabled` (generated from the
synced one by the Gradle task `measureCapacitorConfig`); the synced file and the `debug` and
`release` builds stay as they are, and nothing in the app's code changes. Store builds use
`release`, so the setting cannot end up in them, also not by a forgotten `cap sync`. The measure
build is not debuggable, like the store build, so `run-as` does not work for it (see storage
below).

How it works:

- The run installs `android/app/build/outputs/apk/debug/app-debug.apk` or
  `android/app/build/outputs/apk/measure/app-measure.apk` (`DEVICE_APK_DEBUG` and
  `DEVICE_APK_RELEASE` for other files) and touches only the package `com.beanconqueror.app`.
  Both are signed with the same debug key, so `adb install -r` switches between them and keeps
  the app's data.
- Playwright connects to the app's WebView with `chromium.connectOverCDP`: with WebView debugging
  on, the app opens the DevTools socket `webview_devtools_remote_<pid>`, which `adb forward` makes
  the local port `DEVICE_CDP_PORT` (default 9333). Playwright's experimental `_android` API is
  not used: it installs driver apps of its own on the phone.
- Per data set (`DEVICE_TIERS`, default 0, 7,000 and 15,000 synthetic brews, each with 1,000
  beans) the app's data is deleted and the app started once. A plain file of the app then takes its
  place in the WebView, so that the app cannot store anything over the data; the data set is written
  into the app's IndexedDB as in `e2e/support/seed.ts`, and the app is stopped. The generated backup
  ZIP is copied into the app's external files directory for the import.
- Each run (`DEVICE_RUNS`, default 5) starts the app cold twice (`am force-stop`, caches kept):
  start, memory, brew list and saving a new brew; then start, bean list, export and import. The
  import puts the data set back for the next run.
- `DEVICE_BUILDS` (default `debug`) picks the builds. With several, the runs alternate (debug,
  release, debug, release, …), so a slow drift of the phone (temperature, background work) hits
  every build alike; the app is installed again at every switch. Every build first gets a
  warm-up run (run 0): its lines carry `"warmup": true` and are left out of the evaluation.
- Before and after each run the thermal status (`dumpsys thermalservice`, 0 = none) and the
  battery and skin temperatures are recorded (`thermal before`, `thermal after`). Runs with a
  thermal status above 0 or a clearly warmer phone are not comparable.
- The app is already running when the test connects, so the recording of `e2e/perf/perf.ts` is
  installed right after connecting, and times come from the page's clock as in `pnpm e2e:perf`.
  The start counts from the WebView's navigation start (`visible`, like `startVisible` in the
  budgets) and from `am start` (`fromLaunch`, device clock, including the native start and the
  splash screen). `shownOnConnect: true` means the home screen was complete before the test
  connected; that value is too late.
- The test disturbs the cold start as little as it can: the lock screen is checked before the
  start, and the wait for the app process and its DevTools socket runs in one shell on the phone
  (`pidof` and `/proc/net/unix` every 50 ms, about one short process per check) instead of one
  ADB call per check. What remains is that loop until the socket exists, the `am start -W` that
  waits for the first frame, and the DevTools connection itself, which enables a few domains in
  the WebView while the page still loads. These costs are the same for every build.
- The test answers two native dialogs, so the flows run without a person: the share sheet after
  the export (the export counts until the app opens it, like the download in the browser) and the
  file picker of the import (it returns the copied ZIP). Storage, file system and the other
  plugins are the real ones.
- "Save brew" counts until the transaction that writes the brews has completed (`written`) and
  until the form has closed (`closed`). Memory is `dumpsys meminfo` of the app process and of its
  WebView renderer (a separate process: the `sandboxed_process` of the current WebView package
  that the app started, from `dumpsys activity services`) plus the JavaScript heap, as it is
  (`jsHeapUsedKiB`) and after a garbage collection (`jsHeapAfterGcKiB`,
  `HeapProfiler.collectGarbage`). The collection runs after the process sizes are read; the step
  after a memory line starts with a clean heap, in every build alike.
- Storage is the size of the WebView's IndexedDB directory and of all private app data
  (`run-as`, debug build only) and the usage the WebView reports for the app's origin
  (`originUsageKiB`, `navigator.storage.estimate()`, both builds).
- Every value is printed as a `DEVICE {…}` line with `build`, `brews` and `run`. No budget is
  checked: the budgets are set for the throttled browser.

#### Device test with a scale

`pnpm e2e:device scale` plays brews with a real scale. It needs a phone with Bluetooth on and,
switched on beside it, any scale the app knows; nobody has to be there. Only a Futula cannot be used,
as it says nothing while its weight stays the same. `DEVICE_SCALE` is a part of the name the scale
shows in the search, so that no other one is connected; without it the spec is skipped. A run takes
about seven minutes:

```shell
DEVICE_SCALE=lunar pnpm e2e:device scale
DEVICE_SCALE=lunar pnpm e2e:device scale -g background                        # single tests
DEVICE_SCALE=lunar pnpm e2e:device scale --repeat-each=3 | grep '^DEVICE'     # three runs, the numbers
```

- The scale is searched and connected in the settings, as a user does it. Each test then starts the
  app anew, with fresh data and the settings it needs, so it also runs alone.
- A run plays one build, `DEVICE_BUILDS=release` the release build. To compare two, run it once with
  each: `DEVICE_APK_DEBUG` and `DEVICE_APK_RELEASE` name their files.
- It fails where something is not as it has to be: without a brew the scale stays connected and is read;
  a brew stores each reading with its weight and time, also when the connection breaks and while the
  app is in the background; the last weight stays readable while the scale is gone; the stored brew has
  its amount, its time, its first drip and its pause; a wait for the first weight ends at once with
  that weight and not before; the scale is let go in the background only after a brew and with time to
  stop its timer; once a brew is closed nobody listens to the scale and it is told nothing. How often
  the scale sends and how long it takes to connect is only printed, to compare two builds or two
  scales.
- Where a brew needs a weight, made up grams take the place of those that come in, and only the moment
  of each reading is that of the scale. This happens in the app's driver of the scale
  (`e2e/device/scale-watch.ts`), where the weights of every kind of scale are grams. What the app asks
  of the scale is noted there, too, so it also shows with a scale that takes no orders.
- What this scale cannot show is left out, and a `DEVICE` line says why. "Tare" needs a scale that can
  be tared and something on it, put there before each run, as every new brew tares it. A scale that is
  connected but sends nothing leaves nothing out: the test fails and says so.
- Each test ends the connection by closing the app, and the last two cut it in the middle of a brew. A
  scale that is connected again but stays silent has to be switched off and on.

## Data updates change no files

The data updates at a start (`UIUpdate.checkUpdate()`, `DATA_UPDATES` in
`src/services/dataUpdates/data-update-rules.ts`) change stored entries only. They never delete,
rename, move or copy a file, such as a photo, a flow profile or a backup. The backup written before
them holds the entries alone, so a file an update changed could not be brought back with it.
`src/services/__tests__/dataUpdateFiles.spec.ts` runs the updates of 9.0 on data of 8.8 and fails
when a file is changed. A data update that has to change files needs its own backup of those files
first and is planned as a change of its own.

## Relaunch rules

These rules apply to new code and to code that is rebuilt for the redesign of the screens (the
relaunch). Existing code is not rebuilt only to satisfy them, except as preparation for a redesigned
screen, in a change of its own. The layers, folders and names they refer to are described in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#layers).

Each rule says why it exists and what enforces it. "Planned" means the check does not run yet: a
gate for a folder that does not exist yet (`src/components/ui/`) is switched on by the change that
creates the folder, and every newly enabled lint rule freezes the existing violations in a commit
of its own. The numbers were counted on the code base in December 2026.

A new test shows that it fails without the change; the failing run is part of the change's
description. Lint suppressions follow [Running tests](#running-tests).

### Structure

**R1. Shared building blocks need two consumers today.**

- Rule: Shared presentation lives in `src/components/ui/`. A building block is `OnPush`, takes its
  data through `input()` and reports through `output()`, has a unit test and an axe check, and works
  at 320 px width, 200 % text size and right-to-left. It is created with the first screen that
  needs it, and only when two screens use it today. It is reviewed on that real screen; there is no
  catalogue page. Screens do not build their own variants of a building block.
- Why: Today 7 card components, 390 `ion-col` and 220 `ion-card` each build their own grid.
- Enforced by: planned: an axe check and an `e2e/screens` case per building block.

**R2. Layers point one way, one write path per collection.**

- Rule: Pages read stores and write through the `*-commands.ts` of a store. Building blocks inject
  nothing except the `TranslatePipe`. New UI files use no `UI*Storage` service and no legacy
  instance (`Brew`, `Bean`). When the last screen of a collection has moved, the old path of that
  collection is blocked for all UI files in the same branch.
- Why: Two write paths overwrite each other silently. In the UI folders (`src/app`,
  `src/components`, `src/popover`) `UIBrewStorage` is used in 14 files and `UISettingsStorage` in 31.
- Enforced by: ESLint for `src/components/ui/**` (no store, no service, no `inject`) and all UI
  folders (`src/app`, `src/components`, `src/directive`, `src/popover`): no `UI*Storage`, no
  Bluetooth service, no queue service or `AppEvent`, no `@angular/animations`, no
  `new EventEmitter`, `new Chart`, `Camera.getPhoto` or `bypassSecurityTrust*`
  (`eslint.config.mjs`, tried in `e2e/layers.check.ts`). The older files are named in
  `OLD_UI_FILES`; whoever rebuilds one takes it out, and no file is added. Per collection for the
  older files, too, once its last screen has moved: done for the grinders (`UIMillStorage`; only the
  app start still opens the storage).

**R3. One way to change data, no global bus, everything that runs has an end.**

- Rule:
  - Only store commands change data; the UI reads store signals. New code does not subscribe to
    `attachOnEvent` or `attachOnRemove` and imports neither `EventQueueService` nor `AppEvent`.
  - A child reports to its parent through `output()`, never through a service bus or an emitter
    passed in `componentProps`. Whoever deletes an old screen replaces its bus listeners in the same
    branch.
  - Device state comes from `DeviceState` (`src/stores/devices/device-state.ts`). Measurement
    streams (weight, flow, pressure, temperature) stay typed observables at the service boundary.
    High-frequency values may still go straight into the DOM, because a signal per reading would
    redraw the view too often.
  - App-wide side effects (automatic backup, widget) hang on exactly one typed change stream in the
    store core that carries the collection and the uuids, also for an import.
  - A collection of more than 1,000 entries is walked through raw at most once per change; everything
    else derives from it with `computed()`.
  - Every timer, plugin listener and subscription ends through `DestroyRef` (app-wide singletons
    excepted). Values from callbacks go into signals or straight into the DOM, never into plain
    fields, because the app runs zoneless.
- Why: At least five channels run side by side: `EventQueueService` (2 event types in 5 production
  files), `attachOnEvent` (25 listening files plus 8 subscriptions of the collection stores) and
  `attachOnRemove` per collection, `StoreHub.reloads`, the Bluetooth `eventSubject` next to
  `DeviceState`, and `EventEmitter` used as a bus. Every save is reported twice, and a delete in
  `applyChanges` does not report the deleted uuids. One change of a brew can start up to 11 full
  passes over all brews (derived from the code, not measured), a risk at 30,000 brews.
- Enforced by: today `takeUntilDestroyed`, review and, in the redesigned folders and in
  `src/brew-session/**`, ESLint against the queue service, `AppEvent` and `new EventEmitter`
  (see R2). Planned: the same for `src/stores/**`;
  `no-restricted-syntax` for `attachOnEvent`/`attachOnRemove` outside `src/stores/core/**` and
  `src/classes/storageClass.ts`; the `@Output` decorator in the redesigned folders; the existing uses
  frozen in `eslint-suppressions.json`; a store core spec that one save raises the brew `version`
  exactly once.

**R4. Dependencies point down only.**

- Rule:
  - The layers from bottom to top are listed in
    [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#layers). Imports point down only.
  - `src/classes/**`, `src/interfaces/**` and `*-rules.ts` import nothing from `src/services/**`, no
    store and no UI. What they need comes in as a parameter.
  - Storage knows no store, no helper and no UI. Errors go up as a result or a signal.
  - Helpers, commands and runners import no screen class. A screen is opened by the page or the
    overlay helper.
  - New and moved code uses no `getInstance()`, no static `instance` and no `await import()` to get
    around an import cycle. `injector.get` only for late creation, with a comment.
- Why: There is no cycle between services through `inject()` (113 services, 377 edges). The cycles
  come from data classes that fetch services with `getInstance()` (29 calls), from helpers that
  import the screens which inject the helper again (34 edges), and from `UIAlert`, whose popovers
  lead back through sharing, helpers and storage. Together they tie 204 of 763 modules into one
  knot, with 113 cycles. They have already caused "Class extends value undefined", teardown errors
  in tests and an undefined base class; 34 spec files patch `instance` or `getInstance`. A storage
  error is reported through `UIAlert.getInstance()?.` and is lost silently while `UIAlert` does not
  exist yet (`src/classes/storageClass.ts`, `src/services/uiStorage.ts`).
- Enforced by: ESLint for `src/brew-session/**` (`eslint.config.mjs`, tested in
  `e2e/layers.check.ts`): its imports, no `import()`, no `getInstance()`, no static `instance`; its
  rules besides read no clock and no storage, start no timer and have no `let` outside a function.
  Planned for the other layers, without a new package: `no-restricted-imports` with `patterns` per
  `files` block, `no-restricted-syntax` for `getInstance` and `static instance`, and
  `@typescript-eslint/consistent-type-imports`, so edges made of types alone disappear; the existing
  uses frozen as suppressions. A ratchet on the number of cycles in `pnpm lint` (madge, 113 today,
  may only fall).

**R5. Pin domain logic before it moves; known wrong behaviour stays executable.**

- Rule:
  - Before domain logic moves, a characterisation test pins its current output; it is green before
    and after the move ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#7-testing-rules)). This holds in
    particular for the scale logic, the data updates, the Excel import and the backup import, fed
    with recorded readings or fixtures. A change of behaviour is never a side effect of the redesign;
    it is decided on its own.
  - When a domain rule moves into a `*-rules.ts`, the old method delegates to it in the same commit
    or is deleted.
  - Known wrong behaviour gets a spec with one mechanism: `itKnownWrong(expectation, today, …)`
    from `src/test-utils/known-wrong.ts` in a unit test. It makes one claim, and fails as soon as
    the bug is fixed and on every exception. A value that the same bug spoils in another test of the
    file is `wrongToday(expectation)`, which asks for the right one once the bug is fixed.
    Playwright gets no pattern of its own and no `test.fail()`, which stays green on any other
    failure too; end-to-end tests only check what is right. Ticket numbers do not belong in the code.
- Why: The overall unit test coverage is 60.6 %. The protection logic of the scale (outlier filter,
  barista mode, tare) sat in methods of 152 and 283 lines.
- Enforced by: review; the failing run is part of the change's description.

**R6. Strangler: one screen per branch, the old one goes in the same branch.**

- Rule: The branch that rebuilds a screen deletes the old component, template, SCSS, global
  classes, specs, route, en/de keys and test locators. There is no runtime switch between old and
  new. A rejected review is fixed in the branch; the branch is merged only after approval. Exception:
  live brewing is cut inside, step by step, with a test that the old and the new part do not
  overwrite the same brew.
- Why: A switch doubles the test surface. Old parallel variants are the largest clones: the brew timer
  and the timer shared 227 lines until one clock counted for both.
- Enforced by: review; the sign-off of each screen lists what was deleted.

**R7. Size and clones are limited.**

- Rule: Outside test files a function has at most 60 lines (blank and comment lines do not count)
  and a complexity of at most 15. The folders of `.jscpd.json` hold no copied code. No commented-out code; a TODO names the
  condition under which it is done. Names and folders follow
  [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#names-and-places). Stored fields are never renamed.
- Why: 155 functions have more than 60 lines; the migration switch in `src/services/uiUpdate.ts`
  has more than 600. New code grows as well: `src/stores/settings/backup-commands.ts` has 844
  lines.
- Enforced by: ESLint (`max-lines-per-function`, `complexity`; the 127 longer and 76 more complex
  functions of the trial run on 03.12.2026 are frozen) and `pnpm lint:clones` (jscpd, 60 tokens),
  both in `pnpm lint`. `max-lines` keeps new files at 600 lines (blank and comment lines do not
  count); the larger files of before are named in `LARGE_FILES`. The parts of a brew that are built
  anew (`BREW_PARTS`) have at most 250 lines, and 150 in a template. `max-depth` is left out,
  `complexity` covers it.

### Data and robustness

**R8. Data is only added to; data updates are pure and backed up.**

- Rule: New fields are optional and have a default. Device state goes into the local-only keys
  (`LOCAL_ONLY_STORAGE_KEYS`, `src/classes/changeTracking/localStorageKeys.ts`). The one exception:
  the device an entry **is** (the machine of a preparation method, the Bluetooth device of a
  grinder) stands at the entry with its id and name, so it goes with the entry into the backup;
  states such as "connected now" never do. Values the user changed (e.g. `graph_colors`) are not
  overwritten. A new data update is a function from stored data to stored data in a file of its own
  and runs only through the start-up update, which writes a backup first
  ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#backup-before-the-first-open-update)).
  Its spec covers running twice equals running once, empty and broken data, a large data set, and
  that the backup is written before the update. A backup of 8.x survives an import and export
  without loss.
- Why: The backup format carries no version mark (`src/services/backup-format-rules.ts`). The data
  updates are a switch of about 630 lines.
- Enforced by: specs; `src/services/__tests__/uiUpdate.spec.ts` already checks that the backup is
  written before the first open update.

**R9. One write per user decision.**

- Rule: A value is saved per released slider or switch, or per confirmed input, never per key
  press. Where a screen saves at once, as the profile hub does, it saves exactly this way, without
  a save button. A
  bulk action is one command with one write per collection. Every screen with inline editing defines
  what happens to unsaved input on `pause`.
- Why: Every change writes the whole array of a collection, unmeasured at 30,000 brews. Today 5
  places react to `pause`, none of them in an input screen.
- Enforced by: a unit test per command with a spy on `UIStorage.set`: exactly one call.

### Angular and templates

**R10. Templates without calculations and without legacy.**

- Rule: In new templates, property bindings and interpolations call no function with an argument
  (event bindings like `(click)="open(brew)"` are fine). No `$safeNavigationMigration`, no
  `brewFunction`/`beanFunction` pipes and no `[innerHTML]` with translations. `@for` tracks a stable
  key; `track $index` only for rows of text that never change. New forms bind a plain data model and
  save through commands; the first form (the grinder) pilots Signal Forms.
- Why: About 131 calls with an argument in `[prop]` or `{{ }}`, 120 `$safeNavigationMigration` and
  561 `ngModel` today.
- Enforced by: planned with the first building block: `no-restricted-syntax` through the
  angular-eslint template parser; a check script only if that is not enough
  (`@angular-eslint/template/no-call-expression` offers only allow lists).

**Forms with Signal Forms (decision D, from the grinder form).**

- A form keeps its input in one draft signal (a plain object, see `mill-form-rules.ts`) and wraps
  it with `form()` from `@angular/forms/signals`. Ionic fields (`ion-input`, `ion-textarea`,
  `ion-toggle`) take `[formField]` directly: their value accessors work through the interop in
  both directions. A blank check uses `validate` with `requiredError()`, so a name of spaces is
  no name; `RequiredFields.report` still marks and announces the fields. A box (`app-cell`) takes
  `[formField]` too; its form sets `error`, and `report` puts the cursor in it.
- New building blocks hold their value as `model()` (the shape of `FormValueControl`), e.g.
  `app-chip-group`: a form binds them with `[formField]` or with `[value]` and `(valueChange)`
  updating the draft, and a screen that saves at once binds them the same way. The existing
  stepper and choice row keep `input()` and `output()` until they are touched for a form.
- Nothing is written before "Save", which writes once. On `pause` the draft stays in the form.

**List | detail on a wide tablet (first used by the grinders).**

- `app-split-view` holds the list and the detail region side by side from 900 wide on a tablet
  (`TabletLayoutService.split`); the profile hub, the grinders and the beans use it. A list with its own
  `ion-content` (virtual list) keeps it in the list column, so the list is built once for phone and
  tablet; `show` keeps the columns in place when only one shows. Projected content is built even
  where it is not shown, so the detail column renders its content only when it shows.
- A card beside the detail chooses (`app-list-row [current]`, aria-current) instead of opening.
  With `folds` the chosen one opens and closes as well (the beans). Which bean stands there while
  the list changes is a rule of its own, `beanBeside()`; the details from elsewhere stay a dialog.
  Of a card for several bags or portions their page stands there (`app-bean-packs`), until one of
  them is chosen from its own sheet.
  Edit and New open in the right column with the same form as the phone modal; changes there are
  asked about (`DiscardGuard.confirmLeave`) before another entry, Back or Android back replaces it.
- The overviews of the fields (`FieldsListPage`) open what a row chooses in the same column. On a
  tablet with room for one column it stands there alone (`FieldsPane`), not as a page or dialog, so
  that turning the tablet builds nothing anew; Android back then leads to the overview first
  (`leadUpWithHardwareBack`). Beside the overview Back leaves the overview.
  The column stays while another tab is used, so the fields of a method take over there what is
  stored elsewhere, but not while a write of their own runs (`MethodFieldsDialog.during`). A method
  that changes its group beside the overview moves in it only when that is opened again.

### Look, motion and speed

**R11. One set of tokens; SCSS only through tokens.**

- Rule: The only source is `src/theme/bq-tokens.scss`; values of the design handoff are mapped
  there. New SCSS has no hex colour, no `!important`, no `::ng-deep`, no `style="…"`, spacing only
  through `--bq-space-*` and the roles built on them (`--bq-gutter`, `--bq-card-pad`,
  `--bq-section-gap` …), and logical properties only. A test checks the native copies (widgets,
  splash, system bars) against the tokens. `variables.scss` is deleted at the end. The existing uses
  may only shrink.
- Why: Three palettes, 220 `!important`, 433 inline styles; of 556 spacing values 19 use tokens, and
  252 physical directions break right-to-left.
- Enforced by: today Stylelint forbids `px` for `font`, `font-size` and `line-height`, and in the
  redesigned folders hex colours, `!important`, `::ng-deep`, `px` in margins, paddings, insets and
  gaps, and `left`/`right` in `text-align`, `float` and `clear` (the override in
  `.stylelintrc.json`, which each newly redesigned folder joins); `pnpm check:ratchets` counts the
  existing uses. Inline `styles` of components are not linted.

**R12. Motion only on the compositor, and it can be switched off, in Ionic too.**

- Rule: Transitions use only `transform` and `opacity`; no `backdrop-filter`; no `infinite` unless
  it is bound to a running process. `shouldReduceMotion(system, setting)` sets
  `data-pref-reduce-motion` and controls `animated` on the router outlet and on overlays. Durations
  and curves only as `--motion-*` tokens (`bq-tokens.scss`). Every swipe action has an alternative
  without the gesture.
- Why: Reduced motion is part of the decided design, but the code has no `reduced-motion` at all, and
  `animated: true` is fixed in `src/main.ts`. The Pixel 2 XL stutters with blur and layout
  animation.
- Enforced by: Stylelint in the redesigned folders: `transition` only on `transform` and `opacity`,
  no `backdrop-filter`, no `infinite`. `@keyframes` are not checked. Planned: a unit test of the
  four cases of `shouldReduceMotion`, and a Playwright case with `emulateMedia({ reducedMotion })`.

**R13. Lists are virtual, transitions are measured.**

- Rule: Collection lists use only `app-virtual-list` with the anchors `data-virtual-list` and
  `id="brew-<uuid>"`. Every new screen with a transition gets a case in
  `e2e/perf/transitions.perf.ts`; it runs on a quiet machine, not on every push.
- Why: At 30,000 brews the budgets are 810 ms to open the brew list, 24 ms per scrolled screen and
  200 ms for a search; nobody measures transitions today.
- Enforced by: the perf specs and `e2e/perf/budgets.ts` ([Performance budgets](#performance-budgets));
  `e2e/perf/transitions.perf.ts` reports transitions, its budgets follow from the first runs on an
  idle machine.

### Tests and texts

**R14. Roles and names are the API of the tests.**

- Rule: Specs use only roles and accessible names; tag and CSS locators live only in
  `e2e/support/<screen>.ts` and move there when the screen is rebuilt. Every screen has one `h1`; a
  card is a button with `aria-expanded`. The axe baseline may only shrink
  ([Accessibility baseline](#accessibility-baseline)). Layout specs also run at 320 × 568, 200 % text
  and `dir="rtl"`, in German (the longest texts).
- Why: About 2,000 `getByRole` survive the redesign; about 280 tag locators in about 90 files do
  not.
- Enforced by: today the axe baseline. Planned: `eslint-plugin-playwright` for `e2e/` and a layout
  project in Playwright.

**R15. Translations can be checked.**

- Rule: Keys carry a prefix per area and are not assembled from parts. A new meaning gets a new
  key. Keys no longer used are removed in the same branch. A spec checks that every key that can be
  found statically exists in `en.json` and `de.json`. Counts go through `pluralKey` (function or
  pipe): each counted text has the forms `_ONE`, `_TWO`, `_FEW`, `_MANY` and `_OTHER` in `en.json`
  and `de.json`, plus `_NONE` for 0 where it has a text of its own.
- Why: 332 of 1,913 keys do not appear literally in the code. When the English text changes, the
  other languages keep the old meaning.
- Enforced by: the key spec in `e2e/source.check.ts` (`pnpm test:e2e-tools`). It finds keys in
  translated template expressions (ternaries and the pipe's translated parameters included), in the first argument of
  `translate.instant`/`get`/`stream` and of the message calls, as the text value of `key`, `label`
  or `title` properties, and given to the functions in `KEY_COMPOSERS` (with their plural endings).
  A prefix such as `'BEAN_MIX_' + …` needs at least one key that completes it. A new function that
  appends an ending to a key goes into `KEY_COMPOSERS`. Wherever else a text begins like a key, as
  far as its first dot, it has to be one or the start of one: the brew session hands its keys on in
  tables and calls of its own.

### Rebuilding brews and beans

The brew and bean screens are rebuilt last and carry the most behaviour. These rules apply to every
change that rebuilds one of them, in addition to the rules above.

**R16. Pin the behaviour first, then rebuild.**

- Rule: Before a brew or bean screen is rebuilt, specs pin its current behaviour through a public
  entry point (a rule, a command, the rendered screen), never through private fields. Brewing and the
  brew graph are pinned with recorded scale sessions as fixtures.
- Why: The brewing and graph specs build components with `Object.create(prototype)` and set private
  fields; they cannot survive a rebuild and would hide what changed.
- Enforced by: review; the rebuild change shows the pinning specs green before and after. The fields
  of the brew form are filled in and read by their names (`src/test-utils/brew-form-harness.ts`). The
  specs of whole brews are in `src/brew-session/__tests__`: recorded readings and taps go through a
  driver, and what the phone does around a brew (it vibrates, speaks and keeps its screen on) comes
  out of it too. Its contract is `brew-session-driver.ts`, with `barista-screen.ts` for what the page
  of the barista mode shows; `rendered-brew-driver.ts` is the driver of the rendered form and page.
  One file, `src/test-utils/brew-screen-drivers.ts`, says which classes work the screens of a brew for
  all these specs: the driver, the fields of the form (`BrewFormFields`) and what a harness needs of
  the form besides (`BrewFormPage`). A rebuild brings its own of each with another file of the same
  names, and changes neither a contract nor a test.
  The app around a brew is `brew-surroundings.ts`: real storages on a database in memory, and stand-ins
  for files, dialogs, messages, Bluetooth and the phone. The driver and the harnesses of the form, of
  saving and of the live view build on it, so what a test needs beside a brew is added there.
  A machine in them is a stub of the network or of Bluetooth with the real driver of the app in
  front of it (`machine-stubs.ts` and one file for each other machine), so what the stub notes down
  is what the machine would get. All that goes to any of them stands in one order in what `tapWire()`
  returns (`fake-network.ts`), and what each kind gets to be found and let go in `MACHINE_KINDS`
  (`machine-kinds.ts`). A new spec there begins with `useBrewSession()` (`use-brew-session.ts`), which
  hands each test its driver, opens a brew and leaves it at the end. What it hands out as `test()` is an
  `it()` for a case that asks for nothing of a form: that is played once more on a session that nobody
  shows (`bare-brew-driver.ts`). A spec about the machine alone begins with a
  `ScreenWithMachine` (`screen-with-machine.ts`), which has nothing else of a brew.
  Scales and sensors come in two kinds there: `recorded-devices.ts` gives readings without a driver,
  for tests about the recording; those in `devices` of the setup are connected by the Bluetooth service
  of the app and speak through their real drivers (`ble-scales.ts`, `ble-sensors.ts`), for tests about
  what a device is told, its buttons and a connection that comes and goes. These begin with
  `useBrewWithDevices()` (`use-brew-with-devices.ts`), which opens a brew with such devices, and those
  about the page of the barista mode with `useBaristaMode()` (`barista-mode.ts`). What is kept of a
  shot there stands in one table, `KEPT_SHOTS` (`src/stores/baristamode/__tests__/kept-shots.ts`): it
  holds for everything that stores such shots, so a new case goes into it.
  A brew session with nothing of the app around it is a `SessionByHand` (`session-by-hand.ts`): the
  spec says what is connected, set and chosen.

**R17. What happens after saving a brew lives in the runner.**

- Rule: Follow-up steps of saving a brew (open date of the bean, machine sync, upload, statistics)
  run in one place, listed per way of saving in `FOLLOW_UPS` (`brew-follow-ups.ts`), the same for
  adding, repeating and quick repeat. A step that fails neither stops the others nor keeps the form
  open. A failure before the save keeps the form open and saves nothing (`BrewSaveRunner`).
- Why: These steps lived in both brew forms and in the card, and drifted apart: quick repeat had
  lost the open date and the machine sync.
- Enforced by: a spec per way of saving, through the real forms (`brew-add-save-*.spec.ts`,
  `brew-edit-save.spec.ts`, `brew-quick-repeat-save.spec.ts`).

**R18. Write fields, not cached objects.**

- Rule: A screen writes the fields it changed through a command. It never writes back a whole
  entity it read earlier.
- Why: The brew form wrote the whole cached preparation back and undid a change the machine page had
  made in between.
- Enforced by: a spec with a change from a second place between reading and writing.

**R19. Rules do not build legacy classes.**

- Rule: Rules work on stored data. Defaults of fields are a plain object, not `new Brew()` or
  `new Bean()`. Rules import neither stores nor classes from `src/classes`.
- Why: Building a legacy instance pulls storages and UI services into the rules and closes import
  cycles.
- Enforced by: ESLint for `src/brew-session/rules/**`, and for `src/stores/**/*-rules.ts` against
  values of stores, commands, runners, `services/ui*` and screens; otherwise review.

**R20. Settings and texts follow their signals.**

- Rule: Settings are read through `SettingsStore`, and a `computed()` reads only the part of the
  settings it needs. Texts in a `computed()` come from the translation signals, not from
  `translate.instant()`.
- Why: Reading the legacy settings or `instant()` inside `computed()` leaves colours and labels
  stale; reading the whole settings object re-sorts all brews on any unrelated change.
- Enforced by: review.

**R21. One clock.**

- Rule: Ages, "today" and other values that depend on the current time come from one shared clock
  (`AppClock`) that ticks and is refreshed when the app resumes, never from `Date.now()` inside a
  `computed()`.
- Why: A `computed()` caches its first `Date.now()`; the bean age stays old after the app resumes.
  Several ways of reading "now" exist today.
- Enforced by: review; a spec that advances the clock.

**R22. Stored data from older versions is normal.**

- Rule: Text fields may be stored as numbers or `null`, fields may be missing and units may be old.
  Such values are made safe when the data is read, once, not at every use. Every rebuilt screen is
  tested with such data.
- Why: Single legacy entries have emptied whole lists.
- Enforced by: specs with legacy fixtures.

**R23. Delete before porting.**

- Rule: Before a screen is rebuilt, methods of its helpers and classes without a caller are deleted
  in a change of their own.
- Why: Dead helpers look like the place to extend and get ported into the new screen.
- Enforced by: review; the line balance of the change.

### Shared helpers

Before writing a helper, type, sheet opener, list or detail template or menu, look here and in
`src/stores/core` and `src/components/ui`. A second copy of existing code is pointed out in the
review; a third one is merged in the same change. Extracting shared code into these places and
switching a sibling screen to it is part of the change, not a separate one.

| Need                                                                     | Use                                                                                     | Where                                                         |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Format a number in the app language                                      | `numberText()`, `stepDecimals()`                                                        | `src/stores/core/number-text.ts`                              |
| A sentence with whole numbers in the digits of values ("3 of 12")        | `countsSentence()`                                                                      | `src/stores/core/counts-sentence.ts`                          |
| A time as a clock, "0:42", "62:05", "1:02:03"                            | `clockText()`                                                                           | `src/stores/core/clock-text.ts`                               |
| The colons of a time while its digits are typed ("1030" → "10:30")       | `typedClock()`                                                                          | `src/stores/core/clock-text.ts`                               |
| Read a typed number (comma or point, grouping of the app)                | `typedDecimal()`, `positiveDecimal()`                                                   | `src/stores/core/number-text.ts`                              |
| Round a value of a device to decimals; 0 when it is no number            | `roundedNumber()`                                                                       | `src/stores/core/rounded-number.ts`                           |
| A value of a brew or bean as shown and said (ratio, amount, time …)      | `ratioText()`, `amountText()`, `durationText()`, `dayText()` …                          | `src/stores/core/value-text.ts`                               |
| The words of the app for a day, for `dayText()`                          | `dateFormatsOf()`                                                                       | `src/stores/core/value-text.ts`                               |
| Plural translation key                                                   | `pluralKey()`                                                                           | `src/stores/core/plural-key.ts`                               |
| Names as a list ("V60, Chemex and Kalita")                               | `listText()`                                                                            | `src/stores/core/list-text.ts`                                |
| Paragraphs of a translated text that breaks them with `<br>`             | `textParagraphs()`                                                                      | `src/stores/core/text-paragraphs.ts`                          |
| Views of a list card: list, sheet of a value, actions                    | `app-card-level-list`, `app-card-level-sheet`, `cardLevelActions()`                     | `src/components/ui/`, `src/stores/core/card-level-actions.ts` |
| Preview of a list card in a chosen view                                  | `app-card-preview`                                                                      | `src/components/ui/card-preview/`                             |
| What a list card shows besides the values of its views, with switches    | `app-card-extras`                                                                       | `src/components/ui/card-extras/`                              |
| One of two texts in the same room, so that nothing below it moves        | `app-either-text`                                                                       | `src/components/ui/either-text/`                              |
| A second header or content of Ionic on a page, e.g. beside a list        | `noLandmark` (`PlainListDirective`), `app-header` with `isH2`                           | `src/directive/plain-list.directive.ts`                       |
| A switch in the middle of its name, with what it does below              | `app-switch-row` (`bqName` marks a part of the name)                                    | `src/components/ui/switch-row/`                               |
| A row of a section card that opens a page or a sheet, adds, or is locked | `app-open-row` (`strong`, `adds`, `still`, `locked`)                                    | `src/components/ui/open-row/`                                 |
| The pages of a machine as routes or in the column beside the list        | `machineWay()`, `app-machine-column`                                                    | `src/app/preparation/machine/`                                |
| How a machine stands, for the head of its page                           | `machineStand()`                                                                        | `src/stores/preparations/machine-rules.ts`                    |
| A note or a warning between the cards of a page                          | `app-note-card`                                                                         | `src/components/ui/note-card/`                                |
| Keep what was tapped in place while something comes or goes above        | `keepInPlace()`                                                                         | `src/services/a11y/focus-when-shown.ts`                       |
| A list and its preview: segment on a phone, side by side on a tablet     | `app-fields-preview-split`                                                              | `src/components/ui/fields-preview-split/`                     |
| The fields of a bean in the sections of its form, and what goes with one | `beanFieldSections()`; `beanFieldEffects()` beside it                                   | `src/stores/beans/bean-field-section-rules.ts`                |
| The text of a value of the brew card                                     | `brewCardText()`, `brewCardWords()`                                                     | `src/app/brew/brew-card/brew-card-texts.ts`                   |
| A brew card in a view: rating in the head, compact line, recipe pairs    | `brewCardView()`                                                                        | `src/app/brew/brew-card/brew-card-texts.ts`                   |
| The values of a card as a grid, or in fixed places alike in a list       | `app-card-values` (`hiddenIn`, `places` with `labels`), `valuesAsList()`                | `src/components/ui/card-values/`                              |
| A brew card in a list with the heads of its day, opening and actions     | `app-brew-card-row`, `BrewCards`                                                        | `src/app/brew/brew-card-row/`                                 |
| Filter brews in the sheet of a list: properties, rating, boxes, chips    | `BrewFilterParts`                                                                       | `src/app/brew/brew-filter/brew-filter-parts.ts`               |
| Heads of days and months of the brew list sorted by date                 | `withDayHeads()` (in the first card row of a day), `app-brew-day-head`                  | `brew-list-view-rules.ts`, `src/app/brew/brew-day-head/`      |
| Day and month of a time on this device; a stored time made safe          | `localDay()`, `storedSeconds()`                                                         | `src/stores/core/local-day.ts`                                |
| Month name, time of day in the app language                              | `monthText()`, `timeText()`                                                             | `src/stores/core/value-text.ts`                               |
| The current time for ages and "today" (ticks, resumes, new day)          | `AppClock`: `now()`, `today()`, `take()`                                                | `src/stores/core/app-clock.ts`                                |
| Average and highest flow of a stored brew, average of its scale alone    | `averageFlow()`, `peakFlow()`, `averageScaleFlow()`                                     | `src/stores/brews/flow-stats-rules.ts`                        |
| Run a brew without a view; opened for a screen, ends with it             | `BrewSessions.open()`, `openForFormerForm()`: `BrewRun`, `BrewParts`                    | `src/brew-session/`                                           |
| The screen of a brew: what it opens, reads and has to leave alone        | "Build a screen on a session"                                                           | `docs/ARCHITECTURE.md`                                        |
| What the live graph of the form draws besides what the session tells     | `DrawnBrew`, an input of `brew-brewing-graph`                                           | `src/components/brews/brew-brewing-graph/drawn-brew.ts`       |
| Where a brew stands; what is told of it (started, stopped, marked …)     | `BrewProgress`: `state`, `events$`; what happens to it: `begins()` …                    | `src/brew-session/brew-progress.ts`                           |
| Do all that one reading sets off as one, and tell of it at its end       | `Passes`: `run()`, `tell()`, `tellNow()`, `next()`                                      | `src/brew-session/passes.ts`                                  |
| The shot of an open brew out of what all parts have; another in place    | `BrewShot`: `soFar()`, `atItsEnd()`, `ends()`, `goesOn()`, `show()`                     | `src/brew-session/brew-shot.ts`                               |
| What the devices of a brew are told as it opens, stops, goes on, ends    | `BrewDevices`: `open()`, `begin()`, `stop()`, `goOn()`, `setBack()` …                   | `src/brew-session/brew-devices.ts`                            |
| Start a brew or wait for the first weight; take the start back           | `BrewBeginning`: `ask()`, `waitForWeight()`, `takeBack()`, `drop()`                     | `src/brew-session/brew-beginning.ts`                          |
| What a device that comes or goes means for an open brew                  | `DeviceWatch`, by `deviceChanges$` of `AppOfBrew`                                       | `src/brew-session/device-watch.ts`                            |
| What the buttons of a scale do to an open brew                           | `ScaleButtons`                                                                          | `src/brew-session/scale-buttons.ts`                           |
| Tare a cup that is changed in the first seconds of a barista shot        | `CupWatch`                                                                              | `src/brew-session/cup-watch.ts`                               |
| What lies between the tap and the clock: tare, delay, the wait           | `BrewStart`, a part of that one; `getReadyLate()` in a running brew                     | `src/brew-session/brew-start.ts`                              |
| Ask something of an open brew; what can be asked of it now               | `press()`, `offers`, `enterTime()` of the session, by `BrewActions`                     | `src/brew-session/brew-actions.ts`, `rules/brew-offers.ts`    |
| Take the bloom time or the first drip of a running brew                  | `TakenTimes`; for a view `press('bloom')`                                               | `src/brew-session/taken-times.ts`                             |
| Whether a brew has to wait until its machine was looked for              | `isLookedFor()`, `holdsUpStart()`                                                       | `src/brew-session/rules/machine-capabilities.ts`              |
| Whether the time of a brew begins anew with one of its events            | `countsFromZero()`                                                                      | `src/brew-session/rules/start-rules.ts`                       |
| What the report of a machine means for the times and curve of a brew     | `ReportedShot`: `begins()`, `startsLate()`, `isUnreachable()` …                         | `src/brew-session/reported-shot.ts`                           |
| Record a brew: its graph as it is stored and drawn, average flow         | `FlowRecorder`: `weight()`, `pressure()` …, `averageFlow()`                             | `src/brew-session/flow-recorder.ts`                           |
| What becomes of a reading of an open brew; what is measured of it now    | `ReadingPath`: `recordScale()`, `frame()` …, `latest()`, `changes$`                     | `src/brew-session/reading-path.ts`                            |
| What devices have measured of an open brew so far, once a second         | `MeasuredValues`: `measured`, `weighed()`, `tared()`, `take()` …                        | `src/brew-session/measured-values.ts`                         |
| Show what sensors and machine measure before a brew begins               | `StandingReadings`: `open()`; it is the `standing` of `SensorLinks`                     | `src/brew-session/standing-readings.ts`                       |
| What a reading of the scale means: weight, flow, amount, stop, drip      | `filterWeight()`, `flowOfReading()`, `predictStop()` …                                  | `src/brew-session/rules/`                                     |
| Read the scale of a brew, tare it, run its timer, wait for a weight      | `ScaleLink`: `read()`, `weighs()`, `tare()`, `setBack()` …                              | `src/brew-session/scale-link.ts`                              |
| Read the pressure sensor and the thermometer of a brew; zero, on, off    | `SensorLinks`: `open()`, `connected()`, `start()`, `zeroPressure()` …                   | `src/brew-session/sensor-links.ts`                            |
| Whether the pressure of a brew can be set to zero                        | `SensorLinks.canZeroPressure()`, by `supportsZeroing` of the driver                     | `src/brew-session/sensor-links.ts`                            |
| Count the time of a brew or one of its steps (start, pause, resume)      | `SessionClock`: `status()`, `seconds()`, `ticks$`, `now()`/`elapsed()`                  | `src/brew-session/session-clock.ts`                           |
| When a brew was started                                                  | `SessionClock.beganAt()`, kept over a new timer with `brewStart()`                      | `src/brew-session/`                                           |
| The time of a timer as shown, milliseconds as the settings say           | `timerText()`                                                                           | `src/brew-session/rules/timer-status.ts`                      |
| Find a machine on the user's Wi-Fi (`WIFI_SERVICES` for mDNS)            | `WIFI_FINDERS`, `WIFI_SERVICES`, `app-machine-wifi-search`                              | `src/classes/preparationDevice/wifi-*.ts`                     |
| What a machine can do; who starts a brew on it, and with which time      | `MACHINE_CAPABILITIES`, `readingsOf()`, `shotStart()`, `timeAtStart()`                  | `src/brew-session/rules/`                                     |
| Whether a shot ends at its weight without the webhook                    | `endsAtWeight()`                                                                        | `src/brew-session/rules/machine-capabilities.ts`              |
| Who delivers each value of a brew as devices come and go; what ends it   | `BrewSources`: `hold()` to `release()`, `follow()` with each of them                    | `src/brew-session/`, `rules/measure-sources.ts`               |
| Whether anything measures a brew; who of them is in reach                | `somethingDelivers()`, `suppliersInReach()`                                             | `src/brew-session/rules/measure-sources.ts`                   |
| What is connected for a brew; that a machine is found or goes            | `MachineAtHand`: `connection`, `moments$`                                               | `src/brew-session/brew-session.ts`                            |
| Connect the machine of a method for a screen; what can be chosen there   | `MachineConnections.of()`: `names`, `connectAgain()` …                                  | `src/brew-session/machine-connections.service.ts`             |
| How a machine of each kind is found, asked what it has, and let go       | `accessTo()`, used by `MachineConnections` alone                                        | `src/brew-session/machines/machine-access.ts`                 |
| The driver for the machine of a method                                   | `deviceOfMethod()`                                                                      | `src/classes/preparationDevice/index.ts`                      |
| The machine of an open brew: start, reports, stops, lines of the note    | `MachineLink`: `prepareStart()`, `begin()`, `mayStopAt()`, `notes` …                    | `src/brew-session/machine-link.ts`                            |
| The weights at which machine and webhook end the shot of an open brew    | `WeightStops`: `start()`, `follow()`, `program`, `takeLesson()` …                       | `src/brew-session/weight-stops.ts`                            |
| What the user hears, feels and is told of an open brew                   | `BrewFeedback`: `follow()`, `weightTaken()`; `BrewVoice` speaks for it                  | `src/components/brews/brew-feedback.ts`, `brew-voice.ts`      |
| Save a brew by itself a while after its stop, with a countdown           | `AutomaticSave`: `follow()`, `stop()`                                                   | `src/app/brew/brew-add/automatic-save.ts`                     |
| Show a message as a toast or a dialog, by how much it matters            | `UINotice`: `show(key, tone)`                                                           | `src/services/uiNotice.service.ts`                            |
| A weight as it is said, in tenths or whole grams                         | `spokenWeight()`                                                                        | `src/services/textToSpeech/speech-options.ts`                 |
| Use a machine in a brew: start, listen, stop, stop at a weight           | `BrewMachine`, made by `machineFor()` for the one that is connected                     | `src/brew-session/machines/`                                  |
| What a machine is told for a cause that starts or stops a brew           | `startTriggers()`, `isTap()`, `startAtMachine()`, `machineStopFor()`                    | `src/brew-session/rules/`                                     |
| What has ended a brew; whether its machine is done and it only drips     | `BrewEnd`: `stoppedBy`, `machineIsDone`                                                 | `src/brew-session/brew-end.ts`                                |
| Whether a brew is over: by weight, by pressure or with its machine       | `MeasuredEnd`, by `hasShotEndedByWeight()`, `isOverWithMachine()` …                     | `src/brew-session/`, `src/stores/brews/shot-end-rules.ts`     |
| What runs for a brew that listens to a machine, and ends with it         | `MachineListening`: `current`, `follow()`, `untilEnd()`, `onEnd()` …                    | `src/brew-session/machines/machine-listening.ts`              |
| A stop that goes out once, and again only if the machine may brew on     | `ShotStop`: `ask()`, `insist()`, `next()` …; `mayBrewOn()`                              | `src/brew-session/machines/shot-stop.ts`                      |
| Access to an address in the user's Wi-Fi (Android 17 asks for it)        | `LocalNetworkAccess`: `allowed()`, `allowedOrTold()`                                    | `src/services/local-network-access.service.ts`                |
| Keys of an opened card: words, one in red, symbols, "All details"        | `app-card-actions` (`primary`, `iconOnly`, `details`)                                   | `src/components/ui/card-actions/`                             |
| Rating and heart (a toggle) in the head of a card or detail              | `app-card-rating`, `app-card-heart`                                                     | `src/components/ui/card-marks/`                               |
| A frozen, thawed or self-roasted bean: its sign and its word             | `app-card-sign` (`kind`), `signOf()`, `withStates()`                                    | `src/components/ui/card-marks/`, `bean-card-rules.ts`         |
| A star within a text in the colour of stars                              | `app-star-text`                                                                         | `src/components/ui/card-marks/`                               |
| Compact line of a brew card                                              | `app-brew-line`                                                                         | `src/app/brew/brew-card/brew-card-head.ts`                    |
| A bean card in a view; the rest of a bag as shown and said               | `beanCardView()`, `beanRestLine()`, `app-bean-rest`                                     | `src/app/beans/bean-card/`                                    |
| Four segments of a bag filled in proportion, red from a quarter          | `beanRemaining()`, `portionsRest()`                                                     | `src/stores/beans/bean-card-rules.ts`                         |
| Line below a bean name (what yields, age or since); origin as one text   | `beanLine()`, `beanOrigin()`                                                            | `src/stores/beans/bean-card-rules.ts`                         |
| A number stored as text ("250", "12,50") read as a number                | `storedNumber()`, `numberField()`                                                       | `src/classes/storedFields.ts`, `stored-entry-fields.ts`       |
| A yes or no stored as text or number ("no", 1), or of an Excel cell      | `storedYesNo()`                                                                         | `src/classes/storedFields.ts`                                 |
| The texts of a stored list, when it may be null or hold other values     | `storedTexts()`                                                                         | `src/classes/storedFields.ts`                                 |
| Which bags are the same coffee; a bag frozen in portions counts once     | `packGroups()`, `packGroupKey()`, `bagKey()`                                            | `src/stores/beans/pack-group-rules.ts`                        |
| The page of a bean: of its group of bags, else of its bag in portions    | `PackGroupStore.keyOf()`, `place()`; `UIBeanHelper.showPacks()`                         | `pack-group.store.ts`, `src/app/beans/bean-packs/`            |
| Which bags can be joined, and which the app suggests to join             | `PackJoinStore`: `canJoin()`, `suggestions`; `bagsToJoin()`, `packSuggestions()`        | `src/stores/beans/pack-join.store.ts`                         |
| Join bags by hand or as suggested, with the sheet for it and its undo    | `BeanJoinFlow`; taken off a card or parted again: `BeanPackFlow`                        | `src/app/beans/bean-join/`, `bean-pack-flow.ts`               |
| Which coffee a sheet is about: picture, name, roaster and roast type     | `app-bean-who`                                                                          | `src/app/beans/bean-who/`                                     |
| The box at the start of a row that can be ticked                         | mixins `box`, `ticked`                                                                  | `src/theme/_tick-box.scss`                                    |
| The one heart all bags of a coffee share; those it stands for            | `PackGroupStore.isFavourite()`, `together()`; written by `BeanCommands.setFavourite()`  | `pack-group.store.ts`, `bean-commands.ts`                     |
| The bag to brew with in place of an archived one of its coffee           | `openPackFor()`                                                                         | `src/stores/beans/pack-card-rules.ts`                         |
| How the bags of a coffee were ground; when one was brewed with           | `packGrinds()`, `brewPeriod()`                                                          | `src/stores/beans/pack-brew-rules.ts`                         |
| The values of a bean in groups, also those several bags share            | `BeanDetailValues`, with `packsAsOne()`                                                 | `src/app/beans/beans-detail/bean-detail-values.ts`            |
| Entries by a key, in stored order (`Map.groupBy` needs iOS 17.4)         | `groupedBy()`                                                                           | `src/stores/core/grouped-by.ts`                               |
| A missing value at its place ("–"); a note as a cell                     | `heldEmpty()`, `noteCells()`                                                            | `src/stores/core/value-text.ts`                               |
| Line below the title in two lines, short forms, parts that yield         | `app-list-row fitSubline`, `sublineFit()`                                               | `src/components/ui/list-row/`                                 |
| A count that changes with the size of the window                         | `windowSizes()`                                                                         | `src/classes/angular/window-size.ts`                          |
| A number and its unit for a card (not parsed back from text)             | `figureText()`, `amountValue()`, `countFigure()`                                        | `src/stores/core/value-text.ts`                               |
| The user's text size as a signal                                         | `appTextScale()`, `measureTextScale()`                                                  | `src/classes/angular/text-scale.ts`                           |
| Head, heart, arrow, rating and line of a brew or bean card               | `app-list-row objectCard`, `[bqMarks]`, `[bqRating]`, `[bqBelow]`                       | `src/components/ui/list-row/`                                 |
| A card whose picture fills its edge                                      | `app-list-row leadFill` with `app-thumb size="edge"`                                    | `src/components/ui/list-row/`                                 |
| An amount at the end of the line below the title; the state of a device  | `app-list-row` (`amount`, `SublineGroup.lamp`); mixin `lamp`                            | `src/components/ui/list-row/`, `src/theme/_lamp.scss`         |
| A card whose lines flow beside its picture, nothing cut (a bean)         | `app-list-row flow`, `[bqBeside]`, `[bqBelow]`, `[bqValues]`                            | `src/components/ui/list-row/`                                 |
| The dark head of a detail or form below its bar                          | `app-detail-head` (`typing` while its name is typed; `[bqBare]` without its picture)    | `src/components/ui/detail/`                                   |
| The dark head of a detail or form below its bar                          | `app-detail-head` (a form: `ofForm`, `typing`, `quiet`)                                 | `src/components/ui/detail/`                                   |
| Keep the name in the head of a form to one line while it is typed        | `[appHeadTyping]` on its `ion-content`: `typing()`                                      | `src/components/ui/detail/`                                   |
| A step finer and coarser of a grind size, for the thumb                  | `app-step-buttons`, with `steppedGrind()`                                               | `src/components/ui/step-buttons/`                             |
| Up to three values large over their labels in that head                  | `app-value-row inHead` in its place `[bqBelow]`                                         | `src/components/ui/value-row/`                                |
| A section of a page as a card of its own                                 | `.bq-section-card`, `-head`, `-body`; `app-detail-group` (`rows` to its edges)          | `src/theme/_bq-blocks.scss`, `src/components/ui/detail/`      |
| The same with rows of settings: title with sign, large text              | `app-section-card` (`heading`, `icon`, `level`, `headingId`)                            | `src/app/settings/group/section-card.component.ts`            |
| The head of the entries in a state, or of a group of cards               | `app-group-head` (`strong`, `dense`, `icon`)                                            | `src/components/ui/group-head/`                               |
| A list without entries, nothing found, nothing chosen                    | `app-empty-state` (`live`, `quiet`, `unheaded`), `WAY_TO_ADD`                           | `src/components/ui/empty-state/`, `add-button/`               |
| Name key of a method type or style (unknown type included)               | `typeNameKey()`, `styleKey()`                                                           | `preparation-type-rules.ts`, `preparation-list-rules.ts`      |
| Name of a method, its type where it has none                             | `methodName()`                                                                          | `preparation-type-rules.ts`                                   |
| Search by name (case, accents, "ae" for "ä")                             | `nameMatches()`, `nameMatching()`                                                       | `src/stores/core/name-match.ts`, `archive-list.ts`            |
| Whether a name of another app means an entry (exact, longer, several)    | `matchByName()`, `beanMatch()`, `preparationMatch()`, `millMatch()`                     | `src/stores/brews/brew-handoff-rules.ts`                      |
| Store brews of another app with what is created for them, or nothing     | `BrewImportService.take()`                                                              | `src/services/brewImport/brew-import.service.ts`              |
| Text of another app on one line, cut at a word; where a brew came from   | `shownForeignText()`, `brewSource()`                                                    | `src/stores/brews/brew-source-rules.ts`                       |
| "From xBloom" on a brew of another app; the same as a row of a card      | `app-brew-source`, `app-brew-source-row`                                                | `src/components/brews/brew-source/`                           |
| The characters of a text as one sees them (an emoji is one)              | `graphemes()`                                                                           | `src/stores/core/graphemes.ts`                                |
| Large title of a list in its bar; scrolled, it leads back to the top     | `app-bar-title` in the place `header-title` of an `app-header`                          | `src/components/list-head/`                                   |
| Search of a list and the button to sort and filter; both go to the bar   | `app-list-head`: `filterLabel`, `filterCount`, `searchable`, `lead` …                   | `src/components/list-head/`                                   |
| Name of the button to sort and filter, with how many filters are set     | `filterSaid()`                                                                          | `src/stores/core/filter-said.ts`                              |
| Offer to undo a reset of the search and the filters of a list            | `offerFilterUndo()`                                                                     | `src/components/list-head/offer-filter-undo.ts`               |
| Open / archive list with archive row                                     | `archiveListRows()`, `ListShow`, `ListRow`                                              | `src/stores/core/archive-list.ts`                             |
| Store for a collection                                                   | `CollectionStore`                                                                       | `src/stores/core/collection-store.ts`                         |
| Entries of such a list in groups: filtered, in order, under heads        | `ListGroups`, `inGroups()`, `byGroup()`                                                 | `src/stores/core/archive-list.ts`                             |
| Copy JSON data so nothing is shared                                      | `jsonCopy()`                                                                            | `src/stores/core/read-only.ts`                                |
| Writes one after the other, held while an import reloads                 | `writesInTurn()`                                                                        | `src/stores/core/store-hub.ts`                                |
| Save and report a failure to the user                                    | `storedOrReported()`                                                                    | `src/classes/storedOrReported.ts`                             |
| Wait for something no longer than a given time                           | `withinTime()`, `TimeLimitError`                                                        | `src/classes/withinTime.ts`                                   |
| Load the page of the app again; was it loaded again since the start?     | `ViewReload`: `reload()`, `isFirstLoad()`                                               | `src/services/view-reload.ts`                                 |
| Save the brew of a form, and what follows each way of saving a brew      | `BrewSaveRunner`, `BrewFollowUps`                                                       | `src/stores/brews/`                                           |
| Keep a shot of the barista mode: its graph, its lag and its upload       | `BaristaShotRecorder`: `record()`                                                       | `src/stores/baristamode/`                                     |
| What the barista mode shows of its shots, from one walk through them     | `machineShots()`, `programCells()`, `shotRow()`, `flowFigures()`                        | `src/stores/baristamode/barista-view-rules.ts`                |
| How far a shot missed its target; what the shots tell about a lag        | `targetMiss()`, `lagShotsOf()`, `missesOf()`, `lagState()`                              | `src/stores/preparations/lag-rules.ts`                        |
| Read or write the file of a graph, replace one with its entry's save     | `FlowFiles`: `read()`, `write()`, `replace()`                                           | `src/stores/brews/flow-files.ts`                              |
| Read a stored entry into its model (legacy null, numbers)                | `storedFields()`                                                                        | `src/classes/storedFields.ts`                                 |
| Fit an image into a longest edge; a white canvas for a JPEG              | `fitWithin()`, `whiteCanvas()`                                                          | `src/classes/canvasImage.ts`                                  |
| A blob as a data URL                                                     | `readAsDataUrl()`                                                                       | `src/classes/readAsDataUrl.ts`                                |
| A stored photo in a list tile as a small cached thumbnail                | `async-image thumbnail`, `ThumbnailService`                                             | `src/services/thumbnail/`                                     |
| The picture of an entry as a tile, all drawings equally large            | `app-thumb` (`size`, `fill`, `roast`), `drawingOf()`                                    | `src/components/ui/thumb/`                                    |
| The photos of a form: add, make the cover, take off with "Undo"          | `photo-add` on a `PhotoOwner` (`changed`; `box`, `foot` in a card)                      | `src/components/photo-add/`                                   |
| Change a setting of a machine, not the rest of its stored connection     | `withParams()` in `PreparationCommands.saveConnectedDevice()`                           | `machine-rules.ts`, `preparation-commands.ts`                 |
| The newest brew, also with a method, bean or machine; grind settings     | `BrewPrefillStore`, `newestWith()`, `grindChain()`                                      | `brew-prefill.store.ts`, `prefill-rules.ts`                   |
| The burrs that are in a grinder, for a brew                              | `burrInMill()`                                                                          | `src/stores/brews/prefill-rules.ts`                           |
| What a brew takes over from an earlier one, and which value from where   | `draftFrom()`, `takenMachine()`, `writeValues()`, `BrewDraft`                           | `src/stores/brews/brew-draft-rules.ts`                        |
| What follows another bean, method or grinder of a brew, and its undo     | `changeBean()`, `changePreparation()`, `changeMill()`, `undoChange()`                   | `src/stores/brews/brew-draft-change-rules.ts`                 |
| What the new brew form holds: typed, measured and corrected, each apart  | `BrewEntry`, `enter()`, `shownValues()`, `storedLayers()`                               | `src/stores/brews/brew-entry-rules.ts`                        |
| The undo of any action in the new brew form; what came since stays       | `undone()`, `withChoice()`, `undoneChange()`, `thrownAway()`                            | `src/stores/brews/brew-entry-undo-rules.ts`                   |
| What a brew begins with, by the way that has led to it                   | `openEntry()`, `BrewWay`, `KeptEntry`                                                   | `src/stores/brews/brew-entry-open-rules.ts`                   |
| Choose another bean, grinder, method or source with all that follows     | `chooseBean()`, `chooseMill()`, `choosePreparation()` …                                 | `src/stores/brews/brew-choice-rules.ts`                       |
| The first bean, method and grinder; what stands in for one that is gone  | `firstChoice()`, `withOpenChoice()`                                                     | `src/stores/brews/brew-choice-rules.ts`                       |
| Which earlier brew a new one is filled in like; empty it of that         | `sourceLine()`, `filledFrom()`, `withoutPrefilled()`                                    | `src/stores/brews/brew-entry-source-rules.ts`                 |
| Say what a new brew still needs, and open the form of it                 | `BrewSetup`: `ask()`, `add()`; `missingSetup()`                                         | `src/services/brew-setup.service.ts`                          |
| What a brew has chosen at its machine, and the weight it is stopped at   | `machineChoice()`, `withMachine()`, `withStop()`, `withStartStop()`                     | `src/stores/brews/machine-choice-rules.ts`                    |
| What is special to a machine in the new brew form: row, sheet, words     | `MACHINE_FACES`; `MachineSheet` for what is set there                                   | `src/app/brew/machines/`                                      |
| "Stop at weight" in the sheet of a machine, and in its words             | `app-stop-at-weight`; `stopLine()`, `stopPart()`, `stopSource()`                        | `src/app/brew/machines/`                                      |
| Texts of earlier brews to suggest in a field of free text                | `BrewTextsStore`, `suggestedTexts()`                                                    | `src/stores/brews/`, `src/stores/core/text-suggestions.ts`    |
| Temperatures and steam of a Sanremo YOU, on its page or from elsewhere   | `SanremoTemperaturesComponent`; `readSetpoints()`, `sendSetpoint()`                     | `src/app/preparation/machine/sanremo/`                        |
| A shot that a brew takes over from its machine, with its undo            | `withImport()`                                                                          | `src/stores/brews/brew-entry-import-rules.ts`                 |
| What the session is asked for, and what a brew of the new form stores    | `planOf()`, `brewOf()`, `besideBrew()`, `savedTime()`                                   | `src/stores/brews/brew-entry-save-rules.ts`                   |
| Store the brew of a form once, let follow what has to, and close it      | `BrewSaveRunner.saveForm()`; `closesFirst`: before anything is asked                    | `src/stores/brews/brew-save-runner.ts`                        |
| Extraction yield and grams per litre of a brew, unrounded                | `extractionYield()`, `gramsPerLiter()`                                                  | `src/stores/brews/brew-extraction-rules.ts`                   |
| TDS from degrees Brix; a beverage from the weight with its vessel        | `tdsOfBrix()`; `beverageFromWeights()`                                                  | `brew-extraction-rules.ts`, `vessel-choice-rules.ts`          |
| Where a brew lies between weak and strong, drawn from its values         | `app-extraction-chart` with `layoutExtractionChart()`                                   | `src/components/brews/extraction-chart/`                      |
| Each field of a brew: its place, kind, unit, tools; which a brew has     | `BREW_FIELDS`, `shownFields()`, `cardsOf()`, `fieldLabel()`                             | `brew-fields.ts`, `brew-field-rules.ts`                       |
| The heading of a card of the brew form: its text and its sign            | `cardHead()`, `CARD_HEADS`                                                              | `src/stores/brews/brew-card-heads.ts`                         |
| What a form shows of a field of a brew, and what can be done with it     | `fieldView()`, `FieldView`, `boxLabel()`                                                | `field-view-rules.ts`, `field-view.ts`                        |
| What a new or a repeated brew takes over with a method                   | `takeOver()`, `injectTakeOver()`, `brewFieldSummary()`                                  | `brew-takeover-rules.ts`, `custom-parameter-editor.ts`        |
| Put in what a device or a calculator has, and say it at the field        | `ValueTakes`; `FieldAnswers`, `withAnswers()`                                           | `src/app/brew/brew-form/`                                     |
| The bar of the brew form, for what ends or stands above it               | `formFoot()`                                                                            | `src/app/brew/brew-form/form-foot.ts`                         |
| A field of a brew in the form, by its kind; a card of such fields        | `app-brew-field`, `app-fields-card` with a `FieldView`                                  | `src/app/brew/brew-form/fields/`, `cards/`                    |
| The box of such a field, typed or only read, with keys at its end        | `app-field-cell` with `<button bqEnd>`; `suggest` for a text                            | `src/app/brew/brew-form/fields/`                              |
| The room around the boxes of a card, in the form and in its preview      | mixin `boxes`                                                                           | `src/theme/_paper-card.scss`                                  |
| A value that is worked out of a brew, as its form writes it              | `computedText()`                                                                        | `src/stores/brews/field-view-rules.ts`                        |
| What is typed into a field of a brew as it is stored, and back as text   | `readField()`, `fieldText()`, `typedTime()`                                             | `src/stores/brews/field-text-rules.ts`                        |
| Equipment list page (grinders, water …); `groups` filter or divide it    | `EquipmentListPage`                                                                     | `src/app/equipment/equipment-list-page.ts`                    |
| Brews and last use in the words of every equipment card, its keys        | `EquipmentWording`, `cardKeys()`, `saidAfterName()`, `equipment-card.scss`              | `src/app/equipment/`                                          |
| Take what is deleted out of a list of the stored brews, all else kept    | `brewsWithoutListed()`, `brewsListing()`                                                | `src/stores/brews/brew-listed-rules.ts`                       |
| Uuids that several stored entries share, which must not be replaced      | `sharedUuids()`                                                                         | `src/stores/core/stored-entry-fields.ts`                      |
| Write the fields of a form, or new photos first, onto a stored entry     | `withFields()`, `withPhotosFirst()`                                                     | `collection-store.ts`, `src/stores/photo-rules.ts`            |
| Which preparations a shared accessory fits; what it stands for           | `accessoryFits()`, `AccessoryStore.replaced`                                            | `src/stores/accessories/`                                     |
| Archive, delete, undo for equipment                                      | `EquipmentActionRunner`                                                                 | `src/stores/equipment-action-runner.ts`                       |
| Shared actions of an equipment menu; can it merge                        | `runCommonAction()`, `canMerge()`                                                       | `common-action.ts`, `archive-rules.ts`                        |
| Ask before discarding unsaved input, as every form does                  | `injectDiscardGuard()`, without `question`                                              | `src/services/discardGuard/discard-guard.ts`                  |
| The same with a question of the form itself, which can keep the input    | `DiscardGuard` with a function as `question`, and `kept`                                | `src/services/discardGuard/discard-guard.ts`                  |
| Lead from the form of a brew to a page, which would open below it        | `BrewLeaving.leaveFor()`                                                                | `src/app/brew/brew-form/brew-leaving.ts`                      |
| Put a brew that is left aside as the draft, or give it up                | `BrewDrafts`                                                                            | `src/app/brew/brew-form/brew-drafts.ts`                       |
| A message with a key of its own; one in the place of the one before      | `UIToast.showActionToast()`, `showUndoToast()`, both with `key`                         | `src/services/uiToast.ts`                                     |
| Say that something was done, was not done, or went wrong                 | `UIToast`: `showInfoToast()`, `showNoteToast()`, `showErrorToast()`                     | `src/services/uiToast.ts`                                     |
| Close a full-screen view with Android back                               | `dismissOnHardwareBack()`                                                               | `src/services/discardGuard/`                                  |
| Android back leads up one level in a view: its search, a page of a sheet | `leadUpWithHardwareBack()`, in a sheet `leadUpInSheet()`                                | `src/classes/angular/lead-one-level-up.ts`                    |
| Equipment form in a modal or beside the list                             | `injectEquipmentForm()`, `openFormModal()`                                              | `src/app/equipment/equipment-form.ts`                         |
| The head of a sheet: its title, "✕", "‹" where it leads on from another  | `app-sheet-head`                                                                        | `src/components/ui/sheet-head/`                               |
| Open a sheet (phone height, tablet dialog) and close it                  | `openSheet()`, `closeSheet()`                                                           | `src/components/ui/sheet/open-sheet.ts`                       |
| A list to tick from, its search and its key always in their place        | `openSheet()` with `steady`                                                             | `src/components/ui/sheet/open-sheet.ts`                       |
| A sheet that leaves in use what it ends above, the bar of a brew         | `openSheet()` with `above`                                                              | `src/components/ui/sheet/open-sheet.ts`                       |
| A sheet that is not opened by `openSheet()`: class `bq-sheet` and this   | `sheetFrame()`                                                                          | `src/components/ui/sheet/open-sheet.ts`                       |
| A part of a sheet or page that stays folded until somebody asks for it   | `app-fold-section`: `heading`, `count`, `said`; on a page `form="card"`, `headingLevel` | `src/components/ui/fold-section/`                             |
| A folded part that a search looks into: opens with it, then as before    | `foldForSearch()`                                                                       | `src/components/ui/fold-section/fold-for-search.ts`           |
| The rows of a list that is put in order, with `app-reorder-buttons`      | `order-rows.scss`: `.text`, `.line` in `ion-list.bq-rows`                               | `src/app/equipment/order-rows.scss`                           |
| Keys at the foot of a sheet, a line above while more lies below          | `app-sheet-keys`: `keys` (`isWaiting`), `below` (`.bq-sheet-end`), `pressed`            | `src/components/ui/sheet-keys/`                               |
| The same line below its head or its search while more lies above         | `app-sheet-edge`, first in its `ion-content` or in its menu                             | `src/components/ui/sheet-edge/`                               |
| Open a sheet with a long choice at the value chosen                      | `openAtChosen()`                                                                        | `src/components/ui/sheet/open-at-chosen.ts`                   |
| A sheet that closes once there is nothing to choose any more             | `openSheet()` with `end`; in the form of a brew `untilBegun()`                          | `src/components/ui/sheet/`, `src/app/brew/sheets/`            |
| A note, pairs to read, a head or ways that lead on in such a sheet       | mixins `note`, `pairs`, `head`, `ways`                                                  | `src/app/brew/sheets/_sheet-parts.scss`                       |
| A number on a sign in a head, such as how many filters are set           | `app-header-button` with `count`, `app-sheet-head` with `actionCount`                   | `src/theme/_count-badge.scss`                                 |
| The symbol of "Share" in a head or a sheet of actions                    | `SHARE_ICON`, `addShareIcon()`                                                          | `src/components/ui/share-icon.ts`                             |
| Order of a sheet "More actions": head, main action and by use, end       | `sheetGroups()`, `SheetOrder`                                                           | `src/stores/core/sheet-order.ts`                              |
| A measured or set number and its unit, all digits of one width           | `.bq-figure`                                                                            | `src/theme/_bq-blocks.scss`                                   |
| A number, a strong name or dots in a sentence, in every language         | `app-sentence` with a `Sentence`, made by `sentenceOf()`                                | `src/components/ui/sentence/`, `src/interfaces/i18n/`         |
| The dark head: each header but those of sheets, what goes on below it    | of itself (`_on-head.scss`); `.bq-on-head`                                              | `src/theme/bq-tokens.scss`                                    |
| The bar at the top of a page: title, a line below it that leads on       | `app-header` with `start`, `rolled`; `app-head-line`                                    | `src/components/header/`                                      |
| Whether what the head has below its bar has rolled away under it         | `rollsAwayUnderBar()` there, `headBelowBar()` in the bar or page                        | `src/components/header/rolling-heads.ts`                      |
| Sentences within one another or behind each other, an arrow unheard      | `sentenceOf()`, `joinedSentence()`; a part `{ sign }`                                   | `src/interfaces/i18n/sentence.ts`                             |
| The screen stays on as long as a page is open and wants it               | `injectScreenOn()`                                                                      | `src/app/brew/screen-on.ts`                                   |
| The bar at the foot of the new brew form and its live view               | `barOf()`, `sessionActionOf()`; `app-brew-bar` with `round`                             | `src/stores/brews/brew-bar-rules.ts`                          |
| A tick on the key that has saved something, in the place of its word     | mixins `word`, `tick`, `movement`                                                       | `src/theme/_done-tick.scss`                                   |
| The column of a brew on a wide screen; the whole width instead of it     | `--bq-brew-column`; set to `100%` by the page                                           | `src/theme/bq-tokens.scss`                                    |
| An outline for a bean, scale, grinder, frozen, roasted, vessel, buy …    | `ion-icon name="beanconqueror-nodo-…"`, thawed `…-iconoven-thaw`                        | `src/assets/custom-ion-icons/`                                |
| The answers of a sheet side by side while they fit, Cancel first         | `.bq-answers`                                                                           | `src/theme/_bq-blocks.scss`                                   |
| A question in a sheet: a sentence and its answers side by side           | `QuestionSheetComponent.ask()`                                                          | `src/components/ui/question-sheet/`                           |
| "Save" in the head of a form, held while it saves                        | `app-head-save`                                                                         | `src/components/ui/head-save/`                                |
| The action of a detail or a sheet across its footer, or two              | `app-save-line`, with `detail`, `icon` and `beside`                                     | `src/components/ui/save-line/`                                |
| What the camera of a phone on its side takes at either end of a line     | `--bq-edge-start`, `--bq-edge-end`                                                      | `src/theme/bq-tokens.scss`                                    |
| Choose one or several values in a sheet                                  | `choice-sheet`, `choice-multi-sheet`                                                    | `src/components/ui/`                                          |
| A row that opens a choice or sheet, one button at its end ("Brew")       | `app-choice-row` (`action`, `actionName`, `act`)                                        | `src/components/ui/choice-row/`                               |
| Such a row led by its name, with a line below and how it stands          | `app-choice-row strong`, below a title `flush`, in a form `.bq-rows`; `icon`            | `src/components/ui/choice-row/`                               |
| A device as a row: name, state, one button; in a sheet its value, too    | `app-device-row`, in the list of a sheet `flush` with `[bqValue]`                       | `src/components/ui/device-row/`                               |
| How a device stands: a full dot or a ring, and a word                    | `app-standing`: `on`, `word`                                                            | `src/components/ui/standing/`                                 |
| The red one of outlined buttons, the thing to do now                     | class `bq-outline-pill-main` beside `bq-outline-pill`                                   | `src/theme/_outline-pill.scss`                                |
| Something to know in a line of a card, or a message, up to two keys      | `app-note-line` (`actions`, `acted`; `opens`; `inverted`, a message)                    | `src/components/brews/note-line/`                             |
| The same in fewer words where its line has less room                     | `app-note-line` with `shorter`                                                          | `src/components/brews/note-line/`                             |
| Pick a bean, grinder, preparation, vessel … in the form of a brew        | `EntityChooser.choose()`                                                                | `src/services/entity-chooser.ts`                              |
| The same in the older form: a field with its names                       | `EntityPickerDirective`                                                                 | `src/directive/entity-picker.directive.ts`                    |
| Ticks, chosen row and result of an equipment chooser                     | `selectionState()`, `selectResult()`                                                    | `src/app/equipment/selection-state.ts`                        |
| Rows, chips, empty state, split view                                     | the building blocks                                                                     | `src/components/ui/`                                          |
| A form value, or a choice, as a box; boxes side by side as they fit      | `app-cell`, `app-cell-grid`, `.bq-pick`; `.bq-field` on Ionic's input                   | `src/components/ui/cell/`, `_bq-blocks.scss`                  |
| The card of a form with boxes and rows                                   | `.bq-form-card`                                                                         | `src/theme/_bq-blocks.scss`                                   |
| The sign of something that runs: the turning bean, or the logo           | `app-busy-mark` (`look`, `size`), beside the words for it                               | `src/components/ui/busy-mark/`                                |
| That bean before the words for what is waited for, in a line             | `.bq-busy-line`, `quiet` among other lines                                              | `src/theme/_bq-blocks.scss`                                   |
| A key that works: a ring in it, and it keeps the focus                   | `ion-spinner.bq-ring`, `aria-busy` and `appHeldKey` on the key                          | `src/theme/_bq-blocks.scss`                                   |
| The card over a page that has to wait, with a number where it is known   | `UIAlert.withLoadingSpinner()`, `showLoadingCount()`, `setLoadingCount()`               | `src/services/uiAlert.ts`                                     |
| The steps of a process that runs, each with its state in a word          | `app-step-list`, filling a card or a sheet                                              | `src/components/ui/step-list/`                                |
| A field of names and terms that the phone does not correct               | `app-cell` with `terms`                                                                 | `src/components/ui/cell/`                                     |
| An exact number set with − and +, in a row; large where it leads a sheet | `app-stepper` in `.bq-stepper-row`, `longest`, `clears`, `holds`; `big` with `notation` | `src/components/ui/stepper/`                                  |
| How full something is, what goes, or that it is waited for, as a bar     | `app-rest-bar`: `value`, `after`, `parts`, `whole`, `tone`, `waiting`                   | `src/components/ui/rest-bar/`                                 |
| What was used and in how many brews, each with a bar, in a detail        | `app-brew-shares`                                                                       | `src/app/equipment/brew-shares.component.ts`                  |
| A key that steps a value and goes on while it is held down               | `(appHoldRepeat)`                                                                       | `src/components/ui/hold-repeat/`                              |
| The digits a step has changed roll to their place                        | `app-digit-roll`: `step` with `from`, `to`, `by`                                        | `src/components/ui/digit-roll/`                               |
| A field as wide as the number typed in it, in every web view             | mixins `number-line`, `typed-copy`, `typed-field` (`data-text`)                         | `src/theme/_field-box.scss`                                   |
| A number that flashes as a device hands it over, also the same again     | `flashWithCount()`, mixin `flash`                                                       | `flash-with-count.ts`, `src/theme/_field-box.scss`            |
| A card of the redesigned brew: what it lies on, and its heading          | mixins `surface`, `heading`                                                             | `src/theme/_paper-card.scss`                                  |
| A slider on a page or in a sheet: its bar, its knobs, 44 high            | mixin `slider`                                                                          | `src/theme/_slider.scss`                                      |
| An arrow behind a text that leads on, always beside its last word        | mixins `text`, `arrow`, `key`                                                           | `src/theme/_leads-on.scss`                                    |
| A row that is one key, in a card or in a sheet                           | mixin `look`                                                                            | `src/theme/_row-key.scss`                                     |
| A field whose number is replaced by what is typed after a tap            | `[appSelectOnFocus]`                                                                    | `src/components/ui/select-on-focus/`                          |
| A name on one line that wraps where it is longer than its field          | `ion-textarea[appOneLine]`                                                              | `src/directive/one-line.directive.ts`                         |
| A form whose sections are cards, of boxes or of rows (`.bq-rows`)        | `.bq-form-sheet`, `.bq-form-section`, `-head` with a key at its end                     | `src/theme/_bq-blocks.scss`                                   |
| The photos of an entry beside the first field of its form                | `.bq-photo-lead` round `photo-add` and the field                                        | `src/theme/_bq-blocks.scss`                                   |
| Symbol of the currency of the settings                                   | `currencySymbol()`                                                                      | `src/stores/core/currency.ts`                                 |
| A cost with the decimals and the symbol of its currency                  | `costValue()`                                                                           | `src/stores/core/value-text.ts`                               |
| Whether a filter brew can have two weights, by the scale set up          | `hasTwoWeights()`                                                                       | `src/stores/settings/second-weight-rules.ts`                  |
| Which scales can weigh the drink of a filter brew beside the one below   | `takesDrinkScale()`, `drinkScaleWays()`; stored by `DeviceCommands.setDrinkScale()`     | `src/stores/settings/drink-scale-rules.ts`                    |
| A single value of a form as a row, label and value                       | `app-field-row`                                                                         | `src/components/ui/field-row/`                                |
| One of two to five short words (segment), "More fields · n"              | `app-segment`, `app-more-row`                                                           | `src/components/ui/segment/`, `more-row/`                     |
| Roast degree as five colour fields, or its one before a number           | `app-roast-swatches`, `app-roast-swatch`                                                | `src/components/ui/roast-swatches/`, `roast-swatch/`          |
| A rating as five stars, in halves too                                    | `app-star-rating` (`half`, `announce`; `brass` as on a brew)                            | `src/components/ui/star-rating/`                              |
| Arrow keys, Home/End and Tab stop of a radio group                       | `radioKeyTarget()`, `chooseByKey()`                                                     | `src/components/ui/radio-keys/`                               |
| See one group of a page: "All 48", "Espresso 12", below the head         | `app-filter-strip`                                                                      | `src/components/ui/filter-strip/`                             |
| Rows in a card of a detail: name, quiet line, value at the end           | `equipment-rows.scss` with `app-detail-group rows`                                      | `src/app/equipment/`                                          |
| The photos or the drawing in the head of a detail, a word at large text  | `app-detail-photo` (`word` below a head that is `bare()`)                               | `src/components/ui/detail/`                                   |
| The dot before the state of a device, full while it is on, else a ring   | mixin `lamp`                                                                            | `src/theme/_lamp.scss`                                        |
| Break a long name that somebody typed in with a hyphen                   | `hyphens.long-words`                                                                    | `src/theme/_hyphens.scss`                                     |
| An empty origin of a bean                                                | `emptyOrigin()`                                                                         | `src/stores/beans/bean-origin-rules.ts`                       |
| Focus an element Ionic has not rendered or shown yet                     | `focusWhenShown()`                                                                      | `src/services/a11y/focus-when-shown.ts`                       |
| Focus an element after the render that shows it                          | `focusAfterRender()`                                                                    | `src/services/a11y/focus-when-shown.ts`                       |
| Scroll an element into view after the render that moves it               | `revealAfterRender()`                                                                   | `src/services/a11y/focus-when-shown.ts`                       |
| In the form of a brew: back to the key that has opened something         | `FormFocus`: `opener()`, `backTo()`                                                     | `src/app/brew/brew-form/form-focus.ts`                        |
| Whether the page around a component can be seen by the user              | `pageInFront()`                                                                         | `src/services/a11y/page-in-front.ts`                          |
| Take what is still typed in a field before a key does something          | `leaveField()`                                                                          | `src/services/a11y/leave-field.ts`                            |
| Whether somebody types in the form of a brew, for what would move there  | `FormTyping.isTyping()`                                                                 | `src/app/brew/brew-form/form-typing.ts`                       |
| The name of a Bluetooth device that has connected, not its address       | `connectedTitle()`, `scaleTitle()`                                                      | `known-device-rules.ts`, `scale-role-rules.ts`                |
| Why nothing can be searched over Bluetooth, and the button that helps    | `SearchAccess` (only `ask()` asks), `searchBlocked()`                                   | `src/services/search-access.service.ts`                       |
| A sentence under or above a button, said with the button                 | `app-button-hint`                                                                       | `src/components/ui/button-hint/`                              |
| A fixed foot that ends the content at large text or when it is too tall  | `footFlowsOf()`, `footFlows()`, `.foot.flow` (`_start-page.scss`)                       | `src/components/ui/page-foot/`                                |
| A line that does with fewer words before it wraps, by what fits into it  | `fitLine()`, again with `refitOnResize()`                                               | `src/components/ui/brew-bar/`, `src/classes/angular/`         |
| Suggestions while typing in a field, or with its focus (combobox)        | `app-typeahead` (`onFocus`), `combobox.ts`; in a cell `suggestOnFocus`                  | `src/components/ui/typeahead/`                                |
| Say how many suggestions a field shows                                   | `suggestionCountAnnouncer()`                                                            | `src/services/a11y/suggestion-count.ts`                       |
| The last grind size entered in brews, an empty one or 0 is none          | `lastEnteredGrind()`, `enteredGrind()`                                                  | `src/stores/mills/last-grind.ts`                              |
| Count values across entries, without blanks                              | `countValues()`                                                                         | `src/stores/core/count-values.ts`                             |
| Open a screen the start bundle leaves out, a message if it fails         | `ScreenLoader.load(() => import(…))`                                                    | `src/services/screenLoader/`                                  |
| A task after the next frame (not before its paint), with `DestroyRef`    | `afterFrame()`                                                                          | `src/classes/angular/after-frame.ts`                          |
| Data for the parts of a screen of which only what has changed is new     | `keptView()`, `keptParts()`                                                             | `src/classes/angular/kept-view.ts`                            |
| Whether a brew is recorded right now, in whichever form                  | `BrewRecordings`: `note()`, `any()`, `whenLastEnds()`                                   | `src/stores/brews/brew-recordings.ts`                         |
| Let the next brew wait for what the one before has still to ask          | `OpenQuestions`: `hold()`, `answered()`                                                 | `src/stores/brews/open-questions.ts`                          |
| The graph of a brew from before its start until after its end            | `app-live-chart` with `liveMarks()`, `liveViewport()`                                   | `src/components/brews/live/live-chart/`                       |
| The numbers of a brew before, in and after the shot, none rendered anew  | `app-live-plate`, `app-readings`: `write()`, `writeTime()`                              | `src/components/brews/live/`                                  |
| Weight, target and time of it as one line, for a title row               | `app-live-plate` with `brief`; the title above it: `quiet`                              | `src/components/brews/live/`, `src/components/header/`        |
| The camera beside a live graph                                           | `LiveCamera`, with its place `CAMERA_PLACE`                                             | `src/app/brew/brew-flow/`                                     |
| A sheet of a brew that runs, which closes with it                        | `BrewFormSheets.open()`; to end it above the bar: `barInUse()`                          | `src/app/brew/brew-form/brew-form-sheets.ts`                  |
| A text that can change with every frame, past every signal               | `oncePerFrame()`, `writeText()`                                                         | `src/components/brews/live/readings/frame-writer.ts`          |
| A line that does without one thing after the other as long as it is cut  | `fitLine()`                                                                             | `src/components/ui/brew-bar/fit-line.ts`                      |
| A graph with its labels around it or lines open where a device was away  | `UplotRendererOptions`; `FlowSeriesBuffer.gap()`                                        | `src/components/brews/graph/`                                 |
| A reference curve in the colours of the lines that it belongs to         | `matchedToLines()`                                                                      | `src/components/brews/graph/reference-look.ts`                |
| Connect a machine over Bluetooth only to read it, and let go of it       | `MachineLink.connectToRead()`, `BluetoothPreparationDevice.holderOf()`                  | `src/services/move2-reading.ts`                               |
| Search for devices over Bluetooth in a wizard, and connect one of them   | `app-nearby-devices` with the `NearbyTexts` of its kind, its `search` and `state`       | `src/app/equipment/`                                          |
| How connecting a device went; the values that it reports now             | `app-connected-card`, `app-reported-values` with `ReportRow`s                           | `src/app/equipment/`                                          |
| The rows, keys and sentences of the steps of connecting a device         | `@use` of `connect`                                                                     | `src/app/equipment/_connect.scss`                             |
| The Bluetooth grinder of a mill, for a screen about its connection       | `GrinderLink`, provided by the screen; `open()`, `close()`, `pick()`, `connect()` …     | `src/services/grinder-link.service.ts`                        |
| Keep the values of a brew before its start and its grinder in step       | `GrinderSync`, provided by the form; `attach()` with a `GrinderSyncHost`, `view`        | `src/services/grinder-sync/grinder-sync.ts`                   |
| "Rebuilt?" where the scale of a grinder with brews is to change          | `askRebuilt()`                                                                          | `src/app/mill/mill-form/ask-rebuilt.ts`                       |
| The speed of a grinder, or its scale, in short                           | `speedSummary()`, `scaleSummary()`                                                      | `src/stores/mills/mill-form-rules.ts`                         |

The language as a signal (`appLanguage()`) and translated texts (`appText()`) live in
`src/services/i18n/app-language.ts`. Never pass the raw app language (`zh_TW`, `pt_BR`) to
`Intl`, `toLocale*` or `localeCompare`: it is not a valid language tag and throws. ESLint asks for
`languageTag()` there.

## Building and Running Beanconqueror

You can perform most development work in a browser instead of running on Android or iOS.
This has the advantage that builds and reloads are generally much faster than on the native platforms.
Please note, however, that not all functionality is available in the browser.
For features such as QR code scanning or Bluetooth devices you will need develop on the mobile platforms.

### Browser

You can build the app in live reload mode using the following command:

```shell
pnpm start
```

After that, open http://localhost:4200/ in your browser.
It is recommended to use the browser developer tools and select a phone preset to have a sensible layout to work with.

#### Finding values that change without a signal

The app runs without zone.js (`provideZonelessChangeDetection()` in `src/main.ts`), so a
template value updates only after a signal, `markForCheck`, a template event or a
navigation. The development build in the browser (`pnpm start`, the E2E tests) adds an
exhaustive `checkNoChanges` every 2 s (`CHECK_NO_CHANGES` in
`src/environments/environment.ts`): a value that changed without notifying Angular shows up
in the browser console as `NG0100: ExpressionChangedAfterItHasBeenCheckedError` with the
component and the expression. Production builds and the native app (also
device test builds from `pnpm run build`) never run the check
(`src/classes/angular/check-no-changes.ts`).

- `intervalMs` checks every view periodically. It is what reports `Eager` views whose
  fields change after an `await`, in a timer or in a native callback. Without it (`0`) only
  `OnPush` views that miss `markForCheck` are reported, and only when some other change runs
  a tick.

### Mobile Apps

For mobile devices you can use multiple workflows.
In essence, all of them need to perform the following steps:

- Build the web application bundle
- Copy the web application bundle to the native platform and synchronize dependencies (if required)
- Build the native application
- Deploy it to a test device (or emulator)

#### Standalone App Workflow (Without Live Reload)

The web application bundle can be easily built using the following command:

```shell
pnpm run build
```

Make sure you are not running a live reload server in another terminal window to prevent conflicts.

The built bundle can be synchronized to a mobile platform project using the following command:

```shell
pnpm run -- cap sync <platform> # where <platform> is either 'android' or 'ios'
```

After that, you can use the respective mobile IDE (Android Studio or Xcode) to build and deploy the app.

iOS uses the Swift Package Manager (no CocoaPods). `cap sync ios` writes `ios/App/CapApp-SPM/Package.swift`
with the plugin paths in `node_modules/.pnpm`, which change with every plugin update or patch: sync before
building and commit the changed file together with `pnpm-lock.yaml`. Open `ios/App/App.xcodeproj`; the
resolved package versions are pinned in its `Package.resolved`.
To run the respective IDE, use the following command:

```shell
pnpm run -- cap open <platform> # where <platform> is either 'android' or 'ios'
```

If you want to, you can also run the following command to synchronize, build and directly deploy and run the app:

```shell
pnpm run -- cap run <platform> # where <platform> is either 'android' or 'ios'
```

Please note that the `cap` commands do not build the web bundle.
If you want an all-in-one command, use this: (The example is for a typical `bash`-like shell)

```shell
pnpm build && pnpm run -- cap run android
```

#### Live Reload in Native Apps

Start the development server in one terminal and the native app in a second one:

```shell
pnpm start
pnpm run live:android   # Android emulator or a device connected via USB
pnpm run live:ios       # iOS simulator
```

`live:android` forwards port 4200 to the device (`adb reverse`), so the app loads `http://localhost:4200` and the development server stays private to your machine.
The app reloads whenever you save a file.
Quit with Ctrl+C; Capacitor then removes the development server URL from the native configuration again.
If it was not removed (for example after a crash), run `pnpm run cap sync <platform>`.
The installed app keeps loading `http://localhost:4200` until you install a normal build again (`pnpm run cap run <platform>`).

For a physical iOS device, the development server has to listen on your network interface:

> [!WARNING]
> This will open the development server on your external network interface.
> Proceed with caution, especially if you are currently on an untrusted network!

```shell
pnpm start --host 0.0.0.0
pnpm exec cap run ios --live-reload --host <your-computer-ip> --port 4200
```

## Capacitor Configuration Hack

To support existing installations, we need to use very specific URL schemes and hostnames in our native apps.
To make matters worse, these differ between Android and iOS.
In order to make this happen, we need to employ a terrible hack in our Capacitor configuration, at least until https://github.com/ionic-team/capacitor/issues/3976 is resolved.

For you as a developer, this means that almost all commands involving the `capacitor` CLI need to supply the current mobile platform as an environment variable.
That variable is called `CAPACITOR_PLATFORM_OVERRIDE` and valid values are `android` or `ios`.

Keep this in mind if `capacitor` CLI commands fail in mysterious ways.

## Create a Production build

You can create a production build of the web application (which will created more optimized and minified code) using the following command:

```shell
pnpm run -- build --configuration 'production'
```

You then need to sync both mobile platforms again:

```shell
pnpm run cap sync android && pnpm cap sync ios
```

After this, you can use the native IDEs to create a production-ready build of the application.

Normal debug builds can be created using the following command:

```shell
pnpm run -- build  && pnpm run capsync
```

Normal production builds can be created using the following command:

```shell
pnpm run -- build --configuration 'production' && pnpm run capsync
```

Generate from the bean.proto:

```shell
 pnpm run generate_proto
```

## Store release notes

The localized "What's new" texts come from `UPDATE_TEXT_TITLE_TITLE.<version>.DESCRIPTION` in
`src/assets/i18n/*.json`. [fastlane](https://docs.fastlane.tools/) uploads them to App Store Connect
(`deliver`) and Google Play (`supply`) in one step. Only the release notes are uploaded: no builds,
screenshots or other store metadata.

Install fastlane once, for example with `brew install fastlane`.

Generate the files without uploading (written to `fastlane/metadata`, which is not committed):

```shell
python3 tools/extractTranslations.py src/assets/i18n --version 9.0.0 --fastlane fastlane/metadata
```

- The Android changelog file is named after `versionCode` from `android/app/build.gradle`; override
  it with `--version-code`.
- Google Play allows 500 characters per language. Longer texts are reduced to the section headings.
- Languages without a text for the version are skipped with a warning. `--fallback en` uses the
  English text instead, `--strict` exits with an error on any warning.
- The mapping from app language to store locale is `STORE_LOCALES` in the script. Note that `deliver`
  activates every language folder it finds as a new App Store language.

Upload (both lanes regenerate the files first and run strict unless `strict:false` is passed):

```shell
fastlane ios release_notes version:9.0.0
fastlane android release_notes version:9.0.0 track:beta
```

- `version` is the i18n key of the text, not the store version, so a hotfix such as 8.8.1 can upload
  the 8.8.0 text.
- iOS: the notes go to the version currently in preparation in App Store Connect; create it there
  first. The lane never creates or renames a version. `deliver` shows an HTML preview to confirm;
  `force:true` skips it. Nothing is submitted for review and precheck is not run.
- Android: the build with that `versionCode` must already be in a release on the given track
  (`production` by default). `validate_only:true` checks without publishing.

Credentials are read from environment variables and must be stored outside the repository:

| Variable                                                                  | Purpose                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------- |
| `APP_STORE_CONNECT_API_KEY_KEY_ID`, `APP_STORE_CONNECT_API_KEY_ISSUER_ID` | App Store Connect API key ID and issuer ID        |
| `APP_STORE_CONNECT_API_KEY_KEY_FILEPATH`                                  | Path to the downloaded `AuthKey_<id>.p8`          |
| `APP_STORE_CONNECT_API_KEY_PATH`                                          | Alternative: path to a fastlane API key JSON file |
| `SUPPLY_JSON_KEY`                                                         | Path to the Google Play service account JSON key  |

Run the script's tests with `python3 -m unittest discover -s tools/tests`.

## Release checklist

Before every store release, hotfixes included, with the release build on an iPhone and an Android
phone. Automatic points run in CI or with the named command; manual points are checked by a person
on the device. Browser tests replace native plugins (see [Native plugins](#native-plugins)), so
they cover only the app's side. A release with data updates also follows
[Rolling out a major release](#rolling-out-a-major-release).

| Point                                                                                                                                                                                                        | Device          | Check                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keyboard: the view moves up, so the focused field stays visible above the keyboard (brew form, bean form, search), and while a brew runs above its bar, which stays there.                                   | iPhone, Android | Automatic on Android for the brew form: `pnpm e2e:device keyboard` (see [Device tests](#device-tests)). Manual on the iPhone, for the bar, the bean form and search                                                                                  |
| Status bar and navigation bar take the page colour in light and dark mode, also when the app setting differs from the system.                                                                                | iPhone, Android | Automatic for the colour: `e2e/system-bars.spec.ts`. Manual for the native bars                                                                                                                                                                      |
| Safe area: nothing lies under the notch, the camera cutout or the home indicator; tab bar and bottom buttons stay clear of them, upright and turned.                                                         | iPhone, Android | Manual                                                                                                                                                                                                                                               |
| Bluetooth: pair a scale, its weight arrives during a brew, it connects again after a restart of the app.                                                                                                     | iPhone, Android | Automatic on Android: `pnpm e2e:device scale` (see [Device test with a scale](#device-test-with-a-scale)). Manual on the iPhone                                                                                                                      |
| NFC: write a bean to a tag and open the bean by reading the tag.                                                                                                                                             | iPhone, Android | Automatic for the link: `src/services/nfcService/*.spec.ts`, `e2e/bean-scan.spec.ts`, `e2e/bean-share-code.spec.ts`. Manual for the tag                                                                                                              |
| Backup and import: export, import the file again, counts match; a backup file is written before the import.                                                                                                  | iPhone, Android | Automatic: `e2e/import-backup.spec.ts`, `pnpm e2e:device` (export and import on Android, see [Device tests](#device-tests)). Manual on the iPhone and with a real backup                                                                             |
| Update over the installed store version with real data, not a fresh install: all entries and photos are there, and the web view keeps its origin (`capacitor.config.ts`), else the stored data is not found. | iPhone, Android | Automatic for the data: `e2e/update-from-8-8.spec.ts`, `src/services/__tests__/dataUpdateFiles.spec.ts`. Automatic on Android for the update over the previous release: `pnpm e2e:device update`. Manual on the iPhone and with real data and photos |
| Native functions: app shortcuts (quick actions) and NFC links open the app where they should. Add widgets and Live Activities here once the app has them.                                                    | iPhone, Android | Automatic for the app's reaction: `e2e/brew-quick-action.spec.ts`. Manual from the home screen                                                                                                                                                       |
| Device checks still open for finished changes are done.                                                                                                                                                      | As noted there  | Manual                                                                                                                                                                                                                                               |
| After the release: the fixes made on `develop` for the store version are taken over into `feature/redesign`.                                                                                                 | None            | Manual                                                                                                                                                                                                                                               |

Before a release in December, also check the year in review:

| Point                                                                                               | Device          | Check                                                                                             |
| --------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------- |
| It appears in December and in January, both times with the data of the year that ends.              | iPhone, Android | Automatic: `src/app/dashboard/__tests__/dashboard.page.spec.ts`. Manual on the device             |
| "Most expensive bean" compares the price per kg and counts the frozen portions of one bag together. | iPhone, Android | Automatic: `src/services/unwrapped/__tests__/unwrapped.service.spec.ts`. Manual with real data    |
| The country average in the statistics uses the bean rating and leaves unrated beans out.            | iPhone, Android | Automatic: `src/stores/statistics/__tests__/statistic-chart-rules.spec.ts`. Manual with real data |

## Rolling out a major release

Checklist for a release with data updates (such as 9.0). Store consoles (Google Play Console, App
Store Connect) are operated by the maintainer only: moving stages, pausing a rollout and requesting
reviews. Developers prepare builds, watch the signals and write a daily summary.

### Before the beta

- [ ] CI is green on the release branch (unit tests, both E2E time zones).
- [ ] Device test on a Pixel and an iPad: update from the store version 8.8.2 with 30,000 brews.
      Counts of beans, brews and mills match before and after; note backup size and duration.
- [ ] Way back: a 9.0 export imports into 8.8.2 with matching counts.
- [ ] The fallback build (see below) is built once and installed over data migrated by 9.0 on a
      Pixel and an iPad, both builds with the same signature: it starts, counts match, and entries
      added and changed in it are still there after updating to the next 9.0 build.
- [ ] English and German texts are complete; other languages fall back to English.

### Beta

- [ ] External TestFlight group and closed Play test track with the store signature, so the
      real update path from the installed store version is tested.
- [ ] At least 14 days and 2 builds; 20 to 50 testers, at least 3 with more than 9,000 brews,
      several scales and machines, both platforms and one older Android phone.
- [ ] Testers export their data in 8.8 and keep the file outside the app before updating.
- [ ] Feedback goes through the existing Discord groups; testers share logs from the app.

The beta ends when all of these hold; otherwise it is extended, never skipped:

- [ ] No confirmed data loss.
- [ ] At least 15 completed updates with more than 1,000 brews, 3 of them with more than 9,000.
- [ ] No open crash or data bug.

### Staged rollout

- [ ] Start on a Tuesday or Wednesday, not between 20 December and 6 January, with the maintainer
      reachable for the first 72 hours.
- [ ] Android staged rollout 5 % → 20 % → 50 % → 100 %, each stage at least 72 hours (Android
      vitals lag one to two days).
- [ ] iOS: submit for review at least 3 days ahead with manual release. Release only after a
      clean 20 % stage on Android, then use phased release over 7 days. Manual updates in the App
      Store skip the phased release, so Android goes first.
- [ ] Daily: summarise Android vitals, App Store crashes, store reviews and Discord.

### Stop criteria

Halt at once (Play Console: halt rollout; App Store Connect: pause phased release) on:

- a confirmed data loss (counts differ and are not explained by removed exact duplicates);
- Android user-perceived crash rate above 1.09 % or more than twice that of 8.8.2, ANR rate above
  0.47 %; iOS crashes per session more than twice those of 8.8.2;
- 3 or more independent reports of the same blocking bug (start, saving, scale) within 24 hours.

Do not move to the next stage while:

- a single crash or data bug is not yet reproduced;
- many users report that the backup before the data update failed;
- start time with more than 9,000 brews is more than twice that of 8.8.

Analytics are opt-in and send nothing without consent, so they are not a stop signal. There is
no crash reporting SDK.

With consent, a start at which a data update was open sends the Matomo event `STARTUP` /
`DATA_UPDATE` with `done`, `backup_failed` or `open:UPDATE_n` (the first update not stored as
done). An update that keeps failing sends its value again at every start, `done` comes once, so
count unique visitors per value, not events. A start whose data cannot be read, or whose check
fails before it ends, sends nothing.

### Hotfix

- [ ] Branch `hotfix/<version>` from the release tag; fix, test, tag.
- [ ] Android: publish the new version on the current stage.
- [ ] iOS: pause the phased release and request an expedited review in App Store Connect.
- [ ] A broken data update is fixed with a new update step or by reopening the broken one, never
      by changing an update step that has already run on user devices.
- [ ] Merge the hotfix back into the development branch.

### Fallback to 8.8

Last resort when 9.0 is broken in the stores and no hotfix can ship in time: the 8.8 code is
published with a version number above the broken 9.0, so users get it as a normal update. Only
the maintainer decides to use it, and only if the fallback build passed its test before the start (see
"Before the beta").

- [ ] Halt the rollout first (Play Console: halt rollout; App Store Connect: pause phased release).
- [ ] Branch `fallback/<version>` from the store tag `v8.8.2` plus the commits on `develop` after
      it, with these patches, all about data safety:
  - Before every import, write a backup file `pre-import/Beanconqueror_pre_import_<UTC>.zip`,
    named like the 9.0 backups so that 9.0 lists and rotates it. 8.8 keeps the data before an
    import only in memory, and the next change of the day overwrites the daily backup.
  - List `pre-import/Beanconqueror_pre_import_*.zip` and `pre-import/Beanconqueror_pre_migration_*.zip`
    with the automatic backups, so the backup from before the data update can be restored on
    Android.
  - Keep the credentials stored on the device when importing: files written by 9.0 hold them
    empty, and 8.8 would overwrite the stored ones.
  - Store the time of a cut graph once, as whole seconds and the rest below 1000 ms
    (`brew-popover-cut.component.ts`). 8.8 stores it twice, and UPDATE_21, which repairs that, does
    not run again at a start.
  - Remove the `LAST_RESTORE` value on start. 8.8 does not stamp changed entries, so 9.0 could
    take the data for an unchanged import and delete that backup first when rotating.
- [ ] Version above the broken 9.0 in every number (`versionName`, `versionCode`,
      `MARKETING_VERSION`, `CURRENT_PROJECT_VERSION`), for example 9.0.1. The fixed 9.0 gets the
      next number again.
- [ ] 8.8 keeps what it does not know: new fields, settings, storage keys, data update steps and
      the backups in `pre-import/` stay. Unlike 9.0, 8.8 deletes daily backups older than eight
      days. Entries added or changed in 8.8 have no or outdated change info.
- [ ] The fixed 9.0 (for example 9.0.2) adds a new data update step that fills in the missing
      change info, after the backup like every update step. UPDATE_16 to UPDATE_22 count as done
      and do not run again.
