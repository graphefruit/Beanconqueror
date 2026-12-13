import { inject, Service } from '@angular/core';

import { ModalController, Platform } from '@ionic/angular';

import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslateService } from '@ngx-translate/core';

import { GraphAddComponent } from '../app/graph-section/graph/graph-add/graph-add.component';
import { GraphDetailComponent } from '../app/graph-section/graph/graph-detail/graph-detail.component';
import { GraphEditComponent } from '../app/graph-section/graph/graph-edit/graph-edit.component';
import { Brew } from '../classes/brew/brew';
import { BrewFlow } from '../classes/brew/brewFlow';
import { IGraph } from '../interfaces/graph/iGraph';
import { DeepReadonly } from '../stores/core/read-only';
import {
  FlowProfileFile,
  flowProfileFromFile,
} from '../stores/graphs/graph-rules';
import { UIAlert } from './uiAlert';
import { UIFileHelper } from './uiFileHelper';
import { UILog } from './uiLog';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIGraphHelper {
  private readonly modalController = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly uiAlert = inject(UIAlert);
  private readonly translate = inject(TranslateService);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiLog = inject(UILog);

  public async addGraph() {
    const modal = await this.modalController.create({
      component: GraphAddComponent,
      id: GraphAddComponent.COMPONENT_ID,
      componentProps: {},
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async editGraph(_graph: DeepReadonly<IGraph>) {
    const editModal = await this.modalController.create({
      component: GraphEditComponent,
      componentProps: { graph: _graph },
      id: GraphEditComponent.COMPONENT_ID,
    });
    await editModal.present();
    await editModal.onWillDismiss();
  }

  public async detailGraph(_graph: DeepReadonly<IGraph>) {
    const modal = await this.modalController.create({
      component: GraphDetailComponent,
      id: GraphDetailComponent.COMPONENT_ID,
      componentProps: { graph: _graph },
    });
    await modal.present();
    await modal.onWillDismiss();
  }
  public async detailBrewGraph(_brew: Brew) {
    const modal = await this.modalController.create({
      component: GraphDetailComponent,
      id: GraphDetailComponent.COMPONENT_ID,
      componentProps: { brew: _brew },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async detailGraphRawData(_flowData: any) {
    const modal = await this.modalController.create({
      component: GraphDetailComponent,
      id: GraphDetailComponent.COMPONENT_ID,
      componentProps: { flowProfileData: _flowData },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /**
   * The content of a file the user picks; undefined when the picker was
   * closed or the file could not be read, which is reported already.
   */
  public async chooseGraph(): Promise<{ data: unknown } | undefined> {
    let path: string | undefined;
    try {
      const { files } = await FilePicker.pickFiles({ limit: 1 });
      path = files?.[0]?.path;
    } catch (error) {
      // Closing the picker rejects with this message on Android and iOS.
      if ((error as Error)?.message === 'pickFiles canceled.') {
        this.uiLog.info('No file picked', error);
      } else {
        this.uiLog.error('File picker failed', error);
        void this.uiAlert.showMessage(
          this.translate.instant('ERROR_ON_FILE_READING'),
        );
      }
      return undefined;
    }
    if (!path) {
      return undefined;
    }
    try {
      return { data: await this.uiFileHelper.readJSONFile(path) };
    } catch (error) {
      this.uiLog.error('Graph file could not be read', error);
      void this.uiAlert.showMessage(
        this.translate.instant('ERROR_ON_FILE_READING'),
      );
      return undefined;
    }
  }

  /**
   * Lets the user choose a file with a flow profile; the browser build has
   * no file system and takes a bundled profile. Resolves undefined when the
   * user picks none, and after a message when the file holds none.
   */
  public async chooseFlowProfile(): Promise<FlowProfileFile | undefined> {
    if (!this.platform.is('capacitor')) {
      const dummy = (
        await import('../assets/BeanconquerorFlowTestDataFifth.json')
      ).default;
      return { flow: dummy as BrewFlow };
    }
    const chosen = await this.chooseGraph();
    if (!chosen) {
      return undefined;
    }
    const file = flowProfileFromFile(chosen.data);
    if (!file) {
      void this.uiAlert.showMessage(
        this.translate.instant('INVALID_FILE_FORMAT'),
      );
    }
    return file;
  }

  public async saveGraph(_uuid: string, _jsonObj): Promise<string> {
    const savingPath = 'graphs/' + _uuid + '_flow_profile.json';
    await this.uiFileHelper.replaceInternalFileFromText(
      JSON.stringify(_jsonObj),
      savingPath,
    );
    return savingPath;
  }

  public async readFlowProfile(_flowProfilePath: string): Promise<any> {
    if (!this.platform.is('capacitor')) {
      return (await import('../assets/BeanconquerorFlowTestDataFourth.json'))
        .default;
    }
    if (_flowProfilePath === '') {
      throw new Error('_flowProfilePath is empty');
    }

    return this.uiFileHelper.readInternalJSONFile(_flowProfilePath);
  }
}
