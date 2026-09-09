package com.classet.engine.support;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.NavigableMap;
import java.util.TreeMap;

/** 픽스처 CSV 로더와 날짜 유틸. CSV 형식: `date,value` (# 주석·빈 줄 허용) */
public final class Fixtures {

    private Fixtures() {
    }

    public static NavigableMap<LocalDate, Double> csv(String name) {
        NavigableMap<LocalDate, Double> out = new TreeMap<>();
        try (InputStream in = Fixtures.class.getResourceAsStream("/fixtures/" + name)) {
            if (in == null) throw new IllegalArgumentException("fixture 없음: " + name);
            try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                String line;
                while ((line = r.readLine()) != null) {
                    line = line.trim();
                    if (line.isEmpty() || line.startsWith("#")) continue;
                    String[] parts = line.split(",");
                    out.put(LocalDate.parse(parts[0].trim()), Double.parseDouble(parts[1].trim()));
                }
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out;
    }

    /** start부터 주중(월~금)만 count개 */
    public static List<LocalDate> weekdays(LocalDate start, int count) {
        List<LocalDate> out = new ArrayList<>(count);
        LocalDate d = start;
        while (out.size() < count) {
            DayOfWeek dow = d.getDayOfWeek();
            if (dow != DayOfWeek.SATURDAY && dow != DayOfWeek.SUNDAY) out.add(d);
            d = d.plusDays(1);
        }
        return out;
    }
}
