package com.classet.engine.core;

import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;

/**
 * 원시 시계열을 기준 캘린더(KRX 거래일) 축에 정렬한다 (계산 정책 §1).
 *
 * <ul>
 *   <li>축 날짜에 값이 없으면 직전값 사용(forward fill)</li>
 *   <li>연속 결측이 ffillLimit 거래일을 초과하면 임의 보정하지 않고 INCOMPLETE_DATA로 차단</li>
 *   <li>축 시작일 이전에 데이터가 아예 없으면 ASSET_DATA_MISSING (신규 상장 차단 = 룩어헤드 방지)</li>
 * </ul>
 */
public final class SeriesAligner {

    private SeriesAligner() {
    }

    public static double[] align(String assetId, NavigableMap<LocalDate, Double> raw,
                                 List<LocalDate> axis, int ffillLimit) {
        if (raw == null || raw.isEmpty()) {
            throw new EngineException(ErrorCode.ASSET_DATA_MISSING, "시계열 데이터가 없습니다: " + assetId);
        }
        Map.Entry<LocalDate, Double> seed = raw.floorEntry(axis.get(0));
        if (seed == null) {
            throw new EngineException(ErrorCode.ASSET_DATA_MISSING,
                    assetId + "의 데이터 시작일(" + raw.firstKey() + ")이 분석 시작일(" + axis.get(0) + ")보다 늦습니다");
        }
        double[] out = new double[axis.size()];
        double last = seed.getValue();
        int gap = 0;
        LocalDate gapStart = null;
        for (int i = 0; i < axis.size(); i++) {
            LocalDate d = axis.get(i);
            Double v = raw.get(d);
            if (v != null) {
                last = v;
                gap = 0;
                gapStart = null;
            } else {
                if (gap == 0) gapStart = d;
                gap++;
                if (gap > ffillLimit) {
                    throw new EngineException(ErrorCode.INCOMPLETE_DATA,
                            assetId + "의 연속 결측(" + gapStart + " ~ " + d + ", " + gap + "거래일)이 허용 한도 "
                                    + ffillLimit + "거래일을 초과했습니다");
                }
            }
            out[i] = last;
        }
        return out;
    }
}
