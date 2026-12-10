import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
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
import { IconComponent } from '../../icon/icon.component';

type CopyField = 'redirect' | 'scopes' | 'webhook';

/** Form for the user's own Nolio API app, shown under the Nolio row of Connected apps. */
@Component({
  selector: 'app-nolio-personal-app',
  standalone: true,
  imports: [IconComponent, AsyncPipe, FormsModule, TranslatePipe],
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

  vm$ = this.service.app$.pipe(
    filter((app): app is NolioPersonalApp => app !== null),
    map((app) => ({ ...app, webhookUrl: this.service.webhookUrl(app) })),
  );

  expanded = false;
  readonly saving = signal(false);
  readonly copied = signal<CopyField | null>(null);
  readonly clientId = signal('');
  readonly clientSecret = signal('');
  readonly webhookSecret = signal('');

  ngOnInit(): void {
    // Starts folded: the Nolio row's note points here when this is the only way to connect.
    this.service
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((app) => this.clientId.set(app.clientId ?? ''));
  }

  canSave(app: NolioPersonalApp): boolean {
    return (
      !this.saving() && !!this.clientId().trim() && (app.configured || !!this.clientSecret().trim())
    );
  }

  save(app: NolioPersonalApp): void {
    if (!this.canSave(app)) return;
    this.saving.set(true);
    this.service
      .save({
        clientId: this.clientId().trim(),
        clientSecret: this.clientSecret().trim() || undefined,
        webhookSecret: this.webhookSecret().trim() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.clientSecret.set('');
          this.webhookSecret.set('');
          this.toast.show(this.translate.instant('SETTINGS.NOLIO_BYO_SAVED'), 'success');
        },
        error: () => this.saving.set(false),
      });
  }

  async remove(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('SETTINGS.NOLIO_BYO_REMOVE_CONFIRM'),
      confirmLabel: this.translate.instant('COMMON.REMOVE'),
      danger: true,
    });
    if (!confirmed) return;
    this.saving.set(true);
    this.service
      .remove()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.clientId.set('');
          this.clientSecret.set('');
          this.webhookSecret.set('');
        },
        error: () => this.saving.set(false),
      });
  }

  copy(field: CopyField, value: string | null): void {
    if (!value) return;
    navigator.clipboard.writeText(value).then(() => {
      this.copied.set(field);
      setTimeout(() => {
        if (this.copied() === field) this.copied.set(null);
      }, 2000);
    });
  }
}
