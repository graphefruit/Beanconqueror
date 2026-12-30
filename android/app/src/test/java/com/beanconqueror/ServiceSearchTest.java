package com.beanconqueror;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.Collections;

public class ServiceSearchTest {
  @Test
  public void picksTheIpv4Address() throws UnknownHostException {
    InetAddress ipv6 = InetAddress.getByName("fe80::1");
    InetAddress ipv4 = InetAddress.getByName("192.168.1.40");

    assertEquals("192.168.1.40", ServiceSearch.ipv4(Arrays.asList(ipv6, ipv4)));
    assertNull(ServiceSearch.ipv4(Collections.singletonList(ipv6)));
    // getHost() can be null if the service has already disappeared.
    assertNull(ServiceSearch.ipv4(Collections.singletonList(null)));
  }
}
