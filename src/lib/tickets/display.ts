import type { Locale } from "@/i18n/config";

export type CategoryWithTranslations = {
  slug: string;
  translations: ReadonlyArray<{ locale: string; name: string }>;
};

/**
 * Resolves a category label as requested locale, then the other supported
 * locale, then the stable slug. Active/inactive state does not affect lookup.
 */
export function getTicketCategoryName(category: CategoryWithTranslations, locale: Locale): string {
  const requested = category.translations.find((translation) => translation.locale === locale);
  if (requested) {
    return requested.name;
  }

  const otherLocale: Locale = locale === "fa" ? "en" : "fa";
  const other = category.translations.find((translation) => translation.locale === otherLocale);
  if (other) {
    return other.name;
  }

  return category.slug;
}
