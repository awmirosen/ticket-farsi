export const locales = ["fa", "en"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "fa";

export const localeCookieName = "ticketfarsi_locale";

export function isLocale(value: unknown): value is Locale {
  return locales.includes(value as Locale);
}

const fa = {
  meta: {
    title: "میز پشتیبانی دوزبانه",
    description: "سامانه مدیریت تیکت و پشتیبانی دوزبانه (فارسی/انگلیسی) با چیدمان راست‌به‌چپ.",
  },
  common: {
    brand: "TICKETFARSI",
    tagline: "میز پشتیبانی",
    skipToContent: "پرش به محتوای اصلی",
    selectLanguage: "انتخاب زبان",
    toggleTheme: "تغییر تم روشن و تاریک",
  },
  home: {
    eyebrow: "فاز ۳ — رابط کاربری، دوزبانگی و تم",
    title: "پشتیبانی دوزبانه، از پایه درست",
    description:
      "TICKETFARSI یک سامانه میز پشتیبانی است. رابط فارسی‌محور با چیدمان راست‌به‌چپ، پشتیبانی کامل از انگلیسی و تم روشن و تاریک.",
    features: [
      {
        title: "فارسی‌محور و RTL",
        body: "زبان پیش‌فرض فارسی است و کل چیدمان با جهت راست‌به‌چپ هماهنگ می‌شود.",
      },
      {
        title: "انگلیسی و LTR",
        body: "با تغییر زبان، متن‌ها و جهت صفحه به‌صورت کامل به چپ‌به‌راست تغییر می‌کنند.",
      },
      {
        title: "تم روشن و تاریک",
        body: "تم با ترجیح سیستم شروع می‌شود و کاربر می‌تواند آن را دستی تغییر دهد.",
      },
    ],
    status: {
      title: "زیرساخت رابط کاربری",
      body: "فونت، جهت متن، واژه‌نامه و تم پایه آماده است. احراز هویت و قابلیت‌های تیکت در فازهای بعدی روی همین پایه ساخته می‌شوند.",
    },
    health: "بررسی سلامت سرویس",
    note: "این صفحه نمونه‌ای از پایه رابط کاربری است؛ منطق تیکت و احراز هویت در فازهای بعدی اضافه می‌شوند.",
  },
  footer: {
    note: "فاز ۳ — رابط کاربری، دوزبانگی و تم",
  },
};

export type Dictionary = typeof fa;

const en: Dictionary = {
  meta: {
    title: "Bilingual helpdesk",
    description:
      "Bilingual (Persian/English) helpdesk and ticket management system with RTL support.",
  },
  common: {
    brand: "TICKETFARSI",
    tagline: "Helpdesk",
    skipToContent: "Skip to main content",
    selectLanguage: "Select language",
    toggleTheme: "Toggle light and dark theme",
  },
  home: {
    eyebrow: "Phase 3 — UI, bilingual support and theme",
    title: "Bilingual support, right from the foundation",
    description:
      "TICKETFARSI is a helpdesk system. Persian-first interface with right-to-left layout, full English support, and light and dark themes.",
    features: [
      {
        title: "Persian-first and RTL",
        body: "Persian is the default language and the entire layout follows a right-to-left direction.",
      },
      {
        title: "English and LTR",
        body: "Switching the language flips both the copy and the page direction to left-to-right.",
      },
      {
        title: "Light and dark theme",
        body: "The theme starts with the system preference and can be changed manually.",
      },
    ],
    status: {
      title: "Interface foundation",
      body: "Typography, text direction, dictionary and base theme are in place. Authentication and ticket features are built on this foundation in later phases.",
    },
    health: "Check service health",
    note: "This page demonstrates the UI foundation; ticket logic and authentication arrive in later phases.",
  },
  footer: {
    note: "Phase 3 — UI, bilingual support and theme",
  },
};

export const dictionaries: Record<Locale, Dictionary> = { fa, en };

export function getDirection(locale: Locale): "rtl" | "ltr" {
  return locale === "fa" ? "rtl" : "ltr";
}
