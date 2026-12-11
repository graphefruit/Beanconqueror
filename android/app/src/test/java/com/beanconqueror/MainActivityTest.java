package com.beanconqueror;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.Test;

public class MainActivityTest {
  private static List<String> configChanges() throws Exception {
    String manifest = new String(
      Files.readAllBytes(new File("src/main/AndroidManifest.xml").toPath()), StandardCharsets.UTF_8);
    Matcher matcher = Pattern.compile("android:configChanges=\"([^\"]*)\"").matcher(manifest);
    assertTrue("MainActivity declares configChanges", matcher.find());
    return Arrays.asList(matcher.group(1).split("\\|"));
  }

  @Test
  public void keepsTheActivityWhenTheSystemFontChanges() throws Exception {
    List<String> changes = configChanges();

    assertTrue("fontScale in " + changes, changes.contains("fontScale"));
    assertTrue("density in " + changes, changes.contains("density"));
  }

  @Test
  public void zoomsTheWebViewTextLikeTheSystemFont() {
    assertEquals(100, MainActivity.textZoomFor(1.0f));
    assertEquals(130, MainActivity.textZoomFor(1.3f));
    assertEquals(85, MainActivity.textZoomFor(0.85f));
    assertEquals(200, MainActivity.textZoomFor(2.0f));
  }
}
