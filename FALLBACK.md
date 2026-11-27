# Fallback build 9.0.1

The 8.8 code (store tag `v8.8.2` plus the keyboard hotfix on `develop`), published with a
version above 9.0 so users of a broken 9.0 get it as a normal update. Only the maintainer
decides to ship it. This branch is never pushed without the maintainer.

## Patches

All of them protect against silent data loss when 8.8 runs on data that 9.0 has migrated.

1. **Backup file before every import.** Before an import replaces the data, the current data is
   written to `pre-import/Beanconqueror_pre_import_<UTC>.zip` in the app data directory, the
   same name and ZIP format as 9.0, so 9.0 lists and rotates the file. It is written under
   `.part` first and renamed when complete. If it cannot be written, nothing is imported and the
   user sees `PRE_IMPORT_BACKUP_FAILED`. No file is written when neither settings nor entries are
   stored, and none in the browser. Covers the settings import, the dummy data import and the
   restore of the internal backup at start-up (`UIExportImportHelper.importWithBackup`).
2. **Backups in the list.** "Find and import an automatic backup file" also lists
   `pre-import/Beanconqueror_pre_import_*.zip` and `pre-import/Beanconqueror_pre_migration_*.zip`,
   so the backup from before the data update to 9.0 can be restored on Android, where the file
   picker cannot open the app data directory.
3. **Credentials stay on the device.** 9.0 writes these settings empty into its files:
   `visualizer_username`, `visualizer_password`, `visualizer_url`, `cloud_ai_api_key`,
   `cloud_ai_base_url` and in `brew_by_weight_webhook` `url`, `bearerToken`, `basicUsername`,
   `basicPassword`, `customHeaderValue`. An import fills empty ones with the values stored on the
   device, as 9.0 does; values contained in the file are kept.
4. **`LAST_RESTORE` removed on start.** 8.8 changes entries without updating their change info,
   so 9.0 would take the data for an unchanged import and delete that backup first when rotating.

5. **Last automatic backups kept.** 8.8 deleted at start-up every
   `Beanconqueror_automatic_export_*` older than eight days, also the last ones 9.0 wrote when the
   data was not changed for a while. As in 9.0, the eight newest are now kept however old they
   are; files of a future day and other files are not touched.

Also on import: a file without `brew_by_weight_webhook` (from before the webhook) keeps the
webhook settings of the device instead of resetting them.

Not changed (decided by the maintainer): `DEVICE`, the deletion journal and keys are not
filtered from backups and exports, as in 8.8.2. 8.8 does not rotate the `pre-import/` files
itself: a backup is only deleted by 9.0, which knows which one it may drop. When the device is
full, the backup fails and nothing is imported, but nothing is lost.

Also: the `-weak_framework SwiftUICore` linker flag is dropped, as on the 9.0 branch, because
Xcode 27 refuses it. The app links SwiftUI only.

## Versions

|                                                     | 8.8.2 / 9.0 branch today | Fallback      |
| --------------------------------------------------- | ------------------------ | ------------- |
| Android `versionName` / `versionCode`               | 8.8.2 / 80802            | 9.0.1 / 90001 |
| iOS `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` | 8.8.2 / 1 and 3          | 9.0.1 / 4     |

Before shipping, compare with the 9.0 actually in the stores: every number must be above it.
Signature and bundle ID are unchanged. The fixed 9.0 afterwards gets the next number again
(for example 9.0.2 / 90002).

## Build and test

```sh
pnpm install --frozen-lockfile
pnpm lint                     # only the errors 8.8 already had
pnpm test                     # unit tests, including one per patch
pnpm run build
pnpm exec cap sync android && (cd android && ./gradlew assembleDebug)
pnpm exec cap sync ios        # then build and sign in Xcode as for 8.8.2
```

Device test before the beta (see DEVELOPING.md on the 9.0 branch, "Before the beta"): install
over data migrated by 9.0 on a Pixel and an iPad, both builds with the same signature. The app
starts, counts match, an import writes a file to `pre-import/`, the backup from before the data
update shows in the list and restores, credentials survive an import of a 9.0 file, and entries
added or changed here are still there after updating to the next 9.0 build.
