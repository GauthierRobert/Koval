package com.koval.trainingplannerbackend.mcp;

import io.modelcontextprotocol.spec.McpSchema.ToolAnnotations;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Derives the MCP tool annotations ({@code readOnlyHint}, {@code destructiveHint},
 * {@code idempotentHint}, {@code openWorldHint}) published in {@code tools/list} from the tool's
 * verb. Clients use them to auto-approve reads and to ask for confirmation before destructive calls.
 *
 * <p>Spring AI's {@code @Tool} has no annotation attributes, so the hints are attached in
 * {@link McpServerConfig}. A tool whose name starts with an unknown verb fails
 * {@link #classify(String)} (and the tests), so a new tool cannot ship unclassified: pick an
 * existing verb or add it to the right list below.</p>
 */
final class McpToolAnnotationsPolicy {

    /** What a tool does to the user's data. */
    enum Kind {
        /** Reads only. */
        READ_ONLY(true, false, true),
        /** Creates something new; calling twice creates two. */
        ADDITIVE(false, false, false),
        /** Sets state; calling twice with the same arguments leaves the same result. */
        IDEMPOTENT_WRITE(false, false, true),
        /** Deletes or cancels something; cannot be undone from MCP. */
        DESTRUCTIVE(false, true, true);

        final boolean readOnly;
        final boolean destructive;
        final boolean idempotent;

        Kind(boolean readOnly, boolean destructive, boolean idempotent) {
            this.readOnly = readOnly;
            this.destructive = destructive;
            this.idempotent = idempotent;
        }
    }

    private static final List<Map.Entry<String, Kind>> VERBS = List.of(
            Map.entry("get", Kind.READ_ONLY),
            Map.entry("list", Kind.READ_ONLY),
            Map.entry("query", Kind.READ_ONLY),
            Map.entry("search", Kind.READ_ONLY),
            Map.entry("preview", Kind.READ_ONLY),
            Map.entry("resolve", Kind.READ_ONLY),
            Map.entry("evaluate", Kind.READ_ONLY),
            Map.entry("delete", Kind.DESTRUCTIVE),
            Map.entry("unassign", Kind.DESTRUCTIVE),
            Map.entry("remove", Kind.DESTRUCTIVE),
            Map.entry("cancel", Kind.DESTRUCTIVE),
            Map.entry("update", Kind.IDEMPOTENT_WRITE),
            Map.entry("set", Kind.IDEMPOTENT_WRITE),
            Map.entry("save", Kind.IDEMPOTENT_WRITE),
            Map.entry("link", Kind.IDEMPOTENT_WRITE),
            Map.entry("reschedule", Kind.IDEMPOTENT_WRITE),
            Map.entry("mark", Kind.IDEMPOTENT_WRITE),
            Map.entry("join", Kind.IDEMPOTENT_WRITE),
            Map.entry("leave", Kind.IDEMPOTENT_WRITE),
            Map.entry("publish", Kind.IDEMPOTENT_WRITE),
            Map.entry("log", Kind.IDEMPOTENT_WRITE),
            Map.entry("create", Kind.ADDITIVE),
            Map.entry("add", Kind.ADDITIVE),
            Map.entry("append", Kind.ADDITIVE),
            Map.entry("assign", Kind.ADDITIVE),
            Map.entry("schedule", Kind.ADDITIVE),
            Map.entry("import", Kind.ADDITIVE),
            Map.entry("clone", Kind.ADDITIVE),
            Map.entry("copy", Kind.ADDITIVE),
            Map.entry("generate", Kind.ADDITIVE),
            Map.entry("sync", Kind.ADDITIVE));

    /** Tools that reach a third-party service (open world): everything else only touches Koval data. */
    private static final Set<String> OPEN_WORLD = Set.of("syncActivities");

    private McpToolAnnotationsPolicy() {}

    static Kind classify(String toolName) {
        for (Map.Entry<String, Kind> verb : VERBS) {
            String v = verb.getKey();
            if (toolName.startsWith(v) && (toolName.length() == v.length()
                    || Character.isUpperCase(toolName.charAt(v.length())))) {
                return verb.getValue();
            }
        }
        throw new IllegalStateException("MCP tool '" + toolName + "' starts with an unclassified verb: "
                + "add it to McpToolAnnotationsPolicy.VERBS");
    }

    static ToolAnnotations annotationsFor(String toolName) {
        Kind kind = classify(toolName);
        return ToolAnnotations.builder()
                .readOnlyHint(kind.readOnly)
                .destructiveHint(kind.destructive)
                .idempotentHint(kind.idempotent)
                .openWorldHint(OPEN_WORLD.contains(toolName))
                .build();
    }
}
