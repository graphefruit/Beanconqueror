import { TestBed } from '@angular/core/testing';

import { Clipboard } from '@capacitor/clipboard';
import { CameraPreview } from '@capgo/camera-preview';

import { SCAN_PLUGINS } from '../scan-plugins';

describe('SCAN_PLUGINS', () => {
  it('are the camera preview and the clipboard of the app', () => {
    expect(TestBed.inject(SCAN_PLUGINS)).toEqual({
      camera: CameraPreview,
      clipboard: Clipboard,
    });
  });
});
