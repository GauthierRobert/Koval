import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { User } from './auth.service';
import { OAuthProviderSyncService, ProviderSyncResult } from './provider-sync.base';

/** Suunto linking, history import and workout auto-push. New workouts arrive by webhook. */
@Injectable({ providedIn: 'root' })
export class SuuntoSyncService extends OAuthProviderSyncService {
  protected readonly baseUrl = `${environment.apiUrl}/api/integration/suunto`;

  setAutoPush(enabled: boolean): Observable<User> {
    return this.setAutoPushRequest(enabled);
  }

  importHistory(): Observable<ProviderSyncResult> {
    return this.importHistoryRequest();
  }
}
