import {
  DOCUMENT,
  effect,
  inject,
  InjectionToken,
  Injector,
  Service,
  signal,
} from '@angular/core';

import { Device } from '@capacitor/device';

import {
  DeviceHardware,
  fastDevice,
  overlayBlur,
} from '../../stores/settings/display-rules';
import { ReducedMotion } from '../a11y/reduced-motion.service';

/** Attribute on the document element that picks the backdrop in bq-tokens.scss. */
export const OVERLAY_BLUR_ATTRIBUTE = 'data-overlay-blur';

/** Reads the hardware once; replaced in unit tests. */
export const DEVICE_HARDWARE = new InjectionToken<
  () => Promise<DeviceHardware>
>('DEVICE_HARDWARE', {
  providedIn: 'root',
  factory: () => async () => {
    const info = await Device.getInfo();
    const nav = navigator as Navigator & { deviceMemory?: number };
    return {
      platform: info.platform,
      osVersion: info.osVersion,
      cores: nav.hardwareConcurrency,
      memoryGb: nav.deviceMemory,
    };
  },
});

/**
 * Picks the backdrop behind sheets, dialogs and alerts: a blur on fast devices,
 * a darker backdrop without blur on slow ones (dropped frames on the Pixel 2
 * XL) and whenever the app moves less. Until the hardware is read, overlays keep
 * the plain backdrop.
 */
@Service()
export class OverlayBackdrop {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly readHardware = inject(DEVICE_HARDWARE);
  private readonly reducedMotion = inject(ReducedMotion);
  private readonly injector = inject(Injector);
  private readonly fast = signal<boolean | undefined>(undefined);

  public start(): void {
    this.readHardware().then(
      (hardware) => this.fast.set(fastDevice(hardware)),
      () => this.fast.set(false),
    );
    effect(
      () => {
        const fast = this.fast();
        if (fast !== undefined) {
          this.root.setAttribute(
            OVERLAY_BLUR_ATTRIBUTE,
            String(overlayBlur(fast, this.reducedMotion.on())),
          );
        }
      },
      { injector: this.injector },
    );
  }
}
