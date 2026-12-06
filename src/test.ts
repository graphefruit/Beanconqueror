// This file is required by karma.conf.js and loads recursively all the .spec and framework files

import { getTestBed } from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting,
} from '@angular/platform-browser/testing';

import { addIcons } from 'ionicons';

import { beanconquerorIcons } from './generated/icon-registry';

// First, initialize the Angular testing environment.
getTestBed().initTestEnvironment(
  BrowserTestingModule,
  platformBrowserTesting(),
  // Components and services of a test are destroyed after it, so it leaves
  // no element and no listener in the page for the tests after it.
  { teardown: { destroyAfterEach: true } },
);

// Scrollbars take no width, as on phones: a classic one (headless Chrome on
// Linux) narrows a list once it overflows, which changes the heights of its
// rows and can make the scrollbar come and go within one frame.
const noScrollbars = document.createElement('style');
noScrollbars.textContent =
  '*, ion-content::part(scroll) { scrollbar-width: none; }';
document.head.append(noScrollbars);

// AppComponent registers the custom icons; without it every ion-icon with such
// a name logs a warning and a URL error with a stack trace, which buries real
// failures in the log. The URLs are the ones AppComponent uses: a spec that
// calls its registration then adds nothing new, and a different value for a
// name would log a warning of its own. The made-up names of some specs get an
// empty icon; real ionicons stay with the components that register them.
addIcons({
  ...Object.fromEntries(
    beanconquerorIcons.map(({ name, path }) => [
      name,
      `/assets/custom-ion-icons/${path}`,
    ]),
  ),
  ...Object.fromEntries(
    ['edit', 'delete', 'power'].map((name) => [
      name,
      'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>',
    ]),
  ),
});

// Focus moves of earlier tests scroll the page; a test that needs its element
// in view (an IntersectionObserver) would otherwise see it above the viewport.
beforeEach(() => window.scrollTo(0, 0));
