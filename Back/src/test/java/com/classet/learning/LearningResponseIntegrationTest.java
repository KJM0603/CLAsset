package com.classet.learning;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.learning.content.model.element.MatchingElement;
import com.classet.learning.content.model.element.QuizElement;
import com.classet.learning.dto.LearningChapterResponse;
import com.classet.learning.dto.LearningResponseSaveRequest;
import com.classet.learning.entity.LearningResponse;
import com.classet.learning.entity.LearningResponseType;
import com.classet.learning.repository.LearningResponseRepository;
import com.classet.learning.service.LearningChapterContentService;
import com.classet.learning.service.LearningResponseService;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

@ActiveProfiles("prod")
@SpringBootTest
@Testcontainers
class LearningResponseIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_learning_response_test")
            .withUsername("bootstrap_admin")
            .withPassword("ephemeral-admin-password")
            .withEnv("APP_DB_USER", "classet_app")
            .withEnv("APP_DB_PASSWORD", "ephemeral-app-password")
            .withCopyFileToContainer(
                    MountableFile.forHostPath(
                            Path.of("..", "Infra", "db", "init", "01-app-role.sh"), 0744),
                    "/docker-entrypoint-initdb.d/01-app-role.sh");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("app.database.name", postgres::getDatabaseName);
        registry.add("app.database.username", () -> "classet_app");
        registry.add("app.database.password", () -> "ephemeral-app-password");
        registry.add("classet.jwt.secret", () -> "test-jwt-secret-value-with-at-least-32-bytes");
        registry.add("classet.jwt.access-seconds", () -> 1800L);
    }

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private LearningResponseService responseService;

    @Autowired
    private LearningChapterContentService chapterService;

    @Autowired
    private LearningResponseRepository repository;

    private Long userId;

    @BeforeEach
    void setUp() {
        jdbc.update("DELETE FROM learning_response");
        jdbc.update("DELETE FROM users");
        userId = jdbc.queryForObject("""
                INSERT INTO users (email, nickname, password)
                VALUES ('learning-response@example.com', '학습 응답', 'test-password-hash')
                RETURNING id
                """, Long.class);
    }

    @Test
    void quizInsertUpdateAndRepeatedPutKeepSingleCurrentRow() {
        saveQuiz("C1-04-Q01-O01");
        saveQuiz("C1-04-Q01-O02");
        saveQuiz("C1-04-Q01-O02");

        List<LearningResponse> responses = repository.findChapterResponses(userId, 1);
        assertThat(responses).singleElement().satisfies(response -> {
            assertThat(response.getResponseType()).isEqualTo(LearningResponseType.QUIZ);
            assertThat(response.getSelectedOptionId()).isEqualTo("C1-04-Q01-O02");
            assertThat(response.getItems()).isEmpty();
        });
    }

    @Test
    void matchingPartialFullReplacementAndEmptyDeleteUseCurrentSnapshot() {
        saveMatching(Map.of("C1-14-M01-I01", "C1-14-M01-O01"));
        assertMatchingSelections(Map.of("C1-14-M01-I01", "C1-14-M01-O01"));

        saveMatching(Map.of(
                "C1-14-M01-I01", "C1-14-M01-O01",
                "C1-14-M01-I02", "C1-14-M01-O02",
                "C1-14-M01-I03", "C1-14-M01-O03",
                "C1-14-M01-I04", "C1-14-M01-O04"));
        assertThat(repository.findChapterResponses(userId, 1).getFirst().getItems()).hasSize(4);

        saveMatching(Map.of("C1-14-M01-I02", "C1-14-M01-O03"));
        assertMatchingSelections(Map.of("C1-14-M01-I02", "C1-14-M01-O03"));

        saveMatching(Map.of());
        assertThat(repository.findChapterResponses(userId, 1)).isEmpty();
    }

    @Test
    void chapterResponseRestoresQuizAndPartialMatchingByElementId() {
        saveQuiz("C1-04-Q01-O02");
        saveQuizFor("C1-23-Q01", "C1-23-Q01-O01");
        saveQuizFor("C1-23-Q02", "C1-23-Q02-O01");
        saveMatching(Map.of("C1-14-M01-I01", "C1-14-M01-O02"));

        LearningChapterResponse chapter = chapterService.getChapter(userId, 1);
        List<Object> elements = chapter.getBundles().stream()
                .flatMap(bundle -> bundle.pages().stream())
                .flatMap(page -> page.elements().stream())
                .filter(element -> element instanceof QuizElement || element instanceof MatchingElement)
                .map(Object.class::cast)
                .toList();

        assertThat(elements).filteredOn(QuizElement.class::isInstance)
                .map(QuizElement.class::cast)
                .filteredOn(quiz -> quiz.questionId().equals("C1-04-Q01"))
                .singleElement()
                .extracting(QuizElement::selectedOptionId)
                .isEqualTo("C1-04-Q01-O02");
        assertThat(elements).filteredOn(QuizElement.class::isInstance)
                .map(QuizElement.class::cast)
                .filteredOn(quiz -> quiz.questionId().startsWith("C1-23-Q"))
                .extracting(QuizElement::selectedOptionId)
                .containsExactlyInAnyOrder("C1-23-Q01-O01", "C1-23-Q02-O01");
        assertThat(elements).filteredOn(MatchingElement.class::isInstance)
                .map(MatchingElement.class::cast)
                .singleElement()
                .extracting(MatchingElement::selections)
                .isEqualTo(Map.of("C1-14-M01-I01", "C1-14-M01-O02"));
        assertThat(elements).filteredOn(QuizElement.class::isInstance)
                .map(QuizElement.class::cast)
                .filteredOn(quiz -> quiz.questionId().equals("C1-09-Q01"))
                .singleElement()
                .extracting(QuizElement::selectedOptionId)
                .isNull();
    }

    @Test
    void chapterResponseUsesEmptyDefaultsAndRestoresLatestQuizSelection() {
        LearningChapterResponse unanswered = chapterService.getChapter(userId, 1);

        assertThat(findQuiz(unanswered, "C1-04-Q01").selectedOptionId()).isNull();
        assertThat(findMatching(unanswered, "C1-14-M01").selections()).isEmpty();

        saveQuiz("C1-04-Q01-O01");
        saveQuiz("C1-04-Q01-O02");

        LearningChapterResponse answered = chapterService.getChapter(userId, 1);
        assertThat(findQuiz(answered, "C1-04-Q01").selectedOptionId())
                .isEqualTo("C1-04-Q01-O02");
    }

    @Test
    void chapterResponseRestoresFullMatchingAndReturnsEmptyAfterDelete() {
        Map<String, String> fullSelections = Map.of(
                "C1-14-M01-I01", "C1-14-M01-O01",
                "C1-14-M01-I02", "C1-14-M01-O02",
                "C1-14-M01-I03", "C1-14-M01-O03",
                "C1-14-M01-I04", "C1-14-M01-O04");
        saveMatching(fullSelections);

        LearningChapterResponse answered = chapterService.getChapter(userId, 1);
        assertThat(findMatching(answered, "C1-14-M01").selections())
                .containsExactlyInAnyOrderEntriesOf(fullSelections);

        saveMatching(Map.of());

        LearningChapterResponse deleted = chapterService.getChapter(userId, 1);
        assertThat(findMatching(deleted, "C1-14-M01").selections()).isEmpty();
    }

    @Test
    void chapterResponseOnlyContainsCurrentUsersAnswers() {
        Long otherUserId = jdbc.queryForObject("""
                INSERT INTO users (email, nickname, password)
                VALUES ('other-learning-response@example.com', 'other user', 'test-password-hash')
                RETURNING id
                """, Long.class);
        saveQuiz("C1-04-Q01-O01");
        responseService.save(otherUserId, 1, "C1-04-Q01", new LearningResponseSaveRequest(
                LearningResponseType.QUIZ, "C1-04-Q01-O02", null));

        LearningChapterResponse currentUserChapter = chapterService.getChapter(userId, 1);
        LearningChapterResponse otherUserChapter = chapterService.getChapter(otherUserId, 1);

        assertThat(findQuiz(currentUserChapter, "C1-04-Q01").selectedOptionId())
                .isEqualTo("C1-04-Q01-O01");
        assertThat(findQuiz(otherUserChapter, "C1-04-Q01").selectedOptionId())
                .isEqualTo("C1-04-Q01-O02");
    }

    @Test
    void concurrentQuizPutsKeepOneResponseRow() throws Exception {
        runConcurrently(
                () -> saveQuiz("C1-04-Q01-O01"),
                () -> saveQuiz("C1-04-Q01-O02"));

        List<LearningResponse> responses = repository.findChapterResponses(userId, 1);
        assertThat(responses).hasSize(1);
        assertThat(responses.getFirst().getSelectedOptionId())
                .isIn("C1-04-Q01-O01", "C1-04-Q01-O02");
    }

    @Test
    void concurrentMatchingPutsKeepOneWholeSnapshot() throws Exception {
        Map<String, String> first = Map.of(
                "C1-14-M01-I01", "C1-14-M01-O01",
                "C1-14-M01-I02", "C1-14-M01-O02");
        Map<String, String> second = Map.of(
                "C1-14-M01-I03", "C1-14-M01-O03",
                "C1-14-M01-I04", "C1-14-M01-O04");
        runConcurrently(() -> saveMatching(first), () -> saveMatching(second));

        List<LearningResponse> responses = repository.findChapterResponses(userId, 1);
        assertThat(responses).hasSize(1);
        Map<String, String> stored = responses.getFirst().getItems().stream()
                .collect(java.util.stream.Collectors.toMap(
                        item -> item.getItemId(), item -> item.getSelectedOptionId()));
        assertThat(stored).isIn(first, second);
    }

    private void saveQuiz(String optionId) {
        saveQuizFor("C1-04-Q01", optionId);
    }

    private void saveQuizFor(String questionId, String optionId) {
        responseService.save(userId, 1, questionId, new LearningResponseSaveRequest(
                LearningResponseType.QUIZ, optionId, null));
    }

    private void saveMatching(Map<String, String> selections) {
        responseService.save(userId, 1, "C1-14-M01", new LearningResponseSaveRequest(
                LearningResponseType.MATCHING, null, selections));
    }

    private void assertMatchingSelections(Map<String, String> expected) {
        List<LearningResponse> responses = repository.findChapterResponses(userId, 1);
        assertThat(responses).singleElement().satisfies(response -> {
            assertThat(response.getResponseType()).isEqualTo(LearningResponseType.MATCHING);
            assertThat(response.getSelectedOptionId()).isNull();
            assertThat(response.getItems()).extracting(
                    item -> Map.entry(item.getItemId(), item.getSelectedOptionId()))
                    .containsExactlyInAnyOrderElementsOf(expected.entrySet());
        });
    }

    private QuizElement findQuiz(LearningChapterResponse chapter, String questionId) {
        return chapter.getBundles().stream()
                .flatMap(bundle -> bundle.pages().stream())
                .flatMap(page -> page.elements().stream())
                .filter(QuizElement.class::isInstance)
                .map(QuizElement.class::cast)
                .filter(quiz -> quiz.questionId().equals(questionId))
                .findFirst()
                .orElseThrow();
    }

    private MatchingElement findMatching(LearningChapterResponse chapter, String matchingId) {
        return chapter.getBundles().stream()
                .flatMap(bundle -> bundle.pages().stream())
                .flatMap(page -> page.elements().stream())
                .filter(MatchingElement.class::isInstance)
                .map(MatchingElement.class::cast)
                .filter(matching -> matching.matchingId().equals(matchingId))
                .findFirst()
                .orElseThrow();
    }

    private void runConcurrently(Runnable first, Runnable second) throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
            Future<?> firstFuture = executor.submit(() -> runAfterLatch(first, ready, start));
            Future<?> secondFuture = executor.submit(() -> runAfterLatch(second, ready, start));
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            firstFuture.get(10, TimeUnit.SECONDS);
            secondFuture.get(10, TimeUnit.SECONDS);
        }
    }

    private void runAfterLatch(Runnable operation, CountDownLatch ready, CountDownLatch start) {
        ready.countDown();
        try {
            if (!start.await(5, TimeUnit.SECONDS)) {
                throw new IllegalStateException("동시 실행 시작 대기 시간 초과");
            }
            operation.run();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(exception);
        }
    }
}
