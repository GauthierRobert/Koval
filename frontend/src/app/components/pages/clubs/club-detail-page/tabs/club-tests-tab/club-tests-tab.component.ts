import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { distinctUntilChanged, map, Observable, tap } from 'rxjs';
import { canManageClub, ClubDetail } from '../../../../../../models/club.model';
import { ClubTestService } from '../../../../../../services/club-test.service';
import { KeepFocusDirective } from '../../../../../shared/keep-focus/keep-focus.directive';
import { TestListComponent } from './test-list/test-list.component';
import { TestDetailComponent } from './test-detail/test-detail.component';

@Component({
  selector: 'app-club-tests-tab',
  standalone: true,
  imports: [CommonModule, KeepFocusDirective, TestListComponent, TestDetailComponent],
  templateUrl: './club-tests-tab.component.html',
  styleUrl: './club-tests-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubTestsTabComponent {
  @Input() club!: ClubDetail;

  private readonly testService = inject(ClubTestService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** The open test is in the address: a reload stays on it and the browser's back closes it. */
  readonly testId$: Observable<string | null> = this.route.queryParamMap.pipe(
    map((params) => params.get('test')),
    distinctUntilChanged(),
    tap((testId) => {
      if (!testId) this.testService.resetDetail();
    }),
  );

  readonly tests$ = this.testService.tests$;
  readonly phase$ = this.testService.testsPhase$;

  reload(): void {
    this.testService.loadTests(this.club.id);
  }

  openTest(testId: string): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { test: testId } });
  }

  backToList(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { test: null } });
  }

  isCoach(): boolean {
    return canManageClub(this.club?.currentMemberRole);
  }
}
