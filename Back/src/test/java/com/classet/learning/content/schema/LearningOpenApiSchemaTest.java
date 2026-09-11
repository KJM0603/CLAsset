package com.classet.learning.content.schema;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.learning.content.model.LearningPageContent;
import com.classet.learning.content.model.element.KeyMessageElement;
import com.classet.learning.content.model.element.LearningElementContent;
import com.classet.learning.content.model.element.ListElement;
import com.classet.learning.content.model.element.MatchingElement;
import com.classet.learning.content.model.element.NoticeElement;
import com.classet.learning.content.model.element.QuestionElement;
import com.classet.learning.content.model.element.QuizElement;
import com.classet.learning.content.model.element.TableElement;
import com.classet.learning.content.model.element.TextElement;
import com.classet.learning.dto.LearningChapterResponse;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;
import java.lang.reflect.Field;
import java.util.List;
import org.junit.jupiter.api.Test;

class LearningOpenApiSchemaTest {

    private static final List<Class<?>> ELEMENT_SCHEMAS = List.of(
            QuestionElement.class,
            TextElement.class,
            ListElement.class,
            TableElement.class,
            NoticeElement.class,
            KeyMessageElement.class,
            QuizElement.class,
            MatchingElement.class);

    @Test
    void declaresStablePolymorphicSchemaAnnotations() throws NoSuchMethodException {
        Schema elementUnion = LearningElementSchema.class.getAnnotation(Schema.class);
        assertThat(elementUnion.oneOf()).containsExactlyElementsOf(ELEMENT_SCHEMAS);
        assertThat(elementUnion.discriminatorProperty()).isEqualTo("type");
        assertThat(elementUnion.discriminatorMapping()).hasSize(8);

        Schema baseElement = LearningElementContent.class.getAnnotation(Schema.class);
        assertThat(baseElement.types()).contains("object");

        ArraySchema elements = LearningPageContent.class
                .getMethod("getElements")
                .getAnnotation(ArraySchema.class);
        assertThat(elements.schema().implementation())
                .isEqualTo(LearningElementSchema.class);

        assertThat(List.of(LearningChapterResponse.class.getDeclaredFields()))
                .extracting(Field::getName)
                .doesNotContain("locations");
    }
}
