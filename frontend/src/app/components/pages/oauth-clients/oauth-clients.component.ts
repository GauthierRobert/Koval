import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { OAuthClientItem, OAuthClientService } from '../../../services/oauth-client.service';
import { SkillsService, SkillSummary } from '../../../services/skills.service';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, startWith } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { uiLocale } from '../../../utils/locale.util';

@Component({
  selector: 'app-oauth-clients',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './oauth-clients.component.html',
  styleUrl: './oauth-clients.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OAuthClientsComponent implements OnInit {
  private oauthClientService = inject(OAuthClientService);
  private skillsService = inject(SkillsService);

  clients$ = this.oauthClientService.clients$;
  revoking$ = new BehaviorSubject<string | null>(null);

  /** Null while the skills load. */
  skills$: Observable<SkillSummary[] | null> = this.skillsService.getSkills().pipe(
    catchError(() => of([] as SkillSummary[])),
    startWith(null),
  );

  readonly mcpUrl = `${environment.apiUrl}/mcp/sse`;
  readonly isProduction = environment.production;
  readonly skillsZipUrl = this.skillsService.getZipUrl();

  ngOnInit(): void {
    this.oauthClientService.loadClients();
  }

  revokeClient(client: OAuthClientItem): void {
    this.revoking$.next(client.id);
    this.oauthClientService.revokeClient(client.id).subscribe({
      next: () => this.revoking$.next(null),
      error: () => this.revoking$.next(null),
    });
  }

  skillDownloadUrl(filename: string): string {
    return this.skillsService.getDownloadUrl(filename);
  }

  formatDate(date: string | null): string {
    if (!date) return '-';
    return new Date(date).toLocaleDateString(uiLocale(), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
}
