package com.beanconqueror;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class BCAndroidNativeCallsPluginTest {
  @Test
  public void zoomsTheTextLikeTheSystemFont() {
    assertEquals(100, BCAndroidNativeCallsPlugin.textZoomFor(1.0f));
    assertEquals(130, BCAndroidNativeCallsPlugin.textZoomFor(1.3f));
    assertEquals(85, BCAndroidNativeCallsPlugin.textZoomFor(0.85f));
    assertEquals(200, BCAndroidNativeCallsPlugin.textZoomFor(2.0f));
  }
}
