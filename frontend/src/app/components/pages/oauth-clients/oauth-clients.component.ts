import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, startWith } from 'rxjs/operators';
import { OAuthClientItem, OAuthClientService } from '../../../services/oauth-client.service';
import { SkillsService, SkillSummary } from '../../../services/skills.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { environment } from '../../../../environments/environment';
import { ConnectGuideComponent } from './connect-guide/connect-guide.component';
import { ConnectedAppsComponent } from './connected-apps/connected-apps.component';
import { PromptListComponent } from './prompt-list/prompt-list.component';
import { SkillsLibraryComponent } from './skills-library/skills-library.component';

/** AI assistants page: connect Claude (or any MCP client) to Koval, manage access, get skills. */
@Component({
  selector: 'app-oauth-clients',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    ConnectGuideComponent,
    ConnectedAppsComponent,
    PromptListComponent,
    SkillsLibraryComponent,
  ],
  templateUrl: './oauth-clients.component.html',
  styleUrl: './oauth-clients.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OAuthClientsComponent implements OnInit {
  private readonly oauthClientService = inject(OAuthClientService);
  private readonly skillsService = inject(SkillsService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);

  readonly clients$ = this.oauthClientService.clients$;
  readonly revokingId$ = new BehaviorSubject<string | null>(null);

  /** Null while the skills load. */
  readonly skills$: Observable<SkillSummary[] | null> = this.skillsService.getSkills().pipe(
    catchError(() => of([] as SkillSummary[])),
    startWith(null),
  );

  readonly mcpUrl = `${environment.apiUrl}/mcp/sse`;
  readonly skillsZipUrl = this.skillsService.getZipUrl();
  readonly skillDownloadUrl = (filename: string) => this.skillsService.getDownloadUrl(filename);

  ngOnInit(): void {
    this.oauthClientService.loadClients();
  }

  async revokeClient(client: OAuthClientItem): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('OAUTH_CLIENTS.REVOKE_CONFIRM_TITLE', {
        name: client.clientName,
      }),
      message: this.translate.instant('OAUTH_CLIENTS.REVOKE_CONFIRM_MESSAGE'),
      confirmLabel: this.translate.instant('OAUTH_CLIENTS.BTN_REVOKE'),
      danger: true,
    });
    if (!confirmed) return;
    this.revokingId$.next(client.id);
    this.oauthClientService.revokeClient(client.id).subscribe({
      next: () => this.revokingId$.next(null),
      error: () => this.revokingId$.next(null),
    });
  }
}
