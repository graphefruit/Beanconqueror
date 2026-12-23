// This file is required by karma.conf.js and loads recursively all the .spec and framework files

import { getTestBed } from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting,
} from '@angular/platform-browser/testing';

// First, initialize the Angular testing environment.
getTestBed().initTestEnvironment(
  BrowserTestingModule,
  platformBrowserTesting(),
  // Components and services of a test are destroyed after it, so it leaves
  // no element and no listener in the page for the tests after it.
  { teardown: { destroyAfterEach: true } },
);

// Jasmine notes the file of each describe and it, by a stack. Writing 15,000 of
// them out with the lines of the sources took more than half of the time until
// the first test, and nothing here shows the file. The stacks of the tests name
// the sources again.
const stacks: { prepareStackTrace?: unknown } = Error;
const withSources = stacks.prepareStackTrace;
stacks.prepareStackTrace = undefined;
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
