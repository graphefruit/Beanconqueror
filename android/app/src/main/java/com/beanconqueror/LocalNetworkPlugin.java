package com.beanconqueror;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.os.Build;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.net.UnknownHostException;
import java.util.Collections;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * The local network of the phone: its private IPv4 address there, so a machine can be searched
 * in that network, and from Android 17 on the permission to talk to it. Keeps nothing.
 */
@CapacitorPlugin(
  name = "LocalNetwork",
  permissions = {
    @Permission(
      alias = LocalNetworkPlugin.ALIAS,
      strings = {Manifest.permission.ACCESS_LOCAL_NETWORK})
  })
public class LocalNetworkPlugin extends Plugin {
  static final String ALIAS = "localNetwork";
  /** The brew form waits for it; a DNS that is there answers much sooner. */
  private static final long LOOKUP_MS = 2000;

  /** What stands between the app and `host`; an address outside the local network is free. */
  @PluginMethod()
  public void access(PluginCall call) {
    String host = call.getString("host", "");
    int target = getContext().getApplicationInfo().targetSdkVersion;
    if (!LocalNetworkRules.enforced(Build.VERSION.SDK_INT, target)
      || getPermissionState(ALIAS) == PermissionState.GRANTED) {
      call.resolve(access("free"));
      return;
    }
    // Asking the DNS takes time in which no other plugin would answer.
    new Thread(() -> call.resolve(access(inLocalNetwork(host) ? state() : "free"))).start();
  }

  @PluginMethod()
  public void requestAccess(PluginCall call) {
    requestPermissionForAlias(ALIAS, call, "accessResult");
  }

  @PermissionCallback
  private void accessResult(PluginCall call) {
    if (call != null) {
      call.resolve(access(state()));
    }
  }

  /** Opens the page of the app in the system settings; resolves once the user is back. */
  @PluginMethod()
  public void openSettings(PluginCall call) {
    Intent intent = new Intent(
      Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
      Uri.fromParts("package", getContext().getPackageName(), null));
    startActivityForResult(call, intent, "settingsClosed");
  }

  @ActivityCallback
  private void settingsClosed(PluginCall call, ActivityResult result) {
    if (call != null) {
      call.resolve();
    }
  }

  private String state() {
    PermissionState state = getPermissionState(ALIAS);
    if (state == PermissionState.GRANTED) {
      return "free";
    }
    if (state == PermissionState.PROMPT) {
      return "unasked";
    }
    return state == PermissionState.DENIED ? "denied" : "refused";
  }

  /** `silent`: Bluetooth is allowed, which is the same group, so Android grants without asking. */
  private JSObject access(String state) {
    JSObject result = new JSObject();
    result.put("state", state);
    result.put(
      "silent",
      ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT)
        == PackageManager.PERMISSION_GRANTED);
    return result;
  }

  private static boolean inLocalNetwork(String host) {
    if (LocalNetworkRules.isLocalName(host)) {
      return true;
    }
    FutureTask<Boolean> lookup = new FutureTask<>(() -> resolvesToLocal(host));
    new Thread(lookup).start();
    try {
      return lookup.get(LOOKUP_MS, TimeUnit.MILLISECONDS);
    } catch (TimeoutException slow) {
      // Rather one question too many than a machine that never answers.
      return true;
    } catch (ExecutionException unknown) {
      // Nobody knows the name: the request itself tells the user.
      return false;
    } catch (InterruptedException stopped) {
      Thread.currentThread().interrupt();
      return false;
    }
  }

  private static boolean resolvesToLocal(String host) throws UnknownHostException {
    for (InetAddress address : InetAddress.getAllByName(host)) {
      if (LocalNetworkRules.isLocal(address)) {
        return true;
      }
    }
    return false;
  }

  @PluginMethod()
  public void wifiAddress(PluginCall call) {
    JSObject result = new JSObject();
    result.put("address", find());
    call.resolve(result);
  }

  /** Emits `serviceFound` for each `type` service on the local network; resolves when the search ends. */
  @PluginMethod()
  public void findServices(PluginCall call) {
    String type = call.getString("type");
    NsdManager nsd = (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
    if (type == null || nsd == null) {
      call.reject("Missing type or NSD unavailable");
      return;
    }
    new ServiceSearch(nsd, this::serviceFound, call::resolve).start(type);
  }

  private void serviceFound(String address) {
    JSObject service = new JSObject();
    service.put("address", address);
    notifyListeners("serviceFound", service);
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
