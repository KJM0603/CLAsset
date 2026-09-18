package com.classet.interpretation.catalog;

import java.util.List;
import java.util.Map;

/**
 * 결과 해석에 쓰는 검수 개념·흔한 오해 카탈로그다. {@code data/interpretation/concept-catalog.json}에서 읽는다.
 *
 * <p>문장에는 숫자를 쓰지 않는다. 사용자 결과의 숫자는 화면이 사실(fact) 값으로 채운다.
 *
 * @param catalogVersion    카탈로그 버전. 응답에 실어 어떤 문장으로 설명했는지 남긴다
 * @param concepts          개념 카드
 * @param misconceptions    흔한 오해와 바로잡는 설명
 * @param eventConceptLinks 경제 이슈 macroVariable 코드(모든 이슈는 {@code *})에서 개념 ID로 가는 정적 매핑
 */
public record ConceptCatalog(
        String catalogVersion,
        List<Concept> concepts,
        List<Misconception> misconceptions,
        Map<String, List<String>> eventConceptLinks
) {

    /**
     * 개념 카드.
     *
     * @param causal 조건과 가격 사이의 경로를 다루는 개념이면 true. 본문과 쉬운 설명에 가능성 표현이 있어야 한다.
     *               키가 빠지면 검증을 건너뛰지 않도록 필수 값으로 둔다
     */
    public record Concept(
            String id,
            String title,
            String body,
            String easierBody,
            String limit,
            Boolean causal,
            LearningRef learningRef,
            List<String> misconceptionIds
    ) {
    }

    /** 흔한 오해와 바로잡는 설명. */
    public record Misconception(String id, String claim, String correction, LearningRef learningRef) {
    }

    /** 다시 읽을 학습 위치. pageId가 없으면 화면 링크 없이 라벨만 보여준다. */
    public record LearningRef(Integer chapterId, String bundleId, String pageId, String label) {
    }
}
