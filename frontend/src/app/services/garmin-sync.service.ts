import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { User } from './auth.service';
import { OAuthProviderSyncService } from './provider-sync.base';

/** Garmin Connect linking (OAuth 2.0 PKCE) and workout auto-push. Activities arrive by webhook. */
@Injectable({ providedIn: 'root' })
export class GarminSyncService extends OAuthProviderSyncService {
  protected readonly baseUrl = `${environment.apiUrl}/api/integration/garmin`;

  setAutoPush(enabled: boolean): Observable<User> {
    return this.setAutoPushRequest(enabled);
  }
}
