package com.classet.tutor.retrieval;

import com.classet.tutor.retrieval.KnowledgeCatalog.Citation;
import com.classet.tutor.retrieval.KnowledgeCatalog.Chunk;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.core.io.ClassPathResource;

/** Explicit loading keeps phase 2 independent of the running tutor and its Spring lifecycle. */
public final class KnowledgeCatalogLoader {
    private static final Set<String> HOSTS = Set.of("www.bok.or.kr", "www.investor.gov", "www.who.int",
            "www.imf.org", "www.finra.org", "open.krx.co.kr", "kind.krx.co.kr", "m.krx.co.kr");
    private static final Set<String> AUTHORITIES = Set.of("central_bank", "government_regulator",
            "intergovernmental_organization", "self_regulatory_organization", "exchange", "project_first_party", "corporate_disclosure");

    private KnowledgeCatalogLoader() {
    }

    public static KnowledgeCatalog loadDefault() {
        return loadResource("tutor/knowledge/catalog-v1.json");
    }

    /** Runtime corpus, including separately reviewed supplements. The phase 2 baseline remains v1. */
    public static KnowledgeCatalog loadCurrent() {
        return loadResource("tutor/knowledge/catalog-v2.json");
    }

    private static KnowledgeCatalog loadResource(String path) {
        try (InputStream input = new ClassPathResource(path).getInputStream()) {
            return load(input);
        } catch (IOException exception) {
            throw new IllegalStateException("Cannot load reviewed tutor knowledge", exception);
        }
    }

    public static KnowledgeCatalog load(InputStream input) {
        try {
            KnowledgeCatalog catalog = new ObjectMapper()
                    .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .readValue(input, KnowledgeCatalog.class);
            validate(catalog);
            return catalog;
        } catch (IOException | RuntimeException exception) {
            throw new IllegalStateException("Invalid reviewed tutor knowledge", exception);
        }
    }

    static void validate(KnowledgeCatalog catalog) {
        require("tutor-knowledge.v1".equals(catalog.schemaVersion()), "Unsupported schema");
        require(catalog.corpusVersion() != null && catalog.corpusVersion().matches("[0-9a-f]{64}"),
                "Missing corpus fingerprint");
        require(!catalog.chunks().isEmpty() && !catalog.sources().isEmpty(), "Empty catalog");
        Map<String, Citation> sources = catalog.sources().stream()
                .collect(Collectors.toMap(Citation::id, Function.identity()));
        for (Citation source : sources.values()) {
            require(text(source.id()) && text(source.title()) && text(source.locator()), "Incomplete source");
            require(AUTHORITIES.contains(source.authority()), "Unknown source authority");
            if ("project_first_party".equals(source.authority())) {
                require(source.url() == null && text(source.path()) && source.path().startsWith("Back/")
                        && !source.path().contains(".."), "Invalid project reference");
                require("PROJECT_ONLY".equals(source.historicalUse()), "Invalid project evidence scope");
            } else {
                URI url = URI.create(source.url());
                require("https".equals(url.getScheme()) && HOSTS.contains(url.getHost())
                        && url.getUserInfo() == null && url.getPort() == -1, "Unapproved source URL");
                require(Set.of("CONCEPT_ONLY", "PRE_DECISION_SOURCE").contains(source.historicalUse()),
                        "Invalid external evidence scope");
                if (source.publishedDate() != null) {
                    LocalDate.parse(source.publishedDate());
                }
                require(!"PRE_DECISION_SOURCE".equals(source.historicalUse())
                        || source.publishedDate() != null, "Historical date missing");
            }
        }
        Set<String> ids = new HashSet<>();
        for (Chunk chunk : catalog.chunks()) {
            require(text(chunk.id()) && ids.add(chunk.id()), "Duplicate or missing chunk ID");
            require(chunk.kind() != null && text(chunk.title()) && text(chunk.body()) && text(chunk.limits())
                    && text(chunk.temporalPolicy()), "Incomplete chunk");
            require(!chunk.contexts().isEmpty() && !chunk.tags().isEmpty(), "Missing chunk scope/tags");
            require(!chunk.sourceIds().isEmpty() && sources.keySet().containsAll(chunk.sourceIds()),
                    "Unresolved source reference");
            if (historical(chunk)) {
                var evidence = chunk.sourceIds().stream().map(sources::get)
                        .filter(s -> !"project_first_party".equals(s.authority())).toList();
                require(!evidence.isEmpty() && evidence.stream()
                        .allMatch(s -> "PRE_DECISION_SOURCE".equals(s.historicalUse())),
                        "Historical claims require dated external evidence");
            }
        }
    }

    static boolean historical(Chunk chunk) {
        return chunk.kind() == KnowledgeCatalog.Kind.HISTORICAL_FACT
                || chunk.kind() == KnowledgeCatalog.Kind.HISTORICAL_UNCERTAINTY;
    }

    private static boolean text(String value) {
        return value != null && !value.isBlank();
    }

    private static void require(boolean condition, String message) {
        if (!condition) {
            throw new IllegalArgumentException(message);
        }
    }
}
