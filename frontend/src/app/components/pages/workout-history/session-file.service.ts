import { inject, Injectable } from '@angular/core';
import { defer, map, Observable, of, switchMap } from 'rxjs';
import { FitExportService } from '../../../services/fit-export.service';
import { SavedSession } from '../../../services/history.service';
import { MetricsService } from '../../../services/metrics.service';
import { StravaSyncService } from '../../../services/strava-sync.service';

/** "Download .FIT" of an activity: its recorded file, not a rebuilt summary of it. */
@Injectable({ providedIn: 'root' })
export class SessionFileService {
  private readonly metrics = inject(MetricsService);
  private readonly strava = inject(StravaSyncService);
  private readonly fitExport = inject(FitExportService);

  /** Strava activities without a file get one built from their streams first. */
  download(session: SavedSession): Observable<void> {
    return defer(() => {
      const fromStrava = !!session.stravaActivityId && !session.fitFileId;
      if (!fromStrava && !session.fitFileId) {
        // Logged by hand: there is no recording, the file holds its totals.
        return of(this.fitExport.exportSession(session, session.date));
      }
      return (fromStrava ? this.strava.buildFit(session.id) : of(undefined)).pipe(
        switchMap(() => this.metrics.downloadStoredFit(session.id)),
        map((file) => this.fitExport.saveFile(file, session.title)),
      );
    });
  }
}
