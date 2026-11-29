export const environment = {
  production: true,
  SHOW_UNWRAPPED: false, // Override the December/January visibility window for Unwrapped.
  INTERNAL_CALLER: 'beanconqueror://',
  API_URL: 'https://backend.beanconqueror.com/',
  CHECK_NO_CHANGES: { enabled: false, intervalMs: 0 },
  FEATURES_ACTIVE: {
    SANREMO_YOU: true,
    MOVE2: true,
    SHOW_UNWRAPPED: false,
  },
};
