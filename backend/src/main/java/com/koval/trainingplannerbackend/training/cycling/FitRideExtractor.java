package com.koval.trainingplannerbackend.training.cycling;

import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;

/**
 * Minimal FIT reader for ride analysis: per-record timestamp, power and heart rate (record
 * message, global #20). Follows the parser pattern of {@code FitRunExtractor} and also resolves
 * compressed-timestamp record headers.
 *
 * <p>Decoded fields: 253 timestamp (uint32 s), 7 power (uint16 W), 3 heart_rate (uint8 bpm).
 *
 * <p>Robustness contract: malformed input returns an empty {@link RideSamples}, never throws.
 */
public final class FitRideExtractor {

    private static final int RECORD_GLOBAL_MSG = 20;
    private static final int FIELD_TIMESTAMP = 253;
    private static final int FIELD_POWER = 7;
    private static final int FIELD_HEART_RATE = 3;
    private static final long U32_INVALID = 0xFFFFFFFFL;
    private static final int U16_INVALID = 0xFFFF;
    private static final int U8_INVALID = 0xFF;

    private FitRideExtractor() {}

    private static final class Definition {
        int globalMsgNum;
        ByteOrder order;
        int totalSize;
        int timestampOffset = -1;
        int powerOffset = -1;
        int hrOffset = -1;
    }

    /** Parses the record stream of a FIT file. Records without a timestamp are dropped. */
    public static RideSamples extract(byte[] fit) {
        if (fit == null || fit.length < 14) return RideSamples.empty();
        int headerSize = fit[0] & 0xFF;
        if (headerSize != 12 && headerSize != 14) return RideSamples.empty();
        if (fit[8] != '.' || fit[9] != 'F' || fit[10] != 'I' || fit[11] != 'T') return RideSamples.empty();
        long dataSize = readU32(fit, 4, ByteOrder.LITTLE_ENDIAN);
        int dataEnd = headerSize + (int) dataSize;
        if (dataEnd > fit.length || dataEnd < headerSize) return RideSamples.empty();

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
                    if (def == null) return RideSamples.empty();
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
                    if (def == null) return RideSamples.empty();
                    long ts = def.timestampOffset >= 0 ? readU32(fit, pos + def.timestampOffset, def.order) : -1;
                    if (ts == U32_INVALID) ts = -1;
                    if (ts >= 0) lastTimestamp = ts;
                    if (def.globalMsgNum == RECORD_GLOBAL_MSG) out.add(fit, pos, def, ts);
                    pos += def.totalSize;
                }
            }
        } catch (RuntimeException e) {
            return RideSamples.empty();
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
            switch (field) {
                case FIELD_TIMESTAMP -> { if (size == 4) def.timestampOffset = offset; }
                case FIELD_POWER -> { if (size == 2) def.powerOffset = offset; }
                case FIELD_HEART_RATE -> { if (size == 1) def.hrOffset = offset; }
                default -> { }
            }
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

    private static final class Builder {
        final List<long[]> rows = new ArrayList<>();

        void add(byte[] b, int base, Definition def, long ts) {
            if (ts < 0) return;
            int power = -1;
            if (def.powerOffset >= 0) {
                int raw = readU16(b, base + def.powerOffset, def.order);
                if (raw != U16_INVALID) power = raw;
            }
            int hr = 0;
            if (def.hrOffset >= 0) {
                int raw = b[base + def.hrOffset] & 0xFF;
                if (raw != U8_INVALID) hr = raw;
            }
            rows.add(new long[]{ts, power, hr});
        }

        RideSamples build() {
            int n = rows.size();
            long[] t = new long[n];
            int[] p = new int[n];
            int[] hr = new int[n];
            for (int i = 0; i < n; i++) {
                long[] r = rows.get(i);
                t[i] = r[0];
                p[i] = (int) r[1];
                hr[i] = (int) r[2];
            }
            return new RideSamples(t, p, hr);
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
