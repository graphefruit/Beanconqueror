package com.beanconqueror;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

import org.junit.Test;

public class FolderCopyRulesTest {
  private static File fileWith(String text) throws IOException {
    File file = File.createTempFile("existing", ".json");
    file.deleteOnExit();
    try (OutputStream out = new FileOutputStream(file)) {
      out.write(text.getBytes(StandardCharsets.UTF_8));
    }
    return file;
  }

  private static ByteArrayInputStream streamOf(String text) {
    return new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
  }

  @Test
  public void skipsAPhotoTheAppHasWithTheSameSize() {
    assertEquals(FolderCopyRules.Decision.UNCHANGED,
      FolderCopyRules.decide("size", 1200, 1200));
  }

  @Test
  public void copiesAPhotoOfAnotherSize() {
    assertEquals(FolderCopyRules.Decision.COPY, FolderCopyRules.decide("size", 1200, 1300));
  }

  @Test
  public void comparesTheBytesOfAGraphWithTheSameSize() {
    assertEquals(FolderCopyRules.Decision.COMPARE_CONTENT,
      FolderCopyRules.decide("content", 50, 50));
    assertEquals(FolderCopyRules.Decision.COPY, FolderCopyRules.decide("content", 50, 51));
  }

  @Test
  public void copiesWhenTheAppHasNoFile() {
    assertEquals(FolderCopyRules.Decision.COPY, FolderCopyRules.decide("size", -1, 1200));
  }

  @Test
  public void copiesWhenTheProviderDoesNotKnowTheSize() {
    assertEquals(FolderCopyRules.Decision.COPY, FolderCopyRules.decide("size", 0, 0));
    assertEquals(FolderCopyRules.Decision.COPY, FolderCopyRules.decide("size", 1200, -1));
  }

  @Test
  public void alwaysCopiesTheZip() {
    assertEquals(FolderCopyRules.Decision.COPY, FolderCopyRules.decide("never", 1200, 1200));
  }

  @Test
  public void findsTheSameBytes() throws IOException {
    assertTrue(FolderCopyRules.sameContent(streamOf("{\"weight\":[1,2]}"),
      fileWith("{\"weight\":[1,2]}")));
  }

  @Test
  public void findsOtherBytesOfTheSameLength() throws IOException {
    assertFalse(FolderCopyRules.sameContent(streamOf("{\"weight\":[1,3]}"),
      fileWith("{\"weight\":[1,2]}")));
  }

  @Test
  public void findsAShorterOrLongerFileDifferent() throws IOException {
    assertFalse(FolderCopyRules.sameContent(streamOf("abc"), fileWith("abcd")));
    assertFalse(FolderCopyRules.sameContent(streamOf("abcd"), fileWith("abc")));
  }
}
