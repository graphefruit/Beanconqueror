export enum MILL_ACTION {
  DETAIL = 'DETAIL',
  EDIT = 'EDIT',
  DELETE = 'DELETE',
  ARCHIVE = 'ARCHIVE',
  UNARCHIVE = 'UNARCHIVE',
  PHOTO_GALLERY = 'PHOTO_GALLERY',
  SHOW_BREWS = 'SHOW_BREWS',
  CHANGE_BURRS = 'CHANGE_BURRS',
  MERGE = 'MERGE',
  SPLIT = 'SPLIT',
  /** The wizard for its Bluetooth grinder. */
  CONNECT_GRINDER = 'CONNECT_GRINDER',
  /** The page of its Bluetooth grinder, which looks for it at once. */
  RECONNECT_GRINDER = 'RECONNECT_GRINDER',
  GRINDER_SETTINGS = 'GRINDER_SETTINGS',
}
