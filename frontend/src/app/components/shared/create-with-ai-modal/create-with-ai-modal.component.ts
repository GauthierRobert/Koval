import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ActionContext,
  ActionResult,
  AIActionService,
  AIActionType,
} from '../../../services/ai-action.service';
import { ZoneService } from '../../../services/zone.service';
import { ZoneSystem } from '../../../services/zone';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../save-error/save-error.component';

const SPORTS = ['CYCLING', 'RUNNING', 'SWIMMING'] as const;

/**
 * Describe a workout (or a zone system) and let the AI create it. Lives for one opening: put it
 * under `@if`. The description stays when the AI refuses or fails, so it can be changed.
 */
@Component({
  selector: 'app-create-with-ai-form',
  standalone: true,
  imports: [TranslatePipe, ModalShellComponent, SaveErrorComponent],
  templateUrl: './create-with-ai-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateWithAiFormComponent implements OnInit {
  private aiActionService = inject(AIActionService);
  private zoneService = inject(ZoneService);
  private destroyRef = inject(DestroyRef);

  readonly actionType = input.required<AIActionType>();
  readonly context = input<ActionContext>({});
  readonly label = input('');
  readonly closed = output<void>();
  readonly created = output<ActionResult>();

  private readonly promptField = viewChild.required<ElementRef<HTMLTextAreaElement>>('promptField');

  readonly sports = SPORTS;
  readonly forZones = computed(() => this.actionType() === 'ZONE_CREATION');
  /** Prefix of the texts that differ between a workout and a zone system. */
  readonly kind = computed(() => (this.forZones() ? 'ZONES' : 'WORKOUT'));

  readonly prompt = signal('');
  readonly sport = signal<string>('CYCLING');
  /** Null: the default system of the sport. */
  private readonly pickedZoneSystem = signal<string | null>(null);
  private readonly allZoneSystems = signal<ZoneSystem[]>([]);
  readonly zoneSystems = computed(() =>
    this.allZoneSystems().filter((z) => z.sportType === this.sport()),
  );
  readonly zoneSystemId = computed(
    () => this.pickedZoneSystem() ?? this.zoneSystems().find((z) => z.defaultForSport)?.id ?? '',
  );

  readonly loading = signal(false);
  readonly promptMissing = signal(false);
  readonly error = signal<unknown>(null);
  /** What the AI answered instead of creating something. */
  readonly answer = signal<string | null>(null);

  ngOnInit(): void {
    if (this.forZones()) return;
    this.zoneService
      .getMyZoneSystems()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (systems) => this.allZoneSystems.set(systems),
        error: () => undefined, // optional: without the list the sport's default zones are used
      });
  }

  onPrompt(text: string): void {
    this.prompt.set(text);
    if (text.trim()) this.promptMissing.set(false);
  }

  pickSport(sport: string): void {
    this.sport.set(sport);
    this.pickedZoneSystem.set(null);
  }

  pickZoneSystem(id: string): void {
    this.pickedZoneSystem.set(id);
  }

  submit(): void {
    if (this.loading()) return;
    const prompt = this.prompt().trim();
    if (!prompt) {
      this.promptMissing.set(true);
      this.promptField().nativeElement.focus();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.answer.set(null);
    const context: ActionContext = this.forZones()
      ? this.context()
      : { ...this.context(), sport: this.sport(), zoneSystemId: this.zoneSystemId() || undefined };
    this.aiActionService.executeAction(prompt, this.actionType(), context).subscribe({
      next: (result) => {
        this.loading.set(false);
        if (result.success) this.created.emit(result);
        else {
          // A crash on the server comes back as an answer too, with its technical message.
          const technical = /^(Action failed:|Could not complete)/.test(result.content ?? '');
          this.answer.set(technical ? '' : (result.content ?? ''));
        }
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(error);
      },
    });
  }
}

/** "Create with AI", opened by `isOpen`. */
@Component({
  selector: 'app-create-with-ai-modal',
  standalone: true,
  imports: [CreateWithAiFormComponent],
  template: `
    @if (isOpen()) {
      <app-create-with-ai-form
        [actionType]="actionType()"
        [context]="context()"
        [label]="label()"
        (closed)="closed.emit()"
        (created)="created.emit($event)"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateWithAiModalComponent {
  readonly isOpen = input(false);
  readonly actionType = input<AIActionType>('TRAINING_CREATION');
  readonly context = input<ActionContext>({});
  /** Dialog title; defaults to the translated "Create with AI". */
  readonly label = input('');
  readonly closed = output<void>();
  readonly created = output<ActionResult>();
}
