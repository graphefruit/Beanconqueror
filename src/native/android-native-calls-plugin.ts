import { registerPlugin } from '@capacitor/core';

import { CopyFolderFilesOptions, FolderFileResult } from './folder-import';

export interface PickDirectoryOptions {
  /**
   * Determines if persistent permissions to the picked directory should be
   * requested. If this is not done, the access only persists until the device
   * restarts.
   */
  takePersistentPermissions?: boolean;
}

export interface FileExistsSafOptions {
  /**
   * The Android SAF Tree URI to use as the root directory to resolve the path
   * components from.
   * Use {@link BCAndroidNativeCalls.pickDirectory pickDirectory} to get a
   * suitable safTreeUri.
   */
  safTreeUri: string;

  /**
   * The path components describing the file to check the existence of.
   *
   * @example
   * // describes the path 'my/dir/and/filename.txt'
   * ['my', 'dir', 'and', 'filename.txt']
   */
  pathComponents: string[];
}

export interface CopySafFilesOptions extends CopyFolderFilesOptions {
  /** The picked folder to copy the items out of. */
  safTreeUri: string;
}

export interface CopyFileDirectoryToSafDirectoryOptions {
  /**
   * The directory URI to copy all files recursively from. This should be a
   * file: URI and the directory should already exist.
   */
  fromDirectoryUri: string;

  /**
   * The Android SAF Tree URI to copy all files recursively to.
   * Use {@link BCAndroidNativeCalls.pickDirectory pickDirectory} to get a
   * suitable safTreeUri.
   */
  toSafTreeUri: string;
}

export interface GeminiNanoGenerateOptions {
  /**
   * The prompt to send to the on-device model.
   */
  prompt: string;

  /**
   * System-level instructions that take priority over the prompt content.
   */
  instructions?: string;

  /** Milliseconds after which the generation is cancelled. */
  timeoutMs?: number;
}

/** What the scale search may use; Android only. */
export interface BluetoothPermissions {
  /** ACCESS_FINE_LOCATION up to Android 11; always true later, as the search needs none there. */
  location: boolean;
  /** BLUETOOTH and BLUETOOTH_ADMIN up to Android 11, BLUETOOTH_SCAN and BLUETOOTH_CONNECT later. */
  bluetooth: boolean;
  /**
   * Whether Android still shows a question for what is missing; older versions
   * of the plugin do not tell.
   */
  askable?: boolean;
}

export interface BCAndroidNativeCalls {
  /**
   * Start a directory picker for a directory that the application will then
   * get access to. Depending on the options, the access will be short-lived
   * or permanent.
   */
  pickDirectory(options: PickDirectoryOptions): Promise<{ safTreeUri: string }>;

  /**
   * Check whether the file identified by the given options exists in a SAF
   * content provider.
   */
  fileExistsSaf(options: FileExistsSafOptions): Promise<{ exists: boolean }>;

  /**
   * Copies the items out of the picked folder into the folder `to`, each
   * folder of it listed once.
   */
  copySafFiles(
    options: CopySafFilesOptions,
  ): Promise<{ results: FolderFileResult[] }>;

  /**
   * Move an internal File-based directory to a SAF directory. Note that the
   * internal directory contents will be deleted!
   */
  moveFileDirectoryToSafDirectory(
    options: CopyFileDirectoryToSafDirectoryOptions,
  ): Promise<void>;

  /**
   * Paint the area behind the WebView, visible beside a display cutout, and
   * the navigation bar of the window in the given #rrggbb colour.
   */
  setBackgroundColor(options: { color: string }): Promise<void>;

  /** The time of a long press in ms, as the accessibility settings set it. */
  longPressTimeout(): Promise<{ value: number }>;

  /**
   * Get the availability of Gemini Nano on this device, as ML Kit's
   * FeatureStatus; `unavailable` also when the device cannot tell.
   */
  geminiNanoStatus(): Promise<{
    status: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  }>;

  /**
   * Start the download of the Gemini Nano model through AICore; resolves once
   * it has started, the progress shows in `geminiNanoStatus`.
   */
  geminiNanoDownload(): Promise<void>;

  /**
   * Generate a complete text response with the on-device Gemini Nano model.
   */
  geminiNanoGenerate(
    options: GeminiNanoGenerateOptions,
  ): Promise<{ text: string }>;

  checkBluetoothPermissions(): Promise<BluetoothPermissions>;

  /**
   * Shows the system dialog for the permission unless it is granted or denied for good. Up to
   * Android 11 Bluetooth is granted on install and nothing is asked.
   */
  requestBluetoothPermissions(options: {
    permission: keyof BluetoothPermissions;
  }): Promise<BluetoothPermissions>;
}

const AndroidNativeCalls = registerPlugin<BCAndroidNativeCalls>(
  'BCAndroidNativeCalls',
);

export { AndroidNativeCalls };
