/**
 * Translation. The pure modules also run under Node in the tests, where GJS's gettext does not exist, so
 * `_` returns its English msgid until the window has registered the catalogue (`window/i18n-init.ts`).
 */
type Translate = (msgid: string) => string;

let current: Translate = (msgid) => msgid;

export function setTranslator(translate: Translate): void {
  current = translate;
}

/** `dev/i18n.sh extract` collects these. Call it when the string is built, not at module level. */
export function _(msgid: string): string {
  return current(msgid);
}

/** Fill `{name}` placeholders in a translated string (named, so a translation may reorder). */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}
