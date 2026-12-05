package com.koval.trainingplannerbackend.training.notation;

import com.koval.trainingplannerbackend.training.notation.NotationToken.Type;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Splits workout notation into tokens. Identifiers break at a lowercase→uppercase boundary
 * ({@code minW} → {@code min} + {@code W}) and before a zone or transition ({@code WZ2} → {@code W} + {@code Z2}),
 * so the compact forms {@code 10minW60%} and {@code 10min W Z2} read the same.
 */
final class NotationLexer {

    private static final Map<Character, Type> SINGLE = Map.ofEntries(
            Map.entry('*', Type.STAR), Map.entry('×', Type.STAR),
            Map.entry('(', Type.LPAREN), Map.entry(')', Type.RPAREN),
            Map.entry('[', Type.LPAREN), Map.entry(']', Type.RPAREN),
            Map.entry('-', Type.SEP), Map.entry(',', Type.SEP), Map.entry('\n', Type.SEP),
            Map.entry('+', Type.PLUS), Map.entry('%', Type.PCT), Map.entry('>', Type.GT),
            Map.entry('@', Type.AT), Map.entry(':', Type.COLON), Map.entry('/', Type.SLASH));

    private final String input;
    private int pos;

    private NotationLexer(String input) {
        this.input = input;
    }

    static List<NotationToken> tokenize(String input) {
        NotationLexer lexer = new NotationLexer(input.replace("\r\n", "\n").replace('\r', '\n'));
        List<NotationToken> tokens = new ArrayList<>();
        NotationToken t;
        do {
            t = lexer.next();
            tokens.add(t);
        } while (!t.is(Type.EOF));
        return tokens;
    }

    private NotationToken next() {
        while (pos < input.length() && input.charAt(pos) != '\n' && Character.isWhitespace(input.charAt(pos))) pos++;
        if (pos >= input.length()) return new NotationToken(Type.EOF, "", pos);

        int start = pos;
        char c = input.charAt(pos);
        if (Character.isDigit(c)) return number(start);
        if (c == '"' || c == '“' || c == '”') return delimited(start, Type.STRING, "\"“”", "label");
        if (c == '{') return delimited(start, Type.DESCRIPTION, "}", "description");
        if (isZoneStart(pos)) return zone(start);
        if (isTransitionStart(pos)) {
            pos += 2;
            return new NotationToken(Type.TRANSITION, input.substring(start, pos).toUpperCase(), start);
        }
        if (Character.isLetter(c) || c == '_') return ident(start);

        pos++;
        Type single = SINGLE.get(c);
        if (single == null) {
            throw new WorkoutNotationException("Unexpected character '" + c + "'", start);
        }
        return new NotationToken(single, String.valueOf(c), start);
    }

    private NotationToken number(int start) {
        boolean dot = false;
        while (pos < input.length()) {
            char ch = input.charAt(pos);
            if (Character.isDigit(ch)) {
                pos++;
            } else if (ch == '.' && !dot && pos + 1 < input.length() && Character.isDigit(input.charAt(pos + 1))) {
                dot = true;
                pos++;
            } else {
                break;
            }
        }
        return new NotationToken(Type.NUMBER, input.substring(start, pos), start);
    }

    private NotationToken delimited(int start, Type type, String closers, String what) {
        pos++;
        int contentStart = pos;
        while (pos < input.length() && closers.indexOf(input.charAt(pos)) < 0) pos++;
        if (pos >= input.length()) {
            throw new WorkoutNotationException("Unclosed " + what, start);
        }
        String content = input.substring(contentStart, pos).trim();
        pos++;
        return new NotationToken(type, content, start);
    }

    private NotationToken zone(int start) {
        pos++;
        while (pos < input.length() && Character.isDigit(input.charAt(pos))) pos++;
        return new NotationToken(Type.ZONE, "Z" + input.substring(start + 1, pos), start);
    }

    private NotationToken ident(int start) {
        boolean startsLower = Character.isLowerCase(input.charAt(pos));
        pos++;
        while (pos < input.length()) {
            char ch = input.charAt(pos);
            if (!(Character.isLetter(ch) || ch == '_')) break;
            if (startsLower && Character.isUpperCase(ch)) break;
            if (isZoneStart(pos) || isTransitionStart(pos)) break;
            pos++;
        }
        return new NotationToken(Type.IDENT, input.substring(start, pos), start);
    }

    /** {@code Z} or {@code z} followed by a digit. */
    private boolean isZoneStart(int at) {
        return at + 1 < input.length()
                && (input.charAt(at) == 'Z' || input.charAt(at) == 'z')
                && Character.isDigit(input.charAt(at + 1));
    }

    /** {@code T1} or {@code T2} not followed by another digit. */
    private boolean isTransitionStart(int at) {
        if (at + 1 >= input.length()) return false;
        char t = input.charAt(at);
        char d = input.charAt(at + 1);
        boolean digitAfter = at + 2 < input.length() && Character.isDigit(input.charAt(at + 2));
        return (t == 'T' || t == 't') && (d == '1' || d == '2') && !digitAfter;
    }
}
