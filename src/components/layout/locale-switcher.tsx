import { setLocale } from "@/actions/set-locale";
import { Button } from "@/components/ui/button";
import { locales, type Locale } from "@/i18n/config";

type LocaleSwitcherProps = {
  locale: Locale;
  label: string;
};

export function LocaleSwitcher({ locale, label }: LocaleSwitcherProps) {
  return (
    <form
      action={setLocale}
      role="group"
      aria-label={label}
      className="flex items-center gap-1 rounded-full border border-border bg-surface-muted p-1"
    >
      {locales.map((value) => (
        <Button
          key={value}
          type="submit"
          name="locale"
          value={value}
          variant={value === locale ? "primary" : "subtle"}
          aria-pressed={value === locale}
        >
          {value === "fa" ? "فارسی" : "English"}
        </Button>
      ))}
    </form>
  );
}
