import { inject, Injectable, NgZone } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../environments/environment';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import type { MessagePayload, Messaging } from 'firebase/messaging';

/** Housekeeping the user did not ask for: a failure raises no toast, and is retried later. */
const inBackground = () => new HttpContext().set(SILENT_ERRORS, true);

const TIME_ZONE_SYNC_KEY = 'koval.timeZoneSynced';

/** The browser's IANA zone (e.g. `Europe/Brussels`), or null when the runtime can't tell. */
export function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * Firebase Cloud Messaging bridge. The Firebase SDK is loaded with a dynamic import the first
 * time messaging is needed, so it stays out of the initial bundle.
 */
@Injectable({
  providedIn: 'root',
})
export class NotificationService {
  private readonly http = inject(HttpClient);
  private readonly ngZone = inject(NgZone);
  private readonly apiUrl = `${environment.apiUrl}/api/notifications`;

  private messagingPromise: Promise<Messaging | null> | null = null;
  private currentToken: string | null = null;

  private foregroundMessageSubject = new BehaviorSubject<MessagePayload | null>(null);
  foregroundNotification$ = this.foregroundMessageSubject.asObservable();

  /**
   * Report the browser's IANA time zone so daily reminders arrive at the user's local morning.
   * Sent once per user and zone (remembered in localStorage); failures are retried next load.
   */
  syncTimeZone(userId: string): void {
    const zone = browserTimeZone();
    if (!zone) return;
    const marker = `${userId}|${zone}`;
    if (localStorage.getItem(TIME_ZONE_SYNC_KEY) === marker) return;
    this.http
      .put<void>(`${this.apiUrl}/time-zone`, { timeZone: zone }, { context: inBackground() })
      .subscribe({
        next: () => localStorage.setItem(TIME_ZONE_SYNC_KEY, marker),
        error: () => undefined,
      });
  }

  /** Loads Firebase and starts listening for foreground messages. Safe to call more than once. */
  init(): Promise<Messaging | null> {
    this.messagingPromise ??= this.loadMessaging();
    return this.messagingPromise;
  }

  private async loadMessaging(): Promise<Messaging | null> {
    try {
      const [{ initializeApp }, { getMessaging, onMessage }] = await Promise.all([
        import('firebase/app'),
        import('firebase/messaging'),
      ]);
      const app = initializeApp(environment.firebase);
      const messaging = getMessaging(app);
      onMessage(messaging, (payload) => {
        this.ngZone.run(() => this.foregroundMessageSubject.next(payload));
      });
      return messaging;
    } catch (e) {
      console.warn('Firebase messaging init failed:', e);
      return null;
    }
  }

  async requestPermissionAndRegisterToken(): Promise<void> {
    // Don't download Firebase for a browser that can't or won't show notifications.
    if (typeof Notification === 'undefined' || Notification.permission === 'denied') return;
    const messaging = await this.init();
    if (!messaging) return;

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        console.info('Notification permission denied');
        return;
      }

      // Reuse the Angular-registered custom-sw.js (which includes Firebase messaging).
      // In dev mode, Angular's SW is disabled, so register it manually.
      let swRegistration = await navigator.serviceWorker.getRegistration('/');
      if (!swRegistration) {
        swRegistration = await navigator.serviceWorker.register('/custom-sw.js');
      }
      await navigator.serviceWorker.ready;

      const { getToken } = await import('firebase/messaging');
      const token = await getToken(messaging, {
        vapidKey: environment.firebaseVapidKey,
        serviceWorkerRegistration: swRegistration,
      });

      if (token && token !== this.currentToken) {
        this.currentToken = token;
        this.http
          .post(`${this.apiUrl}/register-token`, { token }, { context: inBackground() })
          .subscribe({
            error: (err) => console.warn('Failed to register FCM token:', err),
          });
      }
    } catch (err) {
      console.warn('Failed to get FCM token:', err);
    }
  }

  unregisterToken(): void {
    if (this.currentToken) {
      this.http
        .delete(`${this.apiUrl}/unregister-token`, {
          body: { token: this.currentToken },
          context: inBackground(),
        })
        .subscribe({
          error: (err) => console.warn('Failed to unregister FCM token:', err),
        });
      this.currentToken = null;
    }
  }
}
