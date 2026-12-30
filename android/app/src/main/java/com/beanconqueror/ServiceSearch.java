package com.beanconqueror;

import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.util.Collections;
import java.util.List;
import java.util.function.Consumer;

/**
 * Discovers services announced over mDNS on the local network and reports their IPv4 addresses.
 * The system does the discovery, so no multicast lock is needed. State stays on the main thread.
 */
final class ServiceSearch implements NsdManager.DiscoveryListener {
  /** Announcements usually arrive within a second or two; a sleeping Wi-Fi radio can be slower. */
  private static final long SEARCH_TIMEOUT_MS = 5000;
  /** Before Android 14, only one service can be resolved at a time. */
  private static final long RESOLVE_RETRY_MS = 100;

  private final Handler mainHandler = new Handler(Looper.getMainLooper());
  private final NsdManager nsd;
  private final Consumer<String> onFound;
  private final Runnable onFinish;
  private boolean finished;

  ServiceSearch(NsdManager nsd, Consumer<String> onFound, Runnable onFinish) {
    this.nsd = nsd;
    this.onFound = onFound;
    this.onFinish = onFinish;
  }

  void start(String type) {
    mainHandler.post(() -> {
      mainHandler.postDelayed(this::finish, SEARCH_TIMEOUT_MS);
      nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, this);
    });
  }

  private void finish() {
    if (finished) {
      return;
    }
    finished = true;
    mainHandler.removeCallbacksAndMessages(null);
    try {
      nsd.stopServiceDiscovery(this);
    } catch (IllegalArgumentException notStarted) {
      // Discovery never started, so there is nothing to stop.
    }
    onFinish.run();
  }

  @SuppressWarnings("deprecation") // The replacement requires Android 14.
  private void resolve(NsdServiceInfo service) {
    if (finished) {
      return;
    }
    nsd.resolveService(service, new NsdManager.ResolveListener() {
      @Override
      public void onServiceResolved(NsdServiceInfo resolved) {
        String address = ipv4(addresses(resolved));
        mainHandler.post(() -> {
          if (address != null && !finished) {
            onFound.accept(address);
          }
        });
      }

      @Override
      public void onResolveFailed(NsdServiceInfo failed, int error) {
        if (error == NsdManager.FAILURE_ALREADY_ACTIVE) {
          mainHandler.postDelayed(() -> resolve(service), RESOLVE_RETRY_MS);
        }
      }
    });
  }

  @SuppressWarnings("deprecation") // getHost() is all there is before Android 14.
  private static List<InetAddress> addresses(NsdServiceInfo service) {
    return Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
      ? service.getHostAddresses()
      : Collections.singletonList(service.getHost());
  }

  /** The first IPv4 address, or null if there is none; the app talks to machines over IPv4. */
  static String ipv4(List<InetAddress> addresses) {
    for (InetAddress address : addresses) {
      if (address instanceof Inet4Address) {
        return address.getHostAddress();
      }
    }
    return null;
  }

  @Override
  public void onServiceFound(NsdServiceInfo service) {
    mainHandler.post(() -> resolve(service));
  }

  @Override
  public void onStartDiscoveryFailed(String type, int error) {
    mainHandler.post(this::finish);
  }

  @Override
  public void onServiceLost(NsdServiceInfo service) {}

  @Override
  public void onDiscoveryStarted(String type) {}

  @Override
  public void onDiscoveryStopped(String type) {}

  @Override
  public void onStopDiscoveryFailed(String type, int error) {}
}
