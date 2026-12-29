import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LegalSection, LegalShell } from "./info-pages";

export async function PrivacyPage() {
  const t = await getTranslations("MarketingLegal.privacy");
  return (
    <LegalShell title={t("title")} intro={t("intro")}>
      <LegalSection id="scope" title={t("s1Title")}>
        <p>{t("s1")}</p>
      </LegalSection>
      <LegalSection id="data" title={t("s2Title")}>
        <p><strong>{t("s2Strong")}</strong>{t("s2Rest")}</p>
        <p>{t("s2Lead")} <strong>{t("s2Strong2")}</strong> {t("s2Lead2")}</p>
        <ul className="list-disc space-y-1.5 pl-5">
          {([0, 1, 2, 3, 4] as const).map((i) => <li key={i}>{t(`s2List.${i}`)}</li>)}
        </ul>
      </LegalSection>
      <LegalSection id="use" title={t("s3Title")}>
        <p>{t("s3")}</p>
      </LegalSection>
      <LegalSection id="ai" title={t("s4Title")}>
        <p>{t("s4Before")} <strong>{t("s4Strong")}</strong>{t("s4After")}</p>
      </LegalSection>
      <LegalSection id="third-parties" title={t("s5Title")}>
        <p>{t("s5")}</p>
      </LegalSection>
      <LegalSection id="children" title={t("s6Title")}>
        <p>{t("s6a")} <strong>{t("s6Strong")}</strong>{t("s6b")}</p>
        <p>{t("s6c")}</p>
      </LegalSection>
      <LegalSection id="storage" title={t("s7Title")}>
        <p>{t("s7Before")} <strong>{t("s7Strong")}</strong>{t("s7After")}</p>
      </LegalSection>
      <LegalSection id="security" title={t("s8Title")}>
        <p>{t("s8")}</p>
      </LegalSection>
      <LegalSection id="choices" title={t("s9Title")}>
        <p>{t("s9Before")} <Link href="/terms">{t("s9Link")}</Link> {t("s9After")}</p>
      </LegalSection>
      <LegalSection id="changes" title={t("s10Title")}>
        <p>{t("s10Before")} <Link href="/contact">{t("s10Link")}</Link>{t("s10After")}</p>
      </LegalSection>
    </LegalShell>
  );
}

export async function TermsPage() {
  const t = await getTranslations("MarketingLegal.terms");
  return (
    <LegalShell title={t("title")} intro={t("intro")}>
      <LegalSection id="acceptance" title={t("s1Title")}>
        <p>{t("s1Before")} <Link href="/privacy">{t("s1Link")}</Link>{t("s1After")}</p>
      </LegalSection>
      <LegalSection id="service" title={t("s2Title")}>
        <p>{t("s2Before")} <strong>{t("s2Strong")}</strong>{t("s2After")}</p>
      </LegalSection>
      <LegalSection id="acceptable-use" title={t("s3Title")}>
        <ul className="list-disc space-y-1.5 pl-5">
          {([0, 1, 2, 3] as const).map((i) => <li key={i}>{t(`s3List.${i}`)}</li>)}
        </ul>
      </LegalSection>
      <LegalSection id="your-content" title={t("s4Title")}>
        <p>{t("s4")}</p>
      </LegalSection>
      <LegalSection id="ai" title={t("s5Title")}>
        <p>{t("s5")}</p>
      </LegalSection>
      <LegalSection id="community" title={t("s6Title")}>
        <p>{t("s6")}</p>
      </LegalSection>
      <LegalSection id="no-warranty" title={t("s7Title")}>
        <p>{t("s7")}</p>
      </LegalSection>
      <LegalSection id="changes" title={t("s8Title")}>
        <p>{t("s8Before")} <Link href="/contact">{t("s8Link")}</Link>{t("s8After")}</p>
      </LegalSection>
    </LegalShell>
  );
}
