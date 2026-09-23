package com.classet.tutor.retrieval;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;

/** Local inspection tool; intentionally no HTTP endpoint or TutorService wiring in phase 2. */
public final class KnowledgeSearchCli {
    private KnowledgeSearchCli() {
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 2 || args.length > 3) {
            throw new IllegalArgumentException("Usage: CONTEXT QUERY [CUTOFF_EXCLUSIVE]");
        }
        var request = new KnowledgeSearchRequest(args[1], KnowledgeContext.valueOf(args[0]),
                args.length == 3 ? LocalDate.parse(args[2]) : null, 3);
        var result = new KnowledgeRetriever(KnowledgeCatalogLoader.loadDefault()).search(request);
        System.out.println(new ObjectMapper().writerWithDefaultPrettyPrinter().writeValueAsString(result));
    }
}
