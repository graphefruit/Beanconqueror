package com.beanconqueror;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * Decides whether a file of a picked folder is copied for an import or the
 * app has it unchanged (see folder-import.ts): a photo by its size, as every
 * photo is written once under a new name; a graph, written over under the
 * uuid of its entry, only by its bytes. A size the storage provider does not
 * know is no size, so the file is copied.
 */
final class FolderCopyRules {
  enum Decision { COPY, UNCHANGED, COMPARE_CONTENT }

  private FolderCopyRules() {
  }

  /**
   * @param existingLength the size of the app's file, below 0 when it has none
   * @param sourceSize the size the provider tells, 0 or below when unknown
   */
  static Decision decide(String compare, long existingLength, long sourceSize) {
    if ("never".equals(compare) || existingLength < 0 || sourceSize <= 0
      || sourceSize != existingLength) {
      return Decision.COPY;
    }
    return "size".equals(compare) ? Decision.UNCHANGED : Decision.COMPARE_CONTENT;
  }

  /** Whether the stream holds the bytes of the file, no more and no less. */
  static boolean sameContent(InputStream source, File existing) throws IOException {
    try (InputStream in = new BufferedInputStream(source);
         InputStream app = new BufferedInputStream(new FileInputStream(existing))) {
      int read;
      do {
        read = in.read();
        if (read != app.read()) {
          return false;
        }
      } while (read != -1);
      return true;
    }
  }
}
