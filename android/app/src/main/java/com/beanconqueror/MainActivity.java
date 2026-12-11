package com.beanconqueror;

import android.content.Intent;
import android.content.res.Configuration;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.WebSettings;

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
   * The WebView takes the system font scale only once, when it is created. Since fontScale is in
   * configChanges the activity and its WebView stay, so pass a new font size on to the WebView.
   */
  @Override
  public void onConfigurationChanged(Configuration newConfig) {
    super.onConfigurationChanged(newConfig);
    if (getBridge() == null) {
      return;
    }
    WebSettings settings = getBridge().getWebView().getSettings();
    int textZoom = textZoomFor(newConfig.fontScale);
    if (settings.getTextZoom() != textZoom) {
      settings.setTextZoom(textZoom);
    }
  }

  static int textZoomFor(float fontScale) {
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
