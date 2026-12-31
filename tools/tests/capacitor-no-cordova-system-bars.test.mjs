import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const LOADER =
  'node_modules/@capacitor/android/capacitor-cordova/src/main/java/com/getcapacitor/cordova/CordovaPlugin.java';

// Cordova adds its SystemBarPlugin to the plugins of every app. On every resume it paints the
// system bars anew: on a dark phone with dark signs, which are not to be seen on the dark head,
// and from Android 11 on nothing the app sets later changes them. The patch in patches/ takes it
// out before the plugins are started.
test('the plugin of Cordova for the system bars is not started', () => {
  const load = readFileSync(LOADER, 'utf8');
  const removed = load.search(
    /pluginEntries\.removeIf\(\(entry\) -> "SystemBarPlugin"\.equals\(entry\.service\)\)/,
  );
  assert.ok(removed > load.indexOf('parser.getPluginEntries()'));
  assert.ok(removed < load.indexOf('mockWebView.init('));
});
