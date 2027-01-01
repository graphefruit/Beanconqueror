import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../../classes/brew/brewFlow';
import { StorageClass } from '../../../classes/storageClass';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { IBaristamodeBrew } from '../../../interfaces/brew/iBaristamodeBrew';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UIAlert } from '../../../services/uiAlert';
import { UIExcel } from '../../../services/uiExcel';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { BaristamodeBrewCommands } from '../../../stores/baristamode/baristamode-brew-commands';
import { ingestShot } from '../../../stores/baristamode/baristamode-brew.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { ActionsPopoverComponent } from '../../actions-popover/actions-popover.component';
import { GraphDisplayCardComponent } from '../../graph-display-card/graph-display-card.component';
import { BaristamodeBrewInformationComponent } from '../baristamode-brew-information.component';

@Component({
  selector: 'graph-display-card',
  template: '',
})
class GraphDisplayCardStubComponent {
  public readonly flowProfilePath = input<string>();
  public readonly chartHeight = input<number>();
}

function shotWith(
  fields: Partial<IBaristamodeBrew>,
): DeepReadonly<IBaristamodeBrew> {
  return ingestShot(
    JSON.stringify({ config: { uuid: 'shot', unix_timestamp: 1 }, ...fields }),
  );
}

/** Like the shot list: the card sits in an OnPush view nobody marks dirty. */
@Component({
  selector: 'onpush-host',
  imports: [BaristamodeBrewInformationComponent],
  template: '<baristamode-brew-information [brew]="shot()" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OnPushHostComponent {
  public readonly shot = signal(
    shotWith({ flow_profile: 'baristamode/shot.json', brew_time: 27 }),
  );
}

describe('BaristamodeBrewInformationComponent', () => {
  let settings: WritableSignal<Partial<ISettings>>;
  let resized: (() => void) | undefined;
  let disconnect: jasmine.Spy;
  let deleteShot: jasmine.Spy;
  let showConfirm: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let graphHelper: Record<string, jasmine.Spy>;
  let upload: jasmine.Spy;
  let openExternalWebpage: jasmine.Spy;
  let exportBrewFlowProfile: jasmine.Spy;
  let spinner: Record<string, jasmine.Spy>;

  beforeEach(() => {
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    settings = signal<Partial<ISettings>>({
      date_format: 'DD.MM.YYYY',
      brew_milliseconds: false,
      brew_milliseconds_leading_digits: 1,
      visualizer_active: false,
      visualizer_upload_automatic: false,
    });
    disconnect = jasmine.createSpy('disconnect');
    resized = undefined;
    spyOn(window, 'ResizeObserver').and.callFake(function (
      callback: ResizeObserverCallback,
    ) {
      resized = () => callback([], undefined);
      return { observe: () => undefined, disconnect } as never;
    });
    deleteShot = jasmine.createSpy('deleteShot').and.resolveTo(true);
    showConfirm = jasmine.createSpy('showConfirm').and.resolveTo('YES');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast');
    graphHelper = {
      readFlowProfile: jasmine
        .createSpy('readFlowProfile')
        .and.resolveTo({ weight: [{ actual_weight: 36 }] }),
      detailGraphRawData: jasmine
        .createSpy('detailGraphRawData')
        .and.resolveTo(),
    };
    upload = jasmine.createSpy('upload').and.resolveTo();
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    exportBrewFlowProfile = jasmine
      .createSpy('exportBrewFlowProfile')
      .and.resolveTo();
    spinner = {
      showLoadingSpinner: jasmine
        .createSpy('showLoadingSpinner')
        .and.resolveTo(),
      hideLoadingSpinner: jasmine
        .createSpy('hideLoadingSpinner')
        .and.resolveTo(),
    };
    const legacySettings = { getSettings: () => settings() };
    // The shot formats its times with the settings of the legacy storage.
    spyOn(UISettingsStorage, 'getInstance').and.returnValue(
      legacySettings as never,
    );
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: SettingsStore, useValue: { settings } },
        { provide: BaristamodeBrewCommands, useValue: { deleteShot } },
        { provide: UIGraphHelper, useValue: graphHelper },
        { provide: ModalController, useValue: {} },
        {
          provide: VisualizerService,
          useValue: { uploadBaristamodeBrewToVisualizer: upload },
        },
        {
          provide: UIAlert,
          useValue: { showConfirm, showMessage, ...spinner },
        },
        { provide: UIHelper, useValue: { openExternalWebpage } },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIExcel, useValue: { exportBrewFlowProfile } },
      ],
    });
    TestBed.overrideComponent(BaristamodeBrewInformationComponent, {
      remove: { imports: [GraphDisplayCardComponent] },
      add: { imports: [GraphDisplayCardStubComponent] },
    });
  });

  async function render(): Promise<ComponentFixture<OnPushHostComponent>> {
    const fixture = TestBed.createComponent(OnPushHostComponent);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture;
  }

  const card = (fixture: ComponentFixture<OnPushHostComponent>) =>
    fixture.debugElement.query(
      By.directive(BaristamodeBrewInformationComponent),
    ).componentInstance as BaristamodeBrewInformationComponent;

  const text = (fixture: ComponentFixture<OnPushHostComponent>) =>
    (fixture.nativeElement as HTMLElement).textContent;

  it('shows the flow graph on the second slide once the card is measured, inside an OnPush list', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('graph-display-card')).toBeNull();

    const content = element.querySelector('ion-card-content') as HTMLElement;
    const height = content.offsetHeight;
    resized();
    await fixture.whenStable();

    const graph = fixture.debugElement.query(
      By.directive(GraphDisplayCardStubComponent),
    ).componentInstance as GraphDisplayCardStubComponent;
    expect(graph.chartHeight()).toBe(height - 20);
    expect(graph.flowProfilePath()).toBe('baristamode/shot.json');
  });

  it('stops measuring when the card goes', async () => {
    const fixture = await render();

    fixture.destroy();

    expect(disconnect).toHaveBeenCalled();
  });

  it('measures nothing for a shot without a graph', async () => {
    const fixture = TestBed.createComponent(OnPushHostComponent);
    fixture.componentInstance.shot.set(shotWith({ brew_time: 27 }));
    fixture.autoDetectChanges();
    await fixture.whenStable();

    expect(resized).toBeUndefined();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('swiper-container'),
    ).toBeNull();
  });

  it('shows the graph of a shot that gets its flow profile after it is on screen', async () => {
    const fixture = TestBed.createComponent(OnPushHostComponent);
    fixture.componentInstance.shot.set(
      shotWith({ flow_profile: '', brew_time: 27 }),
    );
    fixture.autoDetectChanges();
    await fixture.whenStable();
    expect(resized).toBeUndefined();

    fixture.componentInstance.shot.set(
      shotWith({ flow_profile: 'baristamode/shot.json', brew_time: 27 }),
    );
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const content = element.querySelector('ion-card-content') as HTMLElement;
    const height = content.offsetHeight;
    resized();
    await fixture.whenStable();

    const graph = fixture.debugElement.query(
      By.directive(GraphDisplayCardStubComponent),
    ).componentInstance as GraphDisplayCardStubComponent;
    expect(graph.chartHeight()).toBe(height - 20);
    expect(graph.flowProfilePath()).toBe('baristamode/shot.json');
  });

  it('formats the brew time with the settings and follows them', async () => {
    const fixture = await render();
    expect(text(fixture)).toContain('00:27');
    expect(text(fixture)).not.toContain('00:27.0');

    settings.set({ ...settings(), brew_milliseconds: true });
    await fixture.whenStable();

    expect(text(fixture)).toContain('00:27.0');
  });

  it('shows the next shot the list hands over', async () => {
    const fixture = await render();

    fixture.componentInstance.shot.set(
      shotWith({ flow_profile: 'baristamode/shot.json', brew_time: 31 }),
    );
    await fixture.whenStable();

    expect(text(fixture)).toContain('00:31');
  });

  describe('deleting from the menu', () => {
    /** Picks "Delete" in the menu of the shot. */
    async function deleteShotFromMenu(
      fixture: ComponentFixture<OnPushHostComponent>,
    ): Promise<void> {
      spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(BREW_ACTION.DELETE);
      await card(fixture).showBrewActions({
        stopPropagation: () => undefined,
        stopImmediatePropagation: () => undefined,
      } as unknown as Event);
    }

    it('deletes the shot after the question and says so', async () => {
      const fixture = await render();

      await deleteShotFromMenu(fixture);

      expect(showConfirm).toHaveBeenCalledOnceWith(
        'DELETE_BREW_QUESTION',
        'SURE_QUESTION',
        true,
      );
      expect(deleteShot).toHaveBeenCalledOnceWith('shot');
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_BREW_DELETED_SUCCESSFULLY',
      );
    });

    it('keeps the shot on "No"', async () => {
      showConfirm.and.resolveTo('NO');
      const fixture = await render();

      await deleteShotFromMenu(fixture);

      expect(deleteShot).not.toHaveBeenCalled();
      expect(showInfoToast).not.toHaveBeenCalled();
    });

    it('tells that saving failed instead of claiming the shot was deleted', async () => {
      deleteShot.and.resolveTo(false);
      const fixture = await render();

      await deleteShotFromMenu(fixture);

      expect(showInfoToast).not.toHaveBeenCalled();
      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
    });
  });
  describe('the menu', () => {
    const event = () =>
      ({
        stopPropagation: () => undefined,
        stopImmediatePropagation: () => undefined,
      }) as unknown as Event;

    /** The names of the entries the menu shows; picks `role` from it. */
    function pickFromMenu(role?: string): jasmine.Spy {
      return spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(role);
    }

    const shown = (pick: jasmine.Spy) =>
      (
        pick.calls.mostRecent().args[1] as {
          items: { itemType: string; role: string; visible?: boolean }[];
        }
      ).items
        .filter((item) => item.itemType === 'action' && item.visible !== false)
        .map((item) => item.role);

    async function withShot(fields: Partial<IBaristamodeBrew>) {
      const fixture = await render();
      fixture.componentInstance.shot.set(
        shotWith({ flow_profile: 'baristamode/shot.json', ...fields }),
      );
      await fixture.whenStable();
      return card(fixture);
    }

    it('shows the whole menu of an uploaded shot in its order', async () => {
      const pick = pickFromMenu();

      await (
        await withShot({ customInformation: { visualizer_id: 'v1' } })
      ).showBrewActions(event());

      expect(
        (
          pick.calls.mostRecent().args[1] as {
            items: {
              itemType: string;
              role: string;
              translationKey: string;
              icon: string;
              visible?: boolean;
            }[];
          }
        ).items
          .filter((item) => item.visible !== false)
          .map((item) => [item.role, item.translationKey, item.icon]),
      ).toEqual([
        [BREW_ACTION.SHOW_GRAPH, 'SHOW_GRAPH', 'analytics-outline'],
        [BREW_ACTION.DOWNLOAD_XLSX, 'DOWNLOAD_XLSX', 'download'],
        [
          BREW_ACTION.SHOW_VISUALIZER,
          'SHOW_VISUALIZER',
          'beanconqueror-visualizer-logo',
        ],
        [
          BREW_ACTION.DELETE,
          'POPOVER_BREWS_OPTION_DELETE',
          'beanconqueror-delete',
        ],
      ]);
    });

    it('offers the manual upload with an account and without the automatic one', async () => {
      settings.set({
        ...settings(),
        visualizer_active: true,
        visualizer_upload_automatic: false,
        visualizer_username: 'user',
        visualizer_password: 'secret',
      });
      const pick = pickFromMenu(BREW_ACTION.VISUALIZER);
      const shot = await withShot({});

      await shot.showBrewActions(event());

      expect(shown(pick)).toContain(BREW_ACTION.VISUALIZER);
      expect(upload).toHaveBeenCalledOnceWith(shot.brew());
      expect(spinner.showLoadingSpinner).toHaveBeenCalledOnceWith(
        'WAIT.UPLOAD_ONE',
      );
      expect(spinner.hideLoadingSpinner).toHaveBeenCalled();
    });

    it('opens an uploaded shot on Visualizer instead of uploading it again', async () => {
      settings.set({
        ...settings(),
        visualizer_url: 'https://visualizer.example/',
        visualizer_active: true,
        visualizer_username: 'user',
        visualizer_password: 'secret',
      });
      const pick = pickFromMenu(BREW_ACTION.SHOW_VISUALIZER);

      await (
        await withShot({ customInformation: { visualizer_id: 'v1' } })
      ).showBrewActions(event());

      expect(shown(pick)).toContain(BREW_ACTION.SHOW_VISUALIZER);
      expect(shown(pick)).not.toContain(BREW_ACTION.VISUALIZER);
      expect(openExternalWebpage).toHaveBeenCalledOnceWith(
        'https://visualizer.example/shots/v1',
      );
    });

    it('shows the graph of the shot', async () => {
      pickFromMenu(BREW_ACTION.SHOW_GRAPH);

      await (await withShot({})).showBrewActions(event());

      expect(graphHelper.readFlowProfile).toHaveBeenCalledOnceWith(
        'baristamode/shot.json',
      );
      expect(graphHelper.detailGraphRawData).toHaveBeenCalledOnceWith({
        weight: [{ actual_weight: 36 }],
      });
    });

    it('exports the graph of the shot as an Excel file', async () => {
      pickFromMenu(BREW_ACTION.DOWNLOAD_XLSX);

      await (await withShot({})).showBrewActions(event());

      const flow = exportBrewFlowProfile.calls.mostRecent().args[0] as BrewFlow;
      expect(flow).toBeInstanceOf(BrewFlow);
      expect(flow.weight).toEqual([
        { actual_weight: 36 } as BrewFlow['weight'][0],
      ]);
    });

    it('does nothing when the menu is closed', async () => {
      pickFromMenu(undefined);

      await (await withShot({})).showBrewActions(event());

      expect(showConfirm).not.toHaveBeenCalled();
      expect(graphHelper.readFlowProfile).not.toHaveBeenCalled();
    });
  });
});
