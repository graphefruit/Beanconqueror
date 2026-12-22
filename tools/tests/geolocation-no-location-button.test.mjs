import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const PLUGIN = 'node_modules/@capacitor/geolocation';

// The app reads the position through its own form and never shows <os-location-button>. Left in,
// the button's runtime watches every change of the page once the plugin is loaded, and on Android
// the plugin puts its own layer beside the web view at every start. The patch in patches/ keeps
// permissions and position as they are and leaves the button out.
test('the geolocation plugin does not set up the location button', () => {
  const entry = readFileSync(`${PLUGIN}/dist/esm/index.js`, 'utf8');
  assert.doesNotMatch(entry, /location-button|registerLocationButtonElement/);

  const android = readFileSync(
    `${PLUGIN}/android/src/main/kotlin/com/capacitorjs/plugins/geolocation/GeolocationPlugin.kt`,
    'utf8',
  );
  const load = android.slice(
    android.indexOf('override fun load()'),
    android.indexOf('@PluginMethod'),
  );
  assert.match(load, /IONGLOCController\(context, activityLauncher\)/);
  assert.doesNotMatch(
    android,
    /(nativeIslandsController\.(bind|ensureContainer|onHostResume|onHostPause)|NativeIslandsScrollChannel\.install|IONGLOCLocationButtonRegistry\.register)\(/,
  );
});
