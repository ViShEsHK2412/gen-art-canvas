/** Joins class names, skipping falsy parts. The only way classes are composed (outtrue: no-template-classname). */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
