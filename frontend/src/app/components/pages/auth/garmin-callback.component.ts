import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { take } from 'rxjs/operators';
import { GarminSyncService } from '../../../services/garmin-sync.service';
import { completeProviderLink } from './provider-link-callback';

/** Garmin OAuth 2.0 redirect target (account linking only). */
@Component({
  selector: 'app-garmin-callback',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GarminCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private garminSync = inject(GarminSyncService);

  ngOnInit(): void {
    this.route.queryParams
      .pipe(take(1))
      .subscribe((params) =>
        completeProviderLink(params, this.router, 'Garmin', (code, state) =>
          this.garminSync.completeOAuth(code, state),
        ),
      );
  }
}
