package com.koval.trainingplannerbackend.notation;

import com.koval.trainingplannerbackend.plan.notation.ParsedPlan;
import com.koval.trainingplannerbackend.plan.notation.PlanNotationParser;
import com.koval.trainingplannerbackend.training.notation.BatchNotationParser;
import com.koval.trainingplannerbackend.training.notation.NotationThresholds;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The notation is documented for users in the app's copy-paste prompts and in the end-user skills.
 * The skills ship an exact copy of each prompt, and every example block (fenced as
 * {@code koval-workouts} / {@code koval-plan}) must parse with the real parsers.
 */
class NotationDocsTest {

    private static final Path REPO = Path.of("..");
    private static final Path PROMPTS = REPO.resolve("frontend/public/prompts");
    private static final Pattern FENCE = Pattern.compile("```(koval-workouts|koval-plan)\\R(.*?)```", Pattern.DOTALL);
    /** Thresholds set, so examples may use watts and paces. */
    private static final NotationThresholds T = new NotationThresholds(250, 240, 100);

    @Test
    void skillsShipTheSamePromptsAsTheApp() throws IOException {
        assertSameText(PROMPTS.resolve("koval-workouts-prompt.md"),
                REPO.resolve("skills/koval-workout-text/resources/koval-workouts-prompt.md"));
        assertSameText(PROMPTS.resolve("koval-plan-prompt.md"),
                REPO.resolve("skills/koval-plan-text/resources/koval-plan-prompt.md"));
    }

    /** "Generate a plan with AI" sends the same plan prompt as its system prompt. */
    @Test
    void planGenerationUsesTheSamePlanPrompt() throws IOException {
        assertSameText(PROMPTS.resolve("koval-plan-prompt.md"),
                Path.of("src/main/resources/prompts/koval-plan-prompt.md"));
    }

    @Test
    void everyDocumentedExampleParses() throws IOException {
        List<Path> docs = new ArrayList<>();
        try (var files = Files.list(PROMPTS)) {
            files.filter(p -> p.toString().endsWith(".md")).forEach(docs::add);
        }
        int examples = 0;
        for (Path doc : docs) {
            Matcher m = FENCE.matcher(Files.readString(doc));
            while (m.find()) {
                examples++;
                String text = m.group(2);
                if (m.group(1).equals("koval-workouts")) {
                    BatchNotationParser.Result r = BatchNotationParser.parse(text, T);
                    assertThat(r.errors()).as("batch example in %s", doc).isEmpty();
                } else {
                    ParsedPlan p = PlanNotationParser.parse(text, T);
                    assertThat(p.errors()).as("plan example in %s", doc).isEmpty();
                }
            }
        }
        assertThat(examples).isGreaterThanOrEqualTo(2);
    }

    private static void assertSameText(Path a, Path b) throws IOException {
        assertThat(Files.readString(b).replace("\r\n", "\n"))
                .as("%s must be an exact copy of %s", b, a)
                .isEqualTo(Files.readString(a).replace("\r\n", "\n"));
    }
}
