import { inject, Service } from '@angular/core';

import { CapacitorCookies, CapacitorHttp } from '@capacitor/core';
import { firstValueFrom, from, timeout } from 'rxjs';

import BaristamodeBrew from '../../classes/brew/baristamodeBrew';
import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { errorSummary } from '../../classes/log/logSummary';
import { Settings } from '../../classes/settings/settings';
import { storedOrReported } from '../../classes/storedOrReported';
import { Visualizer } from '../../classes/visualizer/visualizer';
import { BaristamodeBrewCommands } from '../../stores/baristamode/baristamode-brew-commands';
import { BrewCommands } from '../../stores/brews/brew-commands';
import { FlowFiles } from '../../stores/brews/flow-files';
import { shownBurrName } from '../../stores/mills/burr-rules';
import { BrewBeanNames } from '../brewBeanNames/brew-bean-names';
import { LocalNetworkAccess } from '../local-network-access.service';
import { UIAlert } from '../uiAlert';
import { UIBrewHelper } from '../uiBrewHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';

interface SharedShot {
  brewdata?: { application?: string; brewFlow?: BrewFlow };
}

/** A request of the app itself waits for ever, and nothing closes the card over it. */
const SHARED_SHOT_TIMEOUT_MS = 30_000;

@Service()
export class VisualizerService {
  private readonly flowFiles = inject(FlowFiles);
  private readonly uiToast = inject(UIToast);
  private readonly brewCommands = inject(BrewCommands);
  private readonly baristamodeBrewCommands = inject(BaristamodeBrewCommands);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiLog = inject(UILog);
  private readonly network = inject(LocalNetworkAccess);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly beanNames = inject(BrewBeanNames);

  private async readFlowProfile(
    _brew: Brew | BaristamodeBrew,
  ): Promise<BrewFlow> {
    try {
      const jsonParsed = await this.flowFiles.read(_brew.flow_profile);

      const brewFlow: BrewFlow = new BrewFlow();
      Object.assign(brewFlow, jsonParsed);
      return brewFlow;
    } catch (ex) {
      throw new Error('Graph of the shot not read', { cause: ex });
    }
  }

  /**
   * For a shot that cannot be put together, as when its graph file is missing
   * after an import: logs why and tells the user. Returns the error to throw.
   */
  private notPutTogether(cause: unknown, showToast: boolean): Error {
    const message = 'Visualizer shot could not be put together';
    this.uiLog.error(message, cause);
    if (showToast) {
      void this.uiToast.showErrorToast('VISUALIZER.SHOT.UPLOAD_UNSUCCESSFULLY');
    }
    return new Error(message, { cause });
  }

  private getAuthHeaders(settings: Settings) {
    const username = settings.visualizer_username;
    const password = settings.visualizer_password;
    const credentials = btoa(username + ':' + password);
    return {
      Authorization: 'Basic ' + credentials,
    };
  }

  public async importShotWithSharedCode(_shareCode: string): Promise<void> {
    let errorOccured = true;
    try {
      this.uiLog.info('Get SHOT-Data from visualizer');
      const responseJSON = await this.uiAlert.withLoadingSpinner(
        () =>
          firstValueFrom(
            from(this.sharedShot(_shareCode)).pipe(
              timeout(SHARED_SHOT_TIMEOUT_MS),
            ),
          ),
        'WAIT.BREW',
      );
      const isArrayResp = Array.isArray(responseJSON);
      if (
        (isArrayResp && responseJSON[0].hasOwnProperty('brewdata')) ||
        'brewdata' in responseJSON
      ) {
        let visualizerRespData;
        if (isArrayResp) {
          visualizerRespData = responseJSON[0].brewdata;
        } else {
          visualizerRespData = responseJSON.brewdata;
        }
        if (
          visualizerRespData.application === 'BEANCONQUEROR' &&
          visualizerRespData.brewFlow
        ) {
          errorOccured = false;
          const brewFlow = visualizerRespData.brewFlow;
          this.uiBrewHelper.addBrewFromVisualizerWithGraph(brewFlow);
        }
      }
    } catch (error) {
      this.uiLog.error('Error while getting shot data from visualizer', error);
    }
    if (errorOccured) {
      this.uiAlert.showMessage(
        'VISUALIZER_SHOT_IMPORT_FAILED',
        'ERROR_OCCURED',
        'OK',
        true,
      );
    }
  }

  private async sharedShot(
    shareCode: string,
  ): Promise<SharedShot | SharedShot[]> {
    const url =
      'https://visualizer.coffee/api/shots/shared?' +
      new URLSearchParams({
        code: shareCode,
        with_data: '1',
      });
    const answer = await fetch(url);
    return (await answer.json()) as SharedShot | SharedShot[];
  }

  /** The shot of `brew` with its bean, water, method and grinder, as visualizer.coffee reads it. */
  public toVisualizer(brew: Brew, flow: BrewFlow): Visualizer {
    const vS = new Visualizer();
    vS.mapBrew(brew);
    try {
      if (brew.tds > 0) {
        vS.brew.ey = Number(brew.getExtractionYield());
      }
    } catch {}

    vS.mapBean(brew.getBean());
    vS.mapBeanShares(this.beanNames.view(brew).sharesText);
    vS.mapWater(brew.getWater());
    vS.mapPreparation(brew.getPreparation());
    vS.mapMill(brew.getMill(), shownBurrName(brew.getMill(), brew));
    vS.brewFlow = flow;
    return vS;
  }

  public async uploadToVisualizer(
    _brew: Brew,
    _showToast = true,
  ): Promise<void> {
    if (!_brew.flow_profile) {
      return;
    }

    const settings: Settings = this.uiSettingsStorage.getSettings();
    let vS: Visualizer;
    try {
      vS = this.toVisualizer(_brew, await this.readFlowProfile(_brew));
      // Put the actual visualizer id into the request if we stored one
      if (_brew.customInformation?.visualizer_id) {
        vS.visualizerId = _brew.customInformation.visualizer_id;
      }
    } catch (error) {
      throw this.notPutTogether(error, _showToast);
    }

    try {
      await this.assertAllowed(settings.visualizer_url);
      const url = settings.visualizer_url + 'api/shots/upload'; // 'https://visualizer.coffee/api/shots/upload';
      const formData = new FormData();
      const contentJSON = JSON.stringify(vS);
      const contentFile = new File([contentJSON], 'visualizer.json', {
        type: 'application/json',
      });
      formData.append('file', contentFile);

      // fetch() is patched by CapacitorHttp to perform the request from the
      // native side. It's not possible to use the CapacitorHttp API for
      // mulipart form upload, only the patched fetch() can do it
      const result = await fetch(url, {
        method: 'POST',
        body: formData,
        headers: this.getAuthHeaders(settings),
      });
      const responseJson = await result.json();

      const visualizerId = responseJson.id;
      if (!visualizerId) {
        throw new Error(
          'Received invalid visualizer reponse: ' +
            JSON.stringify(responseJson),
        );
      }
      // Also on the brew at hand: a caller that saves it later keeps the id.
      _brew.customInformation.visualizer_id = visualizerId;
      if (
        !(await this.brewCommands.setVisualizerId(
          _brew.config.uuid,
          visualizerId,
        ))
      ) {
        throw new Error('Visualizer id not saved');
      }

      if (_showToast === true) {
        this.uiToast.showInfoToast('VISUALIZER.SHOT.UPLOAD_SUCCESSFULLY');
      }
      return;
    } catch (error) {
      // The message can quote the whole answer of the server, also in the
      // error passed on: callers that do not catch it hand it to the global
      // error handler, which logs the message.
      const summary = errorSummary(error);
      this.uiLog.error('Upload visualizer shot error occurred', summary);
      if (_showToast === true) {
        this.uiToast.showErrorToast('VISUALIZER.SHOT.UPLOAD_UNSUCCESSFULLY');
      }
      // eslint-disable-next-line preserve-caught-error -- the cause quotes the server's answer, which stays out of the log
      throw new Error('Upload visualizer shot failed: ' + summary);
    }
  }

  public async uploadBaristamodeBrewToVisualizer(
    _brew: BaristamodeBrew,
    _showToast = true,
  ): Promise<void> {
    if (!_brew.flow_profile) {
      return;
    }

    const settings: Settings = this.uiSettingsStorage.getSettings();
    const vS: Visualizer = new Visualizer();
    try {
      vS.mapBrew(_brew);
      vS.mapPreparation(_brew.getPreparation());

      delete vS.bean;
      delete vS.water;
      delete vS.mill;

      vS.brewFlow = await this.readFlowProfile(_brew);
    } catch (error) {
      throw this.notPutTogether(error, _showToast);
    }

    try {
      await this.assertAllowed(settings.visualizer_url);
      const url = settings.visualizer_url + 'api/shots/upload'; // 'https://visualizer.coffee/api/shots/upload';
      const formData = new FormData();
      const contentJSON = JSON.stringify(vS);
      const contentFile = new File([contentJSON], 'visualizer.json', {
        type: 'application/json',
      });
      formData.append('file', contentFile);

      // fetch() is patched by CapacitorHttp to perform the request from the
      // native side. It's not possible to use the CapacitorHttp API for
      // mulipart form upload, only the patched fetch() can do it
      const result = await fetch(url, {
        method: 'POST',
        body: formData,
        headers: this.getAuthHeaders(settings),
      });
      const responseJson = await result.json();

      const visualizerId = responseJson.id;
      if (!visualizerId) {
        throw new Error(
          'Received invalid visualizer reponse: ' +
            JSON.stringify(responseJson),
        );
      }
      const stored = await storedOrReported(this.uiAlert, () =>
        this.baristamodeBrewCommands.setVisualizerId(
          _brew.config.uuid,
          visualizerId,
        ),
      );
      if (stored && _showToast === true) {
        this.uiToast.showInfoToast('VISUALIZER.SHOT.UPLOAD_SUCCESSFULLY');
      }
      return;
    } catch (error) {
      // The message can quote the whole answer of the server, also in the
      // error passed on: callers that do not catch it hand it to the global
      // error handler, which logs the message.
      const summary = errorSummary(error);
      this.uiLog.error('Upload visualizer shot error occurred', summary);
      if (_showToast === true) {
        this.uiToast.showErrorToast('VISUALIZER.SHOT.UPLOAD_UNSUCCESSFULLY');
      }
      // eslint-disable-next-line preserve-caught-error -- the cause quotes the server's answer, which stays out of the log
      throw new Error('Upload visualizer shot failed: ' + summary);
    }
  }

  /** An own server can stand in the Wi-Fi, which Android 17 opens only on request. */
  private async assertAllowed(url: string): Promise<void> {
    if (!(await this.network.allowed(url, 'unasked'))) {
      throw new Error('No access to the local network');
    }
  }

  public async checkConnection(): Promise<boolean> {
    const settings: Settings = this.uiSettingsStorage.getSettings();

    try {
      await CapacitorCookies.clearCookies({
        url: settings.visualizer_url,
      });
      const response = await CapacitorHttp.get({
        url: settings.visualizer_url + 'api/me', // https://visualizer.coffee/api/me
        headers: this.getAuthHeaders(settings),
      });
      // The answer describes the account and its headers can hold a session.
      if (response.status === 200 && response.data) {
        this.uiLog.info('Visualizer connection check successful');
        return true;
      }

      this.uiLog.error(
        'Visualizer connection check did not return data, status:',
        response.status,
      );
      return false;
    } catch (errorResponse) {
      // Typical case that ends up here: wrong credentials, 401 status code
      this.uiLog.error(
        'Visualizer connection check errored:',
        errorSummary(errorResponse),
      );
      return false;
    }
  }
}
