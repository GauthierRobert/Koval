package com.koval.trainingplannerbackend.skills;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Reads the real end-user skills that the build copies from {@code ../skills} into
 * {@code target/classes/skills}.
 */
class SkillServiceTest {

    private static final String SHARED_METHOD = "resources/training-methods/polarized.md";

    private SkillService service;

    @BeforeEach
    void setUp() {
        service = new SkillService();
    }

    private static Map<String, String> unzip(byte[] zip) throws IOException {
        Map<String, String> entries = new LinkedHashMap<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            ZipEntry e;
            while ((e = in.getNextEntry()) != null) {
                entries.put(e.getName(), new String(in.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        return entries;
    }

    private SkillSummary parse(String skillName, String content) {
        return ReflectionTestUtils.invokeMethod(service, "parseFrontmatter", skillName, content);
    }

    @Test
    void listSkills_givenClasspathSkills_returnsAllBundlesSortedWithoutShared() {
        List<SkillSummary> skills = service.listSkills();

        assertThat(skills).extracting(SkillSummary::filename)
                .containsExactly("koval-athlete", "koval-coach", "koval-plan-text", "koval-workout-text");
        assertThat(skills).allSatisfy(s -> {
            assertThat(s.name()).isEqualTo(s.filename());
            assertThat(s.description()).startsWith("Use ");
        });
    }

    @Test
    void listSkills_givenRepeatedCalls_returnsSameUnmodifiableList() {
        List<SkillSummary> first = service.listSkills();

        assertThat(service.listSkills()).isSameAs(first);
        assertThatThrownBy(() -> first.add(new SkillSummary("x", "x", "x")))
                .isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    void getSkillZip_givenUnknownSkill_returnsNull() {
        assertThat(service.getSkillZip("does-not-exist")).isNull();
    }

    @Test
    void getSkillZip_givenSharedDirOrTraversalName_returnsNull() {
        assertThat(service.getSkillZip("_shared")).isNull();
        assertThat(service.getSkillZip("../koval-athlete")).isNull();
        assertThat(service.getSkillZip("koval-athlete/../koval-coach")).isNull();
    }

    @Test
    void getSkillZip_givenKnownSkill_containsSkillFilesUnderItsFolderAndSharedAssets() throws IOException {
        Map<String, String> entries = unzip(service.getSkillZip("koval-workout-text"));

        assertThat(entries.keySet()).allMatch(name -> name.startsWith("koval-workout-text/"));
        assertThat(entries).containsKeys(
                "koval-workout-text/SKILL.md",
                "koval-workout-text/resources/koval-workouts-prompt.md",
                "koval-workout-text/" + SHARED_METHOD);
        assertThat(entries.get("koval-workout-text/SKILL.md")).startsWith("---");
        assertThat(entries.keySet()).noneMatch(name -> name.contains("_shared"));
    }

    @Test
    void getSkillZip_givenKnownSkill_entriesAreSortedAndUnique() throws IOException {
        List<String> names = new ArrayList<>(unzip(service.getSkillZip("koval-athlete")).keySet());

        assertThat(names).isSorted().doesNotHaveDuplicates();
        assertThat(names).contains("koval-athlete/SKILL.md", "koval-athlete/resources/onboarding.md");
    }

    @Test
    void writeAllSkillsZip_givenAllSkills_containsEverySkillEntryPoint() throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        service.writeAllSkillsZip(out);

        Map<String, String> entries = unzip(out.toByteArray());
        assertThat(entries).containsKeys(
                "koval-athlete/SKILL.md", "koval-coach/SKILL.md",
                "koval-plan-text/SKILL.md", "koval-workout-text/SKILL.md",
                "koval-athlete/" + SHARED_METHOD, "koval-coach/" + SHARED_METHOD);
        assertThat(entries.keySet()).noneMatch(name -> name.startsWith("_shared/"));
    }

    // --- frontmatter parsing edge cases ---

    @Test
    void parseFrontmatter_givenNoFrontmatter_fallsBackToFolderName() {
        SkillSummary s = parse("my-skill", "# Just a heading\nbody");

        assertThat(s).isEqualTo(new SkillSummary("my-skill", "my-skill", ""));
    }

    @Test
    void parseFrontmatter_givenUnterminatedFrontmatter_fallsBackToFolderName() {
        SkillSummary s = parse("my-skill", "---\nname: other\ndescription: never closed");

        assertThat(s).isEqualTo(new SkillSummary("my-skill", "my-skill", ""));
    }

    @Test
    void parseFrontmatter_givenFoldedDescription_joinsContinuationLines() {
        String content = """
                ---
                name: Pretty Name
                description:
                  first line
                  second line
                license: MIT
                ---
                body""";

        SkillSummary s = parse("folder", content);

        assertThat(s.filename()).isEqualTo("folder");
        assertThat(s.name()).isEqualTo("Pretty Name");
        assertThat(s.description()).isEqualTo("first line second line");
    }

    @Test
    void parseFrontmatter_givenKeyAfterDescription_stopsDescriptionCapture() {
        String content = "---\r\ndescription: Short one\r\nversion: 2\r\nname: n\r\n---\r\n";

        SkillSummary s = parse("folder", content);

        assertThat(s.description()).isEqualTo("Short one");
        assertThat(s.name()).isEqualTo("n");
    }
}
