import { HttpClient } from '@angular/common/http';

import { CapacitorHttp, HttpResponse } from '@capacitor/core';

import { IXeniaParams } from '../../../interfaces/preparationDevices/iXeniaParams';
import { UILog } from '../../../services/uiLog';
import { sleep } from '../../devices';
import { Preparation } from '../../preparation/preparation';
import { PreparationDevice } from '../preparationDevice';

export class XeniaDevice extends PreparationDevice {
  public scriptList: Array<{ INDEX: number; TITLE: string }> = [];

  private apiVersion: number = 2;
  constructor(
    protected httpClient: HttpClient,
    _preparation: Preparation,
  ) {
    super(httpClient, _preparation);

    const connectedPreparationDevice =
      this.getPreparation().connectedPreparationDevice;
    if (
      connectedPreparationDevice.customParams &&
      connectedPreparationDevice.customParams.apiVersion
    ) {
      if (connectedPreparationDevice.customParams.apiVersion === 'V1') {
        this.apiVersion = 1;
      } else {
      }
    }
  }

  private logError(message: string, ...optionalParams: unknown[]): void {
    UILog.getInstance().error(`XeniaDevice: ${message}`, ...optionalParams);
  }

  /** A request resolves also with an answer that is an error, which only its status tells. */
  private requireTaken({ status }: { status: number }): void {
    if (status >= 400) {
      throw new Error(`The machine answers with status ${status}`);
    }
  }

  public override async deviceConnected(): Promise<boolean> {
    try {
      const responseJSON = await this.getOverview();
      if (responseJSON && 'MA_STATUS' in responseJSON) {
        return true;
      }

      const errorMessage = 'Unexpected JSON response';
      this.logError(errorMessage, responseJSON);
      throw new Error(`${errorMessage}: ${JSON.stringify(responseJSON)}`);
    } catch (error) {
      this.logError('Error in deviceConnected():', error);
      throw error;
    }
  }

  public getPressure() {
    return this.pressure;
  }

  public getResidualLagTime() {
    const connectedPreparationDevice =
      this.getPreparation().connectedPreparationDevice;
    if (
      connectedPreparationDevice.customParams &&
      connectedPreparationDevice.customParams.residualLagTime
    ) {
      return connectedPreparationDevice.customParams.residualLagTime;
    } else {
      // Fixed value.
      return 1.35;
    }
  }

  public getSaveLogfilesFromMachine(): boolean {
    const connectedPreparationDevice =
      this.getPreparation().connectedPreparationDevice;
    if (
      connectedPreparationDevice.customParams &&
      connectedPreparationDevice.customParams.saveLogfilesFromMachine
    ) {
      return connectedPreparationDevice.customParams.saveLogfilesFromMachine;
    } else {
      // Fixed value.
      return false;
    }
  }

  public getTemperature() {
    return this.temperature;
  }
  public getDevicetemperature() {
    return this.deviceTemperature;
  }

  public async fetchPressureAndTemperature(_callback: any = null) {
    try {
      this.getOverview()
        .then((_responseJSON) => {
          this.temperature = _responseJSON.BG_SENS_TEMP_A;
          this.pressure = _responseJSON.PU_SENS_PRESS;
          if (_callback) {
            _callback();
          }
        })
        .catch((error) => {
          this.logError('Error in fetchPressureAndTemperature():', error);
        });
    } catch (error) {
      this.logError('Error in fetchPressureAndTemperature():', error);
      // don't throw/reject here!
    }
  }

  public async fetchAndSetDeviceTemperature(_callback: any = null) {
    let url = this.getPreparation().connectedPreparationDevice.url;
    if (this.apiVersion === 1) {
      url += '/overview_single';
    } else {
      url += '/api/v2/overview_single';
    }

    try {
      const options = {
        url: url,
      };

      CapacitorHttp.get(options)
        .then((_response) => {
          const responseJSON = _response.data;
          this.deviceTemperature = responseJSON.BG_SET_TEMP;
          if (_callback) {
            _callback();
          }
        })
        .catch((error) => {
          this.logError('Error in fetchAndSetDeviceTemperature():', error);
        });
    } catch (error) {
      this.logError('Error in fetchAndSetDeviceTemperature():', error);
      // don't throw/reject here!
    }
  }

  public async getOverview(): Promise<any> {
    let url = this.getPreparation().connectedPreparationDevice.url;
    if (this.apiVersion === 1) {
      url += '/overview';
    } else {
      url += '/api/v2/overview';
    }

    try {
      const options = {
        url: url,
        connectTimeout: 5000,
      };
      const response: HttpResponse = await CapacitorHttp.get(options);
      const responseJSON = await response.data;
      return responseJSON;
    } catch (error) {
      this.logError('Error in getOverview():', error);
      throw error;
    }
  }

  public async isMachineTurnedOn(): Promise<boolean> {
    try {
      let url = this.getPreparation().connectedPreparationDevice.url;
      if (this.apiVersion === 1) {
        url += '/overview';
      } else {
        url += '/api/v2/overview';
      }

      const options = {
        url: url,
        connectTimeout: 5000,
      };

      const response: HttpResponse = await CapacitorHttp.get(options);
      const responseJSON = await response.data;

      return responseJSON.MA_STATUS === 1;
      // TODO Capacitor migration: The code before the migration didn't do
      // anything else, but there was unreachable code below it.
      // Please double check.
    } catch (error) {
      this.logError('Error in isMachineTurnedOn():', error);
      return false;
    }
  }

  public async turnOnMachine() {
    let url = this.getPreparation().connectedPreparationDevice.url;
    let options: any;

    // TODO Capacitor migration: It's very likely that this will be broken by
    // the migration, please test again.
    if (this.apiVersion === 1) {
      return false;
    } else {
      url += '/api/v2/machine/control/';
      options = {
        url: url,
        data: JSON.stringify({ action: '1' }),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
      };
    }

    try {
      const response = await CapacitorHttp.post(options);
      const responseJSON = await response.data;
      await sleep(500);
      const isTurnedOn = await this.isMachineTurnedOn();
      return isTurnedOn;
    } catch (error) {
      this.logError('Error in turnOnMachine():', error);
      return false;
    }
  }
  public async turnOffMachine() {
    let url = this.getPreparation().connectedPreparationDevice.url;
    let options: any;

    // TODO Capacitor migration: It's very likely that this will be broken by
    // the migration, please test again.
    if (this.apiVersion === 1) {
      return false;
    } else {
      url += '/api/v2/machine/control/';
      options = {
        url: url,
        data: JSON.stringify({ action: '0' }),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
      };
    }

    try {
      const response = await CapacitorHttp.post(options);
      const responseJSON = await response.data;
      await sleep(500);
      const isTurnedOn = await this.isMachineTurnedOn();
      return !isTurnedOn;
    } catch (error) {
      this.logError('Error in turnOffMachine():', error);
      return false;
    }
  }

  public async getScripts(): Promise<any> {
    let url = this.getPreparation().connectedPreparationDevice.url;
    if (this.apiVersion === 1) {
      url += '/scripts_list';
    } else {
      url += '/api/v2/scripts/list';
    }

    try {
      const options = {
        url: url,
      };

      const response: HttpResponse = await CapacitorHttp.get(options);
      const responseJSON = await response.data;
      return responseJSON;
    } catch (error) {
      this.logError('Error in getScripts():', error);
      throw error;
    }
  }

  public async getLogs(): Promise<any> {
    let url = this.getPreparation().connectedPreparationDevice.url;
    if (this.apiVersion === 1) {
      //Was not supported in V1 at all
      return undefined;
    } else {
      url += '/api/v2/log/messages';
    }

    try {
      const options = {
        url: url,
      };

      const response: HttpResponse = await CapacitorHttp.get(options);
      const responseJSON = await response.data;

      return responseJSON;
    } catch (error) {
      this.logError('Error in getLogs():', error);
      throw error;
    }
  }

  public mapScriptsAndSaveTemp(_serverRespList: any) {
    this.scriptList = [];
    for (let i = 0; i < _serverRespList.index_list.length; i++) {
      const addIndex = _serverRespList.index_list[i];
      const addTitle = _serverRespList.title_list[i];
      this.scriptList.push({
        TITLE: addTitle,
        INDEX: addIndex,
      });
    }
  }

  public async startScript(_id: any): Promise<any> {
    let url = this.getPreparation().connectedPreparationDevice.url;
    let options: any;

    // TODO Capacitor migration: It's very likely that this will be broken by
    // the migration, please test again.
    if (this.apiVersion === 1) {
      url += '/execute_script';
      options = {
        url: url,
        data: JSON.stringify({ ID: _id }),
        headers: {
          'Content-Type': 'application/json',
        },
      };
    } else {
      url += '/api/v2/scripts/execute';
      options = {
        url: url,
        data: JSON.stringify({ ID: _id }),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
      };
    }

    try {
      const response = await CapacitorHttp.post(options);
      this.requireTaken(response);
      const responseJSON = await response.data;
      return responseJSON;
    } catch (error) {
      this.logError('Error in startScript():', error);
      throw error;
    }
  }

  public async stopScript(): Promise<any> {
    let url = this.getPreparation().connectedPreparationDevice.url;
    if (this.apiVersion === 1) {
      url += '/stop_script';
    } else {
      url += '/api/v2/scripts/stop';
    }

    try {
      // Yes, starting is a POST and stopping is a GET
      const response = await fetch(url, { method: 'GET' });
      this.requireTaken(response);
      const responseJSON = await response.json();
      return responseJSON;
    } catch (error) {
      this.logError('Error in stopScript():', error);
      throw error;
    }
  }
}

export class XeniaParams implements IXeniaParams {
  public scriptStartId: number = 0;
  public scriptAtFirstDripId: number = 0;
  public scriptAtWeightReachedId: number = 0;
  public scriptAtWeightReachedNumber: number = 0;
  public residualLagTime: number = 0;

  constructor() {}
}
