package com.beanconqueror;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.Collections;

/**
 * The private IPv4 address of the phone in its Wi-Fi, so a machine can be
 * searched in that network. Reads the interfaces; needs no permission and
 * keeps nothing.
 */
@CapacitorPlugin(name = "LocalNetwork")
public class LocalNetworkPlugin extends Plugin {

  @PluginMethod()
  public void wifiAddress(PluginCall call) {
    JSObject result = new JSObject();
    result.put("address", find());
    call.resolve(result);
  }

  /** The Wi-Fi interface first; another private address only without one. */
  private static String find() {
    String other = null;
    try {
      for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
        if (!nif.isUp() || nif.isLoopback()) {
          continue;
        }
        for (InetAddress address : Collections.list(nif.getInetAddresses())) {
          if (!(address instanceof Inet4Address) || !address.isSiteLocalAddress()) {
            continue;
          }
          if (nif.getName().startsWith("wlan")) {
            return address.getHostAddress();
          }
          if (other == null) {
            other = address.getHostAddress();
          }
        }
      }
    } catch (SocketException ignored) {
      // No interfaces to read: the search asks for the address by hand.
    }
    return other;
  }
}
