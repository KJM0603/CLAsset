package com.classet.engine.demo;

/** 의존성 없이 쓰는 최소 JSON 빌더 (데모 전용). */
final class Json {

    private final StringBuilder sb = new StringBuilder();
    private boolean needComma = false;

    Json obj() {
        comma();
        sb.append('{');
        needComma = false;
        return this;
    }

    Json endObj() {
        sb.append('}');
        needComma = true;
        return this;
    }

    Json arr() {
        comma();
        sb.append('[');
        needComma = false;
        return this;
    }

    Json endArr() {
        sb.append(']');
        needComma = true;
        return this;
    }

    Json key(String k) {
        comma();
        sb.append('"').append(escape(k)).append("\":");
        needComma = false;
        return this;
    }

    Json str(String v) {
        comma();
        if (v == null) sb.append("null");
        else sb.append('"').append(escape(v)).append('"');
        needComma = true;
        return this;
    }

    Json num(double v) {
        comma();
        if (Double.isNaN(v) || Double.isInfinite(v)) sb.append("null");
        else if (v == Math.rint(v) && Math.abs(v) < 1e15) sb.append((long) v);
        else sb.append(Math.round(v * 1e10) / 1e10);
        needComma = true;
        return this;
    }

    Json num(long v) {
        comma();
        sb.append(v);
        needComma = true;
        return this;
    }

    Json bool(boolean v) {
        comma();
        sb.append(v);
        needComma = true;
        return this;
    }

    Json kv(String k, String v) {
        return key(k).str(v);
    }

    Json kv(String k, double v) {
        return key(k).num(v);
    }

    Json kv(String k, long v) {
        return key(k).num(v);
    }

    /** null 허용 숫자. 미투자 자산군의 수익률처럼 "정의 불가"를 null로 내보낸다 */
    Json kv(String k, Double v) {
        key(k);
        if (v == null) {
            sb.append("null");
            needComma = true;
            return this;
        }
        return num(v.doubleValue());
    }

    private void comma() {
        if (needComma) sb.append(',');
    }

    private static String escape(String s) {
        StringBuilder out = new StringBuilder(s.length() + 8);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
                }
            }
        }
        return out.toString();
    }

    @Override
    public String toString() {
        return sb.toString();
    }
}
