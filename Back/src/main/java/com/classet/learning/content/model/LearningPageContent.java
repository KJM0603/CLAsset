package com.classet.learning.content.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.classet.learning.content.model.element.LearningElementContent;
import com.classet.learning.content.schema.LearningElementSchema;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record LearningPageContent(
        String pageId,
        String title,
        LearningImageContent image,
        List<LearningElementContent> elements
) {

    @ArraySchema(schema = @Schema(implementation = LearningElementSchema.class))
    public List<LearningElementContent> getElements() {
        return elements;
    }
}
