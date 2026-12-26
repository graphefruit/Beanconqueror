package com.beanconqueror;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.net.InetAddress;
import java.net.UnknownHostException;
import org.junit.Test;

public class LocalNetworkRulesTest {

  @Test
  public void isEnforcedOnlyWherePhoneAndAppHaveReachedAndroid17() {
    assertTrue(LocalNetworkRules.enforced(37, 37));
    assertFalse(LocalNetworkRules.enforced(36, 37));
    assertFalse(LocalNetworkRules.enforced(37, 36));
  }

  @Test
  public void knowsTheNamesOfTheLocalNetwork() {
    assertTrue(LocalNetworkRules.isLocalName("meticulous.local"));
    assertTrue(LocalNetworkRules.isLocalName("Meticulous.LOCAL"));
    assertTrue(LocalNetworkRules.isLocalName("plug"));
    assertFalse(LocalNetworkRules.isLocalName("visualizer.coffee"));
    assertFalse(LocalNetworkRules.isLocalName("192.168.1.5"));
    assertFalse(LocalNetworkRules.isLocalName("2001:db8::1"));
  }

  @Test
  public void knowsTheAddressesOfTheLocalNetwork() throws UnknownHostException {
    for (String local : new String[] {
      "192.168.178.40", "10.0.0.2", "172.16.0.9", "169.254.1.1", "fe80::1", "fd12:3456::1"
    }) {
      assertTrue(local, LocalNetworkRules.isLocal(InetAddress.getByName(local)));
    }
    for (String other : new String[] {"8.8.8.8", "172.32.0.1", "127.0.0.1", "::1", "2001:db8::1"}) {
      assertFalse(other, LocalNetworkRules.isLocal(InetAddress.getByName(other)));
    }
  }
}
