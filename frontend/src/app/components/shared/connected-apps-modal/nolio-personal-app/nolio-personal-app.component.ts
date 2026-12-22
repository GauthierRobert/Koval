import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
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
import { SaveErrorComponent } from '../../save-error/save-error.component';
import { ConfirmDialogService } from '../../confirm-dialog/confirm-dialog.service';
import { IconComponent } from '../../icon/icon.component';

type CopyField = 'redirect' | 'scopes' | 'webhook';

/** Form for the user's own Nolio API app, shown under the Nolio row of Connected apps. */
@Component({
  selector: 'app-nolio-personal-app',
  standalone: true,
  imports: [IconComponent, AsyncPipe, FormsModule, TranslatePipe, SaveErrorComponent],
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
  readonly loadFailed = signal(false);
  readonly saveError = signal<unknown>(null);
  /** Save was asked with something missing: say it under the field, until it is filled in. */
  readonly checked = signal(false);

  private readonly savedClientId = signal('');
  private readonly clientIdInput = viewChild<ElementRef<HTMLInputElement>>('clientIdInput');
  private readonly clientSecretInput = viewChild<ElementRef<HTMLInputElement>>('clientSecretInput');

  /** Typed and not saved: the dialog asks before closing. */
  readonly unsaved = computed(
    () =>
      this.clientId().trim() !== this.savedClientId() ||
      !!this.clientSecret().trim() ||
      !!this.webhookSecret().trim(),
  );

  ngOnInit(): void {
    // Starts folded: the Nolio row's note points here when this is the only way to connect.
    this.load();
  }

  load(): void {
    this.loadFailed.set(false);
    this.service
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (app) => {
          // The form shows at once from an earlier visit: keep what was typed meanwhile.
          if (!this.unsaved()) this.showSaved(app.clientId ?? '');
        },
        error: () => this.loadFailed.set(true),
      });
  }

  /** The form shows what is stored: nothing typed is left. */
  private showSaved(clientId: string): void {
    this.savedClientId.set(clientId);
    this.clientId.set(clientId);
    this.clientSecret.set('');
    this.webhookSecret.set('');
    this.checked.set(false);
  }

  clientIdMissing(): boolean {
    return !this.clientId().trim();
  }

  /** Needed the first time only: a stored secret is kept when left blank. */
  clientSecretMissing(app: NolioPersonalApp): boolean {
    return !app.configured && !this.clientSecret().trim();
  }

  canSave(app: NolioPersonalApp): boolean {
    return !this.saving() && !this.clientIdMissing() && !this.clientSecretMissing(app);
  }

  save(app: NolioPersonalApp): void {
    if (this.saving()) return;
    if (!this.canSave(app)) {
      this.checked.set(true);
      const field = this.clientIdMissing() ? this.clientIdInput() : this.clientSecretInput();
      field?.nativeElement.focus();
      return;
    }
    this.saveError.set(null);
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
          this.showSaved(this.clientId().trim());
          this.toast.show(this.translate.instant('SETTINGS.NOLIO_BYO_SAVED'), 'success');
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.saveError.set(error);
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
    this.saveError.set(null);
    this.saving.set(true);
    this.service
      .remove()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.showSaved('');
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.saveError.set(error);
        },
      });
  }

  copy(field: CopyField, value: string | null): void {
    if (!value) return;
    navigator.clipboard?.writeText(value).then(
      () => {
        this.copied.set(field);
        setTimeout(() => {
          if (this.copied() === field) this.copied.set(null);
        }, 2000);
      },
      () => undefined, // refused by the browser: the text beside the button can be selected
    );
  }
}
