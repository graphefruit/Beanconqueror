package com.beanconqueror;

import static org.junit.Assert.assertEquals;

import android.content.Intent;
import android.nfc.NfcAdapter;

import org.junit.Test;

public class MainActivityIntentTest {
  @Test
  public void handsATagOnAsALink() {
    assertEquals(Intent.ACTION_VIEW, MainActivity.handedOnAction(NfcAdapter.ACTION_NDEF_DISCOVERED, true, false));
  }

  @Test
  public void leavesATagWithoutLinkAndOtherIntentsAsTheyAre() {
    assertEquals(NfcAdapter.ACTION_NDEF_DISCOVERED, MainActivity.handedOnAction(NfcAdapter.ACTION_NDEF_DISCOVERED, false, false));
    assertEquals(Intent.ACTION_VIEW, MainActivity.handedOnAction(Intent.ACTION_VIEW, true, false));
    assertEquals(Intent.ACTION_MAIN, MainActivity.handedOnAction(Intent.ACTION_MAIN, false, false));
  }

  @Test
  public void doesNotOpenTheStartLinkAgainWhenTheActivityIsRecreated() {
    // A restored activity gets the start intent once more.
    assertEquals(Intent.ACTION_MAIN, MainActivity.handedOnAction(NfcAdapter.ACTION_NDEF_DISCOVERED, true, true));
    assertEquals(Intent.ACTION_MAIN, MainActivity.handedOnAction(Intent.ACTION_VIEW, true, true));
  }

  @Test
  public void scalesTheWebViewTextWithTheSystemFontSize() {
    assertEquals(100, MainActivity.textZoom(1f));
    assertEquals(130, MainActivity.textZoom(1.3f));
    assertEquals(200, MainActivity.textZoom(2f));
  }
}
