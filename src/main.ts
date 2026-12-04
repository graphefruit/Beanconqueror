import {
  provideHttpClient,
  withInterceptorsFromDi,
  withXhr,
} from '@angular/common/http';
import { enableProdMode, importProvidersFrom } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouteReuseStrategy } from '@angular/router';

import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { Drivers } from '@ionic/storage';
import { IonicStorageModule } from '@ionic/storage-angular';

import { Capacitor } from '@capacitor/core';
import {
  provideTranslateLoader,
  provideTranslateService,
} from '@ngx-translate/core';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { changeDetectionProviders } from './classes/angular/check-no-changes';
import { provideErrorReporting } from './classes/angular/error-reporting';
import { showStartFailure } from './classes/angular/start-failure';
import { environment } from './environments/environment';
import { NonEmptyTranslateLoader } from './services/translate/non-empty-translate-loader';

if (environment.production) {
  enableProdMode();
}

bootstrapApplication(AppComponent, {
  providers: [
    importProvidersFrom(
      IonicStorageModule.forRoot({
        name: '__baristaDB',
        driverOrder: [Drivers.IndexedDB, Drivers.LocalStorage],
      }),
    ),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideErrorReporting(),
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    provideTranslateService({
      // The app will set the user-preferred language later, this is just a default
      lang: 'en',
      // The app will never change the fallback language
      fallbackLang: 'en',

      loader: provideTranslateLoader(NonEmptyTranslateLoader),
    }),
    provideRouter(routes),
    ...changeDetectionProviders(environment, Capacitor.isNativePlatform()),
    provideIonicAngular({
      mode: 'md',
      menuIcon: 'beanconqueror-menu',
      swipeBackEnabled: true,
      animated: true,
      rippleEffect: false,
      useSetInputAPI: true, // required for modern signal-based input() in modals. See https://github.com/ionic-team/ionic-framework/issues/28876
    }),
  ],
}).catch((error: unknown) => showStartFailure(error));
