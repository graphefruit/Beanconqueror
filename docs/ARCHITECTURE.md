# Beanconqueror Architecture

This document describes how the app is built today, which parts are known to be
hard to change, and the rules that new code follows. Every statement names the
files it is based on; if the code and this document disagree, the code wins and
this document needs an update.

Contents:

1. [Overview](#1-overview)
2. [Data](#2-data)
3. [Devices](#3-devices)
4. [UI layer](#4-ui-layer)
5. [Known legacy areas](#5-known-legacy-areas)
6. [Target picture for new code](#6-target-picture-for-new-code)
7. [Testing rules](#7-testing-rules)

## 1. Overview

### Platform and stack

| Concern          | Choice                                                                                                      | Where                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Framework        | Angular 22, standalone components, bootstrapped without NgModules                                           | `package.json`, `src/main.ts`                                                    |
| Language         | TypeScript 6, with the defaults of TypeScript 5 (`strict: false`, …)                                        | `tsconfig.json`                                                                  |
| UI kit           | Ionic 9, `md` mode on every platform (iOS included)                                                         | `src/main.ts` (`provideIonicAngular({ mode: 'md' })`)                            |
| Native shell     | Capacitor 8 (Android, iOS), plus a few Cordova plugins (BLE)                                                | `capacitor.config.ts`, `package.json`                                            |
| Storage          | Ionic Storage (IndexedDB first)                                                                             | `src/main.ts`, `src/services/uiStorage.ts`                                       |
| i18n             | ngx-translate, JSON files per language                                                                      | `src/main.ts`, `src/assets/i18n/`                                                |
| Charts           | Statistic cards as text first: sentence, bars or columns of CSS, table; no chart library for the statistics | `src/app/statistic/cards/`                                                       |
| Brew graph       | uPlot, loaded lazily, behind a port (`BrewChartPort`) that draws from a buffer                              | `src/components/brews/graph/`                                                    |
| Change detection | zoneless (`provideZonelessChangeDetection()`); existing components `ChangeDetectionStrategy.Eager`          | `src/main.ts`, `src/classes/angular/check-no-changes.ts`                         |
| Tooling          | pnpm, ESLint (with a suppressions ratchet), Prettier, Karma, Playwright                                     | `package.json`, `eslint.config.mjs`, `src/karma.conf.js`, `playwright.config.ts` |

### Supported platforms

The app runs in the system WebView, so Angular's browser support sets the minimum
platform versions. Angular 22 supports the browsers that are "Baseline widely
available" on 2026-05-07: Chrome, Edge and Firefox 119+, Safari and iOS 17+.

| Platform | Minimum                                                             | Where                                                                                       |
| -------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Web      | Chrome, Edge, Firefox 119+, Safari 17+                              | `.browserslistrc`                                                                           |
| iOS      | iOS 17.0 (WKWebView is Safari of the same version)                  | `IPHONEOS_DEPLOYMENT_TARGET` in `ios/App/App.xcodeproj`, `ios/App/CapApp-SPM/Package.swift` |
| Android  | Android 8.0 (`minSdkVersion = 26`) with Android System WebView 119+ | `android/variables.gradle`, `android.minWebViewVersion` in `capacitor.config.ts`            |

On Android the WebView is updated through Google Play independently of the
system: Android 8 and 9 get WebView versions up to 138, Android 10 and later the
current one. A device that never updated its WebView can still be below 119.
Capacitor then loads `server.errorPath` (`src/assets/webview-unsupported.html`)
instead of the app; the page asks, in English or German, to update Android System
WebView in Google Play. The same page appears if the app page fails to load, then
with a retry link.

### Start sequence

`src/main.ts` registers the providers (storage driver, router, translations
with `en` as default and fallback, Ionic in `md` mode, the global
`BeanconquerorErrorHandler`) and bootstraps `AppComponent`
(`src/app/app.component.ts`). The component then runs the following steps:

```mermaid
sequenceDiagram
    participant Main as main.ts
    participant App as AppComponent
    participant Storage as UIStorage + collection services
    participant Update as UIUpdate
    participant Helper as UIHelper

    Main->>App: bootstrapApplication()
    App->>App: ngOnInit: ThemeService.initializeBeforeAppReady()
    App->>App: ngAfterViewInit: __appReady()
    App->>Storage: platform.ready() → UIStorage.init(),<br/>(native only) UIExportImportHelper.checkDatabaseReadable()
    App->>Storage: DeviceIdentityService.initialize() (awaited),<br/>DeletionJournalService.initialize() (not awaited)
    App->>App: status bar, logging, iOS quick actions
    App->>App: (native only) UIExportImportHelper.checkBackup()
    App->>Storage: initializeStorage() for all 11 collections
    App->>Storage: Promise.all(storageReady())
    App->>App: __finishStart(): await Swiper (loaded since the component was created)
    App->>App: __setDeviceLanguage(), so messages of the migrations are in the app language
    App->>Update: __checkUpdate() → UIUpdate.checkUpdate() (migrations)
    App->>Storage: DeleteCommands.finishInterrupted()
    App->>App: __initApp(): analytics, ThemeService.initialize(),<br/>welcome/update screens, Bluetooth reconnect (after 3 s)
    App->>Helper: setAppReady(1)
    App->>App: __checkStartupView(): start view, without the form of a new brew<br/>when a link opened the app
    App->>App: after the first frame: BrewReferencesService.logMissingReferences(),<br/>UIBrewHelper.loadBrewForm(), AttachmentManifestService.start() (background, native only),<br/>initialDataTrackings() (background)
```

Routes wait for this: every top-level route carries the `appReady` resolver,
which waits for the promise of `UIHelper.isBeanconqurorAppReady()`
(`src/app/app.routes.ts`, `src/services/uiHelper.ts`). Code that runs outside a
route (services, quick actions) waits on the same promise.

The native splash screen stays until the first page is rendered, so no empty
screen shows between the two: `StartSplashService` hides it after the render
that follows the first `NavigationEnd`, earlier when an Ionic overlay is about
to present (`willPresent`: the database dialog, the backup restore, the welcome
and update screens, error messages), and at the latest after 20 s, so a start
that hangs is not hidden behind it. A failed bootstrap hides it in
`showStartFailure()`.

If one collection fails to load, the app shows a blocking error message
(`UIAlert.showAppShetItSelfMessage()` in `__appReady`). A collection that
could not be read counts as failed to load, not as empty (see "Storage
layer").

### Routing and navigation

```
/                         → redirect to /home/dashboard
/home                     HomePage (eager), ion-tabs with four tabs
  /home/dashboard         Home
  /home/brews             Brews
  /home/beans             Beans
  /home/profile           Profile hub
  /home/profile/preparations   preparation methods (in the profile tab's stack)
  /home/profile/mills          grinders (in the profile tab's stack)
  /home/preparations, /home/mills   redirects kept for old links
/settings, /statistic, /water-section, /roasting-section, /graph-section,
/helper, /info, /brew-parameter, /bean-parameter, /baristamode   (lazy)
```

- Tabs: `src/app/home/home.page.html`, child routes in `src/app/home/home.routes.ts`.
- Main navigation: one landmark named `A11Y.MAIN_NAVIGATION`. Phones and
  portrait tablets show the tab bar; tablets (`bq-tablet`) from a 900 px wide
  viewport show the navigation rail (`src/components/nav-rail/`,
  `--bq-nav-rail-width`) at the start edge instead (`src/app/home/home.page.scss`).
  Both read their sections from `homeNavItems` (`src/app/home/home-nav.ts`); a
  rail link selects its tab through `IonTabs.select`, so each section keeps its
  stack. E2E tests reach a section through `e2e/support/navigation.ts`.
- Top-level routes are lazy (`loadComponent`/`loadChildren`) except `/home`
  (`src/app/app.routes.ts`).
- There is no side menu. The profile tab (`src/app/profile/profile.page.*`) is
  the hub for everything that is not a tab of its own, in three groups:
  equipment (preparation methods, grinders, water, barista mode), sections
  (statistics, brew and bean parameters, calculations, graphs, roasting) and
  app (settings, info). Water, graphs and roasting are listed only while they
  are switched on in the settings, the barista mode only while an active
  Sanremo YOU preparation method exists. The legal pages (Impressum, privacy)
  and the community links sit at the bottom of the hub.
- Pages outside the tabs keep their top-level paths and have a back button
  (`ion-back-button` with `defaultHref="/home/profile"`); tab pages have no
  button on the left. The Android back key pops the page, and on a page without
  history it leads to the profile (`AppComponent.__registerBack()`).
- Most create, edit and detail screens are modals opened through helper services
  (for example `src/services/uiBrewHelper.ts`, `src/services/uiBeanHelper.ts`),
  not routes.
- `src/app/brew/brew-screens.ts` alone names the screens that a brew is entered
  or recorded in: the form of a new and of a stored brew, which the helper opens,
  and the page of the barista mode, which its route shows.

### Folder structure

| Folder                         | Content                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `src/app/`                     | Pages and the components that belong to one page (e.g. `src/app/brew/brew-add/`)              |
| `src/components/`              | Components shared between pages (cards, brew form parts, header, timer)                       |
| `src/components/ui/`           | Shared building blocks of the redesign; created with the first one ([Layers](#layers))        |
| `src/popover/`                 | Popovers and small modals (welcome, update, loading, device chooser)                          |
| `src/classes/`                 | Data model classes (`Bean`, `Brew`, `Settings`, …), device drivers, `StorageClass`            |
| `src/classes/changeTracking/`  | Change info of stored entries, attachment references, local-only storage keys (no Angular)    |
| `src/interfaces/`              | `I*` interfaces of the stored data model                                                      |
| `src/enums/`                   | Enums used by the data model and the UI                                                       |
| `src/services/`                | Storage services (`ui*Storage.ts`), helpers (`ui*Helper.ts`), platform and feature services   |
| `src/brew-session/`            | What runs a brew without a view ([Layers](#layers)); `brew-run.ts` puts its parts in order    |
| `src/brew-session/machines/`   | How a brew uses a machine (`brew-machine.ts`) and the part of each machine that does it       |
| `src/brew-session/rules/`      | Rules of the brew views in plain TypeScript (`brewFieldLayout.ts`: which fields, which order) |
| `src/stores/`                  | Per feature: stores, shared connections, pure `*-rules.ts`, `*-commands.ts` (the write path)  |
| `src/pipes/`, `src/directive/` | Pipes and directives                                                                          |
| `src/data/`                    | Static data (cupping flavors, default graph colors, tracking names)                           |
| `src/theme/`                   | Global theme: `variables.scss` (Ionic palette), `bq-tokens.scss` (design tokens)              |
| `src/native/`                  | Typed bridges to the app's own native plugins                                                 |
| `src/generated/`               | Generated code (icon registry, protobuf); do not edit by hand                                 |
| `src/test-utils/`              | Shared helpers and mocks for unit tests                                                       |
| `e2e/`                         | Playwright tests, fixtures and the axe baseline                                               |
| `tools/`                       | Build and release scripts                                                                     |

### Conventions

- Component and directive selectors use the `app` prefix (`eslint.config.mjs`);
  older code does not always follow it, which is why the rule is a warning.
- ESLint errors that already existed are recorded in `eslint-suppressions.json`;
  suppressions may only shrink; freezing happens only in the separate commit of a newly
  enabled rule; `pnpm check:ratchets` enforces this in CI (`DEVELOPING.md`).
- Formatting and import order come from Prettier (`package.json`, `prettier`),
  run on staged files by lint-staged.
- Unit tests live in a `__tests__` folder next to the code they test
  (e.g. `src/classes/settings/__tests__/`) or, in the newer service folders,
  as `*.spec.ts` beside the file
  (e.g. `src/services/deviceIdentity/device-identity.service.spec.ts`).
- Services are declared with `@Service()` (Angular 22; automatically provided like
  `@Injectable({ providedIn: 'root' })`), and dependencies are injected with
  `inject()`. Several legacy services also expose
  a static `instance` or `getInstance()` for code that cannot inject
  (e.g. `src/services/uiBeanStorage.ts`, `src/services/uiAlert.ts`).

### Glossary

| Term                  | Meaning                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| Page                  | A routed screen in `src/app/<feature>/`; reads stores and opens other screens                  |
| Screen                | What the user sees as one view: a page, a modal or a sheet                                     |
| Building block        | Shared presentation in `src/components/ui/`: data in through `input()`, out through `output()` |
| Brew session          | What runs a brew without a screen (`src/brew-session/`); its state: [Layers](#layers)          |
| Store                 | Signal store of one collection in `src/stores/<feature>/`, reading on top of `StorageClass`    |
| Rules                 | Pure functions in a `*-rules.ts` next to the store, with a spec and without Angular            |
| Commands              | `*-commands.ts` next to the store: the only way new code changes stored data                   |
| Runner                | Runs a user action around a command: dialog, confirmation, toast, tracking, error message      |
| Helper                | Legacy `ui*Helper.ts` service that opens screens; new code opens them from the page            |
| Storage               | `StorageClass`, the `UI*Storage` services and `UIStorage`: what reads and writes the database  |
| Suppression           | An existing lint error frozen in `eslint-suppressions.json`; the count may only fall           |
| Characterisation test | A test that pins today's output of code before it moves                                        |
| Known wrong spec      | `itKnownWrong()` (`src/test-utils/known-wrong.ts`): the right behaviour where the app is wrong |

## 2. Data

### Storage layer

```
Component / helper service
        │
        ▼
UIBeanStorage, UIBrewStorage, …      (src/services/ui*Storage.ts)
        │  extends
        ▼
StorageClass                         (src/classes/storageClass.ts)
   in-memory array of all entries, add/update/remove, change info, events
        │
        ▼
UIStorage                            (src/services/uiStorage.ts)
   get/set by key with retries, export/import, STORAGE_CHANGED event
        │
        ▼
@ionic/storage  ─ IndexedDB   (src/classes/angular/app-storage.ts)
   database name "__baristaDB"
```

- Each collection is **one key** that holds **one array** with all its entries.
  `StorageClass` loads the array once at start (`__initializeStorage`) and keeps
  it in memory; every `add`, `update` and `remove` writes the whole array back
  (`__save` → `UIStorage.set(DB_PATH, storedData)`).
- New entries get `config.uuid` (`crypto.randomUUID()`) and
  `config.unix_timestamp` in `StorageClass.addAndConfirm`.
- `StorageClass.attachOnEvent()` emits `ADD`, `UPDATE`, `DELETE` and
  `REINITIALIZE`; `ADD` and `UPDATE` of a single entry carry its `uuid`.
  `attachOnRemove()` emits the id of a deleted entry. Services that cache
  class instances (e.g. `UIBeanStorage.getAllEntries()` builds `Bean` objects
  with `initializeByObject`) clear the cache on every event.
- `getRawEntries()` returns the stored array itself, without the class
  instances of the typed storages. It exists for the stores (see below) and
  is read-only.
- `UIStorage.set` and `UIStorage.get` retry up to 20 times, reconnect the
  database after 11 failed attempts and finally show the iOS database error
  dialog. A successful `set` dispatches `AppEventType.STORAGE_CHANGED`
  on the `EventQueueService`.
- The storage library gets a single driver. When the database cannot be
  opened at start-up, the library would move on to a second one without an
  error, and the app would go on with another, empty or outdated store. With
  one driver every read and write is refused until the page is loaded again,
  also when the database opens later: the library keeps the attempt that
  failed. A web view without IndexedDB (iOS in Lockdown Mode) keeps the data
  in localStorage.
- iOS can end the process that stores the database, and the page then never
  reaches it again (`Connection to Indexed Database server lost`). When the
  database reports an error at start-up, `checkDatabaseReadable` therefore
  loads the page again once on iOS (`src/services/view-reload.ts`) before it
  asks the user. iOS can also suspend that process, and then no request is ever
  answered: the start waits 15 s for the database
  (`UIStorage.getDataStateAtStart`) and then asks, instead of leaving the
  screen blank.
- `DatabaseRenewal` (`src/services/database-renewal.ts`) decides what the
  start offers then (`databaseWay`): only to start the app again
  (`restart`), a backup to import over a database that opens but cannot be
  read (`choose`), a new database (`renew`) or the list of backups to share
  one before a new installation (`rescue`). The error does not tell a damaged
  database from a healthy one that iOS cannot reach at the moment, and
  `deleteDatabase` removes both alike. So a new database is only offered
  after two starts of the app in a row failed (counted in localStorage, a
  reload of the page is no start) and while the storage works otherwise, and
  the old one is only deleted when it reports an error once more right
  before. No answer is no error: such a database can be healthy and is never
  deleted. On iOS a test database shows whether the storage works.
- On Android all databases share one folder. A damaged one keeps the web view
  from opening or deleting any of them, so a file is written for the test,
  and `DatabaseFolder` (`src/services/database-folder.ts`) renames the folder
  instead of deleting it. It is deleted once a start can use the new
  database. When that one does not open either, the cause lies elsewhere, and
  the old folder gets its name back. The plugin has to get its path through
  the folder with the files of the app: it takes any other path for shared
  storage and asks the user for access to photos and files up to Android 12.
- Finding out what helps takes seconds on Android, as every error does. The
  page is open meanwhile and offers to start the app again.
- A database that could not be read is never taken for an empty one:
  - `UIStorage.get` resolves `null` for a missing value and for a failed read
    alike. Code that writes depending on what it read uses
    `UIStorage.getOrFail`, which rejects when the read failed.
  - `StorageClass.__initializeStorage` reads with `getOrFail`. When that
    fails, `initializeStorage()` and `storageReady()` reject and the
    collection refuses `add`, `update`, `remove` and `backfillWithoutTouch`
    (logged, no event) until a later `reinitializeStorage()` has read it. The same holds while it is
    being read and before it was read for the first time. Every write stores
    the whole array, so a write on a list that was not read would replace
    the stored entries.
  - After an import, `BackupCommands.reinitializeStorages` reads every
    collection again, also after one that could not be read, and then
    rejects naming those. A collection left with the entries from before
    the import would store them over the imported ones with its next write.
  - `UIStorage.getDataState()` tells whether the database holds data of a
    used installation: `'data'`, `'empty'` or `'unknown'` when it could not
    be read. `'data'` when `VERSION` lists a done data update or, as
    `VERSION` can be lost or be of a very old app, brews, beans,
    preparations or mills are stored; these are only read when `VERSION`
    lists none. It reads with the attempts of `get` (reconnecting after 11),
    but shows no dialog itself. `checkDatabaseReadable`, `checkBackup` and
    `saveAutomaticBackups` neither import nor write a backup for
    `'unknown'`.
  - One collection can be lost while `VERSION` and the others can be read.
    `UIStorage.hasCorruptedData()` rejects then, `getDataState()` is
    `'unknown'` until all of it can be read, and `checkBackup` asks as for a
    database that cannot be read, instead of calling the entries lost.
  - The first refused write of a session tells the user that the change was
    not saved and to start the app again (`STORAGE_NOT_READ_NOTHING_SAVED`);
    the details are only logged.

### Change info in the write path

Entries of the collections in `CHANGE_TRACKED_COLLECTIONS`
(`src/classes/changeTracking/changeTracking.ts`: all collections except
`SETTINGS` and `VERSION`) carry change info in their `config`
(`src/interfaces/objectConfig/iObjectConfig.ts`): `created_at` and
`updated_at` in milliseconds, a revision counter `rev` and `updated_by`, the
device id of the installation that wrote the entry last. `unix_timestamp`
keeps its meaning (for brews the brew time the user can edit). The model
classes do not initialize these fields; `StorageClass` sets them when it
writes:

- `addAndConfirm` stamps a new entry (`stampAdded`: `rev` 1, both times now).
- `update` counts as a change by this device (`stampUpdated`: `updated_at`,
  `rev` + 1, `updated_by`). It stores a copy of the caller's object, so later
  unsaved changes to that object cannot reach the disk with another write.
- `update(entry, { touch: false })` is the system write path for migrations
  and other maintenance: it keeps the stored change info.
  `backfillWithoutTouch()` does the same for a whole collection with one save.
- A deletion removes the entry at once and then records a note (collection,
  uuid, time, device id, last `rev`) in the deletion journal
  (`src/services/deletionJournal/deletion-journal.service.ts`). Notes of
  entries that exist again, for example after an import, are dropped when the
  collection loads.
- The writes of one collection run one after the other
  (`StorageClass.__inTurn`): each changes the entries in memory, saves the
  whole collection and takes its change back when the save failed, before
  the next write starts. So no write is saved or taken back together with
  another one. A write must therefore never wait for another write of its
  own collection from inside (it would wait for itself); events are sent
  without waiting for their subscribers.
- A single write whose save fails is taken back like one of `applyChanges`
  below: an added entry is gone (`addAndConfirm` resolves `saved: false` and
  what would have been stored, `add` only the latter), an updated entry is
  the object from before, a deleted one is back at its place. The entry event
  (`ADD`, `UPDATE` with `uuid`), `DELETE`, `attachOnRemove()` and the deletion
  note follow only a successful save; after a failed one a bare `UPDATE` lets
  the caches drop their objects. So the objects a failed write put into
  memory do not reach the disk with the next save of the collection.
  - Not covered: the typed objects (`initializeByObject` is `Object.assign`)
    share their nested arrays and objects with the stored entry. What a
    caller changes inside them before `update()` is already in the stored
    entry and stays there after a failed save; the next save of the
    collection stores it without new change info. Callers that change
    nested values work on a copy with a list of its own.
  - A caller of `add` that goes on without the answer works with an entry
    that is not stored. Whatever follows the add (files named after the
    entry, changes to other entries, a toast) uses `addAndConfirm`. The
    standard mill after an import (`settings.page.ts`) stops at the first
    write that was not stored and only logs it; the collection reports it.
- Settings and version hold one entry that the storage creates itself. When
  that could not be saved, `saveSettings()`/`saveVersion()` store it with the
  next call (`StorageClass.storeOnlyEntry`).
- The forms that add or edit a bean, green bean, mill, preparation, water or
  roasting machine, the forms that add or edit a brew, the forms that add or
  edit a graph (`graphSavedOrReported()`, which also tells when the flow
  profile file could not be written) and the tool dialog of a preparation save through `storedOrReported()`
  (`src/classes/storedOrReported.ts`). Only when the entry was stored they
  show their toast, delete the files of removed photos and close. Otherwise
  the form stays open with what was entered and the user gets one message:
  the one of the collection, or `STORAGE_SAVE_FAILED` from the form when it
  stayed silent. A brew form keeps the uuid of its brew for the next try, so
  the flow profile files are written again under the same names.
- Both brew forms save through `BrewSaveRunner`
  (`src/stores/brews/brew-save-runner.ts`); a form only hands over what it
  holds and how it closes. When its save fails, the user is told to free
  storage and to save again before closing the app: the form hands that text
  to the collection (`failedMessage`), as the general one asks to close the
  app, which would lose the brew. The form stays open for an error before the
  brew is stored as well, which is reported with its technical cause
  (`BREW_NOT_SAVED`). A new brew is stored from a copy, so a failed try leaves
  nothing of itself in the form. It is stored once: the log of a machine that
  keeps one is read before, for five seconds at most, and goes into the note;
  the steps that follow get the note without it. Its time is the one that was
  chosen or imported, else the start of its timer, and without a timer the time
  of saving (`savedBrewUnix()`); its caffeine and the packages it opens get the
  same. A graph that could not be written never keeps the brew from being
  stored, and an edited one keeps its former graph; the user is told once it is
  stored (`BREW_GRAPH_NOT_SAVED`). What follows
  the stored brew (photos, machine, upload, opening date, statistics) is listed
  for each way of saving in `src/stores/brews/brew-follow-ups.ts`, the quick
  repeat of the card included: a step that fails is logged, the others run and
  the form closes. The upload of a new brew then goes on without its form. The
  form that is built anew closes before (`closesFirst`): what needs no user begins
  as soon as the brew is stored, and what the user is told and asked waits until
  the form is gone, so it stands over the list behind it. An
  edited brew replaces the stored one as a whole, but for the id that upload got
  from Visualizer meanwhile (`BrewCommands.update()`).
- `applyChanges({ update, remove, add })` is the one way to write several
  entries of a collection with a single save: it replaces, removes and adds,
  in this order, and stores all of it or nothing. `updateMany(entries)`,
  `addMany(entries)` and `removeManyByUUID(uuids)` are this call with one
  kind of change. Each entry is stamped by the code that stamps a single
  `update` or `add`, so its change info is the same as on the single way.
  - `updateStored` takes entries in their stored form (`getRawEntries()`).
    They replace the stored ones like `update`, but are not prepared for
    storage (`prepareEntryForStorage`, for a brew `fixDataTypes()`), so
    nothing of them changes but the change info. It is for maintenance that
    must not normalise old entries on the way.
  - Nothing is changed and `saved` is false while the collection takes no
    writes, when an entry to update is not stored or cannot be prepared, and
    when the save fails. After a failed save every change is taken back by
    itself (replaced entries are the objects from before, added ones are
    gone, removed ones are back at their places). Objects the caller changed
    before the call stay
    changed; callers hand over changed copies or assign new values instead of
    changing nested values of a typed entry, which it shares with the stored
    one.
  - Events and deletion notes follow the save. The call sends one event:
    `DELETE` when it only removed, otherwise `ADD` (only added) or `UPDATE`
    with `uuids`, the replaced and added entries. The attachment manifest
    checks the files of each of them; caches keyed by one `uuid` are dropped
    as a whole. Removed entries are still announced one by one through
    `attachOnRemove()` and get their notes with one journal write.
  - The collection shows at most one message of its own for the call (a
    refused write once per session, a failed save once).
    `StorageClass.getMessagesShown()` tells a caller whether it did, so the
    caller shows its own message only when the collection stayed silent.
- Freezing a bean in portions (`BeanFreezeFlow` with its sheet in
  `src/app/beans/bean-freeze/`) is one `applyChanges` of `BeanFreezeCommands`
  (`src/stores/beans/bean-freeze-commands.ts`): all portions are added and the
  bag they are taken from is reduced, emptied or removed with the same save.
  The sheet says which of these it will be before anything is stored. A bag
  that the portions use up is only removed when it has no brews and holds no
  photo and no code; one with brews is offered to the archive afterwards.
  Photos that the portions are to have are copied before the save, but for one
  that cannot be read, and the copies are deleted again when it fails. After a
  failure nothing is frozen, as `BEAN_FREEZE_NOTHING_FROZEN` tells the user,
  and the sheet stays open for another try. That message is shown also when the
  collection has reported the failed save itself. Thawing a part of a frozen
  bean (`BeanThawFlow`) is one `applyChanges` as well: the part is added and
  the frozen bean loses its weight with the same save, and both are in one
  group from then on. When that fails, or a copy of a photo cannot be written,
  the copies are deleted, `BEAN_THAW_NOTHING_THAWED` tells the user and the
  sheet stays open. Freezing or thawing the whole bean does the same with its
  single write. "Undo" afterwards takes either back with one save
  (`BeanFreezeCommands.undo()`), unless a portion was brewed with meanwhile.
  Marking a best brew (`BrewCommands.setBestBrew`) saves the brew and the one
  that loses the mark with one `applyChanges`. The Excel import (`uiExcel.ts`)
  stores the beans of a file with one `addMany`: all of them or none, so no
  import is partly stored, and it shows its own message only when the
  collection stayed silent.
- Bags of the same coffee are joined, separated and bought again through
  `PackGroupCommands` (`src/stores/beans/pack-group-commands.ts`), each with
  one `applyChanges` that writes `packGroupId` to all beans of a bag.
  `undo()` puts back only fields that still hold the value of the command,
  and keeps a bag bought again once it was brewed with or changed. Which
  suggestions are declined is saved afterwards in the settings; when that
  fails, the bags stay as they are and the failure is only logged.
- `removeManyByUUID(uuids)` removes several entries with one save, one
  `DELETE` event and one journal write. `DeleteCommands`
  (`src/stores/delete-commands.ts`) deletes with it what takes other entries
  along: a bean, a mill or a preparation with its brews, and a green bean with
  the beans roasted from it and their brews, and a single brew. After checking that the entry
  exists and all collections take writes, each collection is saved once, the
  brews first and the entry last. A command resolves false when nothing or
  not all was deleted, and the card then shows a message instead of the
  toast. The cards ask, delete and report through one function,
  `confirmAndDelete()` (`src/stores/delete-flow.ts`). A water and a roasting
  machine take nothing along. Nor does a shared accessory: it is taken out of
  the brews that name it with one `updateStored`, which leaves everything else
  in them as stored, and two brews that share their uuid untouched.
  `WaterCommands.delete` (`src/stores/waters/water-commands.ts`) and the
  card `roasting-machine-information-card` first check that the collection of the entry takes writes, take the entry out
  of all brews or beans naming it with one `updateMany`, then remove it.
  Brews or beans that could not be saved keep naming it, in memory as well,
  since the cards hand over changed copies. Only when the entry cannot be
  removed after they were saved, it is left with nothing naming it and can
  be deleted again. The cards show `ERROR_OCCURED` unless a collection has
  reported the failure. Deleting a tool of a preparation
  (`PreparationCommands.deleteTool`) works the same way: one save of the
  brews, then one of the preparation, and the tool dialog stays open when one
  of them fails.
  - A refused write changes nothing. A save that fails for good ends in the
    iOS database dialog of `UIStorage.set`, which only reloads the app: the
    save does not return, the stored entries are the ones from before. Only
    if that dialog cannot be shown the save returns false; the removed
    entries are then put back in memory and nothing is reported as removed.
  - The saves are not one transaction. When the app stops between them, or
    a collection cannot be saved after the one before, the entry is left
    without the entries deleted until then and can be deleted again; when it
    stops before the journal write, the notes of that save are missing.
  - A write of the same collection that succeeds while such a save fails
    stores the collection without the removed entries; they are stored again
    with its next write. When the app stops before, they are gone without a
    note.
  - A collection that is read anew while the save runs, for example by an
    import, is not compared after a successful save, as when a single entry
    is deleted: the entries are reported as removed although the entries
    read may hold them. No note is written for those, and the next write of
    the collection stores them again.
  - The collection reports a refused write and a failed save with messages
    of its own, so the message of the card can be the second or third one on
    the screen.
- While a command deletes, the local-only key `PENDING_DELETION` holds the
  collection and uuid of the entry and the time it started, nothing about
  the dependent entries. It is written after the checks and before the first
  save; if it cannot be written, nothing is deleted and the command resolves
  false. The dependent entries are looked up again after it was written, so
  no other write lies between looking them up and the first save. It is
  removed as soon as the command returns, whatever the result, with up to
  three attempts in a row. It is only left when the app ends in between,
  stays in the database dialog or all three attempts fail. The next start
  then calls `DeleteCommands.finishInterrupted()` once, after all
  collections were read and after the data updates:
  - The note is removed first, so it is acted on at most once. If it cannot
    be removed, nothing else happens.
  - It only goes forward. The entry is deleted, with its journal note, when
    it still exists and no stored entry depends on it. Dependent entries are
    never deleted at start: while one is left, nothing happens and the entry
    stays as it is, to be deleted again by the user. No missing journal
    notes are added.
  - Nothing is deleted when a backup was imported since the note was
    written (`LAST_RESTORE`), when restoring the internal backup was begun
    at this start and not completed
    (`UIExportImportHelper.restoreAtStartFailed()`), when the note is
    invalid, lies in the future or is older than 24 hours
    (`PENDING_DELETION_MAX_AGE_MS`: an interruption is noticed at the next
    start, an older note is one that was left behind), or when one of the
    two notes cannot be read. Every `UIStorage.import()` removes the note before anything else,
    also an import that fails.
  - It shows nothing itself and only logs; only reading the two notes can
    end in the database dialog of `UIStorage`. What it does not do:
    - On a device the check of the internal backup runs before it. After
      an interrupted deletion that check usually finds more entries in
      `Beanconqueror.zip` than in the database and shows its dialog first.
      Restoring puts everything back and nothing is finished; only when the
      restore is declined, or in the browser, the entry is deleted.
    - It does not bring back the dependent entries already deleted, and it
      does not delete the remaining ones.
    - Of two stored entries sharing the uuid, the second one is deleted when
      the app ended after the first one was saved as deleted.
    - A note that could not be removed stays until the next start, the next
      of these deletions or the next import removes it. After 24 hours it is
      only removed and nothing is deleted for it.
    - It cannot tell a command that returned from one that did not. When a
      command resolved false, the user was shown the error and the note
      could not be removed, a start within 24 hours still deletes the entry
      if nothing depends on it.
    - The three attempts to remove the note follow each other without a
      pause, so they cover a single failure, not a database that is away
      for a moment.
    - The 24 hours are measured with the device clock. With the clock set
      back to a time within 24 hours after the note was written, an older
      note counts as fresh.

Entries from before change tracking have `updated_at` 0, `rev` 0 and
`updated_by` `''` ("unknown") and a `created_at` estimated from
`unix_timestamp`; `fillMissingChangeInfo()` fills these in and never changes a
value that is already there.

The device id comes from `DeviceIdentityService`
(`src/services/deviceIdentity/device-identity.service.ts`), a random value
created on first start; it is initialized before the collections load. Backups
made by the operating system copy the database and with it the device id (see
the comment in that file).

### Local-only keys

More storage keys belong to exactly one installation
(`LOCAL_ONLY_STORAGE_KEYS` in `src/classes/changeTracking/localStorageKeys.ts`):

| Storage key           | Service                                                          | Content                                           |
| --------------------- | ---------------------------------------------------------------- | ------------------------------------------------- |
| `DEVICE`              | `src/services/deviceIdentity/device-identity.service.ts`         | Device id of this installation                    |
| `DELETION_JOURNAL`    | `src/services/deletionJournal/deletion-journal.service.ts`       | Notes about entries deleted here                  |
| `ATTACHMENT_MANIFEST` | `src/services/attachmentManifest/attachment-manifest.service.ts` | Photo and flow profile files the entries refer to |
| `LAST_RESTORE`        | `src/services/uiStorage.ts`                                      | Note about the last import                        |
| `PENDING_DELETION`    | `src/stores/delete-commands.ts`                                  | Entry being deleted with its dependents           |

They are not collections of entries and do not extend `StorageClass`. They
never go into a backup or export file, an import never overwrites them with
values of a file (it writes its own `LAST_RESTORE` and removes
`PENDING_DELETION`), and writing them does not dispatch `STORAGE_CHANGED`, so it triggers no automatic
backup (`UIStorage.internalSet`, `UIStorage.__importBackup`,
`UIExportImportHelper.buildExportZIP`).

### Collections

| Storage key         | Service                                    | Model class                                        |
| ------------------- | ------------------------------------------ | -------------------------------------------------- |
| `BEANS`             | `src/services/uiBeanStorage.ts`            | `src/classes/bean/bean.ts`                         |
| `BREWS`             | `src/services/uiBrewStorage.ts`            | `src/classes/brew/brew.ts`                         |
| `PREPARATION`       | `src/services/uiPreparationStorage.ts`     | `src/classes/preparation/preparation.ts`           |
| `MILL`              | `src/services/uiMillStorage.ts`            | `src/classes/mill/mill.ts`                         |
| `GREEN_BEANS`       | `src/services/uiGreenBeanStorage.ts`       | `src/classes/green-bean/green-bean.ts`             |
| `ROASTING_MACHINES` | `src/services/uiRoastingMachineStorage.ts` | `src/classes/roasting-machine/roasting-machine.ts` |
| `WATER`             | `src/services/uiWaterStorage.ts`           | `src/classes/water/water.ts`                       |
| `VESSEL`            | `src/services/uiVesselStorage.ts`          | `src/classes/vessel/vessel.ts`                     |
| `ACCESSORY`         | `src/services/uiAccessoryStorage.ts`       | `src/classes/accessory/accessory.ts`               |
| `GRAPH`             | `src/services/uiGraphStorage.service.ts`   | `src/classes/graph/graph.ts`                       |
| `BARISTAMODE_BREWS` | `src/services/uiBaristamodeBrewStorage.ts` | `src/classes/brew/baristamodeBrew.ts`              |
| `SETTINGS`          | `src/services/uiSettingsStorage.ts`        | `src/classes/settings/settings.ts`                 |
| `VERSION`           | `src/services/uiVersionStorage.ts`         | `src/classes/version/` (applied migrations)        |

Most collections have a matching `ui*Helper.ts` service that opens the add,
edit and detail modals and holds shared logic (e.g. `src/services/uiBrewHelper.ts`).

The stored shape is part of the backup format: older backups are imported as
they are and migrated on the next start (see below), so fields are not renamed
or removed.

### Settings

`SETTINGS` holds exactly one entry. `UISettingsStorage` creates it on first
start and returns it as a `Settings` instance through `getSettings()`
(`src/services/uiSettingsStorage.ts`, `src/classes/settings/settings.ts`).
`Settings.user` is the user profile (`src/interfaces/settings/iUserProfile.ts`);
new installations start in the beginner mode, stored settings without a
profile load with the advanced mode (`Settings.normalizeUserProfile`).
What else a new installation starts with, e.g. that a new brew takes over the
last one, is named in `newInstallationSettings`
(`src/stores/settings/settings-rules.ts`), never in a default of the classes:
those also reach stored settings that lack a field, and new preparations.
Settings that hold credentials are listed in
`src/classes/settings/settingsSecrets.ts` (see backups).

### Stores (reading)

New code reads a collection through a store in `src/stores/`, not through the
`ui*Storage` services. `StorageClass` stays the source of truth: a store keeps
nothing on disk and only reads; writes still go through the `ui*Storage`
services and come back to the store as events. `BeanStore`
(`src/stores/beans/bean.store.ts`) is the first store; the bean list
(`src/app/beans/beans.page.ts`), the bean card
(`src/app/beans/bean-card/`), the bean details
(`src/app/beans/beans-detail/`) and the filter sheet
(`src/app/beans/bean-filter/`) read it. Reading the store leaves the cached
instances of the `ui*Storage` services as they are; legacy code that sorted
them in place changed the order for every other reader.

```
legacy code ──▶ UIBeanStorage (StorageClass) ──▶ UIStorage
                      │  getRawEntries(), attachOnEvent(), storageReady()
                      ▼
new code ◀─signal── CollectionStore      entries
```

- `CollectionStore` (`src/stores/core/collection-store.ts`) knows a
  collection only through `StoreSource`, the three methods above.
- Every event of the collection, whatever its type and whoever wrote, makes
  the next read compare stored entries with the previous ones by their
  `JSON.stringify` text. An entry whose text is known keeps its object, so
  `===` tells whether an entry changed; several events before a read cost one
  comparison. When the events name their entries, only those and stored
  objects the store has not seen are compared; an event without uuids (a
  backfill, an import, a deletion) has all of them compared. A change that
  legacy code makes in place, without saving, shows up with the next event
  that names the entry or names none, so whoever changes a stored object says
  so with its uuid.
- Entries are plain data, typed `DeepReadonly<T>` and, in dev mode only, deep
  frozen (`src/stores/core/read-only.ts`). A bean passes through `new Bean()`
  and `initializeByObject`, so it has the same defaults as the instances of
  `UIBeanStorage.getAllEntries()`, but none of the methods. Store objects and
  legacy objects are never shared: the bean list hands its cards copies made
  by the sort helper.
- Until the collection has been read, `entries()` is empty.
- A stored entry that is no object (a broken record) is left out and stays in
  the storage unchanged; the store logs how many it skipped, not the entries.
- `changes` repeats the events of the collection for legacy code that has to
  act before a view shows a change (the bean list saves its scroll position).
- Brews have no store with copies: `BeanUsageStore`
  (`src/stores/beans/bean-usage.store.ts`) reads the stored brews once after
  each change and gives brew count, grams used and last brew per bean, by the
  rule of `src/services/beanUsage/used-bean-weight.ts`.
  `BrewUsageStore` (`src/stores/brews/brew-usage.store.ts`) does the same per
  grinder, preparation method and water for their cards: brew count, weights,
  different beans and the last brew.
  `BrewListStore` (`src/stores/brews/brew-list.store.ts`) gives the brew
  list one row per stored brew with the fields filter, sort and search need,
  split into current and archived by the rules of
  `src/stores/brews/brew-list-rules.ts`. A card builds its `Brew` from the
  stored entry of its row only when it is shown (`brewOfRow` pipe).
  The brew card, the rating dialog, the cut in the brew details and the
  Visualizer upload write through `BrewCommands`
  (`src/stores/brews/brew-commands.ts`: repeat, favourite, best brew,
  rating, Visualizer id, cut flow profile with its file). Each command changes
  a copy of the brew as it is stored when it runs, never the brew on the
  screen, and resolves whether it was saved; the callers show their toast only
  then.
  The list and the Home tab follow the change through the storage event, not
  through `brewAction`; so do the brews of a bean, method, grinder, water or
  vessel (`associated-brews`), which show the same cards as the list
  (`app-brew-card-row` with `BrewCards`).
  The brew filter keeps the filter being edited in a signal and takes its
  options (pressure profiles, top of the rating range, whether the chosen
  methods have tools) from the rows of `BrewListStore` and the
  `PreparationStore`. The brew details hold the shown brew in a signal and
  lay out its fields from `SettingsStore` and `PreparationStore`, without
  subscriptions of their own.
- A brew can be made with more than one bean: `bean` stays the first bean
  and `grind_weight`/`bean_weight_in` the total dose, `bean_parts` adds the
  share of each bean only from two beans on. Readers that need the beans of
  a brew or the grams of one ask `src/stores/brews/brew-bean-rules.ts`
  (`beanUuidsOfBrew`, `beanPartsOfBrew`), not `bean`; those rules read data
  that a version without parts changed so that `bean` and the totals win.
  Writers save through `normalizeBeanParts`; deleting a bean keeps the brews
  that have another bean (`brewsAfterDeletedBeans`), in the same save as the
  brews it deletes. Loops over all brews check `hasBeanParts` first and read
  a single bean as before, without building parts. A brew counts as archived
  by its beans only when all of them are (`beansArchiveMark`). The list rows
  and statistic facts keep `beans` only for a brew of several, built once;
  filter, search and ratings read it, so a filter pass creates nothing per
  row. Legacy code with brew instances asks `Brew.getBeans()`.
- A brew while it is prepared is a draft (`src/stores/brews/brew-draft.ts`):
  plain values, and per field where the value comes from – an earlier brew
  with the rule that found it, the user, or a device. One table names what a
  brew stores of each field, so an amount goes with its unit and a time with
  its milliseconds.
  `brew-draft-rules.ts` says what a brew takes over from an earlier one (a new
  brew, "Brew" at a method or a bean, "Repeat" and the repeat without the form
  in `UIBrewHelper`) and what saving empties because its form does not show
  it. The repeat without the form takes over only what `shownFields` (below)
  gives a brew of this method and this grinder, as nobody sees the rest.
  `brew-draft-change-rules.ts` says what follows another bean, method or
  grinder: every field with its value before and after, a suggestion for a
  value of the user, and undo. The form of today uses it for the grinder; bean
  and method follow only in the new one, which shows what changed (below).
  These rules look earlier brews up in the index of `BrewPrefillStore`
  (`brew-prefill-index.ts`): the newest brew of all, per method, per bean and
  method and per kind of machine, the newest grind settings per grinder, burrs
  and method, with and without the bean. It is built in one pass after each change of the brews; a
  form that opens and every other choice only look values up in it. The stop a
  new brew starts with is `newBrewStop`
  (`src/stores/preparations/stop-weight-rules.ts`).
- The brew form that is built anew holds a brew as an entry
  (`src/stores/brews/brew-entry.ts`): plain data in layers that lie over each
  other. What was typed or taken over is the draft, what devices and clock have
  measured stays in the brew session, and what somebody corrects in that is
  kept apart. No layer overwrites another, so a reset has nothing to repair.
  `brew-entry-rules.ts` says into which layer a value goes (`enter`), what is
  shown of them all, which is what gets stored (`shownValues`), and what goes
  with the start, with "Resume" and with a reset. A stored brew is taken apart
  into the same layers (`storedLayers`), so recording it anew empties what was
  measured and an undo brings it back. `brew-entry-undo-rules.ts` has one rule
  for the undo of every action: a value that still is as the action has left it
  becomes the one from before, and what was entered since stays. What somebody
  has corrected in the result of a shot belongs to that shot and goes with it.
- What an entry begins with is one function of the way that has led to it and of
  what is stored: `openEntry()` (`src/stores/brews/brew-entry-open-rules.ts`).
  `BrewWay` lists the ways: a brew that was put aside, "+", "Brew" at a method or
  a bean, "Repeat" and "Edit". Beside the entry it gives the same as it was
  opened, for `isBegun()`, and the earlier brew that it starts from, as its
  machine goes on from there; of a stored brew also the results, for `load()` of
  the session. Every brew has a bean, a method and a grinder:
  `brew-choice-rules.ts` says which come first where nothing else does, and what
  takes the place of one that was archived or deleted since a brew was put aside.
  Without an open one of each no form opens: `BrewSetup`
  (`src/services/brew-setup.service.ts`) says what is missing and leads there.
  The same file has the choices of the form (`chooseBean`, `chooseMill`,
  `choosePreparation`, `chooseSource`): each is the rule of
  `brew-draft-change-rules.ts` with all that it asks, as fields and prefilling go
  by the method and the grinder after the choice, which can bring one along.
  What had to stay away is in `leftOut` of the entry. `brew-entry-source-rules.ts`
  names it in the line below the title, with the earlier brew that the values
  come from, and empties an entry of those values. A spec opens the same data in
  the form of today and by these rules, and both have to begin with the same.
- What an entry has chosen at its machine follows `machine-choice-rules.ts`
  (`src/stores/brews/`): the settings of the brew that it starts from, else
  those of the last one with this kind of machine, and the weight that the page
  of the machine names for bean, method and program, until somebody types one.
  It is asked with every choice (`machineChoice`), as the brew is opened and
  once more when the machine has answered (`withMachine`), since only then
  anybody knows which scripts or profiles are gone. A stored brew keeps what it
  was made with, whatever is put right in it and whatever its method has by now;
  only once it is recorded anew (`recordedAnew`) it is asked for like a new one,
  and an undo of that gives it back as it was. What is special to a machine
  stands in its folder in `src/app/brew/machines/`; `MACHINE_FACES`
  lists them. A rule imports no screen, so it is handed the list.
- What the form shows of its machine follows from one look at it, `shownMachine()`
  (`src/app/brew/brew-form/shown-machine.ts`): the row, the title of the live view
  and the word on "Start" by `machineView()`, the sheet by `machineSheetView()`,
  each the same for every kind of machine. The face of a kind has the words for
  what is chosen there and the part of the sheet in which that is set
  (`MachineSheet`), which loads with the first tap. `MachineSheetComponent` is the
  frame around that part. It stays open while the brew changes behind it, and has
  what is chosen, to read, in the place of the part from the start of a shot on and
  while the machine is away. The part tells each change at once, and opens nothing:
  it asks for one of a list with `choose`, and for all that leads elsewhere with an
  errand, which `machineErrands()` (`src/app/brew/sheets/`) runs.
- A shot that a machine has recorded comes into an entry with `withImport`
  (`src/stores/brews/brew-entry-import-rules.ts`), whichever machine it is from:
  what was noted there goes into the draft, what was measured into the brew
  session. What the machine does not know stays as it is, and another import
  takes the place of the one before.
- What an entry hands on is worked out in `brew-entry-save-rules.ts`
  (`src/stores/brews/`), from the entry, the shot of the session and the fields
  that the brew has. `planOf` tells the session what is set for the shot.
  `brewOf` lays the layers over each other for the store: a new brew stores
  nothing that nobody could see, but for what clock and scale have measured, and
  one that is stored again keeps all that it had, whatever is switched off since
  then. `besideBrew` gives what `BrewSaveRunner` takes with it: the id, the time
  (`savedTime`), the curve as it is now and who has measured it. None of them
  changes the entry, so a save that failed can be tried again. A spec saves the
  same brew in the form of today and by these rules and compares each field; what
  they differ in on purpose stands at its end
  (`brew-entry-save-as-today.spec.ts`).
- The form holds its brew in one place that alone writes into it, `BrewEntryState`
  (`src/app/brew/brew-form/`). Every change is one rule of `brew-entry-held-*.ts`
  (`src/stores/brews/`): it gets the entry with all that can be taken back and
  gives the next one, and beside it what has to go into the brew session, where
  the time and the shot lie. `follow()` takes in what the session tells, and
  `BrewEntryEditor` has a method for each thing that somebody can do with a brew.
  As long as one is under way (`isUnderWay()`) the rules take no other bean,
  method or grinder, and the method says false: a chooser can still be open that
  was there before the scale has begun the brew.
  What the machine of the method has told is laid over the entry as that is read,
  so a profile that is gone is gone in the same turn in which the machine answers.
  The page of a new brew and that of a stored one provide the same classes
  (`provideBrewForm`) and differ in one record, `BrewFormMode`.
- From the tap on "Save" the new form cannot be used (`inert`), but nothing covers
  the app; where the log of a machine or the storage takes longer, the line below its
  title says so. A save that fails gives the form back, and the focus to the key. The photos
  of an entry are an object of their own (`entry.photos`), which goes with a stored
  brew to the step that deletes the files of those that were taken off (`photos` of
  `SavedBrew`). `BrewFormSave` hands over the brew, and `AutomaticSave` counts down
  to one that saves itself. Whatever somebody does in the form ends the countdown,
  and it does not begin while a field has the focus. A tap or a key anywhere in the
  form is enough for that, so a part that tells nothing, such as the photos, ends it
  as well.
- A brew that leaves at most five grams in a bag asks whether its bean goes to the
  archive: for each bean of the brew, by its own share, after it was saved by hand and
  after the quick repeat (`askAboutEmptiedBags()`), but not where it saved itself, as
  nobody may be there. `BeanArchiveFlow.archiveEmptied()` asks one after the other,
  about the same bag again only once its weight has changed. However a question is
  closed, the next one comes, and with the new form a rating or a note that somebody
  has given stays with the bean. The next brew waits for the answers
  (`OpenQuestions`), as the last bean can go to the archive with one of them; where a
  form is open that is said at once. `asksToKeep` in `brew-screens.ts` says whether the
  question ends in "Keep", as with the new form.
- A part of the form gets data and tells what was done with it. `BrewFormView`
  makes that data by the rule that lies beside the part, all of it in
  `keptView()`: only what has changed is new, and below the live view nothing is.
  Nothing changes its place while somebody types in the form (`FormTyping`). An
  iPhone tells nothing of a field that is moved or taken away with the focus in it,
  so what is typed there would be gone. A shot that ends by itself meanwhile
  therefore shows its result once the field is left.
  What a part tells is one `Told`, and `BrewFormActions` runs it, once it has left
  a field that is still typed in. A sheet is a file in `src/app/brew/sheets/` that
  opens it and brings its answer into the brew; `BrewFormSheets` names them all
  and loads each with its first tap.
- Whoever chooses another bean, method, grinder or source for a brew, or takes a
  bean out of several, sees at once what that has changed, and nothing opens where
  nobody would see a difference. `seenChange()`
  (`src/stores/brews/changed-value-rules.ts`) puts the form as it was before the
  choice (`momentWith()`) beside the form as it is now, both through `fieldView()`:
  so no row can say what the form did not, and none is missing. The weight that
  stops the shot, which is no field, is one of them. `changeOrigins()`
  (`change-origin-rules.ts`) says where the new values come from, value by value,
  or why there are none. `toldChange()` (`src/app/brew/sheets/change-view-rules.ts`)
  puts both into words for the sheet and for the line that stays in the form
  (`BrewFormChange`). A choice stays untold (`isUntold()`) until its sheet has
  closed, and only then the values that it has brought are marked as new.
  `BrewFormSheets` opens it after whatever sheet the choice was made in, so a
  chooser only tells `BrewEntryEditor`. Drawn brews hold all of that against the
  stored ones (`drawn-choices.spec.ts`): rows, offers, sources, reasons and undo.
- Each field of a brew is one row of `BREW_FIELDS`
  (`src/stores/brews/brew-fields.ts`): where it stands before and after the
  shot, how it is entered, its unit and tools, the value of the brew session
  that covers it and what it needs besides its switch.
  `brew-field-rules.ts` answers from that which fields a brew has
  (`shownFields`), in which card each of them stands (`cardsOf`, `fieldsAt`)
  and under which heading it is switched on and off (`fieldGroups`). The cards
  stand fixed; inside them the order of the user counts, and that of the rows
  as long as nobody has sorted the fields. The brew details ask `shownFields`
  as well and show the fields in groups of their own (`brew-detail-rules.ts`).
  The form of today still has a table of its own (`brewFieldLayout.ts`); a spec
  holds that it has the same fields.
- What the pages of a method say of prefilling is what a brew does: `takeOver()`
  (`src/stores/brews/brew-takeover-rules.ts`) asks the rules that fill the form
  (`startsFromEarlierBrew`, `takenFields`, `shownFields`) and says which fields a
  new and a repeated brew take over and by whose choice. The template can start
  a brew for a method whose own switch is off, and a switch among its hidden own
  fields counts as well; so the page of the fields, which shows a method that
  follows the template with the fields of that one, gives it the stored ones
  (`injectTakeOver`).
- What becomes of a brew whose form is left without saving it is one rule,
  `leavingOf()` (`src/stores/brews/brew-leave-rules.ts`). An untouched brew
  closes at once, one that was begun can wait as the draft for the next "+", and
  what was recorded or changed is asked for before it is lost. A draft that was
  taken up and emptied again goes with its form. `DiscardGuard`
  leads "✕", back and Escape to one place, and `BrewLeaving`
  (`src/app/brew/brew-form/`) asks there; `leaveFor()` is the same for a page
  that would open below the form. There is one draft at most, and it lives in
  memory alone (`KeptDraft`). `BrewDrafts` outlives the form, as the messages do
  that can take its answer back: the files of the photos are deleted only once
  nothing can bring their brew back.
- The page of the fields previews the form that the app has:
  `src/components/parameter/form-preview.ts` names the preview, and the build
  with the new form takes `form-preview.new.ts` in its place. That preview
  (`brew-form-preview/`) draws the dark head and the cards as `formPreview()`
  (`src/stores/brews/brew-form-preview-rules.ts`) puts the fields of a method
  into them before a brew. Both previews fill in the same example values
  (`brew-field-examples.ts`). What follows from them, as the ratio or the
  extraction time, the new one works out by the rules of the form
  (`form-examples.ts`), so it stands there where the form has it.
- What the new form shows of a field is one plain record, `FieldView`
  (`src/stores/brews/field-view.ts`): its text and unit, where the value comes
  from, whether it can be changed now, what there is to say of it and which of
  its tools help. The parts of the form get nothing else of it. `fieldView()`
  (`field-view-rules.ts`) works it out from the brew, the state of the session
  and the names of what is chosen; `field-use-rules.ts` says what can be done
  with a field, in one table for all tools.
  `field-text-rules.ts` has a pair of functions for each kind of field, one
  that writes what is stored and one that reads what is typed, in the language
  of the app and also where an older version has stored it in another way. An
  empty field is not a 0: that only stands there where somebody has entered it
  or a device has measured it.
- A card of the new form draws its fields with `app-brew-field`
  (`src/app/brew/brew-form/fields/`), which hands each to the part for its kind:
  a box that is typed in or only read (`app-field-cell`), the same with the keys
  of a clock (`app-field-clock`) or with a unit and its tools
  (`app-field-amount`), or one that opens a sheet (`app-field-choice`). None of
  them changes the brew: they tell what was done, a text only as its field is
  left. Until then the box keeps what is typed, whatever else changes, and
  afterwards it shows how the brew writes it. The clocks of the grinder and of
  the water belong to the brew that the form holds (`form-clocks.ts`) and not to
  their boxes. While one runs its time is laid over the entry, so it counts at
  any moment in which the brew is saved, put aside or asked for.
- A value that comes from elsewhere than the keyboard goes into the new form
  through `ValueTakes` (`src/app/brew/brew-form/`): a weight from the scale, the
  beverage less its vessel, what the refractometer reads and what a calculator
  has worked out in its sheet. What has come of it belongs to the field and not
  to the brew. `FieldAnswers` holds it, and `withAnswers()` lays it over the
  `FieldView`, so the plate and the cards show the same: a number that flashes,
  "0 g" where nothing lay on the scale, "Vessel 238 g subtracted". Such a note
  stands only as long as the field has the number that it was said of, and only
  in that brew. `RefractometerReader` hears the device for as long as the form is
  open, so a reading taken with its own key comes in as well; one that the form
  has asked for is given up after five seconds, and nothing covers the form
  meanwhile. Units and calculators are sheets (`src/app/brew/sheets/`), which get
  data and answer with a number.
- A rating of -1 is one that somebody has left out on purpose, 0 says that nobody
  was asked (`cards/rating-rules.ts`). The card shows stars where these can show
  the rating as it is, else a stepper, which then stays for that brew. The photos
  of a brew are one object from its opening to its end (`entry.photos`), which
  `photo-add` changes in place and by which `UIImage` knows which files to delete.
  That part is drawn anew with another brew, so a message with "Undo" ends with
  the photos that it belongs to.
- The statistics (`src/stores/statistics/statistic.store.ts`) have one
  `computed` per number and per chart, keyed by the fixed card ids of
  `statistic-card-rules.ts`; a page reads only the cards it shows, so a card
  switched off is not worked out. Places and switches are stored in
  `statistics.cards` as an object by card id (`cardOrder` ignores unknown ids
  and appends new cards shown), the choice of beans in
  `statistics.bean_scope` ("available" is `isActiveBean`, the rule of the
  bean list and the widget). Sentences and tables come from
  `statistic-chart-rules.ts`; the brews per day are summed up per month in the
  table from 62 days on. General and the overview count the grinders and
  preparation methods its pages Grinders and Preparations chart, those used
  in the period (archived ones only when counted in); the profile counts the
  ones not archived, whatever the period. The period is not stored: entering the
  statistics from outside starts with all time (`StatisticRangeStore.enter`).
- Rules on store data are pure functions with the time as a parameter
  (`src/stores/beans/bean-rules.ts`); where `Bean` has a method of the same
  name, the rule gives its result.
- The bean card and the bean details show the stored bean with the uuid of
  their input, so they also follow changes their host has not passed on
  (the details after an edit). Its actions hand the legacy
  dialogs a changeable copy (`toLegacyBean`), taken when the action starts.
- A field that opens a chooser (bean, grinder, water, method, tool, roasting
  machine) carries one directive, `EntityPickerDirective`
  (`src/directive/entity-picker.directive.ts`, `appEntityPicker="<kind>"` on an
  `ngModel` or `formControl`): it opens the chooser of that kind and shows the
  names of the chosen uuids in the field; a new kind is one entry in its table.
  It opens a page through `EntityChooser` (`src/services/entity-chooser.ts`).
  A form without such controls asks `choose(kind, …)` of the same service: the
  chooser comes as a sheet, its code with the tap, and answers the chosen
  uuids and the burrs of a grinder.
  For beans that is a chooser of its own (`src/app/beans/bean-chooser/`): those
  in stock first, the frozen ones and, for a stored brew, the archive folded
  below them (`src/stores/beans/bean-choice-rules.ts`). A tap chooses and
  closes; keys at its foot come from whoever opens it, and the answer names the
  one that was pressed. One sort and one filter hold for all groups, stored as
  `bean_sort_selection.OPEN` and `bean_filter_selection.OPEN` and set in the
  sheet of the bean list (`bean-filter-sheet-rules.ts`). What narrows beans by
  their properties there (types, roasters, roast, rating) comes for both from
  `BeanFilterParts` (`src/app/beans/bean-filter-parts.ts`). A rating from 0 to the
  top of the scale is stored with -1 below while a bean is rated above the scale: the plain
  scale stands for no filter, which lets that bean pass. The chooser with tabs (`bean-modal-select`) serves the older form.
- `MillStore` (`src/stores/mills/mill.store.ts`) holds the grinders; the
  grinder page (`src/app/mill/mill.page.ts`), its cards and the grinder
  details read it. The page sorts a copy by name in the order of the language
  (`src/stores/mills/mill-rules.ts`); the list that `UIMillStorage` hands to
  legacy code keeps its stored order unless legacy code sorts it. The grinder
  chooser (`mill-modal-select`, opened only by `appEntityPicker="mill"`)
  reads the store too, but sorts by the character codes of the upper-case
  name, as it always has (`millChoices`); several chosen grinders come back
  in stored order. Showing the
  photos hands legacy code a changeable copy (`toLegacyMill`); the edit form
  takes the entry and edits a copy of its own. The grinder area writes only
  through `MillCommands` (`src/stores/mills/mill-commands.ts`: add, edit,
  archive) and deletes through `DeleteCommands`; a write that fails tells
  the user once (`storedOrReported`) and shows no success.
  The Bluetooth device a grinder is stands at the grinder
  (`IMill.connectedMillDevice`, read only through `storedGrinder` in
  `src/stores/mills/grinder-link-rules.ts`) and belongs to one grinder:
  connecting it takes it from the others in the same save, and a merged
  grinder hands it to its target. It goes into the backup with the grinder;
  its id and names never into the log, the tracking or the support info.
  The brew form picks the grinder with `withBurrs`: from two active burrs
  on, the chooser lists a row "Grinder – Burrs" per burrs (`burrChoices`)
  and hands the burrs back in `millBurr`. Choosing a grinder or burrs for a
  new brew sets grind size, speed and timer by `changeMill`
  (`brew-draft-change-rules.ts`), leaves the fields the user has changed or
  that are hidden, lets only the grind size follow when a brew is repeated,
  and announces the result once; an edited brew keeps its values. A brew that
  takes its grinder over from an earlier one (`takenMill` in
  `brew-draft-mill-rules.ts`) gets it with burrs: a new brew with those that
  are in it now, the ones the user installed last (`burrInMill`), a
  repeated one with those of the brew it repeats, unless they are archived.
  Without burrs it gets the installed ones when it is saved. Grind size, speed
  and timer only count for the grinder and the burrs they were used with: a
  brew that gets others takes the last ones used with these (`fittingGrind`),
  else none, and a repeated brew keeps its speed and timer. The repeat without
  the form leaves the grind size empty then, as nobody would see that of
  another brew before it is saved.
  No UI file but the app start imports `UIMillStorage` (ESLint).
- `RoastingMachineStore` (`src/stores/roasting-machines/roasting-machine.store.ts`)
  holds the roasting machines; their page, cards, details, edit form and the
  chooser (`roasting-machine-modal-select`, opened only by
  `appEntityPicker="roasting-machine"`) read it. The page sorts a copy by
  name, the chooser keeps the stored order (`roasting-machine-rules.ts`). A
  card counts the roasts from the `BeanStore`. The roasting machine area
  writes only through `RoastingMachineCommands`
  (`roasting-machine-commands.ts`: add, edit, archive, delete); deleting takes
  the machine out of the beans roasted on it with one save, then removes it,
  and leaves the beans. A write that fails tells the user once
  (`storedOrReported`) and shows no success.
- `GreenBeanStore` (`src/stores/green-beans/green-bean.store.ts`) holds the
  green beans; their page, cards and details read it. The page sorts a copy
  by name and then by the sort of its tab (`green-bean-rules.ts`); a card and
  the details count the roasts from the `BeanStore`. Archiving on a card goes
  through `GreenBeanCommands`, deleting through `DeleteCommands`. The add and
  edit forms save through `GreenBeanCommands` (add, edit) with the general tab
  of the green bean and the varieties tab of the bean form; the edit form
  works on a copy of the stored green bean, and repeating one copies its
  varieties (`repeatedGreenBean`), so cancelling changes nothing stored.
- `WaterStore` (`src/stores/waters/water.store.ts`) holds the waters; the
  water page (`src/app/water-section/water/water.page.ts`), its cards and the
  water details read it. The page sorts a copy by name
  (`src/stores/waters/water-rules.ts`), and the cards take brew count and
  quantity from `BrewUsageStore`. The water chooser (`water-modal-select`,
  opened only by `appEntityPicker="water"`) reads the store too and lists
  the waters by name like the page (`waterLists`), as users saw once the page
  had sorted the shared legacy list; several chosen waters come back by name
  as well. Showing the photos hands legacy code a
  changeable copy (`toLegacyWater`); the edit form takes the entry and edits
  a copy of its own. The water area writes only through `WaterCommands`
  (`src/stores/waters/water-commands.ts`: add, edit, archive, delete); a
  write that fails tells the user once (`storedOrReported`) and shows no
  success.
- `AccessoryStore` (`src/stores/accessories/accessory.store.ts`) holds the
  accessories shared by all preparations. An accessory can stand for tools of
  preparations (`tool_uuids`); neither the preparations nor their brews are
  rewritten for that. `replaced` leads from such a tool to its accessory and
  is empty while the section is switched off; names, usage and choices read
  only it. `BrewUsageStore.byAccessory` counts a brew once, whether it names
  the accessory or was made with a tool it stands for. The writes go through
  `AccessoryCommands`; archiving and deleting with Undo through
  `AccessoryActionRunner`, which tells the brews that lose the accessory from
  those that keep their tool.
- `BaristamodeBrewStore` (`src/stores/baristamode/baristamode-brew.store.ts`)
  holds the shots of the barista mode, their own collection
  (`BARISTAMODE_BREWS`), not brews. The shot list sorts a copy newest first
  (`baristamode-brew-rules.ts`); the shot card still takes a copy
  (`toLegacyShot`) to format and upload it. The statistics compute their numbers and
  charts with `baristamode-stats-rules.ts`, one pass over the shots per value
  and the time as a parameter, and show the charts as cards of the statistics
  (`baristamode-statistics-view.ts`); a week bucket is the ISO week, also across the
  turn of the year. Shots are written only through `BaristamodeBrewCommands`
  (`baristamode-brew-commands.ts`): recording a shot stores it, then its flow
  profile file named by its uuid, and says when the graph could not be kept;
  deleting removes the shot, then its file unless another stored shot still
  points to it; the Visualizer id is set on the stored shot alone.
- `PreparationStore` (`src/stores/preparations/preparation.store.ts`) holds
  the preparation methods; the method page
  (`src/app/preparation/preparation.page.ts`), its cards and the method
  details read it. Segment, sort and search of the page are pure rules
  (`src/stores/preparations/preparation-rules.ts`) that
  `PreparationSortFilterHelperService` uses as well; the page takes its sort
  from `SettingsStore` and shows the stored order when no sort is chosen,
  whatever order legacy code leaves in the list of `UIPreparationStorage`.
  The method chooser (`preparation-modal-select`, opened only by
  `appEntityPicker="preparation"`) reads the store too, in the order of
  the page for each segment (`preparationChoices`); several chosen methods
  come back by name. The edit form takes the entry and edits a copy of its
  own; the other dialogs of the card get a changeable copy
  (`toLegacyPreparation`). Adding, editing, copying and archiving a method go
  through `PreparationCommands` (`src/stores/preparations/preparation-commands.ts`),
  deleting through `DeleteCommands`; a write that fails tells the user once
  (`storedOrReported`) and shows no success. The sheet of a
  tool (`preparation-edit-tool`), opened from the page of accessories for a
  new or a stored one, stores its name at once through
  `PreparationCommands.saveTool`, into the stored method and without the
  form's other changes. The page deletes one through `deleteTool`: the brews
  of the method lose the tool as stored (`brewsWithoutTool`), nothing else of
  them changes. Sorting the tools stores their order alone (`sortTools`), so
  one deleted since the dialog opened stays deleted. The tool chooser
  (`preparation-tool-modal-select`, opened only by
  `appEntityPicker="preparation-tool"`) is a sheet; it reads the store and
  returns the ticked tools in their stored order. The custom parameters dialog
  (`preparation-custom-parameters`) edits a copy of the entry; it and its
  tabs (`src/components/parameter`, shared with the brew parameters of the
  settings) store each change at once through
  `PreparationCommands.saveCustomParameters`, which takes only the custom
  parameter fields, so the brew form reads them from the stored method. The
  brew parameter pages (`src/app/brew-parameter`) give the same tabs the
  settings of their own `SettingsEditor` (`provideSettingsEditor` in
  `custom-parameter-editor.ts`): a tab stores only the switched field or the
  order of the moved phase, and shows the stored value again when that
  fails. The brew form reads the settings instance, which the store updates
  in place. The
  device connection (`preparation-connected-device`) edits a copy of the
  entry and stores each change at once through
  `PreparationCommands.saveConnectedDevice`, which takes only the
  connection; then it turns on the settings a machine needs through
  `SettingsStore`. Address and defaults are completed by
  `preparation-device-rules.ts`. A failed Bluetooth search or connection
  check is reported. The barista mode still passes its `Preparation`, which
  takes on the stored connection when the dialog closes.
- The profile hub (`src/app/profile/profile.page.ts`) counts the active
  methods, grinders and waters from their stores and lists the optional
  sections from `SettingsStore` (`src/stores/profile-hub-rules.ts`). The
  section switches (`src/app/profile/sections/`) save through the
  `SettingsEditor` of the settings page; switching water on records the
  water in the brew parameters with the same save, then in every method that
  lacks it through `PreparationCommands.recordWater`, with one save.
- `GraphStore` (`src/stores/graphs/graph.store.ts`) holds the graphs of the
  graph library; the graph page (`src/app/graph-section/graph/graph.page.ts`)
  and its cards read it. The page splits and sorts a copy by name
  (`src/stores/graphs/graph-rules.ts`), so the list that `UIGraphStorage`
  hands to legacy code keeps its stored order. The edit form takes the entry
  and edits a copy of its own. The graph library adds, edits and archives
  through `GraphCommands` (`src/stores/graphs/graph-commands.ts`) and deletes
  through `DeleteCommands`. The profile file of a graph is always
  `graphs/<uuid>_flow_profile.json` (`Graph.getGraphPath()`), because brews
  that use it as reference and the import read it there. Adding stores the
  graph, writes the file under its new uuid and saves the path; a failure
  takes the graph back. Editing replaces the file with the save
  ([files](#files-on-the-file-system)). `GraphActionRunner`
  (`src/stores/graphs/graph-action-runner.ts`) deletes a graph only once Undo
  is over; where brews have it as their reference, it asks with their number
  and backs up all data before that. These brews are stored without a
  reference first, then the entry is removed (`DeleteCommands.deleteGraph()`),
  and its file goes last (`FlowFiles.delete()`), so nothing names a file that
  is gone. The browser build has no file system and stores no profile file.
- The tasting dialog of a brew or bean (`brew-cupping`) hands its cupping and
  aromas to `cupping-radar`, `cupping-flavors` and the aroma picker as inputs
  and takes changes back from their outputs. Score, radar axes, the aroma
  search and what the picker hands back are pure rules
  (`src/stores/cupping/cupping-rules.ts`). Saving still goes through the
  legacy storages.

### Files on the file system

Large or binary data does not live in the database but in the app's data
directory (`UIFileHelper.getDataDirectory()`: `Documents` on iOS, `Data` on
Android, `src/services/uiFileHelper.ts`). The database only stores the path.

- Photos: `attachments` arrays on beans, brews and other entries; files are
  written through `src/services/uiImage.ts` with
  `UIFileHelper.generateInternalPath()`. The edit form of a stored entry
  (`src/components/photo-add/`) changes a list of its own, so a cancelled
  form leaves the photos of the entry as they were. A photo removed there
  keeps its file until the entry was stored without it
  (`UIImage.deleteRemovedPhotos()`); when the save fails the file stays and
  the entry in memory is the one from before.
- Flow profiles (scale, pressure and temperature readings of a brew):
  `brews/<uuid>_flow_profile.json`, written through `FlowFiles`
  (`src/stores/brews/flow-files.ts`); imported reference graphs live under
  `importedGraph/` (`Brew.getGraphPath()` in `src/classes/brew/brew.ts`). The
  file is written before the brew is stored.
- A stored graph is replaced in one way, `FlowFiles.replace()`: when a brew is
  edited, when its graph is cut and in the graph library. The new file is
  written beside the former one (`<uuid>_flow_profile.new.json`), then the
  entry is stored, and only then the new file takes the place of the former;
  so a failed save leaves entry and graph as they were. The file plugin deletes
  the file at the target before it moves one there. That is why the former
  graph steps aside first (`<uuid>_flow_profile.former.json`): it comes back
  where the new one does not arrive, and is deleted last. An edited brew is
  stored all the same then, and the user is told (`BREW_GRAPH_NOT_SAVED`); a
  cut, and an edit in the graph library, is taken back: its command
  (`BrewCommands.cutFlow()`, `GraphCommands.edit()`) keeps the values that it
  replaces in the stored entry. Where that fails too, the log says so.
- When the app ends between those two moves, or the former graph cannot come
  back, no file is left at the path. `FlowFiles.read()`, through which the app
  reads every graph, and the next `replace()` move one there first: the new
  graph after the app ended, since its entry is stored by then, else the former
  one. That is why a new graph that is given up is deleted at once. `read()`
  waits while a graph is replaced, because a card reads its graph again as soon
  as the entry is stored.

`AttachmentManifestService`
(`src/services/attachmentManifest/attachment-manifest.service.ts`) keeps a
list of these files with path, size, type and owner under the local-only key
`ATTACHMENT_MANIFEST`. It is derived from the entries
(`collectAttachmentRefs` in `src/classes/changeTracking/attachmentRefs.ts`)
and the files, is built in the background after the app is ready and updated
when entries change; nothing else reads it yet. It only runs on native
platforms.

In the browser there is no data directory; `getDataDirectory()` throws and the
graph code reads bundled sample flow profiles instead (see section 3).

### Backup, export and import

```mermaid
flowchart LR
    DB[(Ionic Storage)] -->|UIStorage.export| E[all keys as one object]
    E -->|withoutSettingsSecrets| Z[buildExportZIP]
    Z --> M[Beanconqueror.json<br/>first chunk of BREWS, BEANS,<br/>BARISTAMODE_BREWS + all other keys]
    Z --> C[Beanconqueror_Brews_1.json …<br/>further chunks]
    M & C --> ZIP[Beanconqueror.zip]
```

- `UIExportImportHelper.buildExportZIP()` (`src/services/uiExportImportHelper.ts`)
  exports all keys except the local-only ones, empties the credential fields
  and splits `BREWS` and `BEANS`
  into chunks of 500 and `BARISTAMODE_BREWS` into chunks of 250 entries
  (`EXPORT_CHUNKING_CONFIG`). The first chunk stays in `Beanconqueror.json`.
- `getJSONFromZIPArrayBufferContent()` reads the main file and appends the
  chunk files in order.
- `BackupCommands.prepare()` (`src/stores/settings/backup-commands.ts`) sets
  every collection the file lacks to an empty list, so an import replaces all
  collections of the device, also grinders and barista brews.
- `UIStorage.import()` (`src/services/uiStorage.ts`) first exports the current
  data as a safety backup, then writes every imported key except the
  local-only ones. If that fails, it writes the safety backup back and removes
  the keys only the imported file brought along. Credentials
  already on the device are kept (`withDeviceSettingsSecrets`). Entries of the
  imported file that lack change info get it filled in before they are written
  (`__fillMissingChangeInfo`); values the file brings along are kept.
- Credential filter: `SETTINGS_SECRET_PATHS` in
  `src/classes/settings/settingsSecrets.ts` lists the fields (Visualizer login,
  cloud AI key, brew-by-weight webhook address and credentials). They stay in
  the file with an empty value so the format does not change. A device that
  restores a backup without a webhook of its own has the webhook switched on
  but without an address, so it is not called until one is entered.
- Automatic backups: on Android and iOS, `AndroidPlatformService` and
  `IosPlatformService` listen to `STORAGE_CHANGED` with a 3 s debounce and call
  `saveAutomaticBackups()`, which writes `Beanconqueror.zip` into the data
  directory and a dated copy under `Download/Beanconqueror_export/`; at
  start the eight newest copies are kept and older ones removed
  (`src/services/androidPlatform/android-platform.service.ts`,
  `src/services/iosPlatform/ios-platform.service.ts`).
  Both files are written under another name (`Beanconqueror.zip.part`,
  `Beanconqueror_automatic_export.zip.part`) and renamed once complete
  (`UIFileHelper.replaceFileFromBlob`), so a write the system cuts off
  leaves the file from before as it was. A `.part` file is never listed or
  counted; the next write deletes it first. The plugin renames by
  deleting the old file and moving the new one, on Android and iOS alike,
  so for that moment the file is missing. A write that fails deletes its
  `.part` file. A rename that fails deletes it only while the file from
  before is still there; when that one is gone, the complete `.part` file
  is the only one left and stays.
- An app ended in that moment, or a move that failed, leaves no
  `Beanconqueror.zip`, only the complete `Beanconqueror.zip.part`. At start
  (native only),
  `checkDatabaseReadable()` first gives that file its name
  (`__nameCompleteUnfinishedInternalBackup`), so everything after it finds
  the internal backup: only when there is no `Beanconqueror.zip`, and only
  when the file can be read as a backup the way an import reads it
  (`getJSONFromZIPArrayBufferContent`). Beside a `Beanconqueror.zip` the
  `.part` file is an older or cut off write and is left alone. A file that
  cannot be read, or that cannot be renamed, is left as it is and logged;
  the start goes on without an internal backup and the next write deletes
  the file. A move that failed leaves the same behind while the app goes
  on, so `__saveInternalBeanconquerorDump` does the same before every write:
  that write deletes the `.part` file first and would leave no internal
  backup at all if it then fails. No automatic backup is expected to write at the same time: a run
  is only started 3 s after `STORAGE_CHANGED`, which only a write to the
  database sends, and the start itself (`__appReady`) writes nothing before
  this point right after `UIStorage.init()`. No test holds this, and writes
  from elsewhere are not ruled out. The `.part` file of the dated copy is not
  taken over.
- Once `Beanconqueror.zip` has its name, `__saveInternalBackupSummary`
  writes `Beanconqueror.zip.meta.json` beside it, also under another name
  first (`.part`): a format version, the size and time of change (`mtime`)
  the file has by `stat`, and the number of beans, brews, preparations and
  grinders written into it. Copies of an entry count, so the file never
  holds more than the summary says (the check removes identical copies
  before it counts). When the summary cannot be written, or the file
  already has another size, the summary from before is deleted and the
  error is logged; the user is not told. Nothing else reads, lists, deletes
  or imports it.
- At start (native only), `checkBackup()` first reads that summary
  (`__readInternalBackupSummary`). It is used only when its version is
  known, its counts are whole numbers and `Beanconqueror.zip` has exactly
  its size and time of change; the time is needed as well, as a backup of
  the same size can follow without a new summary, when the app is ended
  before it is written or a complete `.part` file is taken over at start.
  When the database holds data and the summary holds no more beans, brews,
  preparations or grinders than the database, the check is over without
  reading the ZIP. In every other case, the same as without a summary, it
  reads a single file: the internal
  `Beanconqueror.zip` in the data directory, or the legacy `Beanconqueror.json`
  when there is no ZIP (`readBackupZIPFile`), and that file decides. Despite its name,
  `__getBiggerFileBackupOrAutomatic` compares nothing: the comparison with the
  dated copies is commented out and `isAutomaticBackup` is always `false`. In
  `checkBackupAndSeeIfDataAreCorrupted`, an empty database imports the file
  directly; otherwise the data corruption dialog offers the file when it holds
  more beans, brews, preparations or grinders than the database. When the
  database could not be read (`getDataState()` is `'unknown'`), checked right
  after `UIStorage.init()` before anything else reads it, nothing is
  imported by itself and the start does not go on: the start page asks to
  start the app again and offers what `databaseWay` finds (see "Storage
  layer" and docs/backup-before-import.md). A backup chosen there is imported
  and the start goes on; otherwise the page is shown again. When the database
  is empty and `Beanconqueror.zip` is there but cannot be read, it is kept as
  it is in the list of backups, as the automatic backups replace it within
  seconds. The internal `Beanconqueror.zip` is not replaced until
  every collection was read (`UIExportImportHelper.allCollectionsRead()`,
  called at start-up and after an import): the stored entries can be newer
  than the file, and the file is the only copy known to be readable.
  `saveAutomaticBackups()` writes no file while the database cannot be
  read.
- Photos and flow profiles are not part of the ZIP. On Android, the manual
  export in settings copies them next to it (`exportToPath` in
  `src/app/settings/settings.page.ts`) and an import from settings copies
  them back; on iOS the data directory is visible to the user. A file that
  is missing or cannot be copied is skipped and logged; after the export or
  the successful import the user is told how many (`FILES_NOT_COPIED`).

### Start migrations

`UIUpdate.checkUpdate()` (`src/services/uiUpdate.ts`) runs the data migrations
`UPDATE_1` … `UPDATE_19` in order. A migration that succeeds is recorded in the
`VERSION` entry (`Version.pushUpdatedDataVersion`) and does not run again. If
`__updateDataVersion()` returns `false` or throws, nothing is recorded and the
migration runs again on the next start (`__checkUpdateForDataVersion`); the
migrations after it do not run at this start, so they always run in order. A
backup imported without a `VERSION` entry is from before there was one: none is
done on its data, so all of them run, whatever the installation had run before.

A migration is not recorded when one of its writes was not stored
(`__stored`): it stops at that write and runs again at the next start. That
holds for every migration that comes to the same result when it runs again
on data it changed in part, `UPDATE_15` included: it turns crack times below 60
from minutes into seconds and leaves greater ones, which are in seconds already
(`crackInSeconds()`). Two would repair nothing by running again: `UPDATE_5`
stores the settings first and leaves out the preparations once the settings
carry the new order; with `UPDATE_4` (iOS) an entry that was not stored keeps a
name under which its photo is found as well. They go on with the other entries,
only log how many writes were not stored (`__logNotStored`) and are recorded all
the same, as before. Any migration runs again when the app was closed before it
was recorded or when `VERSION` was lost. Running again also means that the
settings migrations reset filters and sorts again, `UPDATE_8` asks for the
analytics consent again and `UPDATE_6` and `UPDATE_9` set the tools and the
repeat parameters of the preparations again, also when the user changed them
between the two starts. When
`UIStorage.getDataState()` is `'empty'` and a migration is pending, a loading
spinner is shown while they run; with existing data they run without it.

`UPDATE_4` moved the photos of iOS from the data directory into the documents
directory. The file plugin takes both for the same folder, so nothing moves any
more. The update stores the name a photo has in that folder and never its
`file://` address: the app looks for every stored photo inside the folder and
does not find it under an address.

`UPDATE_16` fills in the change info of all stored entries and stores the user
profile of existing installations
(`src/services/changeTracking/change-tracking-migration.service.ts`). It writes
each collection once and is only recorded when everything was stored.

`UPDATE_17` cleans up entries that share a uuid
(`src/services/changeTracking/duplicate-entries-migration.service.ts`, rules in
`src/classes/changeTracking/duplicateEntries.ts`): copies equal to the first
entry are removed, differing copies are kept. An imported backup is cleaned up
the same way.

A differing copy that nothing depends on becomes an entry of its own with a
new uuid. That uuid is not random but derived (`deriveNewUuids`), so two
devices that clean up the same data, at start or by importing the same backup,
give the same copy the same uuid and a later sync does not take it for two
entries:

- It is the SHA-256 (Web Crypto) of the collection, the entry and a counter,
  written as a version 8 uuid (RFC 9562). The entry goes in as JSON writes it,
  so as a backup file holds it, with sorted keys: the stored order of the keys
  plays no part. Its `config.uuid`, the shared uuid, is part of it.
- The change info (`created_at`, `updated_at`, `rev`, `updated_by`) is left
  out. An import cleans up before the change info is filled in, `UPDATE_17`
  runs after `UPDATE_16` filled it in, and entries changed since carry the id
  of the device. Everything else in the entry goes in.
- The first entry in the stored order keeps the shared uuid, as before: it is
  the one every reference finds and every change is stored into. The order is
  part of the data and is the same after a backup and its import.
- A derived uuid that the collection already holds, or that another copy got
  in the same run, is derived again with the next counter value. The cleanup
  refuses a uuid that is taken and then changes nothing in that collection.
- Devices only get the same uuids from the same entries. A backup of an older
  app version is cleaned up before the later data updates changed its entries
  and can so get other uuids than a device that ran those updates first.

`UPDATE_18` takes preparation tools out of the brews they do not belong to
(`BrewReferencesService.removeForeignTools()` in
`src/services/brewReferences/brew-references.service.ts`). A tool belongs to
one preparation: a brew keeps only the tools in the tool list of its own
preparation, archived ones included. A brew whose preparation is not stored
stays as it is, and so do brews that share a uuid, because a brew is replaced
by its uuid; they are counted in the log and the update is recorded as done
all the same, otherwise it would run at every start. A preparation stored
without a tool list has no tools, so its brews lose all of theirs. The brew
filters of the settings (`brew_filter.OPEN` and `.ARCHIVED`) lose the tools
that no preparation has; the filter of the graph reference chooser is not
stored. Barista mode brews carry no tools.

- It reads the stored entries (`getRawEntries()`) and builds no `Brew`
  objects. A changed brew is the stored entry with another tool list, written
  with `applyChanges({ updateStored })`: missing fields are not filled in
  and numbers kept as text are not converted, as a normal save of a brew
  would do. All of them are stored with one save, and unlike the migrations
  before they count as changed by this device (`rev`, `updated_at`,
  `updated_by`) so a sync passes them on. Brews that stay as they are are
  not touched.
- It runs only when `BREWS` and `PREPARATION` are read
  (`StorageClass.isRead()`); with a collection that is not read every tool
  would look foreign. Then, and when the brews or the settings could not be
  saved, nothing is recorded and the next start runs it again. After a
  failed save the brews and the filters are the ones from before.
- It runs on every backup imported in the settings as well: after such an
  import `BackupCommands.reinitializeStorages` calls `checkUpdate(true)`,
  which stores `UPDATE_18` as not run before the migrations run, also when
  the `VERSION` entry of the backup lists it. A run that fails after an
  import is therefore repeated at the next start. A backup restored at the
  start (`checkBackup()`, the backup chosen for a database that could not be
  read) is imported before `checkUpdate()` and goes by its `VERSION` entry
  alone.
- Its log line carries numbers only (brews, changed, without preparation,
  left because they share a uuid, tools removed from the filters).

`UPDATE_1` adds the grinder "Standard" when there are brews but no grinder
and points every brew at it (`BrewReferencesService.addStandardMill()`); an
import in the settings does the same afterwards
(`BackupCommands.importBackup`). Up to now both stored the brews
with an empty grinder instead of its uuid: `add()` stores a copy, and the uuid
was read from the object passed in. The brews are now written first, in one
save and without touching their change info, with the uuid the grinder then
gets (`StorageAddOptions.uuid`). When the grinder is not stored there is still
no grinder, and the next run points the brews at a new one; a grinder stored
first would end every later run before the brews point at it. It only runs
when brews and grinders are read.

`UPDATE_19` repairs what the old code left
(`BrewReferencesService.repairStandardMill()`, rules in
`src/services/brewReferences/standard-mill.ts`). A brew is pointed at the
grinder "Standard" when there is exactly one grinder with that name, the brew
has an empty grinder (`''`), was created (`config.unix_timestamp`) no later
than that grinder, was not added later (`config.created_at`, set by the app
since change tracking and filled in from `unix_timestamp` for older brews)
and was not handed over from another app (`customInformation.imported`,
stored without a grinder when none matches). The brew form offers no empty
grinder. One other brew can have one: a quick repeat of a brew whose grinder
is archived. When its date was then set back to before the grinder
"Standard" was added, its `created_at` leaves it out; added before change
tracking it has none of its own, and it is pointed at "Standard" as well.
That is accepted: the user can choose another grinder for it. With no or
several grinders "Standard" (renamed, or one of the user's own), nothing
changes. The brews are stored with one save (`backfillWithoutTouch()`) and
keep their change info; it only runs when brews and grinders are read, and
is not recorded when the save failed. A second run finds nothing more to
change. The log line carries numbers only (brews, repaired, grinders named
"Standard").

#### Backup before the first open update

Before the first open update runs, whichever it is, `checkUpdate()` writes
the current data into a backup file, once for all of them
(`UIExportImportHelper.writeBackupBeforeMigration()`), so no update, also
none added later, changes data that is not backed up. The content is that of the backup before
an import, the file is its own: `pre-import/Beanconqueror_pre_migration_<first open update>_<UTC>.zip`
(`PreImportBackupService.writeBeforeMigration()`). It is listed with the
backups to import as "Data before the update to 9.0", can be shared from
there like every backup in that list, and is never deleted by the app: the
rotation after an import (`removeOldBackups`) only deletes the backups before
an import. When a file for the same first open update is there already, from
a start whose updates did not finish, no other is written, so failing starts
do not fill the storage. For data without any done update that file is kept
only when the last start noted `UPDATE_1` as still open (`FAILED_DATA_UPDATE`,
`keepsEarlierMigrationBackup()`): `VERSION` can be lost again after the updates
ran, and an older file would then not hold the current data. After an
import in the settings a new file is always written: the data was just
replaced, and a file kept from an earlier start holds other data. It is written under a name ending in `.part` and
renamed when complete, so a full storage leaves no backup that looks complete.

When it cannot be written, none of the updates runs, an alert says so and
asks to check the free storage (`MIGRATION_BACKUP_FAILED`), and none is
recorded; they run again, with the backup, at the next start. In the browser
no file is written and the updates run (as an import does). No backup is
written for an empty database (`getDataState()` not `'data'`), nor when the
only open one is `UPDATE_18` opened again by an import in the settings: the
imported file holds that data, and the data before the import was backed up
already. When `getDataState()` is `'unknown'` (the database could not be
read), neither the backup nor an update runs at that start.

When the same update stays open at two starts in a row, the user is told
once that the data from before it is backed up, with the choice to share the
logs (`DATA_UPDATE_FAILED`). The count is stored under `FAILED_DATA_UPDATE`,
a key of this installation only that is never exported
(`LOCAL_ONLY_STORAGE_KEYS`); the rules are `nextFailedDataUpdate()` and
`showsFailedDataUpdateHint()`.

The backup runs during the start, before the home screen. On a Pixel 2 XL
(debug build, 30,000 brews, three cold starts each) the home screen showed
after about 6.4 s with the `UPDATE_19` repair and the backup (2.7 MB) and
after about 2.5 s on the starts after it. That is paid once per installation
with data, and on every start while the backup cannot be written.

At every start, after the migrations, `logMissingReferences()` of the same
service writes one log line with the number of brews that refer to a bean, a
grinder or a preparation that is not stored. It changes nothing, reads the
stored entries once, logs no uuids or names and counts only when all four
collections are read.

A new migration touches two places: `DATA_UPDATES` in
`src/services/dataUpdates/data-update-rules.ts` and a new `case` in
`__updateDataVersion()` of `src/services/uiUpdate.ts`. It changes no files
(see "Data updates change no files" in DEVELOPING.md). It writes entries with `{ touch: false }` (or
`backfillWithoutTouch()`), so a migration does not count as a change by the
user; `UPDATE_18` is the exception described above. It reads the answer of
every write and is not recorded when one was not stored. The synthetic test data lists the migrations it counts as applied
(`APPLIED_DATA_VERSIONS` in `e2e/support/synthetic-data.ts`); add the new one
there and generate what it would have written, otherwise
`src/test-utils/__tests__/synthetic-data.spec.ts` fails. Existing migrations
are not changed, because installations and imported backups can be at any
older state.

## 3. Devices

### Bluetooth

`CoffeeBluetoothDevicesService`
(`src/services/coffeeBluetoothDevices/coffee-bluetooth-devices.service.ts`)
wraps the Cordova plugin `cordova-plugin-ble-central` (global `ble`). It scans,
connects, reconnects and holds at most one device per type:

| Type (`BluetoothTypes`) | Drivers                                                         | Factory                     |
| ----------------------- | --------------------------------------------------------------- | --------------------------- |
| `SCALE`                 | 21 scales (`ScaleType`), e.g. Acaia, Decent, Felicita, Timemore | `makeDevice()`              |
| `PRESSURE`              | 6 sensors (`PressureType`)                                      | `makePressureDevice()`      |
| `TEMPERATURE`           | 13 thermometers (`TemperatureType`)                             | `makeTemperatureDevice()`   |
| `TDS`                   | DiFluid R2 refractometer (`RefractometerType`)                  | `makeRefractometerDevice()` |
| `GRINDER`               | Bookoo Motto 80 (`GrinderType`), see `GrinderConnection` below  | `makeGrinderDevice()`       |

Types and factories: `src/classes/devices/types.ts`, `src/classes/devices/index.ts`;
one driver class per device in `src/classes/devices/`. `index.ts` lists each type with
its class once, in the order the search asks them (`deviceTypeOf()`): a new device needs
its type, its class and one line there. The ids of the paired
devices are settings (`scale_id`, `pressure_id`, `temperature_id`,
`refractometer_id`); `AppComponent.__initApp()` reconnects them three seconds
after start.

A filter brew can have a second scale for the drink, while the scale for filter weighs
the water. The rules are there (`src/stores/settings/drink-scale-rules.ts`), but nothing
shows or connects it yet. `drinkScaleWays()` tells which scales can do it: the one set up
for other brews, borrowed, and the user's own one, the setting `drink_scale`. That is no
role, and only the own one is stored: which one a brew takes stays with the brew. It stays
on this phone like the roles, as iOS gives a scale another id on each phone: an import keeps
it, and takes the one of the backup only where this phone has none.

A Geisinger thermometer can be a pressure sensor too (`isSensorPair()`). Both kinds then
share its one connection (`SensorConnections`, beside the service), which ends
when the last of them leaves. The search for one kind also lists a device that is
connected as the other. Each driver needs its own characteristic: the plugin
keeps one listener for each.

Only the connected device tells whether it measures the pressure
(`canAlsoBe()`). `SensorPairs` (`src/stores/devices/sensor-pairs.ts`) then offers
to set it up as the other kind too, or sets one without a pressure sensor up as a
thermometer instead.

Where nothing can be searched, `SearchAccess` (`src/services/search-access.service.ts`)
finds out why and `searchBlocked()` (`src/stores/settings/search-blocked-rules.ts`) puts it
into words with the button that helps; the page of the scale, the search and the machine
wizard all take both from there. Only a press asks for a permission; without it no scan is
started, as the native one would ask by itself. Once Android shows no
question any more (`askable`), the button opens the settings of the app. Back from there the
permission is read again, and the search goes on by itself if it is there: `returned` tells
of it, not the end of `openSettings()`, which on Android comes at the same moment. iOS does
not tell Bluetooth off from not allowed, so both read the same there.

In the background the app lets go of its devices and connects them again when it is
back, unless the setting of a device keeps it (`bluetooth_scale_stay_connected`,
`pressure_stay_connected`, …). Scale, pressure sensor and thermometer stay as long
as a brew is recorded (`BrewRecordings`), as without them nothing is measured and no
weight stops the machine, and then until the scale has stopped its timer.

A Bluetooth grinder is no setting but belongs to its mill (`connectedMillDevice`), and
`GrinderConnection` (`grinder-connection.ts` beside the service) connects it only when
something needs it, never at the start of the app. Whoever needs it says so with `hold()`,
until `release()`:

- A brew `before` its start has the grinder of its mill connected without being asked, and
  lets go of it when it closes or takes another mill. At most one is connected.
- While the brew is `running`, the grinder stays connected, but nothing looks for it. A lost
  one is looked for three times before the start only.
- An open `page` about the connection connects nothing. Like a brew before its start it keeps
  the grinder in the background, unless `stayConnected` at the mill is off. Without such a
  need the app always lets go of it there.
- What the user has disconnected rests until he connects it again or the app is started anew.
- It is known by its id or by its advertised name, as each iPhone has an id of its own for
  it. The other id is not stored.

Its search is `searchBehindOthers()` of the service: it begins when nobody else searches, no
other search waits for it, and a new one displaces it. `DeviceState` has the grinder
(`grinder`, once it has told its values) and the search (`grinderSearch`);
`grinderStanding()` makes one word of both for a mill.

Two screens in `src/app/mill/mill-connection/` are about it, each a page, a dialog or beside
the list: `GrinderWizardComponent` connects a grinder to a mill, `GrinderPage` shows and
changes what is connected. Both reach the connection through `GrinderLink`
(`src/services/grinder-link.service.ts`), which holds it while they are in sight. The wizard
connects what was picked before it is stored at the mill, and stores it, with the scale and
the fields of its model where the user wants that, in one save with its last key. Whoever
leaves before that disconnects it again. Nothing leads to either screen yet; their
addresses are `/home/profile/mills/<uuid>/connect` and `…/connection`.

`GrinderSync` (`src/services/grinder-sync/grinder-sync.ts`) keeps the grind size, speed and
bean feed of a brew before its start in step with the grinder. The form provides it, hands it
a `GrinderSyncHost` and shows its `view`; no form does so yet. What follows from what is in
`src/stores/mills/grinder-sync-rules.ts`, the service has the times and the connection:

- The form wins. Speed and bean feed are sent where they differ, the speed first, as the
  highest feed follows it. The grind size is never sent, as the grinder ignores it: it is the
  target the user turns to by hand.
- What the grinder tells fills empty fields, except those the user has emptied. A later change
  at the grinder comes into the form once it has been at rest for a second, unless a target is open
  or the field has the focus.
- A value counts as set only once the grinder tells it. An answer to writing proves nothing,
  and after 5 s without it the field says so. Nothing is sent twice by itself.
- While a preset is chosen on the grinder, nothing is sent and no speed or feed is taken over.
  What still differs is sent once it is on N.
- From the start of the brew on, nothing goes either way, and the comparison begins anew when
  the brew is before its start again.

### Scale of a brew

`ScaleLink` (`src/brew-session/scale-link.ts`) is the one place that reads the
scale while a brew is open, and that tells it what to do. The
[brew session](#layers) makes it and disposes of it when the form is left; from then
on nobody hears the scale and no command goes out any more, also when a scale
connects or goes at that moment. So the timer of the scale has to be stopped before that, not
after it. What can be awaited there says whether the brew is still open: where it
is not, nothing may start any more, least of all a machine. The delay that the
settings put before a start ends with the form as well. The link gets the
connected scale as the signal of `DeviceState`, and has to be told when a scale
connected or went, from the start of the form on.

- One link is one scale; the weight of a second one in use at the same time would go
  to `secondWeight()` of the recorder.
- However many listen, there is one subscription at the scale. A reading goes from
  one listener to the next in the order in which they were added: the watch over the
  cup of a barista shot (`CupWatch`, `cup-watch.ts` beside it), then the brew
  (`ReadingPath`), which records it and shows the flow of this very reading, then who
  waits for the first weight. The watch tares a cup that is lifted or changed in the
  first seconds of a shot, and the brew has to hear those 0 g before the reading that
  they answer.
- Its buttons do what those of the app do (`ScaleButtons`, `scale-buttons.ts`): start, go
  on, stop. One that sets its timer back only asks (event `resetAtScale`), as the scale
  counts from 0 already: the form throws the brew away with a "yes". A machine that the app
  controls is stopped with a brew that still runs, or nobody would stop it at its weight.
  A tare with its own button sets the amount of the brew to 0.
- Where two scales are set up, only that of the recording is read until the reset.
  Another one that connects meanwhile is neither read nor told anything, and is
  left as it is by the reset. For what a Sanremo YOU is told, for the end of a
  barista shot and for what the form offers and says about the weight, that is the
  same as no scale (`weighs()`).
- Beside a machine that weighs the brew itself the scale is read, as beans are
  weighed on it, but it is told nothing and its buttons do nothing
  ([One supplier per value](#one-supplier-per-value)). What it was not set back with
  so, when the brew opened or was reset, it gets once the brew takes its weight from
  it, as after another method was chosen (`sourcesChanged()`). That can be in the
  middle of weighing beans, so what lies on it by then is not tared: a cup is tared by
  the start, where the settings say so. After a brew that it has weighed in the place
  of a machine out of reach it is set back all the same (`setBackAfterBrew()`).
- After each command the link waits the command delay of the connected scale. When
  a new brew opens and when a brew is reset, the scale is tared, then its timer is
  stopped and set to zero; for the opening the settings can leave out each of the
  three. A stored brew that is edited uses the scale only after a reset.
- A brew can begin before all of that is done. It drops the commands that are still
  due. The reset clears what was recorded at once, so nothing of the new brew is
  lost when the devices are ready. The barista mode looks for the next shot only
  after the commands. So a shot that the app has not told to stop, as one that runs
  dry without a weight to stop at, has a moment to end, or it would count as the next.
- If the settings say so, the start tares the scale and waits until that shows: 3
  readings of 0 g or less, 21 readings of anything, or 3 seconds without one.
- There is one wait for the first weight at a time, and `waits()` says whether it goes
  on. The bar shows it for as long as the session is in it, whatever device comes or goes
  meanwhile. It ends with every start, with every reset, with the connection to the scale and
  with "Stop waiting", also when that comes before the scale is ready.
- A scale that comes back in the middle of a brew is not tared. Its new connection
  knows nothing of the weights before, so they are smoothed from its first one on.
  What came meanwhile shows as the flow of all of that time, and the machine is
  stopped at the same moment as without the gap, but never a second time.
- Whether one of the two cups of an espresso stands on the scale, and so counts
  twice, is chosen in the form; the link keeps the choice from the start of a brew,
  or from where it goes on, until it stops.
- While the scale of a running brew is away, its values and curves stay where they
  are, in the form and in the live view, with the last reading, as those of a
  machine do. Only what needs the scale goes, and the first drip is taken by hand.
- A scale can come back connected and send nothing, because its own program hangs. So
  one that joins a running brew counts as away until its first weight (`unheard()`),
  in the brews after it as well: nothing is decided by a weight from before, neither
  the end of a brew nor what a machine is told or a lag learns from it. After five
  seconds the brew says that the scale sends nothing, and the last reading goes, as it
  is none of now. The 0 g with which most drivers answer a tare themselves, as with
  each reset, are no weight of such a scale, and nobody hears them. One that connects
  while nothing is recorded counts at once: some scales only send what changes.
- A scale can fall silent in the shot without a break, too. One that also sends at rest
  counts as away then after five seconds of the clock, with the same hint
  (`secondPassed()`). The link learns which do that by listening: one that has repeated
  the same weight for five seconds. Of the others nobody knows whether they are silent or
  just still, so nothing is said of them.
- What a machine is told does not rest on that. A YOUmod gives up its own limit for
  the weight of the app, so it hears that the app holds it, and what was in the cup,
  only from a scale that has sent a weight since it connected (`hasWeighed()`).

Which device comes or goes while a brew is open the session hears from the Bluetooth
service itself (`DeviceWatch`, `src/brew-session/device-watch.ts`), from its opening on.
With two scales it also has the one of the method connected, on opening and with each
change of the method, but none from the start of a brew to its reset (`ScaleSwitch`), and
it tells the app that a brew runs (`BrewRecordings`).

### Pressure sensor and thermometer of a brew

`SensorLinks` (`src/brew-session/sensor-links.ts`) is the one place that reads
both while a brew is open, and that tells the pressure sensor what to do. The
[brew session](#layers) makes the links and disposes of them when the form is left;
from then on nobody hears the sensors, and none is told anything more. The links
take them as two sensors and never ask whether both are one device.

They are told when the brew opens, starts, pauses, goes on and is reset, and, from the
start of the form on, when a sensor connected or went. The brew gets the readings while the clock of the brew runs, of a sensor that measures
the brew ([One supplier per value](#one-supplier-per-value)). Before that it only
hears that a sensor reached the value that starts the brew, once. A sensor beside a
machine that measures the same does neither. Only a thermometer beside a Xenia
without a start script can start a brew that does not record it.

| Sensor                      | Set to zero  | Told to send and to stop                     |
| --------------------------- | ------------ | -------------------------------------------- |
| PRS                         | When told    | Its driver starts and ends the notifications |
| Popsicle, Transducer Direct | When told    | Not possible, it sends while it is connected |
| Bookoo                      | Not possible | With a command each                          |
| CoffeeSensor                | Not possible | Not possible, it sends while it is connected |
| Geisinger                   | Not possible | Not possible, it sends while it is connected |

Whether it can be set to zero the driver says (`supportsZeroing`), and one that cannot is
not told to. A screen offers that only for a sensor that measures the brew, is there
and can (`canZeroPressure()`).

- An espresso that opens sets its sensor to zero and has it send. A sensor that
  connects later, or for which an espresso is chosen, is told to stop, 300 ms later
  to send, and is set to zero after a second. So is one that connected less than a
  second before the brew opened, as it may not have settled yet. Another method and
  leaving the brew stop it. A brew that is not measured with the sensor, as beside a
  machine that tells its pressure, tells it nothing.
- No sensor sets itself to zero, not even once it has connected: under the pressure
  of a machine, all it measures from then on would be too low. The brew does it, and
  only while no machine can press: not from its start until its reset, so not in a
  pause either, nor while the app waits for the first weight, which comes long after
  the pressure. A sensor that connects then keeps the zero it has and gets its
  own with the reset, as no start sets it to zero where the pressure starts
  brews. One that takes over from a Sanremo YOU out of reach is not set to zero
  either: the app has started that over HTTP by then, so it can press already.
  Whatever such a sensor shows without pressure stays in the curve.
- The start sets it to zero again. It does not where the pressure starts brews, as
  that may be there already, nor after the wait for the first weight, which has
  begun with a zero: the machine may press by then, whether that weight or "Start now"
  ends the wait.
- Nothing waits for the answer to a zero. A command that the sensor refuses is
  logged, and the brew goes on.
- A stored brew that is edited leaves the sensors alone until its reset, after which
  it is recorded anew like a new one. A tap on the pressure sets the sensor to zero
  all the same, as in every other moment in which it measures that value.
- After a reset only a sensor that starts brews is listened to. The thermometer
  starts the next one only after it was cooler than that once, or the water that is
  still hot would start it at once.
- A view that shows what the sensors measure before the brew hears them as well then
  (`standing` of the listener): each reading of one that will measure the brew, from the
  opening to the start, also in the wait for the first weight, and again from the reset
  on. Nothing of it is recorded, and no sensor is told anything for it. A pressure sensor
  that sends nothing is told of then also where its pressure starts no brew. The form of
  today asks for none of this.
- A brew can begin before its form is ready and before a reset is through, as both
  set the scale back first. It has its sensors from its start on, and keeps them when
  the rest is done: the pressure sensor is set to zero with that start and no more.
  Where another method was chosen while the form still waited for its machine, the
  pressure sensor follows it once the form is ready, or with a reset before that.
- A pressure above 15 bar is an error of the sensor and counts as none. The brew
  takes a copy of each reading; the object that the driver emits is never changed.

### Preparation devices (machines)

A preparation method can be linked to a machine
(`Preparation.connectedPreparationDevice`, `src/classes/preparation/preparation.ts`).
`makePreparationDevice()` (`src/classes/preparationDevice/index.ts`) creates the
driver: Xenia, Meticulous, Sanremo YOU, Gaggiuino, Gaggimate (network, via
`HttpClient`) and Move2 (Bluetooth, `bluetoothPreparationDevice.ts`). The brew
form uses them through
`src/components/brews/brew-brewing-preparation-device/`; shots can also be
imported from Meticulous, Gaggiuino and Gaggimate (`src/app/brew/brew-modal-import-shot-*`).

What the app can do with each of them stands in one table, `MACHINE_CAPABILITIES`
(`src/brew-session/rules/machine-capabilities.ts`): the values it sends while a
shot runs, whether it reports its shot, when "Start" in the app starts it,
whether the app can stop it and with which choice at a weight, and whether its
shots are only imported. A new
machine gets its line there, and new code asks the table instead of comparing
the type. Who starts a brew follows from it in `start-rules.ts` beside it: the
app, a machine that reports the shot started at it, or else a tap or a device
next to the machine (`shotStart()`, `startTriggers()`). The bar of the brew form
takes its main button from there and the brew its start, both with what
`chosenMachine()` beside the table says of the machine. What starts the brew
besides a tap is worked out once, `triggers` of the brew session: the bar
offers the wait for the scale by it, and a weight or a sensor starts by it. It is
asked again with each reading and at the start itself, before which the scale may
be tared: another script, method or connection can make the start one of the app or
the machine by then, which also ends the wait for the first weight. Several can ask
for the start at once. The clock belongs to the first, whatever comes after it.

Only a tap in the app sends a machine its start, or has the brew wait for a shot
that somebody starts there (`startAtMachine()`). A brew that begins with the button
of its scale, with a weight or by a sensor listens to its machine and tells it
nothing. In the barista mode, where each shot begins at the machine, the start
button of the scale does nothing (`scaleButtonStarts()`). `endsAtWeight()` tells the
brew-by-weight webhook whether the shot ends at its weight without it: the app stops
the machine there with what is chosen, or that ends each shot itself, as a Meticulous
does. Beside every other one it is called, and its weight stands in a new brew: also
beside a Sanremo YOU that the app only records, and beside a Xenia that runs a script
of its own at the weight, which need not stop it. While the brew runs it goes by the
weight that the app holds for the shot (`machineEndsShot()` of `WeightStops`).
`timeAtStart()` says what the start does with a time the brew already shows, whoever starts
it: one of this brew has to be reset first where a device records it, or a machine that
reports its shot, which begins at 0. One taken over from the last brew makes way for 0.

While the app waits for the machine (`awaitsShot()` of the brew session), the
timer runs from the tap on and the weights are recorded, so nothing is lost
when the report never comes. Until then no weight or pressure ends the brew, no
first drip and no amount is taken and nothing says that the brew began. The
report throws the readings of the wait away and tares the scale again, as the
cup is often put on only then. So does that of a Meticulous which the app has
started, or could not: its shot can show long after the tap, once it has heated
up, and the graph begins with it as the clock does. Bloom time and first drip
taken over from the last brew stay through a wait, until this one has its own. A
timer that was started another way stands, with "Start timer" in the wait, with
the button of the scale or by a sensor: a report that comes later takes back
nothing of what was timed and weighed since, and the values of the machine join
it. That goes for a machine as well which a tap would have started.

A Sanremo YOU can get its start seconds after the tap as well, as that waits until the
shot before has stopped for good. There the brew throws away what it has measured since
the tap as soon as this start can go out, and not with the report (`startsLate()` of the
listener, `ReportedShot` of the brew session): where the connection breaks by then, the
report comes in the middle of the shot, and a tare would take off what is in the cup. It
gets ready as after any tap: what was put on the scale meanwhile is tared, and the
machine starts once that shows. The graph is cleared only then, as the first weights of a
new one count whatever they are, and those of a cup would stop the shot at once. Where the
brew is stopped, thrown away or left by then, the machine gets no start any more. The
amounts that were weighed by then go with it, also from the form, where what stood there
before comes back. Until then `startWaits()` of the machine says that its shot is still
to come, and as in the wait for a report no weight stops it nor calls the webhook
(`shotIsToCome()` of `MachineLink`).

Every stop of a brew ends the reading of its machine (`leave()` of
`MachineLink`), whether the app told that one to stop or not: what it
reports afterwards is no part of the brew, and its next shot would begin in it.
The barista mode, whose next shot begins with a report, reads the machine anew
with its reset a second later, once the scale is set back. "Resume" reads the
machine on; it starts nothing there and begins no time of the brew anew.

What a brew needs of a machine is the same for all of them, `BrewMachine`
(`src/brew-session/machines/brew-machine.ts`): start its shot, listen to it until
the brew is over, stop it, and know the weight it is stopped at. For each machine a
part in that folder does this with its driver. Who opened the driver releases it;
the part only owns the reading, one timer while a brew listens and none before or
after. Readings, shots and the keys of what the user has to know go to the
listener, and what becomes of a start or a stop also after its end. A brew that
began with another method can end on a Sanremo YOU or a Move 2 to which nobody has
listened yet: there `notice()` of the options tells the user what became of the
stop. What the brew chose at the machine, and how long its coffee runs on after a
stop, the part asks for each time it needs it. All parts share two things. What
runs for a brew that listens ends with it (`machine-listening.ts`). And a brew may
ask for the stop at any time and again: it goes out once for a shot, and another
time only when the machine may brew on after it (`shot-stop.ts`). "Done" can come
while the stop at the weight is still under way, and that one can fail seconds
later, as in a break of the Wi-Fi. A Xenia and a Move 2 get it once more by
themselves then (`insist()`), at most ten seconds after "Done", and not once the
brew goes on or the next one has begun. A Sanremo YOU does not: the app sends
the user to the machine then, and a stop at the same moment would start it again.
The Move 2 also gets the stop again when it came before the start was through.
Their files are `move2.ts` and `xenia.ts`.

Outside of a shot a machine tells a brew nothing. What it measures then its part says to
whoever asks (`standing()`), as the driver holds it and without a word to the machine: that
of a Meticulous and of a Move 2 as long as they are in reach, and that of a Sanremo YOU once
its connection is open. The form leaves opening it to the brew, so nothing is known of a
Sanremo YOU before the first one. Of a Meticulous that was lost in a shot its driver goes on
to hold the last report of that, so its part knows nothing until there is another one. A Xenia
would have to be asked for each value, and says nothing here.

The part of the Sanremo YOU has three files: `sanremo.ts` starts it and tells
YOUmod, its other firmware, that the app holds a weight; `sanremo-reader.ts` makes
readings and shots of its status; `sanremo-stop.ts` stops it. The driver stops only
a shot that the last status shows, as the same command would start a machine that
stands. A stop asked for right after the start therefore waits for the shot, six
seconds at most once the start is through, unless the brew goes on by then. And
after a stop that was not confirmed, as in a break of the Wi-Fi, that status may be
older than the end of the shot. The next stop, "Done" after one at the weight,
waits until the machine has reported again for a moment. A shot also shows for a
moment after its stop. The next brew, for which the barista mode listens a second
later, does not take it for a new one, unless the stop has failed. After a break of the
connection nobody knows whether the machine has taken the stop, and the driver does not
notice when another shot has begun meanwhile. The volume tells that: it goes on in the
same shot, and the next one counts it from 0. In the form the app has started the next
one itself, so what shows then belongs to the brew in any case.

The start of the next brew has to wait as well. The driver watches a stop for two seconds
or more, and would take a shot that begins meanwhile for the one before, running again,
and stop it. So the start goes out once that stop is settled (`underWatch`) and the brew
is ready for it, and not at all when "Done" or the end of the brew comes first. The brew
hears nothing of a shot that shows by then, and no weight stops one, as its own is still
to come.

A start waits only for a stop that the driver holds, not for one that the app itself still
holds back: for a shot that does not show yet, after a stop that nothing has confirmed,
or for a dry coffee. It takes that back and goes out at once. So the machine can get it
while it brews or is about to, and is not stopped before. What a real one does with a
second start is not known.

The brew form and the barista mode differ in two options: whether the paddle counts as a
shot, and whether each program stops at a weight of its own.

The part of the Meticulous has two: `meticulous.ts` loads the chosen profile and
starts it, or nothing where that fails or takes more than twenty seconds, as a
machine must not begin when nobody expects it any more, and `meticulous-reader.ts`
makes readings and shots of its reports. The machine weighs the coffee itself, and
the app cannot stop it: a brew ends with the end it reports, not with a weight that
stands still ([`endBy`](#one-supplier-per-value)). It may heat up
before the shot, so a message covers the app until that shows, unless the bar says
already that the app waits for it. Its driver keeps the last report and gives a
lost connection up after one attempt. So a report counts for half a second only,
four seconds of a shot without a new one count as a lost connection, and as long
as a brew listens the machine is looked for at once and then every three seconds.
Such an attempt may still be open when the next brew begins. The driver says yes to
that one at once, so what counts is whether it is connected. That the machine
refuses a start the driver keeps to itself.

Which part goes with which driver stands in one place for the form and the barista mode,
`machineFor()` (`machine-for.ts` in that folder). What a brew has chosen at another kind
of machine counts for nothing there. The form hands no such choice out: it shows and changes
the settings of a brew as those of the connected machine, also of an edited one that another
kind has made, so they count for the connected one (`chosenAtMachine()`). A stored brew that
is recorded anew on a Xenia is one of that machine from its start on: it keeps what was chosen
for it, and nothing of the machine before (`recordedOnXenia()`). The other machines write
theirs into the brew as they connect. A machine whose shots are only imported has no part.

What is connected a brew learns from a `MachineAtHand` (`src/brew-session/brew-session.ts`),
which the machine part fills for the form. To run a brew, form and graph read the machine
nowhere else. For what is no part of running it the form still asks the machine part itself:
the name of the start, the import of a shot, and storing a lag that was learned.

The `connection` holds the kind of machine, its driver, whether it is in reach, and how long
the coffee runs on after a stop of each program, for a new brew as it is set and in the
barista mode as it was learned. The `moments$` say at once that the first search has found
the machine, that a series of shots can listen to it, or that it goes, the first and the last
before the driver changes hands. Whether one is there says only the `connection`: a machine
that is connected again does not come once more, and the form of today tells no single brew
that its machine is ready. A brew that runs already stops when a Xenia is found
(`endsRunningBrew` of the table).

The machine of a method is looked for, held and given back in one place for all of them,
`MachineConnections` (`src/brew-session/machine-connections.service.ts`). What that means for
each kind stands in `accessTo()` (`machines/machine-access.ts`): how it is found, what it is
asked then, as the scripts of a Xenia and the profiles of a Meticulous, how long a search
takes at most, what ends a driver that goes on trying by itself, and how it is let go. The
Sanremo YOU comes from `SanremoMachines`, as it accepts one connection and its own screens
may have that already.

One search, with the machine that it finds, is a `MachineSearch` (`held-machine.ts` beside the
service). While it goes on another method can be chosen, or the screen left. The machine is
given back then (`isGivenBack`), and whatever it answers after that is for nobody: no brew
reads or starts it, and no message about it follows the user. A `HeldMachine` holds one at a
time, and none once it is disposed of: a form that is left can still have its method to follow.

A screen gets the machine of its method with `of()`, a `MachineOfMethod`. It follows the
method also while its page is in the background, and says nothing to the user: how the machine
stands is for the screen to show. In the turn in which a method is chosen its machine counts as
looked for, so nobody takes what is known of the one before for it. As long as that lasts no
brew can be started there, so each search ends after a while and the machine counts as out of
reach: 10 s for one in the network, 40 s for a Move 2, whose driver tries twice. One that
answers, but does not tell its scripts or profiles within 10 s more, is there without them.
Their `names`, and those of the places of a Sanremo YOU with YOUmod, are for the screen, by
what a brew stores of them. What is stored of the method meanwhile reaches the driver at once,
as the lag that a shot has taught, but no other address: a shot has to be stopped where it was
started. "Connect again" (`connectAgain()`) begins a new search, at the address that is stored
by then. The brew has the driver from that moment on: a start goes to the machine and tells
when it did not get through. Where it was looked for in vain, only the driver of a Move 2 goes
on trying, as it tells once the machine is back.

The machine part of the form of today covers the form with a message while it looks for a
machine, so it takes a `HeldMachine` (`open()`) and goes by each step of the search itself. That
one has no end but the one of the driver.

`MachineLink` (`src/brew-session/machine-link.ts`) is the one place that uses the machine of
a brew. It makes the part, anew for each driver, and says what a start of the brew means
there (`prepareStart()`). Once scale and sensors have begun, `begin()` listens to the
machine and only then sends it the start. The brew listens to one machine at a time, until
it leaves that (`leave()`): with each stop and each reset, before the driver goes, and for
good once the form is left (`dispose()`). In the barista mode, where the next shot begins at
the machine, it listens between two shots as well. With the stop of a brew it tells the
machine to stop, where what has stopped the brew asks for that (`brewStopped()`).

What a report means for the brew, `MachineLink` says as well (`MachineLinkListener`):
whether the brew begins with the shot or the machine only joins one that somebody has
begun by hand, that another shot goes into the same graph, and that the profile of the
first one names the brew. What follows from that `ReportedShot`
(`src/brew-session/reported-shot.ts`) does with the clock, the scale, the recorder and
the end of the brew. At which weight the machine is stopped is only for its part to say
(`weightStop()`); without one, nothing is worked out with the weights. While the
connection is away there are no readings, and the user is told so once in a brew; one
that opens late is read from then on. The driver of a Move 2 keeps the values from
before a loss, so its part asks the form whether it is in reach. A Xenia answers an
error without any value: that is a gap in the graph and not 0 bar, and four seconds
without a value count as a lost connection. A script or a stop that it answers with an
error has failed like one that does not get through. A machine that answers only once
another method was chosen or the form was left is none of this brew (`isGivenBack` of
its search): nothing reads or starts it, and no message about it follows the user. A
brew of the form that begins without its machine, or loses it before the shot shows,
runs on from the tap, and the shot that shows later begins no time anew; one that waits
for the machine begins with its shot (`countsFromTap()`). So does one with a Meticulous,
whose shot may begin long after the tap, or only once somebody starts it at the machine,
where its profile could not be loaded. The part says with a call of its own that a
machine cannot be reached (`unreachable()`): the keys of its texts are for the user
alone. The brew leaves a machine at the moment that says it goes, so the listening ends
on a connection that is still there: YOUmod hears that the app holds its weight no more,
and a machine that another screen goes on using is not recorded any longer. The barista
mode stores a shot under the first program the machine names, as the weight and the lag
of that one stop it, and its page names the last shot by the same.

`WeightStops` (`src/brew-session/weight-stops.ts`) holds the weights at which the machine
and the webhook end the shot, and works out with each weight whether one of them has to
(`follow()`). They are settled once for the whole shot, so they do not depend on whether the
scale breaks off. In the old form that of the machine is what is set when the brew begins or
goes on (`start()`, `resume()`): another weight may be typed only in part while the coffee
flows, so it counts for the next shot, and only 0 g takes the stop back at once. A screen
whose plan has a weight only once its field is left has the shot follow it (`'followsPlan'`
of `BrewMode`), also one that comes into a shot which has begun without. It does so only
until its machine goes (`machineGoes()`), as the weight can be that of another method from
then on, also of one with the same kind of machine. The lag stays that of the program that
brews, and once the stop has gone out its weight stays, as the lag is learned from what
drips after it. A YOUmod hears only before the shot that the app holds a weight, so for one
that comes later it keeps its own limit as well. In the barista mode it comes with the first
report that names a program (`nameShot()`), also while there is no scale. Program and weight
stay together until the reset, whatever somebody begins at the machine meanwhile: the shot
is stored under the program whose weight and lag have stopped it, and teaches that one its
lag. A view reads in `stopsAt()` where the shot is to end, before the start as that is set.
From the stop on (`stop()`) it stays as it was by then: what somebody sets after the shot is
for the next one, which begins with the reset.

The stop at that weight goes out once (`mayStopAt()` of `MachineLink`). "Resume" starts no
machine, so after one that was told to stop the brew only records on, also past the weight.
A Sanremo YOU gets another stop only while it shows a shot: its own, if it has not
taken the first stop, or one that somebody has started since. A Xenia and a Move 2
do not tell whether they brew, and after "Done" somebody may have started them
again by hand. So the weight stops them all the same then, but not twice at the
same one. A part knows only its shot, so `MachineLink` keeps for the whole brew which
weight has stopped the machine, and whether it was told to stop before the brew went on.
It keeps that for each recording by itself: an answer to a stop can come only once the next
brew has begun, and counts for the one that has sent it.

The webhook stops at the amount that was typed before the start, else at the weight of its
settings (`webhookTarget()`). The amount of the brew takes the place of the typed one as
soon as the coffee flows, so this is held from the start on. It is called once in a brew,
also when that goes on after a pause or its scale comes back. A cup that is put on the
scale while the shot is still to come does not call it, nor does its weight that shows for
a moment longer once it is tared (`staysBelow()`).

An espresso can stop flowing before the weight of its machine. The app then stops the
machine as well, but only one that it controls with what is chosen, also when somebody has
started its shot there, and not one that it only records. It stops a Sanremo YOU or a Move 2
only where a weight is set: without one its program runs to its end, as the
form says (`stoppedWhenDry` of the capabilities, `machineStopFor()` in
`rules/machine-stop-rules.ts`). What ends the recording is too little to go by here. A
lifted cup, something on the scale or a scale that was away look like a dry coffee to
it. So `hasRunDry()` asks the weights whether the cup has stood untouched for the last
three seconds, on a scale that was there all the while (`heardFor()` of `ScaleLink`). A
scale that reports only what changes pauses once nothing flows. Any scale pauses when it is
held up, and what it says first after that can be older than the pause, so nobody knows
what flows then. That takes no more than a second as a rule, so a pause is also what is
suddenly three times as long as between the weights before (`isPause()`). The second before
it tells the two apart: a scale that has nothing more to say comes to that bit by bit, and
one that is held up has gone on as ever until then (`fellSilent()`). In doubt it was held
up, as a machine that brews on does less harm than one that is stopped too early. That a
weight comes twice is no sign: a scale that reports only what changes does so as well where
it weighs finer than the tenths that the app takes.

A Sanremo YOU that has ended its program by itself leaves a dry coffee too, and the
command to stop would start it. Its part waits until the machine has reported anew that
it brews on, and sends nothing for another shot or after a stop that was asked for
before (`sendIfItBrewsOn()`).

A Xenia runs scripts only in a shot that the app has started at it and not told to
stop since, as a script starts one that stands. That goes for the script of the
first drip, for that of the weight, in whose place the machine is stopped then, and
for the look two seconds after the start, which runs the first script once more
where it does not run. A brew that goes on after "Done", or that came to the
machine in the middle, starts nothing there, whatever was chosen in between. The
scripts that are chosen run also when the list of them did not load; the form names
them by their numbers then. One that a loaded list does not hold any more is taken back.

The fall of the pressure ends the recording, where the settings say so, no scale
weighs and no machine in reach reports the end of the shot, as its pressure can fall in
the middle of one. It is a fall only once the pressure was above the threshold of the
settings (`followPressure()`). On its way up it passes what lies below a high one as
well, in a preinfusion and after a pause without pressure. At a threshold of 1 bar or
more a script presses on after the fall, so a Xenia is told to stop with it, and no
other machine (`stoppedWhenPressureFalls` of the capabilities). The app cannot see
whether that pressure would rise again, as after a bloom: such a script needs a lower
threshold.
With no pressure left no machine is told to stop: either it stands, or a script makes a
pause, and a stop would end that before its main part. A Xenia is asked which of both it
is (`brewsOn()`): the recording goes on through the pause and ends with the script. Where
it does not answer, the recording stops in the pause, as it does with a Move 2 and
without a machine, and goes on with "Resume".

A Sanremo YOU and a Meticulous report the end of a shot, whether it ended by itself or
somebody pressed the button at the machine. Without a scale the brew ends with it. Where
one weighs it, the last drips belong to the brew: it goes on until they are over, also
below the dose and where the settings do not end an espresso by its flow, or until the
cup or the scale is gone. A scale that reports only what changes says nothing any more
by then, so five seconds without a weight count as well (`isOverWithMachine()`).
`MeasuredEnd` (`src/brew-session/measured-end.ts`) asks for that itself, with each
weight and each tick of the clock, as a Meticulous is not read any more once its shot is
over. The fall of the pressure and a coffee that is dry end a brew there as well, each
with the reading that shows it, once that is recorded. After "Resume" the coffee gets
time to flow again: as at the start it takes more than five seconds and 50 weights from
there on until the brew can end by a dry one. A machine that is done is told nothing any
more. The end counts for its shot alone: another one that a Sanremo YOU begins while the
coffee drips is recorded as well, and a brew that goes on after "Resume" ends with the
next one. The end that comes from "Done" may show only after a quick "Resume", and does
not count then.

The stop at the weight ends such a shot as well, but the last drips come after it. The
barista mode always records them, and the brew form where its settings end an espresso
by its flow. Where they do not, the form ends with the stop. A Sanremo YOU that is out
of reach after its stop reports no end, and its driver keeps a status that still shows
the shot. So it counts as done as well then (`endsUnseen()` of its part), and the coffee
alone ends the brew.

A shot ends once. Whatever stops a brew hands on its cause (`StopCause`), and the
first one stops it: `stop()` of the session does nothing for a brew that stands. After the stop
at the weight the coffee drips on, though, and what ends the recording then is not
what has ended the shot. So `BrewEnd` (`src/brew-session/brew-end.ts`) keeps the first
cause beside the recording, until the brew goes on or is reset (`stoppedBy`). It is
not stored, and nothing shows it yet.

What a Xenia was told in a shot belongs to its result, a line each with the time of
the brew, which also says when that has failed. `MachineLink` keeps the lines for each
recording (`notes`), so they go with it at a reset. The brew
stays as it was entered until it is saved: `BrewSaveRunner` puts them below the note
then, before the log of the machine that some want there as well. A brew whose form
shows no note gets none of them, whether it is new or edited.

A Sanremo YOU takes only one socket client. The brew, the machine page and the
profile screens therefore share one connection per address, held by
`SanremoMachines` (`src/stores/sanremo/sanremo-machines.service.ts`) until the
last of them leaves.

### One supplier per value

A scale, a pressure sensor or a thermometer can stand beside a machine that
measures the same. Both in one curve would make a saw of it, and a sensor that is
connected but not mounted reports 0 bar, which looks like the end of a shot. So
each value of a brew comes from one device, by one rule, `sourcesOf()`
(`src/brew-session/rules/measure-sources.ts`): the machine where
`MACHINE_CAPABILITIES` says that it sends the value while its shot runs, else the
device beside it. A pressure sensor counts for espresso only, and the barista mode
always makes one.

`BrewSources` (`src/brew-session/brew-sources.ts`) has the answer for an open brew. Before a
recording it follows what is connected and chosen. From the start of the brew to its reset
`recordingSources()` holds the suppliers, also when a method of another style is chosen
meanwhile. The weights are judged by the style that the brew began with as well, and whether
the scale finds the first drip or a tap takes it goes by the same (`hold()` of
`ReadingPath`, `findsFirstDrip()` of `BrewParts`). One exception: a brew that is brought
back after another shot was shown in its place goes on with the devices and the method of
that moment. A device that fails leaves a gap, which no other one fills; one that was
missing at the start may join later, but never a machine. That one is held as well, as
`follow()` is called for every device that comes or goes; without that its value would have
no supplier any more once it fails. The temperature that a Move 2 has at the start is no
live value: a thermometer that joins takes over from it. A machine that is out of reach as
the brew begins leaves its values to the devices beside it. One that the brew looks for with
its start in vain, a Sanremo YOU or a Meticulous, leaves them also to those that connect
before it answers. Of a Move 2 and a Xenia only the connection says that they are away, and
from a device that connects later nothing is taken in their place, which is known to be
wrong (`one-supplier.characterization.spec.ts`). Once such a machine answers, it brings only
what nobody else measures.

The sources of a brew tell a machine that was out of reach before the start from one
that goes in the brew. The first is missing (`machineMissing`) until it has sent
something: a view leaves its values out, as nobody waits for them. The second is away
(`away`), and its values keep their places, as they go on once it is back. The form of
today shows both alike.

The connection of a machine only says how the last search for it went. A brew hears more:
that it answers no more (`machineLost()`), which counts as away until it sends something
again, and that it sends something although it was looked for in vain (`machineAnswered()`).
A Move 2 is the exception, as its connection tells a loss itself: that then says as well
when the machine is back. A machine that sends something by the start measures the brew,
however it was looked for before, so who measures does not change with the tap. And what
was heard of a machine ends as it is let go (`machineGoes()`), because another method is
chosen or it is looked for again. Nobody calls the first and the last of these for the form
of today: what that offers, says and shows would change with a loss.

An attempt to connect can take seconds to fail, and the coffee is in the cup by
then. So a Meticulous whose connection has broken since the form opened, as its
driver knows, counts as out of reach from the tap on (`isAway()` of its part): the
scale is set back and tared, and it measures from the start. A cup that is put on
it only after the tap is tared once nobody has answered, as long as the brew has
taken no weight. A delay that the settings put before the start is long enough to
lose the machine, so the brew looks again at the end of that (`BrewStart`),
and one that is back by the start measures all of the brew. Where the machine
answers later (`reachable()`), the brew is its own again as well, and what was
measured in its place goes. Its shot may run by then, as the app starts it over
another connection: the brew begins with its first report, and lacks the seconds
before.

The connection can also break right before the start, which the driver learns only later or
never. So the scale beside a machine that weighs the brew is heard from the start on, and what
it says is kept until the machine sends something (`ScaleBeside`,
`src/brew-session/scale-beside.ts`). Has it sent nothing by the time that it is lost or the
brew stops or is thrown away, the scale stands in (`BrewParts.weighInItsPlace()`): its weights
are recorded as of their own moments, and it goes on to weigh. It is not tared for that, as the
coffee is in the cup by then: what stood on it at the start is taken off each weight. It does so
only once something has come into the cup, also after the loss: an empty scale may be there for
the beans alone. In the wait for a shot at the machine it never does.

The machine gets its weight back (`leaveWeightToMachine()`) where its shot begins the brew. In a
brew that somebody has begun by hand it does so with the first weight that it sends, unless the
brew has taken coffee from the scale by then: that one goes on to weigh.

The rest follows from the same answer, so that it cannot be decided another way in
another place:

- whose readings count the time that the values are stored with (`clock`): the
  weights, and while none come, each sensor;
- what can end the shot (`endBy`): a weight that stands still, the end that the
  machine reports or, where no scale weighs and no machine tells that, the fall of the
  pressure;
- which amount the weight is (`kind`): the beverage of an espresso, else the water;
- which connected device is not used and why (`unused`). It stays connected, but is
  neither recorded nor told anything, unless it starts the brew, and the devices of
  the brew form say so (`brew-unused-devices`). A device stands there by its role, as
  one can measure the pressure and the temperature and be used for one of them.

Two questions are asked of a supplier. What shows a value asks whether it has one:
tiles, chips, axes, the live view and the names of the sources. What listens to a
device asks whether that device is the supplier, so that two never write one curve.
The second weight of a scale with two cells is thus shown where `secondWeight` is
not null, and taken from the scale where it is `'scale'`. A running brew shows also
a supplier that is away, as its values go on once it is back; at any other time only
those in reach count (`shownSources` of the form).

What starts a brew has a rule of its own, `startTriggers()`.

### Barista mode

`/baristamode` (`src/app/baristamode/`) is a separate interface with barista,
brews and statistics pages (`baristamode.routes.ts`) and its own collection
`BARISTAMODE_BREWS`. The profile hub lists it once an active Sanremo YOU
preparation exists (`src/app/profile/profile.page.ts`). The machine screen
(`barista/barista.page.ts`) preselects bean, machine and grinder from the
stores (`src/stores/baristamode/barista-rules.ts`). The machine's socket
reports no change, so the screen reads it every 250 ms into a signal; the
scale follows the Bluetooth events. The chips, the reconnect card and the
announcement of a changed connection follow these signals, which the OnPush
tab shell needs: a plain field would not be shown until the next tap. Where no
scale is set up, a card at the top offers to look for one, also while the machine is
away; nothing opens by itself. For a scale that is set up there is no card, as the
app looks for that one on its own (`lacksScale`).

The weight typed for a program and the lag a shot teaches it are settings of the
machine (`customParams` of the connection), which its page changes too, also
while it is open over a running shot. So nobody writes back a preparation read
earlier: `PreparationCommands.saveConnectedDevice` changes the connection as it
is stored then, and the rules in `src/stores/preparations/machine-rules.ts` set
one setting of it (`withParams`, `withLearnedLag`). A shot teaches the lag once,
starting from the one its recording says it ran with
(`src/brew-session/rules/lag-lesson.ts`); one that was set since stays. The session
works the lesson out with the stop (`WeightStops.takeLesson()`) and hands it on in the
shot of that `stopped` (`Shot.lesson`); whoever hears that stores it, and nobody else:
the shot keeps its lesson afterwards, in `state()`, in a `reset` and where it is loaded again. The lag
the webhook learns is one field of the settings, written through
`SettingsCommands`. It learns from no shot in which the app held a weight for
the machine as well: the recording mixes what was worked out for both.

Keeping a shot belongs to no page. `BaristaShotRecorder`
(`src/stores/baristamode/barista-shot-recorder.service.ts`) gets each shot that
a [brew session](#layers) tells as stopped, with what its page alone knows of
the end (`ShotAtItsEnd`). It stores the entry with the file of its graph and the
lag that the program learns, and sends the shot to Visualizer where the settings
say so. The shot waits neither for its lag nor for an answer to a message, so it
is kept whole also when the page is left as it ends. Where each field comes from
stands in `shotFields()` (`barista-shot-rules.ts`): the water is what the
machine has reported last, which can be after the last sample of the graph, and
a shot whose scale was gone by the end keeps the last weight that came. The
machine screen of today still stores its shots itself; the same cases hold both,
field by field (`src/stores/baristamode/__tests__/kept-shots.ts`).

What a page shows of the stored shots comes from one walk through them
(`machineShots()` in `src/stores/baristamode/barista-view-rules.ts`): the rows of
today, how the last shot of each program hit its target, and what they tell about
the lags. For both of the last only shots count that their weight has stopped, as
one that somebody ends by hand says nothing about how well a program hits. With
that `programCells()` gives the programs as the machine page has them. Two parts
of the new page (`src/app/baristamode/barista-live/`) draw both as they come and
tell what is to open: `app-program-cells`, large before the first shot and small
after one, and `app-shots-today`. Their words are in `barista-texts.ts`.

What the machine screen does is pinned by whole shots in
`src/brew-session/__tests__/barista-*.characterization.spec.ts`. They reach it
only through a driver, so they stay when the screen is built anew
(rule R16 in [DEVELOPING.md](../DEVELOPING.md#rebuilding-brews-and-beans)).

### Limits in the browser

The browser build runs as Capacitor's `web` platform, so every
`platform.is('capacitor')` branch is skipped. The [brew session](#layers)
then counts every device as connected, and `MadeUpReadings`
(`src/brew-session/made-up-readings.ts`) sends a weight, a pressure and a
temperature every 100 ms from the start of a brew to its stop. The brew takes them
as those of devices, so not what a machine measures. The graph of a stored brew is
one of the bundled sample flow profiles
(`src/assets/BeanconquerorFlowTestData*.json`). Real Bluetooth, NFC, camera,
file system and machine connections need a device; `DEVELOPING.md` describes
what the Playwright native boundary (`e2e/support/native.ts`) can and cannot
stand in for.

## 4. UI layer

### Ionic

Ionic standalone components are imported per component from `@ionic/angular`
(Ionic 9 no longer has the `@ionic/angular/standalone` entry point). `md` mode
is forced on all platforms, ripple is off and inputs use `useSetInputAPI` so
signal inputs work in modals (`src/main.ts`).
Custom icons are registered once in `AppComponent.addAllCustomIcons()` from
`src/generated/icon-registry.ts`. Every sign is an
outline in the colour of its place: from Nodo under the name it has there
(`beanconqueror-nodo-<name>`), from IconOven (`beanconqueror-iconoven-<name>`)
or a copy of an Ionicon under a name of the app. Only the drawings
(`preparation-*`, `mill*`) and the logos bring colours. `e2e/source.check.ts`
holds the registry to the folder and the names in the code to the registry, as
an icon that is missing leaves an empty place and no error;
`e2e/icons.check.ts` holds the files to these rules.

### Design tokens

`src/theme/bq-tokens.scss` is the single source for brand values. Components
use the semantic `--bq-*` custom properties (surfaces, text, actions, borders,
focus, form controls, layout widths, type scale), never palette values. The
file maps them onto Ionic's variables at the end.

- Load order (`angular.json`, `styles`): `src/global.scss`,
  `src/theme/variables.scss` (legacy Ionic palette), `src/theme/bq-tokens.scss`,
  `src/app/app.scss`. The tokens load after `variables.scss` and win over it.
- Dark mode: `ThemeService.applyTheme()` toggles the class `ion-palette-dark`
  on `<html>` (`src/services/theme/theme.service.ts`). Ionic sets its dark
  variables on `.ion-palette-dark.md` / `.ion-palette-dark.ios`, so the token
  overrides use `:root.ion-palette-dark.md, :root.ion-palette-dark.ios` to have
  at least the same specificity; light values use `:root.md, :root.ios`.
- Black and white: `data-pref-black-and-white="true"` on `<html>` turns every colour
  token, the Ionic ones too, into paper or ink, in light and dark mode (mixin
  `black-and-white`). `ThemeService` sets it from `SETTINGS.black_and_white`, which has
  no switch yet. Only the roast degrees and the
  steps Ionic mixes are grey, and the palette keeps its colours, so nobody outside
  `src/theme/` reads it but the white ground of a QR code. A new colour token goes into
  one of the lists above the mixin, or `e2e/tokens.check.ts` fails.
- Call-to-action colour: `$bq-action-primary` (`--bq-action-primary`) is
  applied to Ionic's custom colour `accent` (`ionic-accent` mixin and
  `.ion-color-accent`). Ionic's built-in `primary` still comes from
  `variables.scss`.
- The dark head of a screen: the header of every page and of every dialog that
  fills the screen has it of itself (`src/theme/_on-head.scss`); the header of a
  sheet stays light. What goes on below the header carries the class `bq-on-head`
  (`bq-tokens.scss`). All that changes with the mode has its dark value there in
  both modes, also the names that Ionic reads by itself (`--ion-item-background`,
  `--ion-color-danger`, `--ion-color-primary` …), and the usual names
  (`--bq-text-primary`, `--bq-border-strong`, `--bq-brass` …) stand for the
  colours of the head. So a building block does not ask where it stands. A custom
  property is resolved where it is declared: a new token that changes with the
  mode, or that `:root` works out from another one, is declared in `.bq-on-head`
  again. `e2e/tokens.check.ts` fails without that, and holds the contrasts on the
  page, the card and the head.

### Accessibility

- Focus ring: `--bq-focus-ring*` tokens, applied for `:focus-visible` in
  `src/app/app.scss` (double ring on coral fills).
- Headings: `app-header` shows the title of the screen as its `h1`, in a list
  through `app-bar-title`, at the top and scrolled; sections below
  it use real heading elements (e.g. `h2` in `src/app/profile/profile.page.html`).
- Tabs and the links of the navigation rail are reachable by keyboard; the
  rail marks the section shown with `aria-current="page"`, and focus stays on
  the link after a switch (`e2e/nav-rail.spec.ts`).
- Tab order follows the markup: no positive `tabindex` (the axe scan reports
  one); a button beside a field comes right after it
  (`e2e/reading-order.spec.ts`, `e2e/bean-add.spec.ts`).
- Names: a control that shows only an icon gets its name from a translated
  `aria-label` (keys under `A11Y` in `src/assets/i18n/`, or an existing key
  with the same text) and its icon is `aria-hidden`. Every `A11Y` key exists
  in English and German (`src/services/a11y/__tests__/a11y-translations.spec.ts`).
  A toggle keeps one name and tells its state with `aria-pressed`
  (`e2e/brew-list-toolbar.spec.ts`), one that shows or hides content with
  `aria-expanded` (bean group, barista graph; `e2e/bean-list.spec.ts`).
  An `ion-item` that is a choice or such a switch gets both through
  `ItemButtonDirective` (`src/directive/item-button.directive.ts`, the bean
  sort; `e2e/a11y-bean-filter.spec.ts`), because Ionic's own `button` items
  do not pass the state on to the button inside them.
  `ion-back-button` is named through a translated `aria-label` in each header;
  Ionic reads it once when the page opens (`e2e/language.spec.ts`).
- Icons: `ion-icon` is an image to assistive technology. One that only
  decorates text next to it is `aria-hidden`; one that tells something on its
  own (favourite, frozen, best brew, a connected device) has a translated
  `aria-label`. The help icons get theirs from `TooltipDirective`
  (`src/directive/tooltip.directive.ts`).
- Overlays: `OverlayStackA11yService`
  (`src/services/a11y/overlay-stack-a11y.service.ts`, started in
  `AppComponent`) keeps only the overlay on top in the accessibility tree; the
  page and every dialog below it are `inert` and `aria-hidden` until it starts
  to close, and Tab goes round inside it. It also shows the router outlet
  again when Ionic has left it `aria-hidden` with no blocking overlay open.
  A sheet that ends above something in use (`SheetHost`,
  `src/interfaces/overlay/sheet-host.ts`), such as the bar of a brew that
  runs, leaves that in reach, alone of all that lies behind it: Tab goes on
  from the sheet to the bar and round, and neither dialog calls itself modal.
  It is the same with a dialog and a message over it whose keys stay in reach
  (`MessageHost`, `src/interfaces/overlay/message-host.ts`), as "Undo" of what
  was done in a form; `UIToast` says so of every message that has keys, and
  gives the focus back from there.
  Covered by `e2e/overlay-stack-a11y.spec.ts`. The same service names the
  dialog of a modal after the `ion-title` in its header.
- Status messages: toasts and loading messages are spoken through `Announcer`
  (`src/services/a11y/announcer.service.ts`) from the one visually hidden live
  region of the Angular CDK (`LIVE_REGION` in `src/services/a11y/live-region.ts`),
  never from live regions of their own (`src/services/uiToast.ts`,
  `src/services/uiAlert.ts`). Covered by `e2e/announcements.spec.ts`.
  Toasts stay longer while a screen reader is on (`ScreenReaderState` in
  `src/services/a11y/screen-reader-state.service.ts`). Ionic keeps a page that
  lies in another tab, below another page or under a dialog, and it goes on
  running there, as any page does while the phone is locked and the device stays
  connected: what listens to a device to say something about it stops with
  `pageInFront()` (`src/services/a11y/page-in-front.ts`).
- Spoken brew values: `TextToSpeechService` (iOS and Android) hands them to
  the screen reader while it is on, so its voice and rate apply and only one
  voice speaks: to VoiceOver through `ScreenReader.speak`, to TalkBack through
  `Announcer` (assertive). Otherwise the native
  `@capacitor-community/text-to-speech` speaks them in the app language with
  the rate and pitch from the settings (`speech-options.ts`), and
  `speechSynthesis` only in the browser. Each announcement cuts off what the
  screen reader is still reading, including the user's navigation; the time
  holds back the weight briefly (`DEVELOPING.md`).
- axe baseline: `e2e/accessibility.spec.ts` scans the main areas in light and
  dark against WCAG 2.2 AA; known violations live in
  `e2e/accessibility-baseline.json`, which may only shrink (`DEVELOPING.md`).
- `DocumentLanguageService` keeps `lang` and `dir` on `<html>` in sync with the
  app language, including right-to-left for Arabic and Hebrew
  (`src/services/documentLanguage/document-language.service.ts`).

### Typography and zoom

The type scale is in `rem` (`--bq-type-*` in `src/theme/bq-tokens.scss`), so
text follows the system text size. Inputs never go below 16 px (iOS zoom on
focus); tab labels and the screen title are capped so bar chrome does not
clip. CJK languages get system fonts first (`:root:lang(ja)` etc.). Tabular
figures are used for live readings. A measured or set value carries the class
`bq-figure` (`src/theme/_bq-blocks.scss`): its digits are set in a font of their
own, `--bq-font-family-digits`, its unit in the text font. The font files are cut
to the characters named in `tools/fonts/subset_fonts.py`; the `unicode-range` in
the tokens names the same ones. `e2e/typography.spec.ts` checks the layout
at 200 % text size. Stylelint (`pnpm lint`) rejects `px` for `font`, `font-size`
and `line-height` in SCSS; icon sizes and the brew and device screens are
marked as exceptions. Inline styles in templates and `px` held in SCSS
variables are outside its reach.

### Tablet column

`TabletLayoutService` (`src/services/tabletLayout/tablet-layout.service.ts`)
sets the class `bq-tablet` on `<html>` when the shortest screen side is at least
600 px (like Android's `sw600dp`). `src/app/app.scss` then limits content to
`--bq-content-max-width` (720 px) and buttons and sheets to their own maximum
widths. From a 900 px wide viewport the navigation rail takes
`--bq-nav-rail-width` at the start edge and the column is centred in the page
beside it. Covered by `e2e/tablet.spec.ts` and `e2e/nav-rail.spec.ts`.

The new brew form has a column of its own, `--bq-brew-column`, also on a phone on
its side: dark title row and bar keep to it. A page that takes the whole width there,
as the live view does on a wide tablet, sets the property to `100%`.

### System bars and ThemeService

`ThemeService` colours what the system draws around the app from the tokens. In
both modes the status bar and the `theme-color` meta tags take the colour of the
dark head (`--bq-head`), with light signs; only in black and white the head of light
mode is white, with dark signs. The Android navigation bar and the
strip beside a display cutout take the colour of the page
(`--bq-system-bar-light` / `--bq-system-bar-dark`), as does the iOS keyboard
style. The plugins (`@capacitor/status-bar`, `SystemBars`, the edge-to-edge
plugin) are injected through `THEME_PLUGINS`
(`src/services/theme/theme-plugins.ts`) so the service is unit-testable.
`src/index.html` and the Android resources repeat the colours because they cannot
read CSS. Below Android 15 the window draws a navigation bar of its own over that
of the edge-to-edge plugin; `BCAndroidNativeCalls.setBackgroundColor` colours it.
A patch leaves Cordova's `SystemBarPlugin` out of `@capacitor/android`: it painted
the bars anew on every resume, and from Android 11 on the signs it had set could
not be changed by the Capacitor plugins, which write the older window flags. The
app begins below the notch of an iPhone (`ion-app` in
`src/app/app.scss`), so the strip above it is drawn by `_bq-blocks.scss`.
Covered by `e2e/system-bars.spec.ts`.

### i18n

- One JSON file per language in `src/assets/i18n/` (22 languages), loaded over
  HTTP by `provideTranslateHttpLoader` (`src/main.ts`).
- `en` is the default and the fallback for missing keys.
- `AppComponent.__setDeviceLanguage()` picks the stored language or the device
  language on first start.
- Translations are maintained in Lokalise and arrive as "Lokalise update" pull
  requests (see the git history of `src/assets/i18n/`).

## 5. Known legacy areas

These parts have grown with the app's features. They work and are covered by
user expectations; they are listed here because changes there need extra care.
Counts were taken with `grep` over `src/**/*.ts` (without `*.spec.ts`) and
`src/**/*.html` and are approximate.

### Coupling in the brew area

The brew form and its parts reference each other directly, up and down the
[layers](#layers):

```mermaid
flowchart LR
    Form[BrewBrewingComponent<br/>brew form, 2800 lines]
    Graph[BrewBrewingGraphComponent<br/>graph of a brew, 850 lines]
    Dev[BrewBrewingPreparationDeviceComponent<br/>machine of the brew, 1800 lines]
    Timer[BrewTimerComponent<br/>timer of the brew]
    Flow[BrewFlowComponent<br/>live view, a modal]
    Max[BrewMaximizeControlsComponent<br/>maximised controls, a modal]
    Session[BrewRun<br/>brew session, no view]
    Form -- "opens" --> Session
    Form -- "@ViewChild" --> Graph
    Form -- "@ViewChild" --> Dev
    Form -- "@ViewChild" --> Timer
    Form -- "opens with a LiveBrew" --> Flow
    Form -- "opens with its timer and bar" --> Max
    Form -- "gives it a DrawnBrew" --> Graph
    Graph -- "input session" --> Session
    Dev -- "@Input brewComponent" --> Form
```

- `brewComponent` is passed as `[brewComponent]='this'` from
  `src/components/brews/brew-brewing/brew-brewing.component.html`, to the machine part
  alone. That has it in 8 lines of its class and in 11 of its template (2026-12-28,
  `grep -c brewComponent <file>`). These numbers only fall: nothing new takes
  `brewComponent`.
- The graph component only draws: the curve that the session records (`FlowSeriesBuffer`),
  its readings in the tiles, and the reference graph, which is still chosen there. It has
  the session through its public face (`BrewSession`), and what only the form knows of the
  brew comes as one object (`DrawnBrew`, `src/components/brews/brew-brewing-graph/drawn-brew.ts`):
  which devices are shown, what stops the brew, and whether the first drip can be changed.
- The form opens the brew session (`openForFormerForm()`), as only it knows what page it
  serves and what stands in its fields (`planOfForm()`), loads the shot of a stored brew into
  it (`loadStoredShot()`) and gives it to its graph and its timer, which shows its clock. Two
  things the session leaves to the form when it comes to them (`FormerForm`,
  `src/brew-session/former-form.ts`): that a device has come or gone, and that the app stays
  covered until the form is ready again after a reset. That file goes with the old form.
- The page of the barista mode has no session of its own: it hears the one that its form has
  opened, shows and stores each shot of 'stopped' (`takeShot()`), and stores the lag that the
  shot has taught. What it says of the last shot and the button for the graph
  (`LastShotComponent`) it puts between the parts of the form.
- All of them have the same `Brew`, a plain object: no part is told when another one
  changed it. What devices measure only the form writes into it (`takeMeasured()`), as
  it knows what stood there before and gives that back with a reset. The graph
  component only reads the brew, but for the reference graph that is chosen there (`brew-brewing-graph-reads-the-brew.spec.ts`). The machine part
  writes what was chosen at the machine, and what an imported shot names besides its
  measured values. The shot itself it hands to the form, which has its session show it and
  takes time and amount from there (`showShot()`), as it does with "Undo".
- The brew details show a recorded graph without the form
  (`BrewGraphViewComponent`, `src/components/brews/graph/`).
- The two full-screen views know neither the form nor its parts. The live view
  gets a `LiveBrew` (`src/app/brew/brew-flow/live-brew.ts`): the bar with its
  actions, the timer, which kind of device delivers each value and its name, each
  reading, the stop, the first drip and a handle for the graph. The maximised
  controls get the timer and the bar. What runs a brew later hands them the
  same, and the views stay as they are.
- A brew ends once, however often that is reported: a machine goes on telling
  that its shot is over, also after "Done". The session stops only a brew that
  runs. The countdown of a brew that saves itself, the live view, the shots of
  the barista mode, the voice and the vibration rely on that (`brew-end.spec.ts`).
- The live view goes back to the form after every stop: "Done", a device or the
  machine. A brew that ended without "Done" and is about to save itself keeps it
  until it is saved, and so does the barista mode, which has no form to go back
  to. It comes in again when the brew goes on, e.g. after a pause at the scale,
  but not after "Done", with which the user chose the form.
- The live view draws the graph a second time from the same buffers, and the
  graph it covers rests, so only one of them paints. A reading goes into the
  record and the buffers whatever is open (`brew-brewing-live-view.spec.ts`).
- The behaviour is pinned before it is restructured. Whole brews are pinned by
  unit tests in `src/brew-session/__tests__/`: recorded readings of the devices
  and taps go in, and the brew, its graph, the commands to scale and machine and
  the messages come out. The tests know only the contract in
  `brew-session-driver.ts`, not what runs the brew behind it. More than 250 of
  them need nothing of a form, and are played once more on a
  [brew session](#layers) that nobody shows (`bare-brew-driver.ts`). Each field of the
  form, for new and stored brews, is pinned by
  `src/app/brew/__tests__/brew-form-*.spec.ts`, which reach it by its name
  (`src/test-utils/brew-form-harness.ts`), and how the form is operated in the
  browser by `e2e/brew-journey.spec.ts`, `e2e/brew-timer.spec.ts`,
  `e2e/brew-values.spec.ts`, `e2e/brew-parameters.spec.ts`,
  `e2e/brew-form-methods.spec.ts`, `e2e/brew-form-graph.spec.ts`,
  `e2e/brew-quick-action.spec.ts`, `e2e/reading-order.spec.ts`,
  `e2e/baristamode.spec.ts`.
- What runs a brew moves out of these components into the
  [brew session](#layers), rules first. Which fields the brew form shows is
  computed by `brewFieldLayout()` (`src/brew-session/rules/brewFieldLayout.ts`)
  from the settings and the chosen preparation, and which the brew details show
  by `shownFields()` (`src/stores/brews/brew-field-rules.ts`). The form renders
  them in that order, the details in the groups of `brewDetailGroups()`, both
  with `@for`, so the reading order of screen readers and the Tab key matches
  the screen; the CSS `order` property is no longer used for it.
- The views of a brew that are built anew have one chart for all of it, from before
  the start until after the end: `LiveChartComponent`
  (`src/components/brews/live/live-chart/`). It draws from the buffer that the brew is
  recorded into, with the same renderer as every graph. What it draws in another way
  than the graph of the form stands together in `LIVE_CHART_LOOK`, as options that are
  off by default: the labels stand around the plot, a line is open where its device was
  away, the axes hold a reference that is shown, and that has the colours of its lines.
  Without this look both draw the same picture, pixel by pixel
  (`live-chart-same-picture.spec.ts`). Whoever fills a `FlowSeriesBuffer` tells it with
  `gap()` that the device of a line is away; the stored graph knows no gaps.
- The numbers above that chart stand on one plate, `LivePlateComponent`
  (`src/components/brews/live/live-plate/`), in the live view and in the barista mode.
  What stands around them comes from a pure function, `plateView()`, and is rendered a few
  times in a brew. The numbers pass Angular by: `write()` and `writeTime()` keep the newest,
  and the next frame writes each number that is another text now into its place. So neither
  a reading nor a tick of the clock causes a render pass. No number moves what stands
  beside it either: each place is as wide from the start as the longest number that comes
  there in such a brew (`longestText()`), worked out with `figureWidth()` and not measured
  in the page. The number ends in it at its unit, and one that is longer all the same is
  drawn smaller. What says that the scale is gone lies over the bar and moves nothing either.
- The live view of that form is a layer of its page and no modal (`LiveViewComponent`,
  `src/app/brew/live/`): the bar of the form is that of the live view as well, stays where it
  is as the brew begins, and keeps the focus. It is built once the form is quiet, its chart in
  a task of its own, and lies ready below it, laid out and drawn, so the start has only to show
  it; no reading waits for a view. The form goes out of reach a frame after that.
  `LiveLayer` (`src/app/brew/brew-form/`) alone says whether it is open. What opens it with a
  start that is still under way is worked out from the state of the session, as nothing tells
  of a start that is taken back. While it is open the parts of the form get nothing new, and a
  spec holds that not one node of the form changes in a shot; closed in a brew it rests itself.
  Back and Escape come to it through `BrewLeaving`, before anybody is asked about the brew.
  `BrewFormLive` gives it what does not come from the session, and finds from it how many
  values have room; what has none stands in the sheet "View". That is the sheet of the older
  live view (`LiveViewSheetComponent`), as is the camera (`LiveCamera`), so there is one of each.
- A sheet over a brew that runs ends with it: `BrewFormSheets` leaves the field that somebody
  still types in, so that counts, and closes whatever lies over the form, also what a sheet has
  opened itself. Nobody who opens a sheet has to think of it.

### Zoneless change detection

The app runs without zone.js (`provideZonelessChangeDetection()` in `src/main.ts`, no
polyfill in the build). Ionic 9 supports it; `zone.js` is an optional peer dependency of
`@ionic/angular` and is loaded only by the unit tests. A template value updates after a
signal, `markForCheck`, a view being added or removed, a template event or a navigation;
`NgZone.run` and `runOutsideAngular` have no effect.

Counts on 2026-11-29, in `src`, `*.ts` without `*.spec.ts`:

| Pattern (`grep -E`)                           | Lines                 | Files |
| --------------------------------------------- | --------------------- | ----- |
| `detectChanges\(`                             | 5                     | 3     |
| `markForCheck\(`                              | 20                    | 5     |
| `[zZ]one\.run\(`                              | 0                     | 0     |
| `runOutsideAngular`                           | 0                     | 0     |
| `inject\(NgZone\)\|: NgZone`                  | 0                     | 0     |
| `setTimeout\(` (many used to defer an update) | 110                   | 55    |
| `ChangeDetectionStrategy\.OnPush`             | 159 of 186 components | 159   |
| `ChangeDetectionStrategy\.Eager`              | 27 of 186 components  | 27    |
| `\b(signal\|computed)(<.*>)?\(`               | 532                   | 139   |

Components are counted with `@Component\(`; every one names its strategy.
`pnpm -s count:eager` prints 28: it also counts a test component in a spec.

Re-count a row with, for example:
`grep -rE 'detectChanges\(' src --include='*.ts' --exclude='*.spec.ts' | wc -l`
(files: `grep -rlE`).

Links from the OS (`appUrlOpen`) and from NFC tags arrive in native callbacks outside
Angular. `IntentHandlerService.openLink` queues them in a signal, and an effect handles them
within the next change detection run. One that opened the app waits until the app is ready, and what
it brings stands alone: the start view leaves out its form of a new brew then (`hadLink()`). Beside
that the brew of a link would not open, as there is only one such form at a time.

The other native callbacks and event sources, and whether what they change reaches a
template. Only a signal, `markForCheck`, a view being added or removed, a
template event or a navigation schedules change detection; a callback that only logs,
stores, toggles a class on the document or talks to a device needs none of them.

| Source                                                                                        | What runs                                                                                    | Template fields it sets                                                        |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `QuickAction` `quickAction` (`AppComponent`, iOS)                                             | `QuickActionService.open`: opens a form as a modal and navigates                             | none; the new modal view and the navigation schedule change detection          |
| `App` `pause` (`AppComponent`)                                                                | app state off, disconnects devices, clears the `BrewInstanceHelper` cache                    | none; the app state is read only by the Bluetooth services                     |
| `App` `resume` (`AppComponent`)                                                               | app state on, reconnects devices, wakes IndexedDB on iOS                                     | none here; device events: see the brew form below                              |
| `platform.backButton`, priority 0 (`AppComponent`)                                            | pops the outlet, goes one level up or minimizes the app                                      | none; navigates only                                                           |
| `platform.backButton`, priority 101 (`DiscardGuard.askToDiscard`)                             | answers "no" to the question of the older brew form: dismisses the alert                     | none; closes the alert only, the form keeps its values                         |
| `platform.backButton`, priority 9999 (six popovers, below)                                    | empty; keeps back from closing the popover                                                   | none; released by the popover's own buttons, not when it is destroyed          |
| `platform.backButton` in the brew form (`BrewFlowComponent`, `BrewMaximizeControlsComponent`) | dismisses the full-screen view                                                               | moved with the brew form                                                       |
| `setTimeout` 3 s after the start (`AppComponent`)                                             | enables Bluetooth on iOS, connects the saved devices                                         | none here; as `resume`                                                         |
| `setTimeout` 5 s (`AppComponent.initialDataTrackings`)                                        | sends counts to analytics                                                                    | none                                                                           |
| `LLM` `textFromAi`, `aiFinished`, time limit (`sendLLMPrompt`)                                | resolve the returned promise                                                                 | none; the callers set the spinner message (queue below) and open the bean form |
| `App` `pause`, `appStateChange` (`AutomaticBackupService`, `WidgetSnapshotService`, `UILog`)  | write a waiting backup, widget snapshot or log file                                          | none                                                                           |
| `window` `resize` (`TabletLayoutService`)                                                     | toggles `bq-tablet` on the document element; CSS does the rest                               | none                                                                           |
| `colorScheme` `change` (`ThemeService`)                                                       | applies the theme                                                                            | signal `dark`                                                                  |
| `stateChange`, `Platform.resume` (`ScreenReaderState`)                                        | reads whether a screen reader is on                                                          | signal `on`                                                                    |
| `CameraPreview` `barcodeScanned`, `barcodeScanError` (`BeanScanComponent`)                    | closes "Scan pack" with the code; counts read errors                                         | signals `cannotRead`, `noCode`; the page closes                                |
| `CapacitorNfc` `nfcEvent`, `nfcSessionEnd`, `nfcStateChange` (`CapacitorNfcAdapter`)          | hands tags and the end of a reading to the reading that runs; NFC on or off to its listeners | "Scan pack": signals `nfcEvent`, `nfcState`; "Code for the tin": `written`     |
| `Platform.resume` (`BeanScanComponent`)                                                       | starts the camera once it is allowed in the settings                                         | signal `camera`                                                                |
| `Subject` in `EventQueueService` (`eventQueue.on(…)`)                                         | storage changed (backup, widget), spinner message                                            | loading popover: signal (`state`)                                              |

The five popovers with an empty back handler are data corruption found, analytics,
please activate analytics, QR code scanner and welcome.

`EventQueueService` stays an event bus: a signal keeps only the last value, so two
events in one task, as two storage changes, would arrive as one.

Plain fields that change without notifying Angular are reported by an exhaustive, periodic
`checkNoChanges` in the development build (`CHECK_NO_CHANGES` in
`src/environments/environment.ts`, never in production) as NG0100 in the console. See
DEVELOPING.md, "Finding values that change without a signal".

Since Angular 22, `OnPush` is the default. The update migration set
`ChangeDetectionStrategy.Eager` (the former default) on every component that had no
strategy, so their behaviour did not change. ESLint reports `Eager` as an error
(`@angular-eslint/prefer-on-push-component-change-detection`); the existing components are
recorded in `eslint-suppressions.json`, so only new components fail.
`pnpm -s count:eager` prints how many `Eager` components are left.

Angular 22 also changed optional chaining in templates: `a?.b` now yields `undefined`
instead of `null` when `a` is missing. The update migration wrapped the existing
expressions in `$safeNavigationMigration(…)`, which keeps the old result, and turned off
the `nullishCoalescingNotNullable` and `optionalChainNotNullable` diagnostics
(`src/tsconfig.app.json`, `src/tsconfig.spec.json`). New template code does not need the
wrapper.

### Function calls in templates

About 240 call expressions in interpolations, property bindings and `@if` /
`@for` conditions across 53 of 159 component templates (all `src/**/*.html`
except `src/index.html`; heuristic `grep` for an
identifier followed by `(` inside `{{ }}`, `[x]="…"` and control-flow
conditions). With default change detection they run on every cycle. The
`brewFunction` and `beanFunction` pipes (`src/pipes/brew/brewFunction.ts`,
`src/pipes/bean/beanFunction.ts`) were introduced to move some of these calls
into pure pipes.

### Virtual lists

Long lists render only the rows near the screen. Every list (beans, brews,
the profile lists, barista mode brews and the lists in dialogs: bean chooser,
bean lists of a group and of frozen beans, brews of an entry, reference graph
chooser, shot imports) uses the building block `app-virtual-list`
(`src/components/virtual-list/`) on `@tanstack/angular-virtual`: the nearest
`ion-content` scrolls (in a dialog the dialog's), every row is measured by a
`ResizeObserver` (photos, flow graphs drawn later, opened groups, larger text,
the customizing) and its height is kept per key (`itemKey`) while the items
are rebuilt, so a reload leaves the list where it is. Content marked
`virtualListHead` (segments, search) stays at the top; a list on a page with
a floating add button ends with room for it (`clearOfAddButton`, on by
default). `scrollToKey`, `scrollToTop` and `anchor()`/`restore()` (pure
functions in `virtual-list-anchor.ts`) move it; `scrollToKey` leaves a row
that is shown and brings one cut off clear of the head and the add button. A
changed `estimateSize` keeps the measured heights (each segment its own);
`measure()` forgets them when all rows change height, as on collapsing.
`endReached` reports that the last row is rendered, for lists that load in
pages (Meticulous shot import). The rows form a list for screen readers
(`role="list"`, each row `listitem` with `aria-setsize`/`aria-posinset` of all
items). The host is marked `data-virtual-list` for the tests
(`e2e/support/virtual-list.ts`).

Bean and brew list keep each segment's place in memory and bring the card of
an action, edit or new entry on the screen; search, filter, sort and
collapsing start from the top. The other lists start from the top on a
segment change, a search or a sort.

## 6. Target picture for new code

New code, and legacy code that is being rebuilt, follows these rules and the
[relaunch rules](../DEVELOPING.md#relaunch-rules). Existing code is not changed
only to satisfy them, except as preparation for a redesigned screen, in a change
of its own.

- **Domain logic in plain TypeScript.** Calculations, filtering, sorting and
  data access live in services or repositories without Ionic imports, so they
  can be unit tested without a DOM. Components only connect them to the UI.
- **State as signals, events as observables.** Component and service state uses
  Angular `signal()` and `computed()`; one-off events (device readings, storage
  events) stay `Observable`s and are converted at the edge (`toSignal`) where
  useful.
- **`ChangeDetectionStrategy.OnPush`** on every new component (the default since
  Angular 22; never `Eager`).
- **No function calls in templates for derived values.** Use `computed()` (or a
  pure pipe); event handlers like `(click)="save()"` are fine.
- **No component references through inputs.** Children receive data through
  `input()` and report through `output()`; shared state goes into a service.
- **Tokens only.** New screens style with `--bq-*` tokens and use the
  call-to-action colour through `color="accent"` (mapped to
  `--bq-action-primary`), not raw colours.
- **Standalone and `inject()`** like the rest of the app; no new static service
  instances.

`src/components/actions-popover/actions-popover.component.ts` is a small
example that already uses OnPush, signal inputs and `computed()`;
`src/brew-session/rules/brewFieldLayout.ts` is an example of domain logic in
plain TypeScript that two views share.

### Layers

Imports point down only (rule R4 in [DEVELOPING.md](../DEVELOPING.md#relaunch-rules)):

```
page, screen, building block    src/app/<feature>/, src/components/ui/
        │
brew session                    src/brew-session/ (its rules/ stand at the bottom)
        │
commands, runners, helpers      src/stores/<feature>/*-commands.ts, CoffeeBluetoothDevicesService
        │
store, shared connection        src/stores/<feature>/*.store.ts, DeviceState, SanremoMachines
        │
storage                         StorageClass, UI*Storage, UIStorage, src/services/ports/
        │
device driver                   src/classes/devices/, src/classes/preparationDevice/
        │
rules, data classes, interfaces src/stores/**/*-rules.ts, src/brew-session/rules/, src/classes/, src/interfaces/
```

- A page reads stores and writes through commands; a building block gets its
  data through `input()` and injects nothing but the `TranslatePipe`.
- The brew session runs a brew without a screen: clock, recording, scale, sensors and
  machine. Its parts each have a state of their own, and none knows another one: the clock,
  the recorder, the links to the [scale](#scale-of-a-brew), to
  [pressure sensor and thermometer](#pressure-sensor-and-thermometer-of-a-brew)
  and to the [machine](#preparation-devices-machines), the weights at which a shot
  ends, from which device [each value](#one-supplier-per-value) comes, what becomes of
  a reading and when a brew is over with it, what is measured at this moment and what
  was so far. `BrewParts` (`src/brew-session/brew-parts.ts`) makes them. What a part asks
  is answered there out of the others, and what one tells is done there with the others.
- `BrewRun` (`src/brew-session/brew-run.ts`) is a session: it says in which order things
  happen as the brew opens, begins, stops, goes on, is reset and is left. What several
  parts have of its shot is one thing in `BrewShot` (`brew-shot.ts` beside it), which
  makes the `Shot` that a view gets and shows another one in its place. What scale,
  sensors and machine are told with each step is in `BrewDevices` (`brew-devices.ts`).
  How it begins is in `BrewBeginning` (`brew-beginning.ts`). It hands measured values to
  whoever opened it and never writes into a `Brew`. The parts that work the brew, as the buttons
  of the scale, get what they need of `WorkedBrew` (`worked-brew.ts`).
- Between the tap and the clock lies a start that is under way (`BrewStart`,
  `brew-start.ts` beside it), one at a time: the time that stands there goes on, makes way or
  refuses it, the scale is set back where a machine is out of reach, a tap waits until the
  scale shows 0 g and counts the delay of the settings down. So long `busy` says what the
  user waits for. The devices are told in one pass, whose last step is the clock. Whoever
  takes the start back before that ends all of it at once, whatever it waits for: no machine
  hears anything, and the shot or the time that stood there is there again. "Stop waiting",
  a reset, the save, an imported shot and a form that begins to close do so. They also end
  the tare for a hot thermometer, which comes before its start, and the one for a machine
  that gets its start late, in the middle of the brew; the stop ends that one as well. The wait for
  the first weight is a part of the same, and ends as somebody starts the brew by another way.
- Somebody asks for all of that with `press()`, the one way in for the bar, the live view, the
  large controls and the double tap with two fingers. `offers` says what can be asked now: one
  table (`brewOffers()`, `rules/brew-offers.ts`) for every view, and what is not in it does
  nothing (`BrewActions`, `brew-actions.ts` beside it). So no view starts a machine twice, or one
  that is still looked for: until the first search is over no tap, first weight or sensor begins a
  brew, as nobody knows what that would start, and `busy` says why. Only the button of the scale
  does, whose timer runs already. What a listener asks for waits until all that goes on is through.
  A time that somebody types goes in with `enterTime()`; once the brew is over it is that of its shot.
  The timer of the old form only shows the clock and takes such a time.
- Bloom time and first drip are measured values like the others (`TakenTimes`, `taken-times.ts`),
  taken by a tap or by the scale, once for each brew. They go where the clock begins anew. The form
  writes them into its fields with the event; what somebody types there stays there. Whoever
  empties the first drip has the scale find it anew (`clearFirstDrip()`).
- A reset throws the brew away at once: recording, measured values and clock are empty in
  the same pass, so the next brew can begin while the devices are still set back.
  The event has the shot that is gone, for whoever offers to bring it back. The form lays
  its message over the app until the devices are ready (`cover`), and only where there is
  one or something was recorded. A series does all of that by itself a second after each
  shot of its machine, and looks for the next one then.
- `load()` of a session shows a shot that was not brewed in it now: a stored one that is
  edited, an imported one, or one that was thrown away and comes back. No device hears of
  that. One that something has stopped can go on: its clock, its pause since then, its
  program and its target are as they were. Not where a scale has weighed it that was set
  back since: that would count from 0 g again, so such a shot can only be saved or thrown
  away, and the bar of the form offers just that. Any other can only begin anew, as its time stands there like one that was typed.
  Beside a shot that cannot go on the devices are as before a brew, whatever was there
  before it: a scale is read again that the stop of a brew has left. While a brew waits or
  runs none is taken, and none in a series, whose machine can begin the next at any time.
- Where a brew stands is one fact, held by `BrewProgress`
  (`src/brew-session/brew-progress.ts`): before the start, waiting for the first weight or
  for its machine, getting ready, running, or over. The parts go by it at once. For a view
  it is the signal `state`, which has what belongs to the phase beside it, such as the shot
  of a brew that is over. `events$` tells what has happened: the start with its cause, a
  mark, a tare, the stop, the reset with the shot that it throws away.
- All that one reading, one tick or one tap sets off is a pass, however many parts take part:
  a stop in a tick in a reading is still one. State and events wait for its end (`Passes`,
  `src/brew-session/passes.ts`), so whoever listens finds the brew whole, after the reading
  that has brought it there. Only a wait and a start are told before that, in the middle:
  the live view has to be open before the devices begin. Whoever listens may ask for
  anything, which is a pass of its own then: a reset at the start comes once the machine
  has got its start.
- A screen opens a session with `BrewSessions` (`src/brew-session/brew-sessions.service.ts`;
  [how to build one on it](#build-a-screen-on-a-session)), the
  old form with a function beside it that leaves the moment of opening and closing to the form. That is the one
  file of it that knows the app: it gives the brew its devices, settings and words, tells it
  which of them come and go, follows what changes who measures it, and ends it with the
  screen. From then on nothing runs, is sent or told.
- What the user hears, feels and is told of a brew comes from `BrewFeedback`
  (`src/components/brews/brew-feedback.ts`), which a screen calls once with its session and
  the mode that this was opened with: `inject(BrewFeedback).follow(session, mode)`. It goes by
  the events and readings of the session, so every screen says the same, and it ends with it.
  By the mode it knows a series, whose starts are not felt. `BrewVoice` beside it speaks. Only
  a machine can have something to say after that, as that it has not taken its stop and brews on:
  this goes from the session to the app (`noticeAfterEnd`), as no screen is there to hear it.
- The rules of a recording say which weight a brew takes over (`weight-filter.ts`), when
  it has to stop ahead of its target weight (`weight-stop.ts`), what flows
  (`flow-rules.ts`), which amount a weight is (`measured-weight.ts`) and when the
  first drip is there (`first-drip.ts`).
- The recorder (`src/brew-session/flow-recorder.ts`) owns the graph of a brew in
  its stored format and what has to be remembered from one reading to the next,
  such as the weights of the running second. A weight comes to it after the filter
  and the prediction of the stop. It stores each sample and hands the same one to
  a `ChartSink` to be drawn; the `FlowSeriesBuffer` of the graph is one. A reading
  costs the same however long the brew runs, and only the first one changes a
  signal (`hasData`). The recorder has no timer and no subscription and is told
  the time; between two weights that is the time of the device without the
  pauses. Without a scale the sensors move the second of the samples on, but the
  weights of a second end only with the next weight, so no sensor changes what
  becomes of them. The flow goes by as many weights as the last whole second had; one in
  which the scale was away or silent does not count for that, and after one with three
  weights or fewer it goes by the time. The first weight after a second is the amount of
  the brew. A lower one can be of a cup that is just lifted, so it is that only once the
  scale has shown it for a whole second (`replacesAmount()`). Weights that nobody took
  at first are recorded later, each as of its own moment (`startEarlier()`). The flow
  starts from no weight that came together with the next one: the scale was held up with
  it, so it is older than its time. When no more weights come, `lastAmount()` says what
  the running second has added to the amount of the brew. A reset gives the recorder an
  empty graph (`load()`), so nothing of a brew reaches the next one. The `ReadingPath`
  hands it the readings, and whoever saves, exports or edits a brew reads the graph
  there as `flow_profile_raw`; nobody else writes into it.
- `ReadingPath` (`src/brew-session/reading-path.ts`) is the one way of a reading through a
  brew: of both cells of the scale, of the sensors, and of all that a machine tells at one
  moment (`frame()`), from which the brew takes the values that
  [it has from its machine](#one-supplier-per-value). A weight of the scale is judged first
  (`weight-filter.ts`), unless the user has the brew ignore it. The stops at a weight look
  ahead from what comes out, also after the stop, as the lag is learned from that. Then the
  reading is recorded. What follows from it is told to whoever runs the brew, in this order:
  the amount, the first drip, and that the brew is over with it (`MeasuredEnd`). A view hears
  of it last. The one that has ended the brew stays in view, as nobody reads the scale after
  it. So a view gets it only where the brew is stored with it, and keeps the one before where
  the cup was lifted, the scale tared or something put on it. None of this goes through the
  whole graph again: what the end has to know of it, the most that the cup has held and how
  the pressure ran, is followed with each reading. That the scale sends nothing is noticed
  here as well (`silenceHint`).
- All that is measured at one moment is one plain object, a `BrewReading`
  (`src/brew-session/brew-session.ts`). `LastReadings` (`last-readings.ts` beside it), which
  the path fills, makes it with each reading of a device, once that is recorded, and with
  each full second: `changes$` tells it, and `latest()` is for a view that opens in the
  middle. Neither is a signal, so a reading renders nothing: a view writes it into its
  elements itself. A value that nobody sends now
  is left out: that of a device that is away, of a machine that answers no more, and
  of one that is back and has not told anything yet. `weight` is what whoever weighs
  the brew shows, and the flow beside it is the one that was worked out with that
  weight. `counted` is the last weight that the brew has taken, which stays while
  the user ignores the scale or a lifted cup is refused, and `onScale` what lies on
  the scale, also beside a machine that weighs.
- Before the brew a `BrewReading` has what lies on the scale and, for a view that asks for it,
  what sensors and machine measure by then. `StandingReadings`
  (`src/brew-session/standing-readings.ts`) hands both to the path (`show()`), which records
  nothing of it: each reading of a sensor, and once a second what the driver of the
  [machine](#preparation-devices-machines) holds, until its shot shows. That can be long after
  the start of the brew, or never, where somebody has begun it at the scale or the machine did
  not take the start (`awaitsReadings()` of `MachineLink`). Each look at the machine also says
  how it stands, as nothing else does before a shot: one that was lost between two shots
  answers again, and one that has shown something but does not any more is away, so what stands
  beside it is shown in its place. The timer for that ends with the brew. `counted` stays empty
  until the brew has taken a weight. The form of today does without it.
- What devices have measured of the whole brew is a `Measured`: the amounts of water
  and beverage, the temperature that the machine is set to and the name of its
  profile. `MeasuredValues` (`src/brew-session/measured-values.ts`) is the only place
  that writes it. It goes with the recording: it is empty after a reset, once a stored
  or an imported shot takes its place, and where a machine that was away at the start
  measures the brew after all. For a view it is the signal `measured`, which changes
  once a second at most while the clock runs and is whole once the brew has stopped.
  Whoever owns the brew lays it over what somebody has typed. The form does so with each
  reading, tick and event (`takeMeasured()`), and only where a value is another one than
  before: what somebody types into a brew that runs stays until the devices have measured
  something else. An amount counts from 0 g again once the scale is tared with its own
  button (`tared()`). The time of the brew is among them once that has stopped, as its
  clock says it while it runs. Bloom and first drip the form still takes itself.
- What differs between the pages that brew is data: a `BrewMode`
  (`src/brew-session/brew-modes.ts`), one for a new brew, one for a stored brew and one for
  the barista mode. It says who begins a shot, whose weight ends it, whether the last drips
  are recorded, and how a cup that is lifted or put down is told from coffee. The parts of
  the session ask these values, never which page it is.
- The clock (`src/brew-session/session-clock.ts`) ticks in whole steps from where it
  began to run last. A tick that comes late, as in the background, moves none of
  those after it. When the clock stops it shows its true time, and tells it with a
  last tick where that is another one, before anyone hears of the stop: a brew is
  stored with every second it has run. The timer of a scale is started and stopped
  with the brew, not by the ticks.
- What that folder imports is limited, so that a brew can be tested
  without a DOM: no screen, no component and no native plugin, and of the
  packages only `rxjs`, `moment` and the signals of Angular. Three files are the
  exceptions, as they inject: the one that opens a session for a screen
  (`brew-sessions.service.ts`), the one that gives it what it has of the app
  (`run-brew.ts`) and the one that holds the machine of a method for it
  (`machine-connections.service.ts`). They know no screen either. ESLint checks this
  (`eslint.config.mjs`), and `e2e/layers.check.ts` tries its lists with the packages
  and folders of the app.
- A device driver talks to one scale, sensor or machine. The layers above use it,
  a rule only its types and enums. A connection that several parts of the app
  share is held once, and new code takes it from there: the scale and the sensors
  from `DeviceState` (`src/stores/devices/device-state.ts`), where
  `CoffeeBluetoothDevicesService` puts them once they are connected, a Sanremo YOU
  from `SanremoMachines` ([section 3](#3-devices)).
- Rules, data classes, device drivers and interfaces import no service, no store
  and no UI; what they need comes in as a parameter. For
  `src/brew-session/rules/` ESLint checks this as well: of the stores they import
  other rules and the helpers in `src/stores/core/`, of the brew session itself
  only types, of the classes only types and the enums in
  `src/classes/devices/types.ts`, and of the packages only `moment`. It also
  refuses them a clock, a storage, a timer and a `let` outside a function: a rule
  is given the time and remembers nothing.
- Storage knows no store, no helper and no UI; errors go up as a result or a
  signal.
- Commands, runners and helpers import no screen class; the page or the overlay
  helper opens screens.
  Example: `BrewActionRunner` (`src/stores/brews/brew-action-runner.ts`) runs
  the actions of the brew card; the card opens the menu and the share screen.
- Data changes reach the UI through store signals, not through
  `EventQueueService` or `attachOnEvent` (rule R3).

Legacy code breaks these rules in known places: data classes and device drivers
fetch services with `getInstance()`, the brew form and its parts take the
devices from the Bluetooth service, the `ui*Helper.ts` services import the
screens that inject them, and `UIAlert` reaches storage back through its
popovers. The legacy areas are described in
[section 5](#5-known-legacy-areas).

### Build a screen on a session

What a brew does lies in the session; a screen shows it and hands taps on. Everything it
needs is in one file, `src/brew-session/brew-session.ts`, with a comment on each part.

```ts
@Component({/* … */})
export class BrewScreen {
  private readonly draft = inject(BrewDraft); // what the user has chosen and typed
  private readonly machine = inject(MachineConnections).of(() =>
    this.draft.method(),
  );
  /** The session writes each sample into it, and a graph draws from it. */
  protected readonly chart = new FlowSeriesBuffer();
  protected readonly session = inject(BrewSessions).open({
    mode: BREW_FORM,
    plan: () => this.draft.plan(),
    machine: this.machine,
    chart: this.chart,
  });
  protected readonly canStart = computed(() =>
    this.session.offers().has('start'),
  );

  constructor() {
    inject(BrewFeedback).follow(this.session, BREW_FORM);
    this.session.events$.subscribe((event) => {
      if (event.kind === 'stopped') {
        this.draft.take(event.shot.measured);
      }
    });
  }

  protected start(): void {
    this.session.press('start');
  }
}
```

**Who opens it.** The screen, as a field, so in an injection context, and once for as long as
it is there. Nobody opens or closes the devices: they get ready once the first search for the
machine is over, and the session ends with the screen. After that nothing runs, is sent or
told, so what a screen hears of it needs no end of its own. One form for two pages gets the
session as an input and opens none. The page says what it is by one of three modes
(`brew-modes.ts`): `BREW_FORM`, `STORED_BREW` or `BARISTA_SERIES`.

**What goes in.** `plan` is asked each time something is needed, so it reads signals; what a
device has measured is no part of it. The machine comes from `MachineConnections`, and a
screen only passes it on. A stored shot, an imported one and the way back from it go in with
`load()`, which says no while a brew waits, starts or runs, and always in a series: ask before
anything else is done with that shot. The chart follows by itself.

**What it tells.** Each has one use:

| Read                                           | For                                                                                                                              |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `offers()`                                     | which buttons there are now; `press()` does nothing that is not offered                                                          |
| `state()`                                      | where the brew stands; a shot that is over is in `done` alone                                                                    |
| `measured()`                                   | the values for the fields; at most one change a second while the brew runs                                                       |
| `readings.changes$`                            | the live values, up to ten times a second and more: write them into their elements, as a signal would check the screen each time |
| `clock`                                        | the time: `seconds()` once a second, `now()` and `ticks$` for hundredths                                                         |
| `events$`                                      | what happens once: saving, a question, another view                                                                              |
| `stopsAt()`, `sources()`, `silent()`, `busy()` | the weight it stops at, who measures what, who is silent, what it waits for                                                      |

`events$` and `state()` come at the end of all that one reading or tap has set off, so
everything else is up to date by then. Only 'waiting' and 'started' come before the devices are
told, so that a live view is open when the first reading arrives.

**What a screen does not do.**

- Write what was measured into the session, or keep a second copy that others read. It lays
  the measured values over its fields; a reset or a new shot gives back what stood there.
- Say, vibrate or show what `BrewFeedback` does already. Left to the screen are the question
  at 'resetAtScale', a word on its own buttons, `weightTaken()`, and that the machine is
  still looked for.
- Work out by itself whether a brew can start, stop or go on, or talk to a scale, a sensor or a
  machine. What is missing is added to the session, for all screens.
- Ask what page it is. What differs between the pages stands in the mode.
- Start twice or keep a flag for that: while a start is under way the next one is not offered.

**In a test** `run` of a `SessionByHand` (`src/brew-session/__tests__/session-by-hand.ts`) is a
session whose devices, settings and plan the test says. The screen gets it, or any other
stand-in, with `{ provide: BrewSessions, useValue: { open: () => hand.run } }`. Whole brews are
played as in `src/brew-session/__tests__/`.

### Names and places

- New files are kebab-case, without a `ui` prefix and without a `Helper`
  suffix. New private members are marked `private` and have no `__` prefix.
- Stored field names (`bean_uuid`) are never renamed, and neither are the
  existing lookup methods.
- Screens live in `src/app/<feature>/`; store, rules and commands in
  `src/stores/<feature>/`; building blocks in `src/components/ui/`. Existing
  rules files stay where they are until the file moves for another reason.
- Unit tests in redesigned folders live in `__tests__/` only.

## 7. Testing rules

| Area                                                      | Rule                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| New code                                                  | At least 80 % of each file's statements and lines covered by unit tests (Karma/Jasmine).     |
| New screens                                               | States as TestBed tests; per area one Playwright journey with axe, dark mode and 200 % text. |
| Legacy code                                               | Characterisation tests only where code is rebuilt; they pin the current behaviour first.     |
| Foundation (storage, migrations, backup/import, settings) | Every change comes with tests, regardless of size.                                           |
| Performance                                               | Within the budgets below.                                                                    |

Existing tests to extend: `src/classes/__tests__/storageClass.spec.ts`,
`src/classes/changeTracking/*.spec.ts`, `src/classes/settings/__tests__/`,
`src/services/__tests__/uiExportImportHelper.spec.ts`,
`src/services/__tests__/backupSecrets.spec.ts`,
`src/services/__tests__/importChangeInfo.spec.ts`,
`src/services/__tests__/unreadableStorage.spec.ts`,
`src/services/__tests__/localOnlyStorageKeys.spec.ts` and, for migrations,
`src/services/__tests__/uiUpdate.spec.ts` (every migration keeps the change
info) and `src/services/changeTracking/change-tracking-migration.service.spec.ts`.
`src/test-utils/__tests__/synthetic-data.spec.ts` runs the start-up update
check against the synthetic test data.

Browser test conventions (fixtures, native boundary, axe baseline) are described
in `DEVELOPING.md`.

### Coverage

`pnpm test:coverage` runs the unit tests with coverage (CI runs it instead of
`pnpm test`) and fails when a TypeScript file under `src/`

- has less than 80 % of its statements or of its lines covered, or
- is not loaded by any unit test.

Every file has to reach the threshold on its own; a new file needs no entry
anywhere. Spec files, helpers in `__tests__` folders and files without code of
their own (only types, re-exports or an `export default` value without
functions) are not checked, whether a test loads them or not. The HTML report
lands in `coverage/`, which is not committed.

Old code below the threshold is frozen in `tools/coverage-old-code.json`. The
list only shrinks:

- an entry that reaches 80 % or no longer exists fails the run until it is
  removed;
- `pnpm check:ratchets` (in CI) fails an entry that `feature/redesign` did not
  list where the branch left it.

`tools/coverage-floor.json` holds how many statements of each old file may lack
a test, so new code in an old file is measured as well. The numbers only fall.
They started with room for the branches that were open then; once those are
merged, a run with `WRITE_OLD_CODE=1` lowers them to what is there.

`WRITE_OLD_CODE=1 pnpm test:coverage` rewrites both files from the run; review
the diff, it may only remove lines and lower numbers. Only code under `src/` is checked: the test
build instruments nothing else, so the test tooling in `e2e/` and `tools/` is
outside this rule.

### Performance budgets

The Pixel 2 XL is the low-end reference device. The largest known installation
has about 7,000 brews and 600 beans, so the data sets have 7,000 brews and
15,000 as headroom, each with 1,000 beans (generated by
`e2e/support/synthetic-data.ts` as the data of an installation whose
migrations have all run, change info included). `pnpm e2e:perf` checks app start, the brew
list (open and scroll 300 screens), search, the bean list, statistics, export and
import in an emulated Pixel 2 XL with 4x CPU throttling against
`e2e/perf/budgets.ts`. Opening the brew form has a budget too; changing its
preparation or grinder and the start that opens the live view are measured
without one so far. How to run it and how to measure the same flows on the
device is described in `DEVELOPING.md`.
