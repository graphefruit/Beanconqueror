// This file is required by karma.conf.js and loads recursively all the .spec and framework files

import { getTestBed } from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting,
} from '@angular/platform-browser/testing';

import { muteScrollOnceRemoved } from './test-utils/leftover-scroll';

// First, initialize the Angular testing environment.
getTestBed().initTestEnvironment(
  BrowserTestingModule,
  platformBrowserTesting(),
  // Components and services of a test are destroyed after it, so it leaves
  // no element and no listener in the page for the tests after it.
  { teardown: { destroyAfterEach: true } },
);

// Jasmine asks for the file of each describe and it, by the stack of an error
// without a message. Nothing here shows that file, and mapping 15,000 stacks to
// the sources took more than half of the time until the first test. So they
// name the bundle while the spec files load; an error that a describe throws
// names the sources all the same.
interface Frame extends NodeJS.CallSite {
  toString(): string;
}
const stacks: {
  prepareStackTrace?: (error: Error, frames: Frame[]) => string;
} = Error;
const withSources = stacks.prepareStackTrace;
stacks.prepareStackTrace = (error, frames) =>
  error.message === ''
    ? `Error\n    at ${frames.join('\n    at ')}`
    : withSources(error, frames);
beforeAll(() => {
  stacks.prepareStackTrace = withSources;
});

// Scrollbars take no width, as on phones: a classic one (headless Chrome on
// Linux) narrows a list once it overflows, which changes the heights of its
// rows and can make the scrollbar come and go within one frame.
// The report of the test runner grows with every test; in the flow of the page
// it pushes the elements under test below the viewport, where a test that taps
// a point finds nothing, and it makes the page scroll. The progress reporter in
// the terminal reports the same.
const noScrollbars = document.createElement('style');
noScrollbars.textContent =
  '*, ion-content::part(scroll) { scrollbar-width: none; }' +
  ' .jasmine_html-reporter { position: fixed; top: 100vh; }';
document.head.append(noScrollbars);

// Focus moves of earlier tests scroll the page; a test that needs its element
// in view (an IntersectionObserver) would otherwise see it above the viewport.
beforeEach(() => window.scrollTo(0, 0));

// Runs before the teardown above.
afterEach(() => muteScrollOnceRemoved());

// In the app a chooser loads with the first tap, and no case is to wait for that.
beforeAll(() =>
  Promise.all([
    import('./app/mill/mill-modal-select/mill-modal-select.component'),
    import('./app/preparation/preparation-modal-select/preparation-modal-select.component'),
    import('./app/preparation/preparation-tool-modal-select/preparation-tool-modal-select.component'),
    import('./app/water-section/water/water-modal-select/water-modal-select.component'),
    import('./app/vessel/vessel-chooser/vessel-chooser.component'),
  ]),
);
