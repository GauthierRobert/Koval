package com.koval.trainingplannerbackend.training.notation;

import java.util.regex.Pattern;

/** Normalises notation text before it is read, so text pasted from a word processor or an AI reads the same. */
public final class NotationText {

    /** Tabs and the Unicode spaces French typography puts before % and : (U+00A0, U+202F…). */
    private static final Pattern HORIZONTAL_SPACE = Pattern.compile("\\h");

    private NotationText() {
    }

    /** Line breaks become {@code \n} and every horizontal space a plain space. Null reads as empty. */
    public static String normalize(String text) {
        if (text == null) return "";
        String lines = text.replace("\r\n", "\n").replace('\r', '\n');
        return HORIZONTAL_SPACE.matcher(lines).replaceAll(" ");
    }
}
