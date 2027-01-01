import { DestroyRef, inject, signal } from '@angular/core';

import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { CameraPreview } from '@capgo/camera-preview';

import { sleep } from '../../../classes/devices';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { CAMERA_PLACE } from './camera-place';

type Preview = Pick<
  typeof CameraPreview,
  'start' | 'stop' | 'addListener' | 'setPreviewSize'
>;

/** Only an iPhone or an iPad has it. */
export const hasLiveCamera = (): boolean => Capacitor.getPlatform() === 'ios';

/** Until the element stands where it stays. */
const PLACED_MS = 1000;
const SETTLED_MS = 250;
const RESIZED_MS = 500;

/**
 * The camera beside the graph of a live view. The phone lays its picture over the page, at the
 * place of an element that the view shows while `isOn`. Made in an injection context, with which
 * it ends; a view that closes before that stops it.
 */
export class LiveCamera {
  private readonly log = inject(UILog);
  private readonly toast = inject(UIToast);

  /** It starts a second after its element is shown. */
  public readonly isOn = signal(false);
  private placed: ReturnType<typeof setTimeout> | undefined;
  /** The phone can ask somebody first whether it may, and stops nothing that still starts. */
  private phone: 'idle' | 'starts' | 'shows' = 'idle';
  private resized: PluginListenerHandle | undefined;
  /** Its element moves as the numbers beside the graph go or come. */
  private moved: ResizeObserver | undefined;

  /** @param preview the plugin, whose methods a test cannot replace */
  constructor(private readonly preview: Preview = CameraPreview) {
    inject(DestroyRef).onDestroy(() => void this.stop());
  }

  public async toggle(): Promise<void> {
    if (this.isOn()) {
      await this.stop();
    } else {
      this.isOn.set(true);
      this.placed = setTimeout(() => void this.start(), PLACED_MS);
    }
  }

  /** One that still starts ends as soon as it has. */
  public async stop(): Promise<void> {
    clearTimeout(this.placed);
    if (this.phone === 'shows') {
      await this.end();
    }
    this.isOn.set(false);
  }

  /** One that does not stop is logged. */
  private async end(): Promise<void> {
    const { resized } = this;
    this.resized = undefined;
    this.moved?.disconnect();
    this.moved = undefined;
    this.phone = 'idle';
    try {
      await resized?.remove();
      await this.preview.stop();
    } catch (error) {
      this.log.error('Camera could not be stopped', error);
    }
  }

  /** One that does not start is reported. */
  private async start(): Promise<void> {
    if (this.phone !== 'idle') {
      return;
    }
    this.phone = 'starts';
    try {
      // Where the view has gone meanwhile there is none, which is reported as well.
      const box = boxOf(document.getElementById(CAMERA_PLACE));
      await this.preview.start({
        disableAudio: true,
        parent: CAMERA_PLACE,
        position: 'front',
        toBack: false,
        ...(Capacitor.getPlatform() === 'web' ? {} : box),
      });
      this.phone = 'shows';
      this.resized = await this.preview.addListener(
        'screenResize',
        () => void this.fit(),
      );
    } catch (error) {
      this.log.error('Camera could not be started', error);
      if (this.phone === 'shows') {
        await this.end();
      }
      this.phone = 'idle';
      this.isOn.set(false);
      void this.toast.showErrorToast('CAMERA_COULD_NOT_BE_STARTED');
      return;
    }
    if (!this.isOn()) {
      await this.end();
      return;
    }
    this.moved = new ResizeObserver(() => void this.fit());
    this.moved.observe(document.getElementById(CAMERA_PLACE));
    setTimeout(() => void this.fit(), SETTLED_MS);
  }

  private async fit(): Promise<void> {
    if (!this.isOn() || Capacitor.getPlatform() === 'web') {
      return;
    }
    await sleep(RESIZED_MS);
    const place = document.getElementById(CAMERA_PLACE);
    if (!place) {
      return;
    }
    await this.preview.setPreviewSize(boxOf(place)).catch((error: unknown) => {
      this.log.error('Camera preview could not be resized', error);
    });
  }
}

function boxOf(place: HTMLElement) {
  const { x, y, width, height } = place.getBoundingClientRect();
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}
