import { Observable } from 'rxjs';

/** Emits when the light/dark mode or the theme pack changes: a canvas has to be drawn again. */
export const themeChange$ = new Observable<void>((subscriber) => {
  const observer = new MutationObserver(() => subscriber.next());
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-theme-pack'],
  });
  return () => observer.disconnect();
});
