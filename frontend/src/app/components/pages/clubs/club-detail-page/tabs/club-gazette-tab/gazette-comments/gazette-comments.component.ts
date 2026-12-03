import { TranslateModule } from '@ngx-translate/core';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Input,
  OnChanges,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ClubGazetteService } from '../../../../../../../services/club-gazette.service';
import { CommentEntry } from '../../../../../../../models/club-gazette.model';

const COMMENT_MAX = 500;

/** Reader comments on a published gazette edition: list + a short composer. */
@Component({
  selector: 'gazette-comments',
  standalone: true,
  imports: [TranslateModule, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gazette-comments.component.html',
  styleUrls: ['./gazette-comments.component.css'],
})
export class GazetteCommentsComponent implements OnChanges {
  @Input({ required: true }) clubId!: string;
  @Input({ required: true }) editionId!: string;
  @Input() comments: CommentEntry[] = [];

  readonly max = COMMENT_MAX;
  readonly list = signal<CommentEntry[]>([]);
  readonly draft = signal('');
  readonly posting = signal(false);

  private readonly gazetteService = inject(ClubGazetteService);
  private readonly destroyRef = inject(DestroyRef);

  ngOnChanges(): void {
    this.list.set(this.comments ?? []);
  }

  canPost(): boolean {
    const text = this.draft().trim();
    return !this.posting() && text.length > 0 && text.length <= COMMENT_MAX;
  }

  /** Enter alone adds a new line; Ctrl/⌘+Enter posts. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.post();
    }
  }

  post(): void {
    if (!this.canPost()) return;
    this.posting.set(true);
    this.gazetteService
      .addComment(this.clubId, this.editionId, this.draft().trim())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (comment) => {
          this.list.update((all) => [...all, comment]);
          this.draft.set('');
          this.posting.set(false);
        },
        // The error interceptor already reports the failure; keep the draft so nothing is lost.
        error: () => this.posting.set(false),
      });
  }
}
