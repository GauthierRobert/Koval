package com.koval.trainingplannerbackend.training.notation;

/**
 * The notation grammar as read by MCP clients (tool descriptions). Keep in step with
 * {@link WorkoutNotationParser}, {@code PlanNotationParser} and the end-user skill
 * {@code skills/koval-notation/} at the repository root.
 */
public final class NotationGrammar {

    private NotationGrammar() {
    }

    public static final String WORKOUT = """
            WORKOUT NOTATION. Segments separated by '-' (also ',' '+' or a newline). \
            Amount: 10min, 1.5h, 30s, 2km, 400m. \
            Targets (percent of FTP for bike, of threshold-pace speed for run, of CSS speed for swim): \
            '10min 85%' steady; '10min 60>90%' ramp; '10min Z2' zone of the athlete's default power/pace zone \
            system, else Koval's built-in zones (bike Z1-Z7, run and swim Z1-Z5), taken at the zone's target %; \
            '20min 250W' watts and '4:30/km' run pace and '1:45/100m' swim pace (converted to % with the \
            athlete's FTP / threshold pace / CSS, which must be set); '5:00>4:30/km' pace ramp. \
            Kinds: 'W' warm-up and 'C' cool-down (optionally followed by a target: '15min W60%', '10min C Z1'; \
            without one: bike 55/50%, run 70/68%, swim 84/82%), \
            'P' passive recovery ('2min P'), 'F' free (no target). No target = free. \
            Repeats: '5x(3min 110% - 2min 50%)', nested repeats allowed, single-block repeat '8x400m 95%'; \
            rest between repetitions after the repeat: 'r2min' passive or 'r2min 60%' active \
            ('3x(10min 95%) r3min'). Inside a repeat, % blocks are INTERVAL, outside STEADY. \
            Extras after a block, any order: '@90' cadence (rpm, or strokes/min for swim); swim stroke \
            FR BK BR FLY IM KICK PULL DRILL CHOICE; swim equipment '+paddles' '+buoy' '+fins' '+snorkel' \
            '+band' '+kickboard'; send-off '/1:40' or '/90s' (swimmer leaves every N); custom label "Label" \
            in double quotes; block note {free text} in braces. \
            Brick (multisport): put 'T1' (swim to bike) or 'T2' (bike to run) between legs, optionally with \
            a duration '2min T2' (default 1min); legs are read as swim / bike / run around the transitions. \
            Heart-rate targets are not supported: targets are % of FTP / pace / CSS; heart-rate zones \
            (LTHR, max HR) only analyse completed sessions. Use power/pace zones or % instead. \
            Examples — run: '15min W - 3x(10min 95%) r3min - 10min C'; \
            swim: '400m W FR - 8x(50m DRILL +fins /1:10) - 4x(100m FR 1:40/100m) r20s - 200m C'; \
            brick: '60min Z2 - 2min T2 - 20min 4:45/km'.""";

    public static final String BATCH = """
            BATCH TEXT: one workout per line, fields separated by '|': \
            'SPORT | Title | TYPE | notation | desc: text'. SPORT is required (BIKE/CYCLING, RUN/RUNNING, \
            SWIM/SWIMMING, BRICK). Title, TYPE (VO2MAX, THRESHOLD, SWEET_SPOT, ENDURANCE, SPRINT, RECOVERY, \
            MIXED, TEST; default MIXED) and 'desc:' are optional; the notation is the last field before desc. \
            Lines starting with '#' and blank lines are ignored. Max 200 workouts. Example: \
            'RUN | Threshold 3x10 | THRESHOLD | 15min W - 3x(10min 95%) r2min - 10min C'.""";

    public static final String PLAN = """
            PLAN TEXT, line by line ('#' comments and blank lines ignored, indentation free): \
            1) Header: 'PLAN <title> | <SPORT> | start YYYY-MM-DD' (sport and start optional; without a sport \
            it is inferred from the workouts, BRICK when mixed; the start date is only a suggestion — the plan \
            is created as DRAFT and activated separately). Optional 'DESC <text>' lines for the description. \
            2) Named workouts: '@alias = [SPORT |] [Title |] [TYPE |] notation' (sport defaults to the plan \
            sport). 3) Weeks: 'W1 Base 1', a range 'W2-W4 Build' (the following day lines apply to every \
            week of the range), a copy 'W5 = W1' or 'W6-W7 Peak = W1' (copy of an earlier week, more day lines \
            may follow), optional target load '| tss 450'. 4) Days under a week: \
            'MON|TUE|WED|THU|FRI|SAT|SUN' (or LUN MAR MER JEU VEN SAM DIM) then entries separated by ';': \
            '@alias', an inline workout '[SPORT |] [Title |] [TYPE |] notation', 'lib:"Exact title"' to \
            reuse a workout already in the library, 'note: text' for the day notes, 'rest'. Several \
            workouts per day are allowed. Each alias and each identical inline workout becomes ONE training \
            reused on every day it appears. The plan length is the highest week number (max 52). Example: \
            'PLAN 8 weeks FTP | BIKE | start 2027-01-04\\n@ss = Sweet spot | SWEET_SPOT | 10min W - \
            2x(20min 90%) r5min - 10min C\\n@z2 = Endurance | 90min Z2\\nW1 Base 1 | tss 350\\nTUE @ss\\n\
            THU 10min W - 5x(3min 110%) r3min - 10min C\\nSAT @z2 ; RUN | Brick run | 20min Z2\\n\
            W2-W3 = W1\\nW4 Recovery\\nTUE @z2'.""";
}
