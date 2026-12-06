package com.beanconqueror;

import android.Manifest;

/** The permissions the scale search needs for Bluetooth on an Android version. */
final class BluetoothPermissionRules {
  private BluetoothPermissionRules() {}

  /**
   * Up to Android 11 the manifest declares BLUETOOTH and BLUETOOTH_ADMIN, granted on install;
   * Android 12 and later replace them with BLUETOOTH_SCAN and BLUETOOTH_CONNECT, which the user
   * can deny.
   */
  static String[] bluetooth(int sdk) {
    return sdk >= 31
      ? new String[] {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}
      : new String[] {Manifest.permission.BLUETOOTH, Manifest.permission.BLUETOOTH_ADMIN};
  }
}
