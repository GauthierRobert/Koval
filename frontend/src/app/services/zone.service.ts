import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, shareReplay, tap } from 'rxjs';
import { ZoneSystem } from './zone';
import { environment } from '../../environments/environment';

/** How long the visible zone systems are reused; a coach's edits show up after at most this. */
const MY_ZONES_TTL_MS = 2 * 60_000;

@Injectable({
  providedIn: 'root',
})
export class ZoneService {
  private apiUrl = `${environment.apiUrl}/api/zones`;
  private http = inject(HttpClient);

  /** Shared `my-zones` response: many pages and dialogs ask for it, it rarely changes. */
  private myZones: { token: string | null; at: number; zones$: Observable<ZoneSystem[]> } | null =
    null;

  private readonly invalidate = () => (this.myZones = null);

  /** GET /api/zones/coach — list all zone systems for the current coach (JWT auth) */
  getCoachZoneSystems(): Observable<ZoneSystem[]> {
    return this.http.get<ZoneSystem[]>(`${this.apiUrl}/coach`);
  }

  /** POST /api/zones/coach — create a new zone system (JWT auth) */
  createZoneSystem(zoneSystem: ZoneSystem): Observable<ZoneSystem> {
    return this.http
      .post<ZoneSystem>(`${this.apiUrl}/coach`, zoneSystem)
      .pipe(tap(this.invalidate));
  }

  /** PUT /api/zones/coach/{id} — update a zone system (JWT auth) */
  updateZoneSystem(id: string, zoneSystem: ZoneSystem): Observable<ZoneSystem> {
    return this.http
      .put<ZoneSystem>(`${this.apiUrl}/coach/${id}`, zoneSystem)
      .pipe(tap(this.invalidate));
  }

  /** DELETE /api/zones/coach/{id} — delete a zone system (JWT auth) */
  deleteZoneSystem(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/coach/${id}`).pipe(tap(this.invalidate));
  }

  /** GET /api/zones/my-zones — list zone systems visible to the current user (own + coach's) */
  getMyZoneSystems(): Observable<ZoneSystem[]> {
    // Keyed by the token so a different account signing in never sees the previous list.
    const token = localStorage.getItem('token');
    const cached = this.myZones;
    if (cached && cached.token === token && Date.now() - cached.at < MY_ZONES_TTL_MS) {
      return cached.zones$;
    }
    const zones$ = this.http.get<ZoneSystem[]>(`${this.apiUrl}/my-zones`).pipe(
      // Never keep a failure: the next caller retries.
      tap({ error: this.invalidate }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.myZones = { token, at: Date.now(), zones$ };
    return zones$;
  }

  /** GET /api/zones/{id} — get a single zone system by ID (JWT auth) */
  getZoneSystemById(id: string): Observable<ZoneSystem> {
    return this.http.get<ZoneSystem>(`${this.apiUrl}/${id}`);
  }

  /** PUT /api/zones/coach/{id}/default — set or unset a zone system as default for its sport */
  setDefaultForSport(id: string, value: boolean): Observable<ZoneSystem> {
    return this.http
      .put<ZoneSystem>(`${this.apiUrl}/coach/${id}/default?value=${value}`, {})
      .pipe(tap(this.invalidate));
  }
}
