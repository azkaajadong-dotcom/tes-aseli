import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { isLocale, LOCALE_COOKIE, DEFAULT_LOCALE } from "./config";

/**
 * Request-scoped i18n configuration (next-intl, no locale routing — the URL never changes).
 * The chosen locale lives in the `karsavena-locale` cookie; English is the default.
 */
export default getRequestConfig(async () => {
  const store = await cookies();
  const requested = store.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(requested) ? requested : DEFAULT_LOCALE;
  const messages = (await import(`../../messages/${locale}.json`)).default;
  return { locale, messages };
});
