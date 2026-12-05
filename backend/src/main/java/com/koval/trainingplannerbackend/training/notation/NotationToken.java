package com.koval.trainingplannerbackend.training.notation;

/** One lexical token of workout notation, with its start offset in the input (for error messages). */
record NotationToken(Type type, String value, int position) {

    enum Type {
        NUMBER, IDENT, ZONE, TRANSITION, STRING, DESCRIPTION,
        STAR, LPAREN, RPAREN, SEP, PLUS, PCT, GT, AT, COLON, SLASH, EOF
    }

    boolean is(Type t) {
        return type == t;
    }

    /** True for an identifier equal (case-insensitive) to one of {@code words}. */
    boolean isWord(String... words) {
        if (type != Type.IDENT) return false;
        for (String w : words) {
            if (w.equalsIgnoreCase(value)) return true;
        }
        return false;
    }
}
