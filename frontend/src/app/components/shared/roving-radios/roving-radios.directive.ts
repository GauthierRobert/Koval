import { AfterViewChecked, Directive, ElementRef, HostListener, inject } from '@angular/core';

const STEPS: Record<string, number | 'first' | 'last'> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
  Home: 'first',
  End: 'last',
};

/**
 * Keyboard behaviour of a radio group made of buttons (`role="radiogroup"` around
 * `role="radio"`): one Tab stop, on the checked radio, and the arrow keys (Home, End) move
 * to the next radio and choose it, as with native radios.
 *
 *   <div role="radiogroup" appRovingRadios> <button role="radio" [attr.aria-checked]="…">
 */
@Directive({
  selector: '[appRovingRadios]',
  standalone: true,
})
export class RovingRadiosDirective implements AfterViewChecked {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  ngAfterViewChecked(): void {
    const radios = this.radios();
    const checked = radios.find((r) => r.getAttribute('aria-checked') === 'true') ?? radios[0];
    for (const radio of radios) {
      const tabindex = radio === checked ? '0' : '-1';
      if (radio.getAttribute('tabindex') !== tabindex) radio.setAttribute('tabindex', tabindex);
    }
  }

  @HostListener('keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    const radios = this.radios();
    const at = radios.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    // The keys are the group's: not the ride's shortcuts, not the page's scrolling.
    event.preventDefault();
    event.stopPropagation();
    const n = radios.length;
    const next = step === 'first' ? 0 : step === 'last' ? n - 1 : (at + step + n) % n;
    if (next === at) return;
    radios[next].focus();
    radios[next].click();
  }

  private radios(): HTMLElement[] {
    const all = this.host.nativeElement.querySelectorAll<HTMLElement>('[role="radio"]');
    return [...all].filter((r) => !(r as HTMLButtonElement).disabled);
  }
}
