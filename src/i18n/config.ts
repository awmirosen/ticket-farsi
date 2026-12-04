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
    eyebrow: "فاز ۴ — احراز هویت دوزبانه",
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
      title: "احراز هویت",
      body: "ورود با رمز عبور یا کد یک‌بارمصرف (OTP) پیاده‌سازی شده است. مدیریت کاربران و سطوح دسترسی در فاز بعدی اضافه می‌شوند.",
    },
    health: "بررسی سلامت سرویس",
    note: "این صفحه نمونه‌ای از پایه رابط کاربری است؛ قابلیت‌های تیکت در فازهای بعدی اضافه می‌شوند.",
  },
  auth: {
    title: "ورود به حساب",
    description: "برای ادامه وارد شوید.",
    passwordTitle: "ورود با رمز عبور",
    otpTitle: "ورود با کد یک‌بارمصرف",
    email: "ایمیل",
    password: "رمز عبور",
    identifier: "ایمیل یا شماره موبایل",
    code: "کد ۶ رقمی",
    signIn: "ورود",
    requestCode: "ارسال کد",
    invalidCredentials: "ایمیل یا رمز عبور نامعتبر است.",
    invalidOtp: "کد واردشده نامعتبر یا منقضی شده است.",
    invalidIdentifier: "ایمیل یا شماره موبایل معتبر وارد کنید.",
    rateLimited: "تعداد تلاش‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.",
    otpSent: "کد ورود ارسال شد.",
    otpUnavailable: "ارسال کد در این محیط پیکربندی نشده است.",
    login: "ورود",
    logout: "خروج",
    account: "حساب کاربری",
  },
  footer: {
    note: "فاز ۴ — احراز هویت",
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
    eyebrow: "Phase 4 — Bilingual authentication",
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
      title: "Authentication",
      body: "Password and one-time code (OTP) sign-in are implemented. User management and role-based access arrive in the next phase.",
    },
    health: "Check service health",
    note: "This page demonstrates the UI foundation; ticket features arrive in later phases.",
  },
  auth: {
    title: "Sign in",
    description: "Sign in to continue.",
    passwordTitle: "Sign in with a password",
    otpTitle: "Sign in with a one-time code",
    email: "Email",
    password: "Password",
    identifier: "Email or phone number",
    code: "6-digit code",
    signIn: "Sign in",
    requestCode: "Send code",
    invalidCredentials: "The email or password is incorrect.",
    invalidOtp: "The code is invalid or has expired.",
    invalidIdentifier: "Enter a valid email or phone number.",
    rateLimited: "Too many attempts. Try again later.",
    otpSent: "A sign-in code was sent.",
    otpUnavailable: "Code delivery is not configured in this environment.",
    login: "Sign in",
    logout: "Sign out",
    account: "Account",
  },
  footer: {
    note: "Phase 4 — Authentication",
  },
};

export const dictionaries: Record<Locale, Dictionary> = { fa, en };

export function getDirection(locale: Locale): "rtl" | "ltr" {
  return locale === "fa" ? "rtl" : "ltr";
}
