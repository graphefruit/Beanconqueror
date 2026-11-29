// This file can be replaced during build by using the `fileReplacements` array.
// `ng build --prod` replaces `environment.ts` with `environment.prod.ts`.
// The list of file replacements can be found in `angular.json`.

export const environment = {
  production: false,
  SHOW_UNWRAPPED: true,
  INTERNAL_CALLER: 'beanconqueror://',
  API_URL: 'https://backend.beanconqueror.com/',
  // Dev-only, browser only: exhaustive checkNoChanges every 2 s (NG0100), see DEVELOPING.md.
  CHECK_NO_CHANGES: { enabled: true, intervalMs: 2000 },
  FEATURES_ACTIVE: {
    SANREMO_YOU: true,
    MOVE2: true,
    SHOW_UNWRAPPED: true,
  },
};
