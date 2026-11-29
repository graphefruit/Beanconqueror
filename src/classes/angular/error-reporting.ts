import {
  EnvironmentProviders,
  ErrorHandler,
  makeEnvironmentProviders,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';

import { BeanconquerorErrorHandler } from './BeanconquerorErrorHandler';

/**
 * Hands every uncaught error and unhandled rejection to the app's
 * ErrorHandler, which writes it to the app log. The app runs without zone.js,
 * so the window listeners catch them all.
 */
export function provideErrorReporting(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ErrorHandler, useClass: BeanconquerorErrorHandler },
    provideBrowserGlobalErrorListeners(),
  ]);
}
