---
name: angular-development
description: Use when writing or modifying Angular components, directives, services, guards, interceptors or templates in frontend/src/app. Enforces the project's reactive patterns (service observables + async pipe, signals for local state), zoneless OnPush components, global style reuse, file size limits and single responsibility.
paths:
  - "frontend/src/app/**/*.ts"
  - "frontend/src/app/**/*.html"
---

# Angular development standards

Angular 22, **zoneless** (no zone.js), standalone components only, TypeScript 6, Vitest, Prettier
(100 columns, single quotes). ESLint (`frontend/eslint.config.mjs`) enforces OnPush, `inject()`,
control flow and template a11y: `npm run lint` must stay clean.

For styling rules use the `ui-ux-design` skill; for strings the `i18n-keys` skill; for tests
`testing-standards`.

## Reactive state: what goes where

| State | Pattern |
|---|---|
| Server/shared state owned by a service | private `BehaviorSubject`, exposed as `readonly foo$ = subject.asObservable()` |
| Rendering a service stream | `| async` in the template (`@if (vm$ | async; as vm)`) — never `.subscribe()` to copy it into a field |
| Derived view data | RxJS operators (`map`, `combineLatest`) or `computed()` — never a method called from the template |
| Local UI state (open, selected tab, hover) | `signal()` / `computed()` |
| Component inputs / outputs in new code | `input()`, `input.required()`, `output()`, `model()` |
| A stream needed as a signal (rare, e.g. inside `computed`) | `toSignal(stream$)` once, in the field initializer |

Because the app is zoneless, only signals, `| async`, template events and input changes schedule
rendering. A field assigned in a `subscribe` callback does **not** re-render — another reason not to do it.

### `subscribe()` is for side effects only

User-triggered API calls (save, join, delete), navigation, writing to storage. Always end the
subscription: `takeUntilDestroyed(this.destroyRef)` (or `takeUntilDestroyed()` in an injection context).

```typescript
@Component({
  selector: 'app-club-sessions',
  imports: [AsyncPipe, TranslatePipe, SessionCardComponent],
  templateUrl: './club-sessions.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubSessionsComponent {
  private readonly sessions = inject(ClubSessionService);
  private readonly destroyRef = inject(DestroyRef);

  readonly clubId = input.required<string>();
  readonly joined = output<string>();
  readonly showPast = signal(false);

  readonly sessions$ = toObservable(this.clubId).pipe(
    switchMap((id) => this.sessions.list$(id)),
  );

  join(sessionId: string): void {
    this.sessions
      .join(sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.joined.emit(sessionId));
  }
}
```

## Component conventions

- Standalone is the default: don't write `standalone: true` in new code, never create an `NgModule`.
- `changeDetection: ChangeDetectionStrategy.OnPush` on every component.
- `inject()` instead of constructor parameters.
- Control flow `@if` / `@for` (with `track`) / `@switch`; never `*ngIf` / `*ngFor`.
- Text through the standalone `TranslatePipe` (`| translate`); there is no `TranslateModule`.
  `TranslateService.currentLang` is a signal; use `getCurrentLang()` for a plain value.
- Routes are lazy (`loadComponent`) and guarded (`authGuard`, `coachGuard`) in `app.routes.ts`. New
  destinations are declared once in `components/layout/app-nav/nav-config.ts`.
- Dialogs use `<app-modal-shell>`; confirmations use `ConfirmDialogService.ask()`, never `window.confirm()`.
- Full-height pages use `var(--app-content-height)`.

## Errors: no fake data

Requests fail through `interceptors/error.interceptor.ts` → `ErrorToastService`; the UI renders its
empty state. Never `catchError(() => of(MOCK_DATA))`. The only acceptable `catchError` maps to an empty
value **after** the error has been surfaced.

## Size and responsibility

- Component ≤ 400 lines (TS + HTML), template ≤ 250 lines, service ≤ 400 lines. Extract a child
  component into a sub-folder of the parent, or a focused service, before going over.
- A page component loads and orchestrates; cards, forms and dialogs render one thing each and talk
  through inputs/outputs. A service owns one domain; utilities go in `utils/` as pure functions with specs.
- Pure logic (math, parsing, protocol code) lives outside components so it can be unit-tested — see the
  home-trainer and grandma-game layering in CLAUDE.md.

## Don't

| Don't | Do instead |
|---|---|
| `this.items = data` in `subscribe` for the template | `items$` + `| async` |
| Method calls in templates for derived data | `computed()` / piped observable |
| `@Input()` / `@Output()` in new code | `input()` / `output()` |
| Constructor injection | `inject()` |
| Hardcoded English in templates | `{{ 'KEY' | translate }}` |
| `calc(100vh - 64px)` | `var(--app-content-height)` |
| A new page linked only from a template | `nav-config.ts` entry |
| A new backend call without a mock route | Add it to `e2e-smoke/mock-api/server.mjs` |

## Before you finish

```bash
cd frontend
npx tsc -p tsconfig.app.json --noEmit
npm run lint
npx ng test --watch=false --include="src/app/<area>/**/*.spec.ts"
npm run e2e:smoke      # when a page, route or API call changed
```
