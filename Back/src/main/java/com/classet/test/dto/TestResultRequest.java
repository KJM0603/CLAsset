package com.classet.test.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor
@AllArgsConstructor
public class TestResultRequest {

    @NotBlank
    private String contentVersion;

    @NotNull
    private List<@NotNull @Valid Answer> answers;

    @Getter
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Answer {

        @NotBlank
        private String questionId;

        @NotBlank
        private String responseId;
    }
}
