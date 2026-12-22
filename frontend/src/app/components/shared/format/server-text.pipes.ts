import { inject, Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { notationErrorText } from '../../../utils/server-text/notation-error.util';
import {
  notificationText,
  ServerNotification,
} from '../../../utils/server-text/notification-text.util';
import { raceText } from '../../../utils/server-text/race-text.util';

/** `{{ (n | notificationText).title }}`: a notification of the backend in the user's language. */
@Pipe({ name: 'notificationText', standalone: true })
export class NotificationTextPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform<T extends ServerNotification>(notification: T): T {
    return notificationText(notification, this.translate);
  }
}

/** `{{ item | raceText }}`: gear and segment names of a race briefing. */
@Pipe({ name: 'raceText', standalone: true })
export class RaceTextPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(text: string): string {
    return raceText(text, this.translate);
  }
}

/** `{{ e.message | notationError }}`: a mistake in the text of a workout or plan. */
@Pipe({ name: 'notationError', standalone: true })
export class NotationErrorPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(message: string): string {
    return notationErrorText(message, this.translate);
  }
}
