import { inject, Service } from '@angular/core';

import { ModalController, Platform } from '@ionic/angular';

import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslateService } from '@ngx-translate/core';

import { GraphAddComponent } from '../app/graph-section/graph/graph-add/graph-add.component';
import { GraphDetailComponent } from '../app/graph-section/graph/graph-detail/graph-detail.component';
import { GraphEditComponent } from '../app/graph-section/graph/graph-edit/graph-edit.component';
import { Brew } from '../classes/brew/brew';
import { Graph } from '../classes/graph/graph';
import { IGraph } from '../interfaces/graph/iGraph';
import { DeepReadonly } from '../stores/core/read-only';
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

  public async editGraph(_graph: Graph) {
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

  public async chooseGraph(): Promise<any> {
    try {
      const fileUri = await FilePicker.pickFiles({ limit: 1 });

      if (!fileUri.files || !fileUri.files[0]?.path) {
        return;
      }
      const uri = fileUri.files[0]?.path;
      const data = await this.uiFileHelper.readJSONFile(uri);
      return data;
    } catch (error) {
      this.uiLog.error('Graph file could not be read', error);
      void this.uiAlert.showMessage(
        this.translate.instant('ERROR_ON_FILE_READING'),
      );
    }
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
