import { inject, Injectable } from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { distinctUntilChanged, map, Observable } from 'rxjs';
import { CoachTab, DEFAULT_COACH_TAB, toCoachTab } from './coach-dashboard-tabs';

/**
 * What is open on the coach page lives in its address (`?athleteId=&tab=&session=`), so links,
 * notifications and the back button all work. Provided by the coach page.
 */
@Injectable()
export class CoachNavigation {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly athleteId$ = this.param('athleteId');
  readonly sessionId$ = this.param('session');
  readonly tab$: Observable<CoachTab> = this.param('tab').pipe(
    map(toCoachTab),
    distinctUntilChanged(),
  );

  openAthlete(athleteId: string): void {
    if (this.route.snapshot.queryParamMap.get('athleteId') === athleteId) return;
    this.go({ athleteId, tab: null, session: null });
  }

  closeAthlete(): void {
    this.go({ athleteId: null, tab: null, session: null });
  }

  openTab(tab: CoachTab): void {
    this.go({ tab: tab === DEFAULT_COACH_TAB ? null : tab, session: null }, true);
  }

  /** A recorded session, in the sessions tab of the open athlete; null goes back to the list. */
  openSession(sessionId: string | null): void {
    // Opening it is a step the back button undoes; closing it is not.
    this.go({ tab: 'history', session: sessionId }, !sessionId);
  }

  openFullPmc(athleteId: string): void {
    this.router.navigate(['/pmc'], { queryParams: { athleteId } });
  }

  private go(queryParams: Params, replaceUrl = false): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  private param(name: string): Observable<string | null> {
    return this.route.queryParamMap.pipe(
      map((params) => params.get(name)),
      distinctUntilChanged(),
    );
  }
}
