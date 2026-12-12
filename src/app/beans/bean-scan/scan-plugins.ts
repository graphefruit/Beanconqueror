import { InjectionToken } from '@angular/core';

import { Clipboard } from '@capacitor/clipboard';
import { CameraPreview } from '@capgo/camera-preview';

/** The plugins of "Scan pack"; unit tests replace them. */
export interface ScanPlugins {
  camera: Pick<
    typeof CameraPreview,
    | 'checkPermissions'
    | 'requestPermissions'
    | 'start'
    | 'stop'
    | 'startBarcodeScanner'
    | 'stopBarcodeScanner'
    | 'getSupportedFlashModes'
    | 'setFlashMode'
    | 'addListener'
  >;
  clipboard: Pick<typeof Clipboard, 'read'>;
}

export const SCAN_PLUGINS = new InjectionToken<ScanPlugins>('SCAN_PLUGINS', {
  providedIn: 'root',
  factory: () => ({ camera: CameraPreview, clipboard: Clipboard }),
});
