import type { ServerPhrase } from './server-phrase';

/**
 * Error codes that mean the same thing to the user. Every other code is its own key under
 * `COMMON.API_ERRORS`: to translate a new backend code, add the key.
 */
export const API_CODE_ALIASES: Readonly<Record<string, string>> = {
  DATE_RANGE_TOO_LONG: 'DATE_RANGE_TOO_LARGE',
  SCHEDULE_RANGE_TOO_LARGE: 'DATE_RANGE_TOO_LARGE',
  INVALID_SCHEDULE_RANGE: 'INVALID_DATE_RANGE',
  RULE_ADD_BLOCKED: 'TEST_LOCKED',
  RULE_REMOVE_BLOCKED: 'TEST_LOCKED',
  SEGMENT_ADD_BLOCKED: 'TEST_LOCKED',
  SEGMENT_REMOVE_BLOCKED: 'TEST_LOCKED',
  SEGMENT_SHAPE_LOCKED: 'TEST_LOCKED',
  FORMULA_BLANK: 'FORMULA_INVALID',
  FORMULA_EVAL: 'FORMULA_INVALID',
  FORMULA_NOT_NUMERIC: 'FORMULA_INVALID',
  FORMULA_PARSE: 'FORMULA_INVALID',
  FORMULA_TOO_LONG: 'FORMULA_INVALID',
  GPX_REQUIRED: 'INVALID_GPX',
};

/**
 * Refusals the backend only describes with a sentence (code VALIDATION_ERROR, FORBIDDEN,
 * BAD_REQUEST or INVALID_STATE). First match wins; keys under `COMMON.API_ERRORS`.
 */
export const API_ERROR_PHRASES: readonly ServerPhrase[] = [
  // Any text
  [/too long \(max (?<max>\d+)/, 'TEXT_TOO_LONG'],
  [/title too long/, 'TEXT_TOO_LONG_NO_MAX'],
  [/Both .* dates? .*required|Both 'from' and 'to' are required/, 'DATES_REQUIRED'],
  // Connected apps
  [/^Cannot unlink (?<app>\w+)/, 'ONLY_LOGIN'],
  [/^This (?<app>\w+) account is already linked/, 'ACCOUNT_LINKED_ELSEWHERE'],
  [/^(?<app>\w+) is not connected (for|with)/, 'APP_NOT_CONNECTED'],
  [/^Athlete has not connected (?<app>\w+)/, 'ATHLETE_APP_NOT_CONNECTED'],
  [/^(?<app>\w+): .*(access token stored|not connected with OAuth)/, 'APP_NOT_CONNECTED'],
  [/^(?<app>\w+) integration (is )?not (configured|enabled)/, 'APP_UNAVAILABLE'],
  [/^(?<app>\w+) did not return a user id/, 'APP_FAILED'],
  [/^(?<app>\w+) API rate limit/, 'APP_BUSY'],
  [/^Kudos already given/, 'KUDOS_ALREADY_GIVEN'],
  [/^No stream data available/, 'STRAVA_NO_STREAMS'],
  [/^(?<app>Strava|Garmin|Polar|Suunto|COROS|Wahoo|Zwift|Nolio): /, 'APP_FAILED'],
  [/^Race completion: /, 'RACE_DETAILS_NOT_FOUND'],
  // Chat
  [/^You must share a club with this user/, 'DM_NOT_ALLOWED'],
  [/^Not an? (active )?member of this (chat )?room/, 'ROOM_NOT_MEMBER'],
  [/^(This room is not joinable|Only club rooms can be joined)/, 'ROOM_NOT_JOINABLE'],
  [/^Message content cannot be empty/, 'MESSAGE_EMPTY'],
  [/^Only the (sender|author|contributor)/, 'AUTHOR_ONLY'],
  // Invite codes (clubs and coaches)
  [/^Invalid invite code/, 'INVITE_UNKNOWN'],
  [/^Invite code has expired/, 'INVITE_EXPIRED'],
  [/^Invite code has reached maximum uses/, 'INVITE_FULL'],
  [/^Invite code is no longer active/, 'INVITE_INACTIVE'],
  // Clubs
  [/^Admin or owner role required/, 'CLUB_ADMIN_ONLY'],
  [/^Already a member or pending/, 'CLUB_ALREADY_MEMBER'],
  [/^Membership request is not pending/, 'REQUEST_ALREADY_HANDLED'],
  [/^Only the owner can /, 'CLUB_OWNER_ONLY'],
  [
    /^(Cannot (change|remove) the (club )?owner|Cannot promote a member to OWNER)/,
    'CLUB_OWNER_FIXED',
  ],
  [/^Owner cannot leave/, 'CLUB_OWNER_CANNOT_LEAVE'],
  [
    /^(Only active members can|User must be an active member|User is not a member of this club|Spotlighted user)/,
    'MEMBER_NOT_ACTIVE',
  ],
  [/^You are not an active member of club/, 'CLUB_NOT_A_MEMBER'],
  [/^Not a member of this club/, 'CLUB_NOT_A_MEMBER'],
  [/^Group with this name already exists/, 'GROUP_NAME_TAKEN'],
  // Club sessions
  [
    /^(Cannot \w+( training)?( \w+)? a cancelled session|Session is already cancelled)/,
    'SESSION_CANCELLED',
  ],
  [/^Session is being updated concurrently/, 'SESSION_BUSY'],
  [/^This session is restricted to group members/, 'SESSION_GROUP_ONLY'],
  [
    /^(Cannot materialize past occurrence|Date .* template|Recurring template is not active)/,
    'SESSION_DATE_GONE',
  ],
  // Fitness tests
  [/^Only coaches can record results for other athletes/, 'RESULT_OTHERS_COACH_ONLY'],
  [/^You can only apply references on your own result/, 'RESULT_OWN_ONLY'],
  // Coaching
  [
    /(not the coach of this athlete|not coached by you|not managed by this coach|not assigned to coach|access this athlete's schedule|view notes for this athlete)/,
    'NOT_COACH_OF_ATHLETE',
  ],
  [/^(Only coaches can|This action requires the COACH role|User is not a coach)/, 'COACH_ONLY'],
  [/^Unable to read the CSV file/, 'CSV_UNREADABLE'],
  [/^Copying a week onto itself/, 'COPY_WEEK_SAME'],
  [/^This group has no athletes/, 'GROUP_EMPTY'],
  [/^Too many target athletes \(max (?<max>\d+)\)/, 'TOO_MANY_ATHLETES'],
  [/^The athlete must join one of your groups/, 'ATHLETE_MUST_JOIN_FIRST'],
  [/^Group name is required/, 'GROUP_NAME_REQUIRED'],
  [
    /(does not belong to this coach|You do not own group|assign to this group|Only the group owner)/,
    'GROUP_NOT_YOURS',
  ],
  [/^Only pending or missed workouts can be rescheduled/, 'WORKOUT_NOT_MOVABLE'],
  [/^(Give a feeling, an RPE or a comment|Feedback is required)/, 'FEEDBACK_EMPTY'],
  [/^Only the athlete can (give feedback|set their own)/, 'ATHLETE_ONLY'],
  // Workouts, plans and races
  [/^You do not have access to this training$/, 'WORKOUT_NO_ACCESS'],
  [/^You do not have permission to modify this training/, 'WORKOUT_READ_ONLY'],
  [/^(You do not have access to|You do not own) this training plan/, 'PLAN_NO_ACCESS'],
  [/^This athlete does not follow the plan/, 'PLAN_NOT_FOLLOWED'],
  [/^A start date is required to activate the plan/, 'PLAN_START_REQUIRED'],
  [/^(Only (active|paused) plans can be|Plan must be in DRAFT or PAUSED)/, 'PLAN_STATUS_CHANGED'],
  [/^Discipline must be /, 'DISCIPLINE_REQUIRED'],
  [/^Loop count must be at least 1/, 'LOOPS_MIN'],
  // Pacing
  [/^FTP is required/, 'PACING_NEEDS_FTP'],
  [/^Swim CSS is required/, 'PACING_NEEDS_CSS'],
  [/^Threshold pace is required/, 'PACING_NEEDS_PACE'],
  [/^Weight is required/, 'PACING_NEEDS_WEIGHT'],
  [/^Wind /, 'PACING_WIND'],
  [/^(Failed to (parse|process) GPX file|GPX file must contain)/, 'INVALID_GPX'],
  // Files
  [/exceeds maximum size/, 'FILE_TOO_LARGE'],
  [/^Image too large/, 'IMAGE_TOO_LARGE'],
  [/^(Unsupported (contentType|image format)|Cannot decode image)/, 'IMAGE_UNSUPPORTED'],
  [/(Upload may not have completed|not confirmed)/, 'UPLOAD_INCOMPLETE'],
  // Sessions
  [/^Cannot group sessions across different days/, 'SESSIONS_DIFFERENT_DAYS'],
  [/^All sessions must share the same sport/, 'SESSIONS_DIFFERENT_SPORTS'],
  [/^compareSessions accepts at most (?<max>\d+)/, 'COMPARE_TOO_MANY'],
  [/^compareSessions requires at least 2/, 'COMPARE_TOO_FEW'],
  [/^Race is not in the athlete's goals/, 'RACE_NOT_A_GOAL'],
  [/^You do not have access to (this )?zone system/, 'ZONES_NO_ACCESS'],
];
