import {
  provideHttpClient,
  withInterceptorsFromDi,
  withXhr,
} from '@angular/common/http';
import { enableProdMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouteReuseStrategy } from '@angular/router';

import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { Capacitor } from '@capacitor/core';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { provideAppStorage } from './classes/angular/app-storage';
import { changeDetectionProviders } from './classes/angular/check-no-changes';
import { provideErrorReporting } from './classes/angular/error-reporting';
import { followTextSize } from './classes/angular/follow-text-size';
import { showStartFailure } from './classes/angular/start-failure';
import { followAndroidTextZoom } from './classes/angular/text-scale';
import { environment } from './environments/environment';
import { AttachmentManifestService } from './services/attachmentManifest/attachment-manifest.service';
import { PHOTO_REFERENCES } from './services/attachmentManifest/photo-references';
import { provideAppTranslation } from './services/translate/non-empty-translate-loader';
import { provideVesselLookup } from './stores/vessels/vessel.store';

if (environment.production) {
  enableProdMode();
}

followAndroidTextZoom(window);
followTextSize(document);

bootstrapApplication(AppComponent, {
  providers: [
    provideAppStorage(),
    provideVesselLookup(),
    { provide: PHOTO_REFERENCES, useExisting: AttachmentManifestService },
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideErrorReporting(),
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    provideAppTranslation(),
    provideRouter(routes),
    ...changeDetectionProviders(environment, Capacitor.isNativePlatform()),
    provideIonicAngular({
      mode: 'md',
      menuIcon: 'beanconqueror-menu',
      swipeBackEnabled: true,
      animated: true,
      rippleEffect: false,
      haptics: false, // HapticService turns them on with the app's haptic setting
      useSetInputAPI: true, // required for modern signal-based input() in modals. See https://github.com/ionic-team/ionic-framework/issues/28876
    }),
  ],
}).catch((error: unknown) => showStartFailure(error));
