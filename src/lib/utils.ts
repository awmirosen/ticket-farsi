type ClassValue = string | false | null | undefined;

/**
 * Joins conditional class names.
 * Kept intentionally minimal; clsx/tailwind-merge are not needed yet.
 */
export function cn(...classes: ClassValue[]): string {
  return classes.filter(Boolean).join(" ");
}
