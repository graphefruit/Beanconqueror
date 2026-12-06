package com.beanconqueror;

import static org.junit.Assert.assertArrayEquals;

import org.junit.Test;

public class BluetoothPermissionRulesTest {
  @Test
  public void upToAndroid11BluetoothIsTheInstallTimePair() {
    for (int sdk : new int[] {26, 30}) {
      assertArrayEquals(
        new String[] {"android.permission.BLUETOOTH", "android.permission.BLUETOOTH_ADMIN"},
        BluetoothPermissionRules.bluetooth(sdk));
    }
  }

  @Test
  public void fromAndroid12OnBluetoothIsScanAndConnect() {
    for (int sdk : new int[] {31, 36}) {
      assertArrayEquals(
        new String[] {"android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"},
        BluetoothPermissionRules.bluetooth(sdk));
    }
  }
}
