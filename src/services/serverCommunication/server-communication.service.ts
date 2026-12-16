import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Service } from '@angular/core';

import { firstValueFrom, of } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';

import { ServerBrew } from '../../classes/server/brew/brew';
import { environment } from '../../environments/environment';
import { ServerBean } from '../../models/bean/serverBean';
import {
  beanLoadProblem,
  loadedBeanProblem,
  type BeanLoadProblem,
} from '../../stores/beans/bean-scan-rules';
import { UILog } from '../uiLog';

export type BeanLoad =
  | { readonly ok: true; readonly bean: ServerBean }
  | { readonly ok: false; readonly reason: BeanLoadProblem };

@Service()
export class ServerCommunicationService {
  private http = inject(HttpClient);
  private readonly uiLog = inject(UILog);

  public uploadShot() {
    const promise = new Promise<any>((resolve, reject) => {
      const httpOptions = {
        headers: new HttpHeaders({
          'Content-Type': 'application/json',
          Authorization: 'Basic ' + btoa('123:1234'),
        }),
      };
      this.http
        .post('https://visualizer.coffee/api/shots/upload', {}, httpOptions)
        .pipe(
          timeout(10000),
          catchError((e) => {
            return of(null);
          }),
        )
        .toPromise()
        .then(
          (data: any) => {
            //console.log(data);
          },
          (error) => {
            //console.log(error);
            reject();
          },
        )
        .catch((error) => {
          //console.log(error);
          reject();
        });
    });
    return promise;
  }
  /** The bean of a roaster's code, or why it did not load. */
  public async getBeanInformation(qrCodeId: string | null): Promise<BeanLoad> {
    try {
      const bean = await firstValueFrom(
        this.http
          .get<ServerBean | null>(
            environment.API_URL + 'Roaster/GetBeanFromQrCodeId?id=' + qrCodeId,
          )
          .pipe(timeout(10000)),
      );
      this.uiLog.log(`getBeanInformation - data received`, bean);
      const problem = loadedBeanProblem(bean);
      return bean && !problem
        ? { ok: true, bean }
        : { ok: false, reason: problem ?? 'failed' };
    } catch (error) {
      this.uiLog.log(`getBeanInformation - error received`, error);
      return { ok: false, reason: beanLoadProblem(error) };
    }
  }

  public trackBrew(brew: ServerBrew) {
    const promise = new Promise((resolve, reject) => {
      this.http
        .put(environment.API_URL + 'Roaster/TrackBrew', brew)
        .pipe(
          timeout(10000),
          catchError((e) => {
            return of(null);
          }),
        )
        .toPromise()
        .then(
          (data) => {
            if (data === null) {
              // Timeout was triggered.
              reject();
            } else {
              resolve(data);
            }
          },
          () => {
            reject();
          },
        )
        .catch((error) => {
          reject();
        });
    });
    return promise;
  }
}
