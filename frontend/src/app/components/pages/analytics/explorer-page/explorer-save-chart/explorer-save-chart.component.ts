import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** "Save this chart" beside the chart it saves: a button, then a name field with a proposed name. */
@Component({
  selector: 'app-explorer-save-chart',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (naming()) {
      <form class="name-form" (submit)="$event.preventDefault(); submit(nameInput.value)">
        <input
          #nameInput
          type="text"
          maxlength="80"
          [value]="suggestedName()"
          [attr.aria-label]="'EXPLORER.CHART_NAME' | translate"
          data-testid="explorer-save-name"
        />
        <button type="submit" class="btn-primary small" [disabled]="saving()">
          {{ 'EXPLORER.SAVE' | translate }}
        </button>
        <button type="button" class="btn-ghost-neutral" (click)="naming.set(false)">
          {{ 'EXPLORER.CANCEL' | translate }}
        </button>
      </form>
    } @else {
      <button
        type="button"
        class="btn-ghost-neutral"
        data-testid="explorer-save"
        [disabled]="saving()"
        (click)="naming.set(true)"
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
    .name-form input {
      flex: 1 1 200px;
      min-width: 0;
    }
  `,
})
export class ExplorerSaveChartComponent {
  /** Name proposed when saving the current chart. */
  readonly suggestedName = input('');
  readonly saving = input(false);
  readonly save = output<string>();

  /** Local UI state: the name field is open. */
  readonly naming = signal(false);

  submit(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.save.emit(trimmed.slice(0, 80));
    this.naming.set(false);
  }
}
