import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorResponse } from '../../../../../models/error-response.model';
import { KeepFocusDirective } from '../../../../shared/keep-focus/keep-focus.directive';
import { SaveErrorComponent } from '../../../../shared/save-error/save-error.component';

/**
 * "Save this chart" beside the chart it saves: a button, then a name field with a proposed name.
 * The form stays open with the name until the chart is kept: the page then takes it away.
 */
@Component({
  selector: 'app-explorer-save-chart',
  standalone: true,
  imports: [KeepFocusDirective, SaveErrorComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (naming()) {
      <form
        class="name-form"
        appKeepFocus
        (submit)="$event.preventDefault(); submit(nameInput.value)"
      >
        <label for="explorer-chart-name">{{ 'EXPLORER.CHART_NAME' | translate }}</label>
        <input
          #nameInput
          id="explorer-chart-name"
          type="text"
          maxlength="80"
          autocomplete="off"
          enterkeyhint="done"
          [value]="suggestedName()"
          [attr.aria-invalid]="nameMissing() ? 'true' : null"
          [attr.aria-describedby]="nameMissing() ? 'explorer-chart-name-error' : null"
          data-testid="explorer-save-name"
          (input)="nameMissing.set(false)"
          (keydown.escape)="close()"
        />
        <button type="submit" class="btn-primary small" [disabled]="saving()">
          @if (saving()) {
            <span class="btn-spinner" aria-hidden="true"></span>
          }
          {{ 'EXPLORER.SAVE' | translate }}
        </button>
        <button type="button" class="btn-ghost-neutral" (click)="close()">
          {{ 'EXPLORER.CANCEL' | translate }}
        </button>
        @if (nameMissing()) {
          <p id="explorer-chart-name-error" class="modal-error" role="alert">
            {{ 'EXPLORER.NAME_MISSING' | translate }}
          </p>
        }
        <app-save-error [error]="error()" [message]="tooMany()" />
      </form>
    } @else {
      <button
        #openButton
        type="button"
        class="btn-ghost-neutral"
        data-testid="explorer-save"
        (click)="open()"
      >
        {{ 'EXPLORER.SAVE_CHART' | translate }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 100%;
    }
    .name-form {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-sm);
    }
    .name-form label {
      flex-basis: 100%;
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
    .name-form input {
      flex: 1 1 200px;
      min-width: 0;
    }
    .name-form input[aria-invalid='true'] {
      border-color: var(--danger-color);
    }
    .name-form p,
    app-save-error:not(:empty) {
      flex-basis: 100%;
    }
  `,
})
export class ExplorerSaveChartComponent {
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Name proposed when saving the current chart. */
  readonly suggestedName = input('');
  readonly saving = input(false);
  /** Why the last save failed. */
  readonly error = input<unknown>(null);
  readonly save = output<string>();

  /** Local UI state: the name field is open. */
  readonly naming = signal(false);
  readonly nameMissing = signal(false);

  private readonly openButton = viewChild<ElementRef<HTMLButtonElement>>('openButton');
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  /** The one refusal the athlete can act on, in their language. */
  protected readonly tooMany = computed(() => {
    const body = (this.error() as { error?: ErrorResponse | null } | null)?.error;
    return body?.code === 'TOO_MANY_SAVED_CHARTS'
      ? (this.translate.instant('EXPLORER.TOO_MANY') as string)
      : null;
  });

  constructor() {
    effect(() => {
      if (this.error() || this.nameMissing()) this.showAll();
    });
  }

  open(): void {
    this.naming.set(true);
    afterNextRender(() => this.field()?.nativeElement.select(), { injector: this.injector });
    this.showAll();
  }

  close(): void {
    this.naming.set(false);
    this.nameMissing.set(false);
    afterNextRender(() => this.openButton()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  submit(name: string): void {
    const trimmed = name.trim();
    this.nameMissing.set(!trimmed);
    if (trimmed) this.save.emit(trimmed.slice(0, 80));
    else this.field()?.nativeElement.focus();
  }

  /** The form ends the page: on a phone its buttons and messages open below what is on screen. */
  private showAll(): void {
    afterNextRender(() => this.host.nativeElement.scrollIntoView?.({ block: 'center' }), {
      injector: this.injector,
    });
  }
}
