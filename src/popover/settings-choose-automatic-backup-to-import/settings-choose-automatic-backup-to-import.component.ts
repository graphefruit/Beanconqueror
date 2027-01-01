import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, shareSocialOutline } from 'ionicons/icons';

import { FileInfo } from '@capacitor/filesystem';
import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { Settings } from '../../classes/settings/settings';
import { BusyMarkComponent } from '../../components/ui/busy-mark/busy-mark.component';
import { ButtonHintComponent } from '../../components/ui/button-hint/button-hint.component';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import {
  isChangeBackup,
  isDeclinedBackup,
  isImportBackup,
  isMigrationBackup,
  PreImportBackupService,
} from '../../services/preImportBackup/pre-import-backup.service';
import { ShareService } from '../../services/shareService/share-service.service';
import { UIAlert } from '../../services/uiAlert';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UISettingsStorage } from '../../services/uiSettingsStorage';

/** Below 0.01 MB in kB, as a small backup would otherwise read "0MB". */
export function fileSize(bytes: number): string {
  const megabytes = bytes / 1024 / 1024;
  return megabytes < 0.01
    ? `${Math.ceil(bytes / 1024)}kB`
    : `${+megabytes.toFixed(2)}MB`;
}

/** A backup file as the list shows it. */
export interface BackupListEntry {
  file: FileInfo;
  /**
   * Translation key of the label shown instead of the name, for backups
   * written before the data updates or of a restore declined at start-up.
   */
  titleKey: string | undefined;
  /** Translation key of a line that says what sets the backup apart. */
  hintKey: string | undefined;
  /** The internal backup, replaced after every change. */
  latest: boolean;
  size: string;
  /** Day in the format of the settings and time, in local time. */
  date: string;
}

export function backupListEntry(
  _file: FileInfo,
  _latest: boolean,
  _dateFormat: string,
): BackupListEntry {
  return {
    file: _file,
    titleKey: isMigrationBackup(_file.name)
      ? 'BACKUP_BEFORE_DATA_UPDATE'
      : isDeclinedBackup(_file.name)
        ? 'BACKUP_DECLINED_AT_START'
        : isChangeBackup(_file.name)
          ? 'BACKUP_BEFORE_CHANGE'
          : isImportBackup(_file.name)
            ? 'START_DATA.BEFORE_IMPORT'
            : undefined,
    hintKey: isDeclinedBackup(_file.name)
      ? 'START_DATA.DECLINED_HINT'
      : undefined,
    latest: _latest,
    size: fileSize(_file.size),
    date: moment(_file.mtime).format(`${_dateFormat} HH:mm`),
  };
}

@Component({
  selector: 'app-settings-choose-automatic-backup-to-import',
  templateUrl: './settings-choose-automatic-backup-to-import.component.html',
  styleUrl: './settings-choose-automatic-backup-to-import.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    FormsModule,
    TranslatePipe,
    BusyMarkComponent,
    ButtonHintComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonContent,
    IonList,
    IonRadioGroup,
    IonItem,
    IonRadio,
    IonLabel,
    IonButton,
    IonIcon,
  ],
})
export class SettingsChooseAutomaticBackupToImportComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly preImportBackup = inject(PreImportBackupService);
  private readonly shareService = inject(ShareService);
  private readonly uiAlert = inject(UIAlert);

  public static POPOVER_ID = 'choose-automatic-backup-to-import-popover';

  // Set through the componentProps of the modal.
  /** The name of the backup chosen when the list opens. */
  public readonly chosen = input<string>();
  /** Translation key of what the import does to the current data. */
  public readonly hintKey = input<string>();

  public readonly importChoosenURI = signal('');

  private readonly settings: Settings = this.uiSettingsStorage.getSettings();
  private readonly backupFiles = resource({
    loader: () => this.listBackupFiles(),
  });
  /** Only once it is over the page can say that there is none. */
  protected readonly listing = this.backupFiles.isLoading;
  /** None while they are listed. */
  public readonly foundBackupFiles = computed(() =>
    this.backupFiles.hasValue() ? this.backupFiles.value() : [],
  );

  constructor() {
    addIcons({ chevronBackOutline, shareSocialOutline });
    // The reader starts at the title, as on the other pages of the start.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    focusAfterRender(inject(Injector), () =>
      host.querySelector<HTMLElement>('h1'),
    );
  }

  private async listBackupFiles(): Promise<BackupListEntry[]> {
    // Replaced after every change, so normally the newest data comes first.
    const internalBackup =
      await this.uiFileHelper.statInternalFile('Beanconqueror.zip');
    const files = [
      // Logged by the file helper; the other backups are still offered.
      ...(await this.uiFileHelper
        .listAutomaticBackupFiles()
        .catch((): FileInfo[] => [])),
      // Saved before each import. They are in the app data directory, which
      // the file picker of the import cannot open on Android.
      ...(await this.preImportBackup.list()),
    ].sort((a: FileInfo, b: FileInfo) => {
      return b.mtime - a.mtime;
    });
    const entries = (internalBackup ? [internalBackup, ...files] : files).map(
      (_file) =>
        backupListEntry(
          _file,
          _file === internalBackup,
          this.settings?.date_format,
        ),
    );
    const chosen = entries.find((_entry) => _entry.file.name === this.chosen());
    if (chosen && this.importChoosenURI() === '') {
      this.importChoosenURI.set(chosen.file.uri);
    }
    return entries;
  }

  /** Lets the user keep the backup at `_uri` outside the app, for example in a cloud. */
  public async share(_uri: string): Promise<void> {
    if (!(await this.shareService.shareStoredFile(_uri))) {
      await this.uiAlert.showMessage(
        'BACKUP_NOT_SHARED',
        undefined,
        undefined,
        true,
      );
    }
  }

  /** Back without a choice. */
  public async close() {
    void this.modalController.dismiss(
      {
        choosenURI: '',
      },
      undefined,
      SettingsChooseAutomaticBackupToImportComponent.POPOVER_ID,
    );
  }

  public async finish() {
    void this.modalController.dismiss(
      {
        choosenURI: this.importChoosenURI(),
      },
      undefined,
      SettingsChooseAutomaticBackupToImportComponent.POPOVER_ID,
    );
  }
}
