package com.classet.test.asset;

import java.util.Map;

public record TendencyRule(String questionId, Map<String, Integer> scores) {
}
