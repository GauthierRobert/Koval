import { catchError, map, Observable, of, switchMap, tap } from 'rxjs';
import { ClubTrainingSession, GroupLinkedTraining } from '../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import {
  SessionFormKind,
  SessionFormSaveEvent,
} from './session-form-modal/session-form-modal.component';
import { toRecurringSessionDto, toSessionDto } from './session-form-mapper';

/** Triggers a browser download of the session's GPX file. */
export function downloadSessionGpx(
  service: ClubSessionService,
  clubId: string,
  session: ClubTrainingSession,
): void {
  service.downloadSessionGpx(clubId, session.id).subscribe({
    next: (blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = session.gpxFileName ?? 'route.gpx';
      a.click();
      URL.revokeObjectURL(url);
    },
  });
}

/** Shares the session's GPX file via the Web Share API, falling back to download. */
export async function shareSessionGpx(
  service: ClubSessionService,
  clubId: string,
  session: ClubTrainingSession,
): Promise<void> {
  if (!navigator.share) {
    downloadSessionGpx(service, clubId, session);
    return;
  }
  service.downloadSessionGpx(clubId, session.id).subscribe({
    next: async (blob) => {
      const file = new File([blob], session.gpxFileName ?? 'route.gpx', {
        type: 'application/gpx+xml',
      });
      try {
        await navigator.share({ title: session.title, files: [file] });
      } catch {
        // user cancelled share
      }
    },
  });
}

export interface SessionSaveResult {
  /** The session is saved, but its route file was refused. */
  routeError: unknown;
}

/** Sends the session form: creates or updates one session, or the whole weekly series. */
export function saveSessionForm(
  service: ClubSessionService,
  clubId: string,
  kind: SessionFormKind,
  { form, gpxFile }: SessionFormSaveEvent,
  session: ClubTrainingSession | null,
  category: 'SCHEDULED' | 'OPEN',
): Observable<SessionSaveResult> {
  if (kind === 'recurring' || (kind === 'series' && session?.recurringTemplateId)) {
    const data = toRecurringSessionDto(form);
    const request = session?.recurringTemplateId
      ? service.updateRecurringTemplateWithInstances(clubId, session.recurringTemplateId, data)
      : service.createRecurringTemplate(clubId, data);
    return request.pipe(
      tap(() => service.loadRecurringTemplates(clubId)),
      map(() => ({ routeError: null })),
    );
  }
  const data = toSessionDto(form, category);
  const request = session
    ? service.updateSession(clubId, session.id, data)
    : service.createSession(clubId, data);
  return request.pipe(
    switchMap((saved) => uploadRoute(service, clubId, saved?.id ?? session?.id ?? '', gpxFile)),
  );
}

/** The session exists by now: a refused file must not look like a refused session. */
function uploadRoute(
  service: ClubSessionService,
  clubId: string,
  sessionId: string,
  gpxFile: File | null,
): Observable<SessionSaveResult> {
  if (!gpxFile) return of({ routeError: null });
  return service.uploadSessionGpx(clubId, sessionId, gpxFile).pipe(
    map(() => ({ routeError: null })),
    catchError((routeError: unknown) => of({ routeError })),
  );
}

export interface SessionActionCallbacks {
  reload: () => void;
  /** The server refused. */
  onError?: (err: unknown) => void;
}

/** Coalesces the join / leave / duplicate / unlink calls — each is a service call then reload. */
export function runSessionAction(
  obs: { subscribe: (handlers: { next: () => void; error?: (err: unknown) => void }) => unknown },
  cb: SessionActionCallbacks,
): void {
  obs.subscribe({ next: () => cb.reload(), error: (err: unknown) => cb.onError?.(err) });
}

export function unlinkSessionTraining(
  service: ClubSessionService,
  clubId: string,
  session: ClubTrainingSession,
  glt: GroupLinkedTraining,
  cb: SessionActionCallbacks,
): void {
  runSessionAction(
    service.unlinkTrainingFromSession(clubId, session.id, glt.clubGroupId || undefined),
    cb,
  );
}

/**
 * Confirms a session cancellation — handles both single-session and recurring-template cases.
 */
export function confirmSessionCancellation(
  service: ClubSessionService,
  clubId: string,
  target: ClubTrainingSession,
  mode: 'single' | 'series',
  cancelReason: string,
  cb: SessionActionCallbacks & { onClose: () => void },
): void {
  const reason = cancelReason || undefined;
  if (mode === 'series' && target.recurringTemplateId) {
    service.cancelRecurringSessions(clubId, target.recurringTemplateId, reason).subscribe({
      next: () => {
        service.loadRecurringTemplates(clubId);
        cb.onClose();
        cb.reload();
      },
      error: (err: unknown) => cb.onError?.(err),
    });
    return;
  }
  service.cancelEntireSession(clubId, target.id, reason).subscribe({
    next: () => {
      cb.onClose();
      cb.reload();
    },
    error: (err: unknown) => cb.onError?.(err),
  });
}

/**
 * Permanently deletes a session. For a recurring series ('series' mode) it removes the
 * template and all future sessions; otherwise it removes the single session document.
 */
export function confirmSessionDeletion(
  service: ClubSessionService,
  clubId: string,
  target: ClubTrainingSession,
  mode: 'single' | 'series',
  cb: SessionActionCallbacks & { onClose: () => void },
): void {
  const done = () => {
    cb.onClose();
    cb.reload();
  };
  if (mode === 'series' && target.recurringTemplateId) {
    service.deleteRecurringTemplate(clubId, target.recurringTemplateId).subscribe({
      next: () => {
        service.loadRecurringTemplates(clubId);
        done();
      },
      error: (err: unknown) => cb.onError?.(err),
    });
    return;
  }
  service.deleteSession(clubId, target.id).subscribe({
    next: done,
    error: (err: unknown) => cb.onError?.(err),
  });
}
