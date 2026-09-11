package com.classet.learning.content.schema;

import com.classet.learning.content.model.element.KeyMessageElement;
import com.classet.learning.content.model.element.ListElement;
import com.classet.learning.content.model.element.MatchingElement;
import com.classet.learning.content.model.element.NoticeElement;
import com.classet.learning.content.model.element.QuestionElement;
import com.classet.learning.content.model.element.QuizElement;
import com.classet.learning.content.model.element.TableElement;
import com.classet.learning.content.model.element.TextElement;
import io.swagger.v3.oas.annotations.media.DiscriminatorMapping;
import io.swagger.v3.oas.annotations.media.Schema;

@Schema(
        name = "LearningElementUnion",
        discriminatorProperty = "type",
        oneOf = {
                QuestionElement.class,
                TextElement.class,
                ListElement.class,
                TableElement.class,
                NoticeElement.class,
                KeyMessageElement.class,
                QuizElement.class,
                MatchingElement.class
        },
        discriminatorMapping = {
                @DiscriminatorMapping(value = "QUESTION", schema = QuestionElement.class),
                @DiscriminatorMapping(value = "TEXT", schema = TextElement.class),
                @DiscriminatorMapping(value = "LIST", schema = ListElement.class),
                @DiscriminatorMapping(value = "TABLE", schema = TableElement.class),
                @DiscriminatorMapping(value = "NOTICE", schema = NoticeElement.class),
                @DiscriminatorMapping(value = "KEY_MESSAGE", schema = KeyMessageElement.class),
                @DiscriminatorMapping(value = "QUIZ", schema = QuizElement.class),
                @DiscriminatorMapping(value = "MATCHING", schema = MatchingElement.class)
        })
public interface LearningElementSchema {
}
