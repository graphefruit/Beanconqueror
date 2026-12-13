package com.beanconqueror;

import android.content.Intent;
import android.nfc.NfcAdapter;
import android.os.Bundle;
import android.util.Log;
import android.view.View;

import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

import org.apache.cordova.LOG;

public class MainActivity extends BridgeActivity {
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    NativeLog.start(this);
    // Cordova plugins (BLE) log through LOG, which drops everything below ERROR by default.
    LOG.setLogLevel(Log.DEBUG);
    registerPlugin(BCAndroidNativeCallsPlugin.class);
    registerPlugin(WidgetPlugin.class);
    registerPlugin(LocalNetworkPlugin.class);
    // A recreated activity (process restored, or a config change it does not handle) gets its
    // launch intent again, and Capacitor and the NFC plugin would act on the link a second time,
    // e.g. open "add brew" again. The link was handled by the first instance already.
    if (savedInstanceState != null) {
      setIntent(new Intent(Intent.ACTION_MAIN));
    }

    super.onCreate(savedInstanceState);

    resizeWebViewForKeyboard();
  }

  /**
   * A tag of our NDEF_DISCOVERED filter (AndroidManifest) carries the app's link as its data. The
   * NFC plugin reads tags only while "Scan pack" is open, so the link is handed on as a VIEW
   * intent: the App plugin then opens it like any other link, also for the tag that started the
   * app (BridgeActivity passes the start intent through here).
   */
  @Override
  protected void onNewIntent(Intent intent) {
    if (intent != null && NfcAdapter.ACTION_NDEF_DISCOVERED.equals(intent.getAction()) && intent.getData() != null) {
      intent.setAction(Intent.ACTION_VIEW);
    }
    super.onNewIntent(intent);
  }

  /**
   * With edge-to-edge the window no longer shrinks for the keyboard, so inputs end up hidden
   * behind it. Capacitor < 8.4 padded the WebView parent by the IME height even with
   * SystemBars insetsHandling "disable"; newer versions skip that, and capawesome edge-to-edge
   * only handles system bars. Restore the IME padding here. Insets are passed through so the
   * edge-to-edge listener on the WebView keeps working.
   */
  private void resizeWebViewForKeyboard() {
    View webViewParent = (View) getBridge().getWebView().getParent();
    ViewCompat.setOnApplyWindowInsetsListener(webViewParent, (view, insets) -> {
      boolean keyboardVisible = insets.isVisible(WindowInsetsCompat.Type.ime());
      int keyboardHeight = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
      view.setPadding(0, 0, 0, keyboardVisible ? keyboardHeight : 0);
      return insets;
    });
  }
}
