#!/usr/bin/env node
// PostToolUse (Edit|Write): fast checks tied to the file that was just changed.
// Blocking (decision: block) only when the repo is left broken; otherwise adds a short
// reminder for Claude. Must stay well under a second: no builds, no network.
import { failOpen, postToolBlock, postToolContext, readProjectFile, targetPath } from './lib.mjs';

const JAVA_ROOT = 'backend/src/main/java/';
const REFLECT = 'backend/src/main/resources/META-INF/native-image/com.example/training-planner-backend/reflect-config.json';
const HINTS = JAVA_ROOT + 'com/koval/trainingplannerbackend/config/NativeImageHints.java';

const flat = (o, p = '') =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [p + k]));

function checkI18n(path) {
  const m = path.match(/^frontend\/public\/i18n\/((?:game\/)?)(en|fr)\.json$/);
  if (!m) return null;
  const dir = `frontend/public/i18n/${m[1]}`;
  const parsed = {};
  for (const lang of ['en', 'fr']) {
    try {
      parsed[lang] = JSON.parse(readProjectFile(`${dir}${lang}.json`) ?? '{}');
    } catch (err) {
      return { block: `${dir}${lang}.json is no longer valid JSON (${err.message}). A broken locale file white-screens the app: fix it now.` };
    }
  }
  const en = new Set(flat(parsed.en));
  const fr = new Set(flat(parsed.fr));
  const onlyEn = [...en].filter((k) => !fr.has(k));
  const onlyFr = [...fr].filter((k) => !en.has(k));
  if (!onlyEn.length && !onlyFr.length) return null;
  const sample = (a) => a.slice(0, 8).join(', ') + (a.length > 8 ? ` (+${a.length - 8})` : '');
  return {
    note:
      `[i18n] ${dir}en.json and fr.json are out of sync (CI fails on this).` +
      (onlyEn.length ? ` Only in en: ${sample(onlyEn)}.` : '') +
      (onlyFr.length ? ` Only in fr: ${sample(onlyFr)}.` : '') +
      ' Add the missing side before finishing.',
  };
}

function checkReflectConfig(path) {
  if (path !== REFLECT) return null;
  try {
    JSON.parse(readProjectFile(REFLECT) ?? '[]');
  } catch (err) {
    return { block: `reflect-config.json no longer parses (${err.message}); the native build will fail. Fix the JSON.` };
  }
  return null;
}

function checkJava(path) {
  if (!path.startsWith(JAVA_ROOT) || !path.endsWith('.java')) return null;
  const src = readProjectFile(path) ?? '';
  const fqn = path.slice(JAVA_ROOT.length, -'.java'.length).replaceAll('/', '.');
  const simple = fqn.split('.').pop();
  const notes = [];

  const needsReflection = /^@(JsonSubTypes|JsonTypeInfo)\b/m.test(src) || /@Tool\(/.test(src);
  if (needsReflection) {
    const registered =
      (readProjectFile(REFLECT) ?? '').includes(`"${fqn}"`) ||
      (readProjectFile(HINTS) ?? '').includes(`${simple}.class`) ||
      (readProjectFile(HINTS) ?? '').includes(`"${fqn}`);
    if (!registered) {
      notes.push(
        `[native-image] ${fqn} needs reflection (@Tool adapter or Jackson polymorphic base) but is neither in reflect-config.json nor NativeImageHints. Register it (skill: native-image-safety) unless it is covered by its enclosing class.`,
      );
    }
  }

  if (/\/mcp\/Mcp\w+Tools\.java$/.test(path)) {
    notes.push(
      '[mcp] Tool adapter changed: new tools need a verb known to McpToolAnnotationsPolicy, the adapter listed in McpServerConfig, NativeImageHints and McpOptionalParamsSchemaTest; descriptions are checked by McpToolDescriptionsTest. End-user skills referencing tools are linted by `node skills/lint-skills.mjs`.',
    );
  }

  if (/@(Rest)?Controller\b/.test(src) && /@(Get|Post|Put|Patch|Delete|Request)Mapping/.test(src)) {
    notes.push(
      `[openapi] ${simple} is a controller: if an endpoint, parameter, status or DTO field changed, update the owning spec in openapi/ (skill: openapi-contract).`,
    );
  }
  return notes.length ? { note: notes.join('\n') } : null;
}

function checkNotationDocs(path) {
  const watched = [
    'frontend/public/prompts/koval-workouts-prompt.md',
    'frontend/public/prompts/koval-plan-prompt.md',
    'backend/src/main/resources/prompts/koval-plan-prompt.md',
  ];
  if (!watched.includes(path) && !/^skills\/koval-(workout|plan)-text\//.test(path)) return null;
  return {
    note: '[notation] The notation prompts are copied verbatim into skills/koval-workout-text/, skills/koval-plan-text/ and backend prompts/koval-plan-prompt.md. Keep every copy identical; NotationDocsTest fails otherwise.',
  };
}

failOpen((event) => {
  const path = targetPath(event);
  if (!path) return;
  const results = [checkI18n, checkReflectConfig, checkJava, checkNotationDocs]
    .map((check) => check(path))
    .filter(Boolean);
  const block = results.find((r) => r.block);
  if (block) return postToolBlock(`[post-edit-checks] ${block.block}`);
  postToolContext(results.map((r) => r.note));
});
