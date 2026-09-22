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
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.learning.dto.Chapter3InvestedAssetRequest;
import io.swagger.v3.core.converter.AnnotatedType;
import io.swagger.v3.core.converter.ModelConverters;
import io.swagger.v3.core.converter.ResolvedSchema;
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

    @Test
    void declaresChapter3AmountMinimumAndUnit() throws NoSuchMethodException {
        Schema securityAmount = Chapter3InvestedAssetRequest.class
                .getMethod("amount")
                .getAnnotation(Schema.class);
        assertThat(securityAmount.minimum()).isEqualTo("10000");
        assertThat(securityAmount.multipleOf()).isEqualTo(10_000);

        for (String field : List.of("bondAmount", "goldAmount", "cashAmount")) {
            Schema classAmount = Chapter3BacktestRequest.class
                    .getMethod(field)
                    .getAnnotation(Schema.class);
            assertThat(classAmount.minimum()).isEqualTo("0");
            assertThat(classAmount.multipleOf()).isEqualTo(10_000);
        }
    }

    @Test
    void chapter3AndRehearsalAssetSchemasHaveDistinctNames() {
        ModelConverters converters = ModelConverters.getInstance();
        ResolvedSchema chapter3 = converters.resolveAsResolvedSchema(
                new AnnotatedType(Chapter3BacktestResponse.class));
        ResolvedSchema rehearsal = converters.resolveAsResolvedSchema(
                new AnnotatedType(com.classet.rehearsal.dto.AssetResponse.class));

        assertThat(chapter3.referencedSchemas).containsKey("Chapter3BacktestAssetResponse");
        assertThat(chapter3.referencedSchemas).doesNotContainKey("AssetResponse");
        assertThat(rehearsal.referencedSchemas).containsKey("AssetResponse");
        assertThat(chapter3.referencedSchemas.get("Chapter3BacktestAssetResponse").getProperties())
                .containsKeys("type", "code", "name", "amount");
        assertThat(rehearsal.referencedSchemas.get("AssetResponse").getProperties())
                .containsOnlyKeys("code", "name", "category", "industry");
    }
}
