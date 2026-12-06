import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { OAuthProviderSyncService, ProviderSyncResult } from './provider-sync.base';

/** COROS linking and history import. New activities arrive by webhook. */
@Injectable({ providedIn: 'root' })
export class CorosSyncService extends OAuthProviderSyncService {
  protected readonly baseUrl = `${environment.apiUrl}/api/integration/coros`;

  importHistory(): Observable<ProviderSyncResult> {
    return this.importHistoryRequest();
  }
}
