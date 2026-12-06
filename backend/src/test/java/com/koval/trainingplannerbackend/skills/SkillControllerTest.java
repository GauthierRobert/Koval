package com.koval.trainingplannerbackend.skills;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.IOException;
import java.io.OutputStream;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SkillControllerTest {

    private final SkillService skillService = mock(SkillService.class);
    private final SkillController controller = new SkillController(skillService);

    @Test
    void list_delegatesToService() {
        List<SkillSummary> skills = List.of(new SkillSummary("a", "A", "desc"));
        when(skillService.listSkills()).thenReturn(skills);

        assertThat(controller.list()).isEqualTo(skills);
    }

    @Test
    void downloadOne_givenUnknownSkill_returns404() {
        when(skillService.getSkillZip("nope")).thenReturn(null);

        ResponseEntity<byte[]> response = controller.downloadOne("nope");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).isNull();
    }

    @Test
    void downloadOne_givenKnownSkill_returnsZipAsAttachment() {
        byte[] zip = {1, 2, 3};
        when(skillService.getSkillZip("koval-athlete")).thenReturn(zip);

        ResponseEntity<byte[]> response = controller.downloadOne("koval-athlete");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEqualTo(zip);
        assertThat(response.getHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_OCTET_STREAM);
        assertThat(response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION))
                .isEqualTo("attachment; filename=\"koval-athlete.zip\"");
    }

    @Test
    void downloadAll_givenSkills_streamsZipWithAttachmentHeaders() throws IOException {
        doAnswer(inv -> {
            inv.<OutputStream>getArgument(0).write(new byte[]{9, 8});
            return null;
        }).when(skillService).writeAllSkillsZip(any());
        MockHttpServletResponse response = new MockHttpServletResponse();

        controller.downloadAll(response);

        assertThat(response.getContentType()).isEqualTo("application/zip");
        assertThat(response.getHeader(HttpHeaders.CONTENT_DISPOSITION))
                .isEqualTo("attachment; filename=\"koval-skills.zip\"");
        assertThat(response.getContentAsByteArray()).containsExactly(9, 8);
        assertThat(response.isCommitted()).isTrue();
    }
}
