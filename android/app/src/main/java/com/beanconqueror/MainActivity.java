package com.beanconqueror;

import android.content.Intent;
import android.content.res.Configuration;
import android.nfc.NfcAdapter;
import android.os.Bundle;
import android.util.Log;
import android.view.View;

import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

import org.apache.cordova.LOG;

public class MainActivity extends BridgeActivity {
  private boolean recreated;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    NativeLog.start(this);
    // Cordova plugins (BLE) log through LOG, which drops everything below ERROR by default.
    LOG.setLogLevel(Log.DEBUG);
    registerPlugin(BCAndroidNativeCallsPlugin.class);
    registerPlugin(WidgetPlugin.class);
    registerPlugin(LocalNetworkPlugin.class);

    // A recreated activity (a restore, or a change not in configChanges) gets the start intent once more.
    recreated = savedInstanceState != null;
    super.onCreate(savedInstanceState);
    recreated = false;

    resizeWebViewForKeyboard();
  }

  /**
   * A tag of our NDEF_DISCOVERED filter (AndroidManifest) carries the app's link as its data. The
   * NFC plugin reads tags only while "Scan pack" is open, so the link is handed on as a VIEW
   * intent: the App plugin then opens it like any other link, also for the tag that started the
   * app (BridgeActivity passes the start intent through here). Its link was opened already when
   * the activity is recreated, so it is not opened again.
   */
  @Override
  protected void onNewIntent(Intent intent) {
    if (intent != null) {
      intent.setAction(handedOnAction(intent.getAction(), intent.getData() != null, recreated));
    }
    super.onNewIntent(intent);
  }

  static String handedOnAction(String action, boolean hasData, boolean recreated) {
    if (recreated) {
      return Intent.ACTION_MAIN;
    }
    if (NfcAdapter.ACTION_NDEF_DISCOVERED.equals(action) && hasData) {
      return Intent.ACTION_VIEW;
    }
    return action;
  }

  /**
   * A new system font size no longer rebuilds the activity (fontScale in configChanges), so an open
   * form is kept; the WebView, which took the font size only when it was created, follows here.
   */
  @Override
  public void onConfigurationChanged(Configuration newConfig) {
    super.onConfigurationChanged(newConfig);
    getBridge().getWebView().getSettings().setTextZoom(textZoom(newConfig.fontScale));
  }

  static int textZoom(float fontScale) {
    return Math.round(fontScale * 100);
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
