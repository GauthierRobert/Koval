import type { TranslateService } from '@ngx-translate/core';
import { uiLocale } from '../locale.util';
import { ServerPhrase, translatePhrase, translationOf } from './server-phrase';

const NAMESPACE = 'NOTATION_ERRORS';

/** Mistakes the workout and plan text parsers of the backend describe in English. */
const PHRASES: readonly ServerPhrase[] = [
  // Profile
  [/^Set your FTP /, 'NEEDS_FTP'],
  [/^Set your threshold pace /, 'NEEDS_PACE'],
  [/^Set your CSS /, 'NEEDS_CSS'],
  // Workout
  [/^The workout is empty/, 'EMPTY'],
  [/^Unexpected character '(?<found>.)'/, 'UNEXPECTED'],
  [/^Unexpected '(?<found>.*)'$/, 'UNEXPECTED'],
  [/^Unclosed label/, 'UNCLOSED_LABEL'],
  [/^Unclosed description/, 'UNCLOSED_DESCRIPTION'],
  [/^Expected a duration, a distance or a repeat/, 'EXPECTED_BLOCK'],
  [/^Repeat count must be/, 'REPEAT_COUNT'],
  [/^Expected '\)' to close the repeat/, 'REPEAT_UNCLOSED'],
  [/^A repeat needs at least one block/, 'REPEAT_EMPTY'],
  [/^Rest between repeats/, 'REST_DURATION'],
  [/^Expected a unit after (?<value>\S+)/, 'UNIT_MISSING'],
  [/^Unknown unit '(?<unit>.*)' \(/, 'UNIT_UNKNOWN'],
  [/^(Duration and distance|A time|Intensity) must be positive/, 'ABOVE_ZERO'],
  [/^Heart-rate targets are not supported/, 'NO_HEART_RATE'],
  [/^Expected '%', 'W' or '>' after (?<value>\S+)/, 'TARGET_UNIT'],
  [/^Expected (the ramp end value|'%' or 'W' after the ramp)/, 'RAMP_END'],
  [/^A pace needs/, 'PACE_UNIT'],
  [/^Expected a cadence/, 'CADENCE'],
  [/^Expected a send-off/, 'SEND_OFF'],
  [/^(Expected (a time|':' in a time|seconds in a time) like|Seconds must be written)/, 'TIME'],
  [/^(Repeat count|Rest intensity|Cadence|Intensity) must be a whole number/, 'WHOLE_NUMBER'],
  [/^Unknown word '(?<word>.*)'/, 'WORD_UNKNOWN'],
  // List of workouts
  [/^Start the line with the sport/, 'LINE_SPORT'],
  [/^The line has no workout/, 'LINE_EMPTY'],
  [/^Unexpected field '(?<field>.*)': write/, 'LINE_FIELD'],
  [/^Write at least one workout line/, 'BATCH_EMPTY'],
  [/^At most (?<max>\d+) workouts per import/, 'BATCH_MAX'],
  // Plan
  [/^Start with a header line/, 'PLAN_HEADER'],
  [/^The plan needs a title/, 'PLAN_TITLE'],
  [/^Invalid start date '(?<date>.*)' \(/, 'PLAN_START'],
  [/^Unknown plan field '(?<field>.*)': use/, 'PLAN_FIELD'],
  [/^Unknown week field '(?<field>.*)': use/, 'WEEK_FIELD'],
  [/^Weeks must be between 1 and (?<max>\d+)/, 'WEEK_RANGE'],
  [/^Copy a week with/, 'WEEK_COPY'],
  [/^(?<week>W\d+) must be written above/, 'WEEK_COPY_ORDER'],
  [/^Write a week \(W1/, 'DAY_WITHOUT_WEEK'],
  [/^Unrecognised line/, 'PLAN_LINE'],
  [/^Workout (?<key>\S+) is already defined/, 'ALIAS_TWICE'],
  [/^Unknown workout (?<key>\S+): define/, 'ALIAS_UNKNOWN'],
  [/^lib: needs the exact title/, 'LIBRARY_TITLE'],
  [/^No workout titled "(?<title>.*)" in your library/, 'LIBRARY_UNKNOWN'],
  [/^The plan has no week/, 'PLAN_NO_WEEK'],
  [/^The plan has no workout/, 'PLAN_NO_WORKOUT'],
];

/** "(found 'xyz' at position 12)", which the parser adds to most mistakes. */
const PLACE = / \(found (?:end of text|'(?<found>.*)') at position (?<position>\d+)\)$/s;

/**
 * A mistake in the text of a workout or plan, in the user's language. A sentence we do not know
 * stays in English in English, and becomes a general one in French.
 */
export function notationErrorText(message: string, translate: TranslateService | null): string {
  const place = PLACE.exec(message);
  const mistake = place ? message.slice(0, place.index) : message;
  const text =
    translatePhrase(mistake, PHRASES, NAMESPACE, translate) ??
    (uiLocale() === 'en-US' ? mistake : translationOf(translate, `${NAMESPACE}.UNKNOWN`)) ??
    mistake;
  if (!place) return text;
  const { found, position } = place.groups ?? {};
  const where = translationOf(
    translate,
    `${NAMESPACE}.${found === undefined ? 'AT_END' : 'AT_POSITION'}`,
    { found, position },
  );
  return where ? `${text} ${where}` : text;
}
