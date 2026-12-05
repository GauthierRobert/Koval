import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** A provider setting shown as a labelled on/off switch (auto-push, auto-sync). */
@Component({
  selector: 'app-connected-app-switch',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <label class="app-option app-option--switch">
      <span>{{ labelKey() | translate }}</span>
      <input
        type="checkbox"
        role="switch"
        class="app-switch"
        [checked]="checked()"
        (change)="toggled.emit($any($event.target).checked)"
      />
    </label>
  `,
  styleUrl: './connected-app-options.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedAppSwitchComponent {
  readonly labelKey = input.required<string>();
  readonly checked = input(false);
  readonly toggled = output<boolean>();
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
