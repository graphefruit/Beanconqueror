import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Input,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { thermometerOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { Bean } from '../../../classes/bean/bean';
import { Config } from '../../../classes/objectConfig/objectConfig';
import { Settings } from '../../../classes/settings/settings';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { ThumbnailService } from '../../../services/thumbnail/thumbnail.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { splitBean } from '../../../stores/beans/bean-split-rules';

@Component({
  selector: 'app-bean-popover-unfreeze',
  templateUrl: './bean-popover-unfreeze.component.html',
  styleUrls: ['./bean-popover-unfreeze.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    IonIcon,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonCard,
    IonList,
    IonItem,
    IonLabel,
    IonInput,
    IonRange,
    RangeNameDirective,
    IonCheckbox,
  ],
})
export class BeanPopoverUnfreezeComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  readonly uiHelper = inject(UIHelper);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiToast = inject(UIToast);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly thumbnailService = inject(ThumbnailService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static COMPONENT_ID = 'bean-popover-unfreeze';
  @Input() public bean: Bean;

  public unfreezeWeight: number;
  public maxWeight: number;
  public settings: Settings;
  public copyAttachments: boolean = false;
  public quality: number = 100;
  public maxMB: number = 0.5;

  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
    addIcons({ thermometerOutline });
  }

  public ngOnInit() {
    this.maxWeight = this.bean.weight;
    this.unfreezeWeight = this.maxWeight;
  }

  public async dismiss(): Promise<void> {
    this.modalController.dismiss(
      undefined,
      undefined,
      BeanPopoverUnfreezeComponent.COMPONENT_ID,
    );
  }

  public pinFormatter(value: number) {
    return `${value}`;
  }

  public pinFormatterMB(value: any) {
    const parsedFloat = parseFloat(value);
    if (isNaN(parsedFloat)) {
      return `${0}`;
    }
    const newValue = +parsedFloat.toFixed(2);
    return `${newValue}`;
  }

  private async saveBase64Photo(base64: string): Promise<string> {
    let ending = '.jpg';
    if (base64.indexOf('data:image/png;base64,') > -1) {
      ending = '.png';
    }
    const fileName = await this.uiFileHelper.generateInternalPath(
      'photo',
      ending,
    );
    const fileUri = await this.uiFileHelper.writeInternalFileFromBase64(
      base64,
      fileName,
    );
    return fileUri.path;
  }

  public async save() {
    if (this.unfreezeWeight <= 0 || this.unfreezeWeight > this.maxWeight) {
      return;
    }

    if (this.unfreezeWeight === this.maxWeight) {
      // Unfreeze whole bag. A copy: the bean of this dialog changes only once
      // it is stored.
      const unfrozen: Bean = this.uiHelper.cloneData(this.bean);
      unfrozen.unfrozenDate = moment(new Date()).toISOString();
      if (
        !(await storedOrReported(this.uiAlert, () =>
          this.uiBeanStorage.update(unfrozen),
        ))
      ) {
        return;
      }
      this.bean.unfrozenDate = unfrozen.unfrozenDate;
      this.uiToast.showInfoToast('TOAST_BEAN_UNFROZEN_SUCCESSFULLY');
    } else {
      await this.uiAlert.showLoadingSpinner();
      // Partial unfreeze. The group, the part and the rest of the bag are
      // stored with one save, so the bag never loses or keeps the weight of
      // a part alone. A copy: the bean of this dialog changes only once all
      // is stored.
      const original: Bean = this.uiHelper.cloneData(this.bean);
      if (!original.frozenGroupId) {
        original.frozenGroupId = crypto.randomUUID();
      }

      const newBean: Bean = this.uiHelper.cloneData(original);

      // Update new bean properties
      newBean.frozenId = this.uiBeanHelper.generateFrozenId();
      newBean.unfrozenDate = moment(new Date()).toISOString();
      newBean.attachments = [];
      // It retains frozenDate, frozenGroupId from the clone

      const split = splitBean(
        {
          weight: this.bean.weight,
          cost: this.bean.cost,
          greenWeight: this.bean.bean_roast_information?.green_bean_weight,
        },
        [this.unfreezeWeight],
      );
      newBean.weight = split.bags[0].weight;
      newBean.cost = split.bags[0].cost;

      // Copy attachments logic
      let copied = true;
      if (
        this.copyAttachments &&
        this.bean.attachments &&
        this.bean.attachments.length > 0
      ) {
        const copyAttachmentsBase64: Array<string> = [];
        for await (let attachment of this.bean.attachments) {
          try {
            const filePath = attachment;
            if (filePath) {
              // Read the attachment file as base64 string for later copying
              let fileBase64 =
                await this.uiFileHelper.readInternalFileAsBase64(filePath);
              let type = 'image/jpeg';
              if (filePath.indexOf('.png') > -1) {
                // If the file is a jpg, we need to convert it to a png
                type = 'image/png';
              }
              fileBase64 = 'data:' + type + ';base64,' + fileBase64;

              await new Promise(async (resolve) => {
                const img = new Image();
                const maxSizeInMB = this.maxMB;
                const maxSizeInBytes = maxSizeInMB * 1024 * 1024;
                img.onload = () => {
                  const canvas = document.createElement('canvas');
                  const ctx = canvas.getContext('2d');
                  const width = img.width;
                  const height = img.height;
                  const aspectRatio = width / height;
                  const newWidth = Math.sqrt(maxSizeInBytes * aspectRatio);
                  const newHeight = Math.sqrt(maxSizeInBytes / aspectRatio);
                  canvas.width = newWidth;
                  canvas.height = newHeight;
                  ctx.drawImage(img, 0, 0, newWidth, newHeight);
                  const imageQuality = this.quality / 10;
                  const newFileBase = canvas.toDataURL(
                    'image/jpeg',
                    imageQuality,
                  );
                  copyAttachmentsBase64.push(newFileBase);
                  resolve(undefined);
                };
                img.onerror = () => {
                  const newFileBase = fileBase64?.toString() || '';
                  if (newFileBase) {
                    copyAttachmentsBase64.push(newFileBase);
                  }
                  resolve(undefined);
                };
                img.src = fileBase64;
              });
            }
          } catch (error) {
            this.uiLog.error('Unfreeze bean - Photo not read', error);
          }
        }

        try {
          for await (let attachmentBase64 of copyAttachmentsBase64) {
            const fileUri = await this.saveBase64Photo(attachmentBase64);
            newBean.attachments.push(fileUri);
          }
        } catch (error) {
          this.uiLog.error('Unfreeze bean - Photo not copied', error);
          copied = false;
        }
      }

      newBean.config = new Config();

      original.weight = split.rest.weight;
      if (this.bean.cost) {
        original.cost = split.rest.cost;
      }

      if (
        !(await storedOrReported(this.uiAlert, async () => {
          const saved =
            copied &&
            (
              await this.uiBeanStorage.applyChanges({
                update: [original],
                add: [newBean],
              })
            ).saved;
          if (!saved) {
            // Before the message, which would wait behind the spinner.
            await this.uiAlert.hideLoadingSpinner();
          }
          return saved;
        }))
      ) {
        // Nothing was stored: the bag keeps its weight, the dialog stays open.
        for (const path of newBean.attachments) {
          await this.uiFileHelper
            .deleteInternalFile(path)
            .then(() => this.thumbnailService.deleteThumbnail(path))
            .catch(() => undefined);
        }
        return;
      }
      this.bean.frozenGroupId = original.frozenGroupId;
      this.bean.weight = original.weight;
      this.bean.cost = original.cost;

      await this.uiAlert.hideLoadingSpinner();
      this.uiToast.showInfoToast('TOAST_BEAN_PARTIALLY_UNFROZEN_SUCCESSFULLY');
    }
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.UNFREEZE,
    );

    // Reset settings filter if needed, similar to what was done before
    const settings = this.uiSettingsStorage.getSettings();
    settings.resetBeanFilter();
    await this.uiSettingsStorage.saveSettings(settings);

    this.dismiss();
  }
}
