package com.classet.tutor.eval;

import com.classet.tutor.llm.LlmCallException;
import com.classet.tutor.llm.LlmCompletion;
import com.classet.tutor.llm.TutorLlmClient;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Evaluation fixtures only: preserves rejected output without logging credentials or HTTP exceptions. */
public final class RecordingTutorClient implements TutorLlmClient {
    public record Call(JsonNode payload, Map<String, Object> schema, LlmCompletion completion, String errorCode) {}

    private final TutorLlmClient delegate;
    private final ObjectMapper mapper;
    private final List<Call> calls = new ArrayList<>();

    public RecordingTutorClient(TutorLlmClient delegate, ObjectMapper mapper) {
        this.delegate = delegate;
        this.mapper = mapper;
    }

    @Override
    public LlmCompletion complete(String prompt, String payload, Map<String, Object> schema) {
        JsonNode input;
        try {
            input = mapper.readTree(payload);
        } catch (Exception exception) {
            throw new AssertionError("Evaluation payload is not JSON", exception);
        }
        try {
            LlmCompletion result = delegate.complete(prompt, payload, schema);
            calls.add(new Call(input, schema, result, null));
            return result;
        } catch (LlmCallException exception) {
            calls.add(new Call(input, schema, null, exception.code()));
            throw exception;
        }
    }

    public int count() { return calls.size(); }

    public List<Call> since(int index) { return List.copyOf(calls.subList(index, calls.size())); }
}
