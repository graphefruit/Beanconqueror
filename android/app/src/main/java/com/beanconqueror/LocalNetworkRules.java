package com.beanconqueror;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.util.Locale;

/** When Android wants the permission for the local network, and for which addresses. */
final class LocalNetworkRules {
  /** Android 17: enforced where both the phone and the target SDK of the app have reached it. */
  private static final int ENFORCED_SINCE = 37;

  private LocalNetworkRules() {}

  static boolean enforced(int sdk, int targetSdk) {
    return sdk >= ENFORCED_SINCE && targetSdk >= ENFORCED_SINCE;
  }

  /** Names only the local network knows; asking for them already needs the permission. */
  static boolean isLocalName(String host) {
    String name = host.toLowerCase(Locale.ROOT);
    return name.endsWith(".local") || !(name.contains(".") || name.contains(":"));
  }

  static boolean isLocal(InetAddress address) {
    return address.isSiteLocalAddress() || address.isLinkLocalAddress() || isUniqueLocal(address);
  }

  /** fc00::/7, the private addresses of IPv6, which isSiteLocalAddress() does not know. */
  private static boolean isUniqueLocal(InetAddress address) {
    return address instanceof Inet6Address && (address.getAddress()[0] & 0xfe) == 0xfc;
  }
}
