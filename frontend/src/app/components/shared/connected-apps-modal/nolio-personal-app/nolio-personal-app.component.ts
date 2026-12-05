import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { filter, map } from 'rxjs/operators';
import {
  NolioPersonalApp,
  NolioPersonalAppService,
} from '../../../../services/nolio-personal-app.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../confirm-dialog/confirm-dialog.service';

type CopyField = 'redirect' | 'scopes' | 'webhook';

/** Form for the user's own Nolio API app, shown under the Nolio row of Connected apps. */
@Component({
  selector: 'app-nolio-personal-app',
  standalone: true,
  imports: [AsyncPipe, FormsModule, TranslatePipe],
  templateUrl: './nolio-personal-app.component.html',
  styleUrl: './nolio-personal-app.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NolioPersonalAppComponent implements OnInit {
  private service = inject(NolioPersonalAppService);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private confirmDialog = inject(ConfirmDialogService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  vm$ = this.service.app$.pipe(
    filter((app): app is NolioPersonalApp => app !== null),
    map((app) => ({ ...app, webhookUrl: this.service.webhookUrl(app) })),
  );

  expanded = false;
  saving = false;
  copied: CopyField | null = null;
  clientId = '';
  clientSecret = '';
  webhookSecret = '';

  ngOnInit(): void {
    this.service
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((app) => {
        this.clientId = app.clientId ?? '';
        // Open by default when it is the only way to use Nolio, or when it is in use; never
        // fold a panel the user already opened.
        this.expanded = this.expanded || app.configured || !app.sharedAppAvailable;
        this.cdr.markForCheck();
      });
  }

  canSave(app: NolioPersonalApp): boolean {
    return !this.saving && !!this.clientId.trim() && (app.configured || !!this.clientSecret.trim());
  }

  save(app: NolioPersonalApp): void {
    if (!this.canSave(app)) return;
    this.saving = true;
    this.service
      .save({
        clientId: this.clientId.trim(),
        clientSecret: this.clientSecret.trim() || undefined,
        webhookSecret: this.webhookSecret.trim() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving = false;
          this.clientSecret = '';
          this.webhookSecret = '';
          this.toast.show(this.translate.instant('SETTINGS.NOLIO_BYO_SAVED'), 'success');
          this.cdr.markForCheck();
        },
        error: () => {
          this.saving = false;
          this.cdr.markForCheck();
        },
      });
  }

  async remove(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('SETTINGS.NOLIO_BYO_REMOVE_CONFIRM'),
      confirmLabel: this.translate.instant('COMMON.REMOVE'),
      danger: true,
    });
    if (!confirmed) return;
    this.saving = true;
    this.service
      .remove()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving = false;
          this.clientId = '';
          this.clientSecret = '';
          this.webhookSecret = '';
          this.cdr.markForCheck();
        },
        error: () => {
          this.saving = false;
          this.cdr.markForCheck();
        },
      });
  }

  copy(field: CopyField, value: string | null): void {
    if (!value) return;
    navigator.clipboard.writeText(value).then(() => {
      this.copied = field;
      this.cdr.markForCheck();
      setTimeout(() => {
        if (this.copied === field) {
          this.copied = null;
          this.cdr.markForCheck();
        }
      }, 2000);
    });
  }
}
