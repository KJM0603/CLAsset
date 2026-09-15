package com.classet.learning.chapter2.model;

import com.classet.engine.api.AssetClass;
import java.math.BigDecimal;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Chapter 2 상황 프리셋과 개념 반응표. 상황(예: 금리가 오른 시장)마다 확인된 조건 카드, "조건 → 가능한 영향 경로" 표,
 * 네 자산군의 "일반적으로 기대되는 방향"을 교육용 숫자로 담는다. 실제 시장 데이터가 아니다.
 * 값의 크기는 기획이 정하고 `data/learning/chapter2-concept.json` 에서 읽는다.
 *
 * @param modelVersion 반응표 버전. 응답에 그대로 실어 어떤 표로 계산했는지 남긴다
 * @param situations   상황 목록. 순서가 곧 단계(1부터)다. 코드는 중복 없이, 자산군 4종은 각 상황에 정확히 한 번씩
 */
public record Chapter2ConceptModel(String modelVersion, List<Situation> situations) {

    public Chapter2ConceptModel {
        if (modelVersion == null || modelVersion.isBlank()) {
            throw new IllegalArgumentException("modelVersion 이 비어 있습니다");
        }
        if (situations == null || situations.isEmpty()) {
            throw new IllegalArgumentException("상황이 하나 이상 있어야 합니다");
        }
        Map<String, Situation> byCode = new LinkedHashMap<>();
        for (Situation situation : situations) {
            if (byCode.put(situation.code(), situation) != null) {
                throw new IllegalArgumentException("상황 코드가 중복됩니다: " + situation.code());
            }
        }
        situations = List.copyOf(situations);
    }

    public Optional<Situation> situation(String code) {
        return situations.stream().filter(s -> s.code().equals(code)).findFirst();
    }

    /** 단계 번호(1부터). 상황은 JSON 순서대로 하나씩 클리어하므로 목록 순서가 곧 단계다. */
    public int stageOf(Situation situation) {
        return situations.indexOf(situation) + 1;
    }

    /**
     * @param code           요청에서 쓰는 상황 코드 (대문자 스네이크)
     * @param title          상황 제목. 예: "금리가 오른 시장"
     * @param conditions     "확인된 현재 조건" 카드 문장. 1개 이상
     * @param influencePaths "조건 → 가능한 영향 경로" 표의 행. 1개 이상
     * @param assets         자산군 4종의 반응
     */
    public record Situation(
            String code,
            String title,
            List<String> conditions,
            List<InfluencePath> influencePaths,
            List<AssetReaction> assets) {

        public Situation {
            if (code == null || !code.matches("[A-Z][A-Z0-9_]*")) {
                throw new IllegalArgumentException("상황 코드 형식이 잘못됐습니다: " + code);
            }
            if (title == null || title.isBlank()) {
                throw new IllegalArgumentException("상황 제목이 비어 있습니다: " + code);
            }
            if (conditions == null || conditions.isEmpty() || conditions.stream().anyMatch(c -> c == null || c.isBlank())) {
                throw new IllegalArgumentException(code + ": 확인된 조건이 1개 이상 있어야 합니다");
            }
            if (influencePaths == null || influencePaths.isEmpty()) {
                throw new IllegalArgumentException(code + ": 영향 경로가 1개 이상 있어야 합니다");
            }
            Map<AssetClass, AssetReaction> byType = new EnumMap<>(AssetClass.class);
            for (AssetReaction asset : assets == null ? List.<AssetReaction>of() : assets) {
                if (byType.put(asset.type(), asset) != null) {
                    throw new IllegalArgumentException(code + ": 자산군이 중복됩니다: " + asset.type());
                }
            }
            if (byType.size() != AssetClass.values().length) {
                throw new IllegalArgumentException(code + ": 자산군 4종이 모두 있어야 합니다. 현재 " + byType.keySet());
            }
            conditions = List.copyOf(conditions);
            influencePaths = List.copyOf(influencePaths);
            assets = List.copyOf(assets);
        }

        public AssetReaction asset(AssetClass type) {
            return assets.stream().filter(a -> a.type() == type).findFirst().orElseThrow();
        }
    }

    /**
     * @param condition 표의 "조건" 열. 짧은 명사구. 예: "높은 시장금리"
     * @param path      표의 "가능한 영향 경로" 열
     */
    public record InfluencePath(String condition, String path) {

        public InfluencePath {
            if (condition == null || condition.isBlank() || path == null || path.isBlank()) {
                throw new IllegalArgumentException("영향 경로의 condition·path 는 비어 있을 수 없습니다");
            }
        }
    }

    /**
     * @param type        자산군
     * @param returnRate  상황에서 기대되는 기간 수익률(소수). 예: −0.08 = −8%
     * @param maxDrawdown 상황에서 기대되는 최대 낙폭(소수, 0 이하)
     * @param chainId     자산 사슬 번호 (1 현금 · 3 채권 · 4 주식 · 5 금)
     * @param chain       결과 해설용 한 줄
     */
    public record AssetReaction(AssetClass type, BigDecimal returnRate, BigDecimal maxDrawdown, int chainId, String chain) {

        public AssetReaction {
            if (type == null || returnRate == null || maxDrawdown == null) {
                throw new IllegalArgumentException("자산 반응의 type·returnRate·maxDrawdown 은 필수입니다");
            }
            if (maxDrawdown.signum() > 0) {
                throw new IllegalArgumentException(type + ": maxDrawdown 은 0 이하여야 합니다: " + maxDrawdown);
            }
            if (chain == null || chain.isBlank()) {
                throw new IllegalArgumentException(type + ": chain 설명이 비어 있습니다");
            }
        }
    }
}
