/**
 * Strips script/style blocks, HTML tags, and dangerous URI/event attributes
 * from user-supplied text before persisting or rendering in React state.
 */
export function sanitizeTextInput(raw: string): string {
  const withoutScripts = raw
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');

  const withoutTags = withoutScripts.replace(/<[^>]*>/g, '');

  const withoutDangerousProtocols = withoutTags
    .replace(/(?:javascript|vbscript|data):/gi, '')
    .replace(/\bon\w+\s*=/gi, '');

  // Strip ASCII control characters except standard spaces
  let cleaned = '';
  for (let i = 0; i < withoutDangerousProtocols.length; i += 1) {
    const code = withoutDangerousProtocols.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      cleaned += withoutDangerousProtocols[i] ?? '';
    }
  }

  return cleaned.trim();
}
