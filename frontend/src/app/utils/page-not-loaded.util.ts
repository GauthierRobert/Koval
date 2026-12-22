import { inject } from '@angular/core';
import { NavigationError } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../services/error-toast.service';

/** What Chrome, Firefox and Safari say when the code of a page cannot be downloaded. */
const NOT_DOWNLOADED =
  /dynamically imported module|importing a module script failed|ChunkLoadError|Loading chunk/i;

/** True when code split off the app could not be fetched: offline, or a new version is online. */
export function isCodeNotDownloaded(error: unknown): boolean {
  return NOT_DOWNLOADED.test(error instanceof Error ? error.message : String(error));
}

/**
 * Router error handler: a link whose page cannot be downloaded used to do nothing at all. Says so
 * and offers to load the destination again from scratch.
 */
export function reportPageNotLoaded(event: NavigationError): void {
  if (!isCodeNotDownloaded(event.error)) return;
  const translate = inject(TranslateService);
  const toasts = inject(ErrorToastService);
  const message = translate.instant('COMMON.OPEN_FAILED') as string;
  toasts.dismissMessage(message); // a second try: one toast, not a pile
  toasts.showWithAction(
    message,
    {
      label: translate.instant('COMMON.RELOAD') as string,
      onClick: () => window.location.assign(event.url),
    },
    'error',
    12_000,
  );
}
