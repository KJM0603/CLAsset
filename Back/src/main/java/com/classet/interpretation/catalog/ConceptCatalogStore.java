package com.classet.interpretation.catalog;

import com.classet.learning.content.model.LearningBundleContent;
import com.classet.learning.content.model.LearningChapterContent;
import com.classet.learning.content.model.LearningPageContent;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

/**
 * 기동 시 개념 카탈로그를 한 번 읽어 검증한다. 형식·문장·참조가 틀리면 기동 실패로 드러나게 한다.
 *
 * <p>문장 규칙: 숫자를 쓰지 않는다(사용자 숫자는 사실 값으로만 보여준다), 계산하지 않는 지표인
 * 변동성을 쓰지 않는다, 경로를 다루는 개념은 가능성 표현을 쓴다. 학습 링크는 Chapter 1 콘텐츠에
 * 실제로 있는 페이지여야 한다.
 */
@Component
public class ConceptCatalogStore {

    /** 모든 이슈에 붙는 개념의 키. */
    public static final String ANY_EVENT = "*";
    /** 경제 이슈 macroVariable 코드. {@code AI/data-pipeline/classet_data/issue-payload-schema-v2.json}과 같다. */
    static final Set<String> MACRO_VARIABLES = Set.of(
            "FISCAL_POLICY", "INTEREST_RATE", "INFLATION", "FX", "TRADE", "SUPPLY_CHAIN", "ENERGY",
            "RISK_OFF", "CREDIT_RISK", "HEALTH_ACTIVITY", "EMPLOYMENT", "FINANCIAL_STABILITY",
            "INDUSTRIAL_PRODUCTION", "RISK_APPETITE", "CORPORATE_GOVERNANCE");

    private static final int LINKABLE_CHAPTER_ID = 1;
    private static final Pattern ASCII_DIGIT = Pattern.compile("[0-9]");
    private static final Pattern HEDGE = Pattern.compile("수 있|가능|대체로|일반적으로");
    private static final String UNCOMPUTED_METRIC = "변동성";

    private final ConceptCatalog catalog;
    private final Map<String, ConceptCatalog.Concept> conceptsById;

    public ConceptCatalogStore(
            @Value("${classet.interpretation.catalog-path}") Resource resource,
            LearningChapterContentStore contentStore) {
        ConceptCatalog read = read(resource);
        validate(read, pageBundles(contentStore.findChapter(LINKABLE_CHAPTER_ID)));
        this.catalog = read;
        this.conceptsById = read.concepts().stream()
                .collect(Collectors.toUnmodifiableMap(ConceptCatalog.Concept::id, Function.identity()));
    }

    public ConceptCatalog catalog() {
        return catalog;
    }

    public Optional<ConceptCatalog.Concept> concept(String id) {
        return Optional.ofNullable(conceptsById.get(id));
    }

    private static ConceptCatalog read(Resource resource) {
        ObjectMapper mapper = new ObjectMapper().enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
        try (InputStream in = resource.getInputStream()) {
            return mapper.readValue(in, ConceptCatalog.class);
        } catch (IOException exception) {
            throw new IllegalStateException(
                    "결과 해석 개념 카탈로그를 읽을 수 없습니다: " + resource.getDescription(), exception);
        }
    }

    private static void validate(ConceptCatalog catalog, Map<String, String> pageBundles) {
        require(catalog != null && notBlank(catalog.catalogVersion()), "catalogVersion 이 비어 있습니다");
        require(catalog.concepts() != null && !catalog.concepts().isEmpty(), "개념이 하나 이상 있어야 합니다");
        require(catalog.misconceptions() != null && catalog.eventConceptLinks() != null,
                "misconceptions 와 eventConceptLinks 가 필요합니다");
        require(catalog.concepts().stream().noneMatch(Objects::isNull)
                && catalog.misconceptions().stream().noneMatch(Objects::isNull), "빈 항목이 있습니다");

        Set<String> misconceptionIds = uniqueIds(
                catalog.misconceptions().stream().map(ConceptCatalog.Misconception::id).toList(), "M.");
        Set<String> conceptIds = uniqueIds(
                catalog.concepts().stream().map(ConceptCatalog.Concept::id).toList(), "C.");
        catalog.misconceptions().forEach(misconception -> validateMisconception(misconception, pageBundles));
        catalog.concepts().forEach(concept -> validateConcept(concept, misconceptionIds, pageBundles));
        validateEventLinks(catalog.eventConceptLinks(), conceptIds);
    }

    private static Set<String> uniqueIds(List<String> ids, String prefix) {
        Set<String> seen = new HashSet<>();
        for (String id : ids) {
            require(notBlank(id) && id.startsWith(prefix), "ID 형식이 틀렸습니다: " + id);
            require(seen.add(id), "ID 가 중복됩니다: " + id);
        }
        return Set.copyOf(seen);
    }

    private static void validateConcept(
            ConceptCatalog.Concept concept, Set<String> misconceptionIds, Map<String, String> pageBundles) {
        String id = concept.id();
        for (String text : Arrays.asList(concept.title(), concept.body(), concept.easierBody(), concept.limit())) {
            requireSafeText(text, id);
        }
        require(concept.causal() != null, "causal 값이 필요합니다: " + id);
        if (concept.causal()) {
            require(HEDGE.matcher(concept.body()).find() && HEDGE.matcher(concept.easierBody()).find(),
                    "경로를 다루는 개념의 본문과 쉬운 설명에 가능성 표현이 없습니다: " + id);
        }
        require(concept.misconceptionIds() != null && misconceptionIds.containsAll(concept.misconceptionIds()),
                "없는 오해를 참조합니다: " + id);
        validateLearningRef(concept.learningRef(), id, pageBundles);
    }

    private static void validateMisconception(
            ConceptCatalog.Misconception misconception, Map<String, String> pageBundles) {
        requireSafeText(misconception.claim(), misconception.id());
        requireSafeText(misconception.correction(), misconception.id());
        validateLearningRef(misconception.learningRef(), misconception.id(), pageBundles);
    }

    private static void requireSafeText(String text, String id) {
        require(notBlank(text), "문장이 비어 있습니다: " + id);
        require(!ASCII_DIGIT.matcher(text).find(), "문장에 숫자를 쓸 수 없습니다: " + id);
        require(!text.contains(UNCOMPUTED_METRIC), "계산하지 않는 지표(변동성)를 쓸 수 없습니다: " + id);
    }

    private static void validateLearningRef(
            ConceptCatalog.LearningRef ref, String id, Map<String, String> pageBundles) {
        if (ref == null) {
            return;
        }
        // 라벨은 "Chapter 1 · ..." 처럼 숫자가 들어가는 화면 이름이라 문장 규칙(숫자·변동성 금지)을 적용하지 않는다
        require(notBlank(ref.label()), "학습 위치 라벨이 비어 있습니다: " + id);
        if (ref.pageId() == null) {
            return;
        }
        require(Integer.valueOf(LINKABLE_CHAPTER_ID).equals(ref.chapterId()), "링크는 Chapter 1 페이지만 가능합니다: " + id);
        require(ref.bundleId() != null && ref.bundleId().equals(pageBundles.get(ref.pageId())),
                "학습 페이지를 찾을 수 없습니다: " + id + " " + ref.bundleId() + "/" + ref.pageId());
    }

    private static void validateEventLinks(Map<String, List<String>> links, Set<String> conceptIds) {
        links.forEach((key, ids) -> {
            require(ANY_EVENT.equals(key) || MACRO_VARIABLES.contains(key), "알 수 없는 macroVariable 코드입니다: " + key);
            require(ids != null && !ids.isEmpty() && conceptIds.containsAll(ids), "없는 개념을 참조합니다: " + key);
        });
    }

    private static Map<String, String> pageBundles(LearningChapterContent chapter) {
        require(chapter != null && chapter.bundles() != null, "Chapter 1 학습 콘텐츠가 없습니다");
        Map<String, String> result = new HashMap<>();
        for (LearningBundleContent bundle : chapter.bundles()) {
            for (LearningPageContent page : bundle.pages()) {
                result.put(page.pageId(), bundle.bundleId());
            }
        }
        return Map.copyOf(result);
    }

    private static void require(boolean condition, String message) {
        if (!condition) {
            throw new IllegalStateException("결과 해석 개념 카탈로그 오류: " + message);
        }
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }
}
