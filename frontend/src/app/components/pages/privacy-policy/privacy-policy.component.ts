import { ChangeDetectionStrategy, Component, ViewEncapsulation, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, map, switchMap } from 'rxjs';
import { uiLocale } from '../../../utils/locale.util';

type PolicyLang = 'en' | 'fr';

const POLICY_URLS: Record<PolicyLang, string> = {
  en: '/assets/privacy.html',
  fr: '/assets/privacy.fr.html',
};

/**
 * Public privacy policy page (`/privacy`), the stable URL given to third-party providers
 * (Garmin, COROS, Strava, …). The policy text lives in `/assets/privacy*.html` so the
 * login page and this page share a single source.
 */
@Component({
  selector: 'app-privacy-policy',
  standalone: true,
  imports: [AsyncPipe, RouterLink, TranslatePipe],
  templateUrl: './privacy-policy.component.html',
  styleUrl: './privacy-policy.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unencapsulated so the styles reach the policy HTML injected with innerHTML; every
  // selector is scoped under app-privacy-policy.
  encapsulation: ViewEncapsulation.None,
})
export class PrivacyPolicyComponent {
  private readonly http = inject(HttpClient);
  private readonly sanitizer = inject(DomSanitizer);

  readonly lang$ = new BehaviorSubject<PolicyLang>(uiLocale() === 'fr-FR' ? 'fr' : 'en');

  readonly policy$: Observable<SafeHtml> = this.lang$.pipe(
    switchMap((lang) => this.http.get(POLICY_URLS[lang], { responseType: 'text' })),
    map((html) => this.extractBody(html)),
  );

  setLang(lang: PolicyLang): void {
    this.lang$.next(lang);
  }

  /** Keeps only the policy body; the asset is our own static file, so it is trusted. */
  private extractBody(html: string): SafeHtml {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style').forEach((el) => el.remove());
    return this.sanitizer.bypassSecurityTrustHtml(doc.body.innerHTML);
  }
}
