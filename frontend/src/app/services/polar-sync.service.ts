import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { OAuthProviderSyncService, ProviderSyncResult } from './provider-sync.base';

// Polar AccessLink is read-only for training data — it has no API to create planned workouts,
// so there is no push / auto-push surface here. Polar is an import-only integration.
@Injectable({ providedIn: 'root' })
export class PolarSyncService extends OAuthProviderSyncService {
  protected readonly baseUrl = `${environment.apiUrl}/api/integration/polar`;

  importHistory(): Observable<ProviderSyncResult> {
    return this.importHistoryRequest();
  }
}
