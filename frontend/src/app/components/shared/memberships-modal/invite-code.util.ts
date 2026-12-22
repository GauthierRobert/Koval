/** The code itself, whether the user typed it or pasted the whole invite link (`…/join/CODE`). */
export function inviteCodeFrom(text: string): string {
  const typed = text.trim();
  const link = /\/join\/([^/?#\s]+)/i.exec(typed);
  if (!link) return typed;
  try {
    return decodeURIComponent(link[1]);
  } catch {
    return link[1];
  }
}
