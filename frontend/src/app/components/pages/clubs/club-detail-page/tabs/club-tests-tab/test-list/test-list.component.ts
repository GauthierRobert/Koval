import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubDetail } from '../../../../../../../models/club.model';
import {
  ClubTestService,
  ClubTestSummary,
  CreateClubTestRequest,
} from '../../../../../../../services/club-test.service';
import { TestFormModalComponent } from '../test-form-modal/test-form-modal.component';
import { EmptyStateComponent } from '../../../../../../shared/empty-state/empty-state.component';

import { LoadErrorComponent } from '../../../../../../shared/load-error/load-error.component';
import { LoadPhase } from '../../../../../../../utils/loadable.util';
import { IconComponent } from '../../../../../../shared/icon/icon.component';

@Component({
  selector: 'app-test-list',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    TranslatePipe,
    TestFormModalComponent,
    EmptyStateComponent,
    LoadErrorComponent,
  ],
  templateUrl: './test-list.component.html',
  styleUrl: './test-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestListComponent {
  @Input() club!: ClubDetail;
  @Input() tests: ClubTestSummary[] = [];
  @Input() isCoach = false;
  @Input() phase: LoadPhase = 'loading';
  @Output() open = new EventEmitter<string>();
  @Output() retry = new EventEmitter<void>();

  private readonly testService = inject(ClubTestService);

  readonly showCreateModal = signal(false);
  readonly creating = signal(false);
  readonly createError = signal<unknown>(null);

  startCreate(): void {
    this.createError.set(null);
    this.showCreateModal.set(true);
  }

  cancelCreate(): void {
    this.showCreateModal.set(false);
  }

  saveCreated(req: CreateClubTestRequest): void {
    if (this.creating()) return;
    this.creating.set(true);
    this.createError.set(null);
    this.testService.createTest(this.club.id, req).subscribe({
      next: (created) => {
        this.creating.set(false);
        this.showCreateModal.set(false);
        // A test nobody can record in yet is no use: go on to its page, which starts a period.
        this.open.emit(created.id);
      },
      error: (err: unknown) => {
        this.creating.set(false);
        this.createError.set(err);
      },
    });
  }

  trackById(_index: number, t: ClubTestSummary): string {
    return t.id;
  }
}
