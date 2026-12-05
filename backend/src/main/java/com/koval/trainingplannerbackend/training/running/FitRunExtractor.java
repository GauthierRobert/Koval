package com.koval.trainingplannerbackend.training.running;

import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;

/**
 * Minimal FIT reader for running analysis: per-record timestamp, cumulative distance, speed,
 * heart rate and altitude (record message, global #20). Follows the parser pattern of the other
 * extractors in {@code training/metrics}, and also resolves compressed-timestamp record headers.
 *
 * <p>Decoded fields: 253 timestamp (uint32 s), 5 distance (uint32 cm), 6 speed (uint16 mm/s),
 * 73 enhanced_speed (uint32 mm/s), 3 heart_rate (uint8 bpm), 2 altitude (uint16 ×5 −500),
 * 78 enhanced_altitude (uint32 ×5 −500). Enhanced fields win when both are present.
 *
 * <p>Robustness contract: malformed input returns an empty {@link RunSamples}, never throws.
 */
public final class FitRunExtractor {

    private static final int RECORD_GLOBAL_MSG = 20;
    private static final int FIELD_TIMESTAMP = 253;
    private static final int FIELD_DISTANCE = 5;
    private static final int FIELD_SPEED = 6;
    private static final int FIELD_ENHANCED_SPEED = 73;
    private static final int FIELD_HEART_RATE = 3;
    private static final int FIELD_ALTITUDE = 2;
    private static final int FIELD_ENHANCED_ALTITUDE = 78;
    private static final long U32_INVALID = 0xFFFFFFFFL;
    private static final int U16_INVALID = 0xFFFF;
    private static final int U8_INVALID = 0xFF;

    private FitRunExtractor() {}

    private static final class Definition {
        int globalMsgNum;
        ByteOrder order;
        int totalSize;
        int timestampOffset = -1;
        int distanceOffset = -1;
        int speedOffset = -1;
        int speedSize;
        int hrOffset = -1;
        int altitudeOffset = -1;
        int altitudeSize;
    }

    /** Parses the record stream of a FIT file. Records without a timestamp are dropped. */
    public static RunSamples extract(byte[] fit) {
        if (fit == null || fit.length < 14) return RunSamples.empty();
        int headerSize = fit[0] & 0xFF;
        if (headerSize != 12 && headerSize != 14) return RunSamples.empty();
        if (fit[8] != '.' || fit[9] != 'F' || fit[10] != 'I' || fit[11] != 'T') return RunSamples.empty();
        long dataSize = readU32(fit, 4, ByteOrder.LITTLE_ENDIAN);
        int dataEnd = headerSize + (int) dataSize;
        if (dataEnd > fit.length || dataEnd < headerSize) return RunSamples.empty();

        Definition[] defs = new Definition[16];
        Builder out = new Builder();
        long lastTimestamp = -1;
        int pos = headerSize;
        try {
            while (pos < dataEnd) {
                int hdr = fit[pos++] & 0xFF;
                if ((hdr & 0x80) != 0) {
                    // Compressed timestamp header: 5-bit offset on top of the last full timestamp.
                    Definition def = defs[(hdr >> 5) & 0x3];
                    if (def == null) return RunSamples.empty();
                    long ts = -1;
                    if (lastTimestamp >= 0) {
                        int offset = hdr & 0x1F;
                        ts = (lastTimestamp & ~0x1FL) + offset;
                        if (offset < (lastTimestamp & 0x1F)) ts += 0x20;
                        lastTimestamp = ts;
                    }
                    if (def.globalMsgNum == RECORD_GLOBAL_MSG) out.add(fit, pos, def, ts);
                    pos += def.totalSize;
                } else if ((hdr & 0x40) != 0) {
                    pos = readDefinition(fit, pos, hdr, defs);
                } else {
                    Definition def = defs[hdr & 0x0F];
                    if (def == null) return RunSamples.empty();
                    long ts = def.timestampOffset >= 0 ? readU32(fit, pos + def.timestampOffset, def.order) : -1;
                    if (ts == U32_INVALID) ts = -1;
                    if (ts >= 0) lastTimestamp = ts;
                    if (def.globalMsgNum == RECORD_GLOBAL_MSG) out.add(fit, pos, def, ts);
                    pos += def.totalSize;
                }
            }
        } catch (RuntimeException e) {
            return RunSamples.empty();
        }
        return out.build();
    }

    private static int readDefinition(byte[] b, int pos, int hdr, Definition[] defs) {
        boolean hasDevData = (hdr & 0x20) != 0;
        pos++; // reserved
        ByteOrder order = (b[pos++] & 0xFF) == 0 ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN;
        Definition def = new Definition();
        def.globalMsgNum = readU16(b, pos, order);
        def.order = order;
        pos += 2;
        int numFields = b[pos++] & 0xFF;
        int offset = 0;
        for (int i = 0; i < numFields; i++) {
            int field = b[pos++] & 0xFF;
            int size = b[pos++] & 0xFF;
            pos++; // base type
            remember(def, field, size, offset);
            offset += size;
        }
        if (hasDevData) {
            int numDev = b[pos++] & 0xFF;
            for (int i = 0; i < numDev; i++) {
                pos++;
                offset += b[pos++] & 0xFF;
                pos++;
            }
        }
        def.totalSize = offset;
        defs[hdr & 0x0F] = def;
        return pos;
    }

    private static void remember(Definition def, int field, int size, int offset) {
        switch (field) {
            case FIELD_TIMESTAMP -> { if (size == 4) def.timestampOffset = offset; }
            case FIELD_DISTANCE -> { if (size == 4) def.distanceOffset = offset; }
            case FIELD_HEART_RATE -> { if (size == 1) def.hrOffset = offset; }
            case FIELD_ENHANCED_SPEED -> {
                if (size == 4) { def.speedOffset = offset; def.speedSize = 4; }
            }
            case FIELD_SPEED -> {
                if (size == 2 && def.speedSize != 4) { def.speedOffset = offset; def.speedSize = 2; }
            }
            case FIELD_ENHANCED_ALTITUDE -> {
                if (size == 4) { def.altitudeOffset = offset; def.altitudeSize = 4; }
            }
            case FIELD_ALTITUDE -> {
                if (size == 2 && def.altitudeSize != 4) { def.altitudeOffset = offset; def.altitudeSize = 2; }
            }
            default -> { }
        }
    }

    private static final class Builder {
        final List<Long> timestamps = new ArrayList<>();
        final List<Double> distance = new ArrayList<>();
        final List<Double> speed = new ArrayList<>();
        final List<Integer> heartRate = new ArrayList<>();
        final List<Double> altitude = new ArrayList<>();

        void add(byte[] b, int base, Definition def, long ts) {
            if (ts < 0) return;
            double dist = Double.NaN;
            if (def.distanceOffset >= 0) {
                long raw = readU32(b, base + def.distanceOffset, def.order);
                if (raw != U32_INVALID) dist = raw / 100.0;
            }
            double spd = Double.NaN;
            if (def.speedOffset >= 0) {
                long raw = def.speedSize == 4
                        ? readU32(b, base + def.speedOffset, def.order)
                        : readU16(b, base + def.speedOffset, def.order);
                boolean invalid = def.speedSize == 4 ? raw == U32_INVALID : raw == U16_INVALID;
                if (!invalid) spd = raw / 1000.0;
            }
            int hr = 0;
            if (def.hrOffset >= 0) {
                int raw = b[base + def.hrOffset] & 0xFF;
                if (raw != U8_INVALID) hr = raw;
            }
            double alt = Double.NaN;
            if (def.altitudeOffset >= 0) {
                long raw = def.altitudeSize == 4
                        ? readU32(b, base + def.altitudeOffset, def.order)
                        : readU16(b, base + def.altitudeOffset, def.order);
                boolean invalid = def.altitudeSize == 4 ? raw == U32_INVALID : raw == U16_INVALID;
                if (!invalid) alt = raw / 5.0 - 500.0;
            }
            if (Double.isNaN(dist) && Double.isNaN(spd)) return;
            timestamps.add(ts);
            distance.add(dist);
            speed.add(spd);
            heartRate.add(hr);
            altitude.add(alt);
        }

        RunSamples build() {
            int n = timestamps.size();
            long[] t = new long[n];
            double[] d = new double[n];
            double[] s = new double[n];
            int[] hr = new int[n];
            double[] alt = new double[n];
            for (int i = 0; i < n; i++) {
                t[i] = timestamps.get(i);
                d[i] = distance.get(i);
                s[i] = speed.get(i);
                hr[i] = heartRate.get(i);
                alt[i] = altitude.get(i);
            }
            return new RunSamples(t, d, s, hr, alt);
        }
    }

    private static int readU16(byte[] b, int pos, ByteOrder order) {
        return order == ByteOrder.LITTLE_ENDIAN
                ? (b[pos] & 0xFF) | ((b[pos + 1] & 0xFF) << 8)
                : ((b[pos] & 0xFF) << 8) | (b[pos + 1] & 0xFF);
    }

    private static long readU32(byte[] b, int pos, ByteOrder order) {
        if (order == ByteOrder.LITTLE_ENDIAN) {
            return (b[pos] & 0xFFL) | ((b[pos + 1] & 0xFFL) << 8)
                    | ((b[pos + 2] & 0xFFL) << 16) | ((b[pos + 3] & 0xFFL) << 24);
        }
        return ((b[pos] & 0xFFL) << 24) | ((b[pos + 1] & 0xFFL) << 16)
                | ((b[pos + 2] & 0xFFL) << 8) | (b[pos + 3] & 0xFFL);
    }
}
