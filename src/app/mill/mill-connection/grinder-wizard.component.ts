import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModalToken,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import { GrinderType } from '../../../classes/devices/types';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { footFlowsOf } from '../../../components/ui/page-foot/page-foot';
import { QuestionSheetComponent } from '../../../components/ui/question-sheet/question-sheet.component';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { SwitchRowComponent } from '../../../components/ui/switch-row/switch-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IMill } from '../../../interfaces/mill/iMill';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import {
  GrinderLink,
  NearbyGrinder,
} from '../../../services/grinder-link.service';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { SearchAccess } from '../../../services/search-access.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeviceState, problemOf } from '../../../stores/devices/device-state';
import { NewBurr } from '../../../stores/mills/burr-rules';
import {
  FoundGrinder,
  isGrinderOf,
  linkedGrinder,
  ownerOf,
  storedGrinder,
} from '../../../stores/mills/grinder-link-rules';
import {
  grinderWizardSteps,
  MODEL_OF_GRINDER,
} from '../../../stores/mills/grinder-view-rules';
import { MillCommands } from '../../../stores/mills/mill-commands';
import { modelPreset } from '../../../stores/mills/mill-models';
import { MillStore } from '../../../stores/mills/mill.store';
import {
  ConnectedCardComponent,
  ConnectedText,
} from '../../equipment/connected-card.component';
import {
  NearbyDevice,
  NearbyDevicesComponent,
  NearbyState,
} from '../../equipment/nearby-devices.component';
import { ReportedValuesComponent } from '../../equipment/reported-values.component';
import { askRebuilt } from '../mill-form/ask-rebuilt';
import { millDetailLink, MILLS_PATH } from '../mill-link';
import { GrinderModelComponent } from './grinder-model.component';
import { GRINDER_NEARBY_TEXTS, reportedRows } from './grinder-texts';

type Mill = DeepReadonly<IMill>;

/** The one kind of grinder that can be connected. */
const KIND = GrinderType.BOOKOO_MOTTO;

/**
 * "Connect grinder": search for the grinder over Bluetooth, connect it, and see what it
 * reports. The device belongs to the mill from which the user comes. Nothing is stored
 * before the last key; whoever leaves before that disconnects what was picked, and
 * the mill stays as it was. A page, a modal over everything, or `inPane` beside the list.
 */
@Component({
  selector: 'app-grinder-wizard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    HeaderButtonComponent,
    HeaderComponent,
    ConnectedCardComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    GrinderModelComponent,
    NearbyDevicesComponent,
    ReportedValuesComponent,
    SaveLineComponent,
    SwitchRowComponent,
    ThumbComponent,
    IonHeader,
    IonContent,
    IonFooter,
    IonIcon,
  ],
  providers: [GrinderLink],
  styleUrl: './grinder-wizard.component.scss',
  templateUrl: './grinder-wizard.component.html',
})
export class GrinderWizardComponent implements OnInit {
  private readonly link = inject(GrinderLink);
  private readonly access = inject(SearchAccess);
  private readonly devices = inject(DeviceState);
  private readonly mills = inject(MillStore).entries;
  private readonly usage = inject(BrewUsageStore);
  private readonly commands = inject(MillCommands);
  private readonly alert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly modalController = inject(ModalController);
  private readonly navController = inject(NavController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly language = appLanguage();
  private readonly text = appText();
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly routeUuid =
    inject(ActivatedRoute, { optional: true })?.snapshot.paramMap.get('uuid') ??
    undefined;

  public static readonly COMPONENT_ID = 'grinder-wizard';

  /** The mill whose grinder it is; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);
  /** Beside the list of the mills instead of over everything; it ends with `closed`. */
  public readonly inPane = input(false, { transform: booleanAttribute });
  /** The mill was added just now: it offers to connect it later. */
  public readonly isNew = input(false, { transform: booleanAttribute });
  /** Whether a grinder was connected. */
  public readonly closed = output<boolean>();

  private readonly millUuid = computed(
    () => this.uuid() ?? this.routeUuid ?? '',
  );
  protected readonly mill = computed(() =>
    this.mills().find((mill) => mill.config.uuid === this.millUuid()),
  );
  protected readonly millName = computed(() => this.mill()?.name ?? '');
  protected readonly brews = computed(() =>
    this.usage.storedBrewsOf('mill', this.millUuid()),
  );

  protected readonly model = MODEL_OF_GRINDER[KIND];
  protected readonly kindName = modelPreset(this.model)?.name ?? '';
  /** As the mill was when the wizard opened, so storing the model takes no step away. */
  protected readonly steps = linkedSignal<
    Mill | undefined,
    ReturnType<typeof grinderWizardSteps>
  >({
    source: this.mill,
    computation: (mill, previous) =>
      previous?.source ? previous.value : grinderWizardSteps(mill),
  });
  protected readonly asksForModel = computed(() =>
    this.steps().includes('type'),
  );
  protected readonly index = signal(0);
  protected readonly step = computed(() => this.steps()[this.index()]);
  protected readonly isFirst = computed(() => this.index() === 0);
  protected readonly headLines = computed(() =>
    this.step() === 'type' || this.millName() === this.kindName
      ? []
      : [[this.kindName]],
  );

  protected readonly nearbyTexts = GRINDER_NEARBY_TEXTS;
  protected readonly search = () => this.link.search();
  protected readonly waitsFor = () => this.link.ready();
  protected readonly ownerNote = computed(() => {
    const ownerOfDevice = this.ownerOfDevice();
    return (device: NearbyDevice): string => {
      const name = ownerOfDevice(device)?.name;
      return name === undefined ? '' : this.text('GRINDER.OWNED_BY', { name });
    };
  });
  private readonly ownerOfDevice = computed(() => {
    const mills = this.mills();
    const uuid = this.millUuid();
    return (device: NearbyDevice) => ownerOf(mills, device, uuid);
  });

  /** The grinder picked from the search, as it would be stored. */
  private readonly device = signal<FoundGrinder | undefined>(undefined);
  protected readonly deviceName = computed(() => {
    const device = this.device();
    return device?.bluetoothName || device?.bluetoothId || '';
  });
  /** `silent` also where it was connected and is not any more. */
  protected readonly standing = computed((): NearbyState => {
    const device = this.device();
    if (!device) {
      return 'none';
    }
    const connected = this.link.connected();
    if (
      connected &&
      isGrinderOf(
        { connectedMillDevice: linkedGrinder(device, undefined) },
        connected,
      )
    ) {
      return 'connected';
    }
    const search = this.devices.grinderSearch();
    // Before the last step there is none only while the app is in the background.
    const isConnecting = search
      ? search.state === 'searching'
      : this.step() === 'connect';
    return isConnecting ? 'connecting' : 'silent';
  });
  /** What of the phone keeps it from being connected, once the user has asked for it. */
  protected readonly stoppedBy = computed(() => {
    const search = this.devices.grinderSearch();
    const problem =
      this.standing() === 'silent' ? search && problemOf(search) : undefined;
    return problem && this.access.told(problem);
  });
  /** Once it was connected the key tries again; it does not search. */
  private readonly lostText = computed(() => {
    const { text } = this.stoppedBy() ?? { text: 'GRINDER.LOST_TEXT' };
    return text === 'BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON'
      ? 'GRINDER.LOST_BLUETOOTH_OFF'
      : text;
  });
  protected readonly said = computed((): ConnectedText => {
    const device = this.deviceName();
    switch (this.standing()) {
      case 'connected':
        return {
          title: this.connectedText(),
          text: device,
          sign: 'done',
        };
      case 'connecting':
        return {
          title: this.text('GRINDER.CONNECTING_TO', { name: device }),
          text: '',
          sign: 'busy',
        };
      default:
        return {
          title: this.text(
            this.stoppedBy()?.title ?? 'MACHINE_CONNECT.LOST_TITLE',
          ),
          text: this.text(this.lostText()),
          sign: 'warning',
        };
    }
  });
  protected readonly report = computed(() =>
    reportedRows(
      (this.standing() === 'connected' && this.devices.grinder()?.reading()) ||
        {},
      this.text,
      this.language(),
    ),
  );

  /** What the device had before, at whichever mill, until the user sets it. */
  protected readonly staysConnected = linkedSignal(() => {
    const device = this.device();
    if (!device) {
      return true;
    }
    const identity = { id: device.bluetoothId, name: device.bluetoothName };
    const mill = this.mill();
    const known =
      mill && isGrinderOf(mill, identity)
        ? mill
        : this.ownerOfDevice()(identity);
    return linkedGrinder(device, storedGrinder(known)).stayConnected;
  });
  protected readonly saving = signal(false);
  private isSaved = false;
  private isResting = false;
  /** The grinder that this mill had connected before the wizard opened. */
  private idBefore?: string;

  private readonly nearby = viewChild(NearbyDevicesComponent);
  protected readonly head = viewChild(DetailHeadComponent);
  private readonly content = viewChild.required(IonContent);
  private readonly footLine = viewChild<unknown, ElementRef<HTMLElement>>(
    'footLine',
    { read: ElementRef },
  );
  protected readonly hasFoot = computed(
    () => this.step() === 'done' || this.isNew(),
  );
  protected readonly footFlows = footFlowsOf(
    () => this.footLine()?.nativeElement,
    true,
  );

  public constructor() {
    addIcons({
      bluetoothOutline,
      chevronBackOutline,
      chevronForwardOutline,
      closeOutline,
    });
    closeWhenGone(this.mill, () => this.leave(false));
    // Each step starts with its heading, so a screen reader starts there too.
    effect(() => {
      this.step();
      this.focusTitle();
    });
    // The grinder pressed in the search has told its values: the last step.
    effect(() => {
      if (this.standing() === 'connected' && this.step() === 'connect') {
        untracked(() => {
          this.next();
          this.announcer.announce(this.connectedText());
        });
      }
    });
    // However the wizard ends, also with Back of the phone.
    inject(DestroyRef).onDestroy(() => {
      if (!this.isSaved) {
        this.letGo();
        if (this.isNew()) {
          void this.toast.showInfoToast('GRINDER.LATER_DONE');
        }
      }
    });
  }

  public ngOnInit(): void {
    const mill = this.mill();
    this.link.open(this.millUuid());
    const connected = this.link.connected();
    if (mill && connected && isGrinderOf(mill, connected)) {
      this.idBefore = connected.id;
    }
  }

  /** Opens the wizard over everything; resolves whether a grinder was connected. */
  public static async open(
    modalController: ModalController,
    props: { readonly uuid: string; readonly isNew?: boolean },
  ): Promise<boolean> {
    const modal = await modalController.create({
      component: GrinderWizardComponent,
      id: GrinderWizardComponent.COMPONENT_ID,
      componentProps: { ...props },
    });
    await modal.present();
    const { role } = await modal.onWillDismiss();
    return role === 'done';
  }

  public ionViewWillEnter(): void {
    this.comeBack();
  }

  public ionViewDidLeave(): void {
    this.rest();
  }

  /** The page with the wizard is left: nothing searches or stays connected behind it. */
  public rest(): void {
    if (this.isSaved || this.isResting) {
      return;
    }
    this.isResting = true;
    this.nearby()?.rest();
    this.disconnectPicked();
    this.link.close();
  }

  /** The user is back at the wizard. */
  public comeBack(): void {
    if (!this.isResting) {
      return;
    }
    this.isResting = false;
    this.link.open(this.millUuid());
    this.nearby()?.comeBack();
    this.reconnect();
  }

  protected next(): void {
    this.index.update((index) => Math.min(index + 1, this.steps().length - 1));
    void this.content().scrollToTop();
  }

  protected back(): void {
    if (this.isFirst()) {
      void this.leave(false);
      return;
    }
    this.letGo();
    this.index.update((index) => index - 1);
  }

  /** One of the grinders found was pressed. */
  protected async pick(found: NearbyGrinder): Promise<void> {
    const owner = this.ownerOfDevice()(found);
    if (owner && !(await this.takesFrom(owner, found))) {
      return;
    }
    this.device.set({
      type: found.type,
      bluetoothId: found.id,
      bluetoothName: found.name,
    });
    this.reconnect();
    // The question has taken the focus from the search.
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>('.cancel'),
    );
  }

  /** Asks whether the device is to leave the mill that has it; that happens only in the end. */
  private async takesFrom(owner: Mill, device: NearbyDevice): Promise<boolean> {
    const answer = await QuestionSheetComponent.ask(
      this.modalController,
      {
        title: this.text('GRINDER.OWNED_TITLE'),
        text: this.text('GRINDER.OWNED_TEXT', {
          device: device.name || device.id,
          mill: owner.name,
        }),
        answers: [
          {
            answer: 'take',
            text: this.text('GRINDER.TAKE_HERE'),
            isMain: true,
          },
          { answer: 'cancel', text: this.text('CANCEL'), isQuiet: true },
        ],
      },
      { tablet: this.tablet() },
    );
    return answer === 'take';
  }

  protected reconnect(): void {
    const device = this.device();
    if (device) {
      void this.link.pick(device);
    }
  }

  /** The button in the last step, which the connection takes away. */
  protected tryAgain(): void {
    this.reconnect();
    this.focusTitle();
  }

  /** It is no longer the one to connect. */
  protected letGo(): void {
    this.disconnectPicked();
    this.device.set(undefined);
  }

  /** What the mill had connected before stays so. */
  private disconnectPicked(): void {
    const device = this.device();
    if (device && device.bluetoothId !== this.idBefore) {
      this.link.leave();
    }
  }

  protected async leave(isConnected: boolean): Promise<void> {
    this.closed.emit(isConnected);
    if (this.hostModal) {
      await this.hostModal.dismiss(undefined, isConnected ? 'done' : 'cancel');
    } else if (!this.inPane()) {
      const uuid = this.mill()?.config.uuid;
      await this.navController.navigateBack(
        uuid ? millDetailLink(uuid) : MILLS_PATH,
      );
    }
  }

  /** Stores the device at the mill, and its model where the user wants that; then it closes. */
  protected async done(withModel: boolean): Promise<void> {
    const mill = this.mill();
    const device = this.device();
    if (this.saving() || !mill || !device) {
      return;
    }
    this.saving.set(true);
    const isStored = await this.store(mill, device, withModel);
    this.saving.set(false);
    if (isStored) {
      this.isSaved = true;
      await this.leave(true);
    }
  }

  private async store(
    mill: Mill,
    device: FoundGrinder,
    withModel: boolean,
  ): Promise<boolean> {
    const model = withModel ? this.model : undefined;
    const rebuilt = model ? await this.askRebuilt(mill, model) : null;
    if (rebuilt === undefined) {
      return false;
    }
    const isStored = await storedOrReported(this.alert, () =>
      this.commands.connectGrinder(
        mill.config.uuid,
        { ...device, stayConnected: this.staysConnected() },
        model,
        rebuilt ?? undefined,
      ),
    );
    if (isStored && model) {
      void this.offerModelBack(mill, model, rebuilt ?? undefined);
    } else if (isStored) {
      void this.toast.showInfoToast('GRINDER.DONE');
    }
    return isStored;
  }

  private askRebuilt(
    mill: Mill,
    model: string,
  ): Promise<NewBurr | null | undefined> {
    return askRebuilt(
      this.modalController,
      {
        tablet: this.tablet(),
        language: this.language(),
        text: this.text,
      },
      { mill, brews: this.brews(), scale: modelPreset(model).grind_scale },
    );
  }

  private async offerModelBack(
    before: Mill,
    model: string,
    rebuilt: NewBurr | undefined,
  ): Promise<void> {
    const isAsked = await this.toast.showActionToast(
      'GRINDER.DONE_MODEL',
      'GRINDER.MODEL_UNDO',
    );
    if (
      isAsked &&
      (await storedOrReported(this.alert, () =>
        this.commands.takeModelBack(before.config.uuid, before, model, rebuilt),
      ))
    ) {
      void this.toast.showInfoToast('GRINDER.MODEL_UNDONE');
    }
  }

  private connectedText(): string {
    return this.text('PREPARATION_MACHINE_CONNECTED', { name: this.kindName });
  }

  protected focusTitle(): void {
    focusAfterRender(this.injector, () =>
      document.getElementById('grinder-wizard-title'),
    );
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
  }
}

export default GrinderWizardComponent;
