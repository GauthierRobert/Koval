import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * A provider setting shown as a labelled on/off switch (auto-push, auto-sync).
 *
 * Controlled: a click asks for the change but the switch keeps showing `checked` until the parent
 * passes the saved value. A failed save therefore never leaves the switch in a state the server
 * did not accept.
 */
@Component({
  selector: 'app-connected-app-switch',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <label class="app-option app-option--switch" [class.app-option--busy]="busy()">
      <span class="app-option__text">
        <span class="app-option__label">{{ labelKey() | translate }}</span>
        @if (hintKey()) {
          <span class="app-option__hint">{{ hintKey() | translate }}</span>
        }
      </span>
      @if (busy()) {
        <span class="btn-spinner" aria-hidden="true"></span>
      }
      <input
        type="checkbox"
        role="switch"
        class="app-switch"
        [checked]="checked()"
        [disabled]="busy()"
        [attr.aria-busy]="busy()"
        (change)="onChange($event)"
      />
    </label>
  `,
  styleUrl: './connected-app-options.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedAppSwitchComponent {
  readonly labelKey = input.required<string>();
  readonly hintKey = input('');
  readonly checked = input(false);
  readonly busy = input(false);
  readonly toggled = output<boolean>();

  onChange(event: Event): void {
    const box = event.target as HTMLInputElement;
    const wanted = box.checked;
    box.checked = this.checked();
    this.toggled.emit(wanted);
  }
}

/** "Import your past activities" with its button and progress state. */
@Component({
  selector: 'app-connected-app-import',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div class="app-option">
      <span>{{ 'SETTINGS.IMPORT_HISTORY_HINT' | translate }}</span>
      <button
        type="button"
        class="btn-ghost-neutral app-option__btn"
        [disabled]="importing()"
        (click)="import.emit()"
      >
        @if (importing()) {
          <span class="btn-spinner" aria-hidden="true"></span>
        }
        {{ (importing() ? importingKey() : buttonKey()) | translate }}
      </button>
    </div>
  `,
  styleUrl: './connected-app-options.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedAppImportComponent {
  readonly importing = input(false);
  readonly buttonKey = input.required<string>();
  readonly importingKey = input.required<string>();
  readonly import = output<void>();
}
