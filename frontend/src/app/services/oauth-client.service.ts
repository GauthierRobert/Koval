import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { Loadable } from '../utils/loadable.util';

export interface OAuthClientItem {
  id: string;
  clientName: string;
  clientIdPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

@Injectable({ providedIn: 'root' })
export class OAuthClientService {
  private apiUrl = `${environment.apiUrl}/api/oauth/clients`;
  private readonly http = inject(HttpClient);

  /** Null until the list has been loaded once: unknown is not the same as "none". */
  private readonly clients = new Loadable<OAuthClientItem[] | null>(null);
  readonly clients$ = this.clients.value$;
  readonly clientsFailed$ = this.clients.failed$;

  loadClients(): void {
    this.clients.load((context) => this.http.get<OAuthClientItem[]>(this.apiUrl, { context }));
  }

  revokeClient(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`).pipe(
      tap(() => {
        // Gone from the list at once, even if the refresh after it fails.
        this.clients.set(this.clients.value?.filter((client) => client.id !== id) ?? null);
        this.loadClients();
      }),
    );
  }
}
