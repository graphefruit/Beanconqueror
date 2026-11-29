import {
  EnvironmentProviders,
  ErrorHandler,
  makeEnvironmentProviders,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';

import { BeanconquerorErrorHandler } from './BeanconquerorErrorHandler';

/**
 * Hands every uncaught error and unhandled rejection to the app's
 * ErrorHandler, which writes it to the app log. zone.js already forwards those
 * raised in the Angular zone and swallows them there, so they arrive once;
 * the window listeners catch the rest, and everything once zone.js is gone.
 */
export function provideErrorReporting(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ErrorHandler, useClass: BeanconquerorErrorHandler },
    provideBrowserGlobalErrorListeners(),
  ]);
}
