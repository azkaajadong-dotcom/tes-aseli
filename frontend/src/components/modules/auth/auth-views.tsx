"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { ArrowRight, CircleCheck, Info, LogIn, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { BrandMark } from "@/components/layout/brand";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CheckboxField } from "@/components/ui/checkbox";
import { Field, Fieldset } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioCard, RadioCardGroup } from "@/components/ui/radio-group";
import { Stepper } from "@/components/ui/progress";
import { TagInput } from "@/components/ui/tag-input";
import { toast } from "@/components/ui/toast";
import { ApiError, errorMessage } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import { sanitizeNextPath } from "@/lib/navigation/safe-redirect";
import { useAppStore } from "@/lib/store/store";
import type { AgeGroup } from "@/lib/store/types";

/* ------------------------------------------------------------------ */
/* Sign in                                                             */
/* ------------------------------------------------------------------ */

function makeSignInSchema(messages: { emailError: string; passwordError: string }) {
  return z.object({
    email: z.string().trim().email(messages.emailError),
    password: z.string().min(1, messages.passwordError).max(72),
  });
}
type SignInValues = z.infer<ReturnType<typeof makeSignInSchema>>;

function safeNext(next: string | null) {
  // Only same-origin absolute paths; rejects backslashes, protocol-relative
  // URLs, encoded separators, external URLs and auth routes (see helper).
  return sanitizeNextPath(next, "/dashboard");
}

export function SignInView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("Auth.signIn");
  const signIn = useAppStore((s) => s.signIn);
  const schema = useMemo(() => makeSignInSchema({ emailError: t("nameError"), passwordError: t("passwordError") }), [t]);
  const form = useForm<SignInValues>({ resolver: zodResolver(schema), mode: "onTouched", defaultValues: { email: "", password: "" } });
  const [formError, setFormError] = useState<"invalid" | "unconfirmed" | "rateLimited" | "unavailable" | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  const resend = async (email: string) => {
    if (resending) return;
    setResending(true);
    setResent(false);
    try {
      await authApi.resendConfirmation({ email });
      setResent(true);
      toast.success(t("resendSent"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) setFormError("rateLimited");
      else toast.error(errorMessage(error));
    } finally {
      setResending(false);
    }
  };

  const onSubmit = form.handleSubmit(async (v) => {
    setFormError(null);
    setUnconfirmedEmail(null);
    setResent(false);
    try {
      await signIn(v.email, v.password);
      const name = useAppStore.getState().currentUser?.name ?? v.email.split("@")[0];
      toast.success(t("welcome", { name: name.split(" ")[0] }), { description: t("welcomeDescription") });
      router.push(safeNext(searchParams.get("next")));
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) setFormError("invalid");
        else if (error.status === 403) {
          setFormError("unconfirmed");
          setUnconfirmedEmail(v.email);
        } else if (error.status === 429) setFormError("rateLimited");
        else setFormError("unavailable");
      } else {
        setFormError("unavailable");
      }
    }
  });

  return (
    <Card padding="lg" className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2 lg:hidden">
          <BrandMark className="size-7" />
          <span className="text-small font-semibold text-fg-secondary">KARSAVENA</span>
        </div>
        <h2 className="text-h2 text-fg">{t("heading")}</h2>
        <p className="text-small text-fg-secondary">{t("sub")}</p>
      </div>
      {formError ? (
        <Alert tone="danger" icon={Info} title={t("heading")}>
          {t(formError === "invalid" ? "invalid" : formError === "unconfirmed" ? "unconfirmed" : formError === "rateLimited" ? "rateLimited" : "unavailable")}
          {formError === "unconfirmed" && unconfirmedEmail ? (
            <span className="mt-2 block">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={resending}
                onClick={() => void resend(unconfirmedEmail)}
                data-testid="resend-confirmation"
              >
                {resent ? t("resendSent") : t("resend")}
              </Button>
            </span>
          ) : null}
        </Alert>
      ) : null}
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label={t("nameLabel")} required error={form.formState.errors.email?.message}>
          <Input {...form.register("email")} type="email" autoComplete="email" autoFocus placeholder={t("namePlaceholder")} />
        </Field>
        <Field label={t("passwordLabel")} required error={form.formState.errors.password?.message}>
          <Input {...form.register("password")} type="password" autoComplete="current-password" placeholder={t("passwordPlaceholder")} />
        </Field>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-small font-medium text-brand underline-offset-4 hover:underline" data-testid="forgot-password-link">
            {t("forgotPassword")}
          </Link>
        </div>
        <Button type="submit" fullWidth size="lg" leadingIcon={LogIn} loading={form.formState.isSubmitting}>
          {t("continue")}
        </Button>
      </form>
      <p className="text-small text-fg-secondary">
        {t("newHere")} <Link href="/sign-up" className="font-semibold text-brand underline-offset-4 hover:underline">{t("createAccount")}</Link>
      </p>
      <p className="text-caption text-fg-secondary">{t("termsLead")} <Link href="/terms" className="underline">{t("termsLink")}</Link> {t("termsAnd")} <Link href="/privacy" className="underline">{t("privacyLink")}</Link>.</p>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Sign up                                                             */
/* ------------------------------------------------------------------ */

function makeSignUpSchema(m: {
  nameError: string;
  emailError: string;
  passwordError: string;
  confirmError: string;
  guardianNameError: string;
  guardianEmailError: string;
  consentError: string;
  agreeError: string;
}) {
  return z
    .object({
      name: z.string().trim().min(2, m.nameError).max(100),
      email: z.string().trim().email(m.emailError).max(254),
      password: z.string().min(8, m.passwordError).max(72),
      confirm: z.string(),
      ageGroup: z.enum(["under-13", "13-17", "18-plus"]),
      guardianName: z.string().trim().max(80),
      guardianEmail: z.string().trim().max(120),
      consent: z.boolean(),
      interests: z.array(z.string()).max(8),
      discoverable: z.boolean(),
      agree: z.boolean(),
    })
    .superRefine((v, ctx) => {
      if (v.confirm !== v.password) ctx.addIssue({ code: "custom", path: ["confirm"], message: m.confirmError });
      if (v.ageGroup !== "18-plus") {
        if (v.guardianName.length < 2) ctx.addIssue({ code: "custom", path: ["guardianName"], message: m.guardianNameError });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.guardianEmail)) ctx.addIssue({ code: "custom", path: ["guardianEmail"], message: m.guardianEmailError });
        if (!v.consent) ctx.addIssue({ code: "custom", path: ["consent"], message: m.consentError });
      }
      if (!v.agree) ctx.addIssue({ code: "custom", path: ["agree"], message: m.agreeError });
    });
}
type SignUpValues = z.infer<ReturnType<typeof makeSignUpSchema>>;

export function SignUpView() {
  const router = useRouter();
  const t = useTranslations("Auth.signUp");
  const signUp = useAppStore((s) => s.signUp);
  const [step, setStep] = useState(0);
  const [formError, setFormError] = useState<"weakPassword" | "rateLimited" | "unavailable" | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const schema = useMemo(
    () =>
      makeSignUpSchema({
        nameError: t("nameError"),
        emailError: t("emailError"),
        passwordError: t("passwordError"),
        confirmError: t("confirmError"),
        guardianNameError: t("guardianNameError"),
        guardianEmailError: t("guardianEmailError"),
        consentError: t("consentError"),
        agreeError: t("agreeError"),
      }),
    [t],
  );
  const STEPS = [
    { id: "about", label: t("steps.about") },
    { id: "consent", label: t("steps.consent") },
    { id: "start", label: t("steps.start") },
  ];
  const form = useForm<SignUpValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { name: "", email: "", password: "", confirm: "", ageGroup: "18-plus", guardianName: "", guardianEmail: "", consent: false, interests: [], discoverable: false, agree: false },
  });
  const age = form.watch("ageGroup");
  const minor = age !== "18-plus";

  const next = async () => {
    const fields: (keyof SignUpValues)[][] = [["name", "email", "password", "confirm", "ageGroup"], ["guardianName", "guardianEmail", "consent"], ["interests", "discoverable", "agree"]];
    const ok = await form.trigger(fields[step]);
    if (ok) setStep((s) => Math.min(2, s + 1));
  };

  const submit = form.handleSubmit(async (v) => {
    setFormError(null);
    try {
      // The age group and guardian-consent summary are sent to the server and
      // persisted on the profile (age group is immutable once recorded). The
      // guardian's email address is sent for form validation only and is never
      // stored. Interests/discoverable stay device-local.
      const result = await signUp(
        v.email,
        v.password,
        v.name,
        v.ageGroup !== "18-plus"
          ? {
              ageGroup: v.ageGroup as AgeGroup,
              guardianConsent: { guardianName: v.guardianName.trim(), guardianEmail: v.guardianEmail.trim(), consent: true },
            }
          : { ageGroup: v.ageGroup as AgeGroup },
      );
      useAppStore.setState((s) => {
        if (s.currentUser) {
          s.currentUser.interests = v.interests;
          s.currentUser.discoverable = v.ageGroup === "18-plus" ? v.discoverable : false;
          s.users[s.currentUser.id] = s.currentUser;
        }
      });
      if (result.requiresEmailConfirmation && !result.sessionEstablished) {
        setConfirmationEmail(v.email);
        return;
      }
      toast.success(t("welcome"), { description: t("welcomeDescription") });
      router.push("/dashboard");
    } catch (error) {
      if (error instanceof ApiError) {
        // Duplicate emails are NOT reported distinctly (anti-enumeration):
        // the backend answers every registration uniformly.
        if (error.status === 422) setFormError("weakPassword");
        else if (error.status === 429) setFormError("rateLimited");
        else setFormError("unavailable");
      } else {
        setFormError("unavailable");
      }
    }
  });

  const resend = async () => {
    if (!confirmationEmail || resending) return;
    setResending(true);
    setResent(false);
    try {
      await authApi.resendConfirmation({ email: confirmationEmail });
      setResent(true);
      toast.success(t("confirmationResent"));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setResending(false);
    }
  };

  if (confirmationEmail) {
    return (
      <Card padding="lg" className="space-y-5">
        <h2 className="text-h2 text-fg">{t("confirmedTitle")}</h2>
        <Alert tone="success" icon={CircleCheck} title={t("confirmedTitle")}>
          {t("confirmedBody", { email: confirmationEmail })}
        </Alert>
        <p className="text-small text-fg-secondary">{t("confirmationResendHelp")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" loading={resending} onClick={() => void resend()} data-testid="resend-confirmation">
            {t("confirmationResend")}
          </Button>
          <Link href="/sign-in" className="text-small font-semibold text-brand underline-offset-4 hover:underline">{t("signIn")}</Link>
        </div>
        {resent ? <p className="text-small text-fg-secondary" role="status">{t("confirmationResent")}</p> : null}
      </Card>
    );
  }

  return (
    <Card padding="lg" className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-h2 text-fg">{t("heading")}</h2>
        <p className="text-small text-fg-secondary">{t("sub")}</p>
      </div>
      <Stepper steps={STEPS} current={step} />
      {formError ? (
        <Alert tone="danger" icon={Info} title={t("heading")}>
          {t(formError === "weakPassword" ? "weakPassword" : formError === "rateLimited" ? "rateLimited" : "unavailable")}
        </Alert>
      ) : null}

      <form onSubmit={submit} noValidate className="space-y-5">
        {step === 0 ? (
          <>
            <Field label={t("nameLabel")} required error={form.formState.errors.name?.message} description={t("nameDescription")}>
              <Input {...form.register("name")} autoComplete="name" autoFocus />
            </Field>
            <Field label={t("emailLabel")} required error={form.formState.errors.email?.message}>
              <Input {...form.register("email")} type="email" autoComplete="email" placeholder={t("emailPlaceholder")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("passwordLabel")} required error={form.formState.errors.password?.message} description={t("passwordDescription")}>
                <Input {...form.register("password")} type="password" autoComplete="new-password" placeholder={t("passwordPlaceholder")} />
              </Field>
              <Field label={t("confirmLabel")} required error={form.formState.errors.confirm?.message}>
                <Input {...form.register("confirm")} type="password" autoComplete="new-password" />
              </Field>
            </div>
            <Controller control={form.control} name="ageGroup" render={({ field }) => (
              <Fieldset legend={t("ageLegend")} required description={t("ageDescription")}>
                <RadioCardGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-3">
                  <RadioCard value="under-13" title={t("ageUnder13")} />
                  <RadioCard value="13-17" title={t("age13to17")} />
                  <RadioCard value="18-plus" title={t("age18plus")} />
                </RadioCardGroup>
              </Fieldset>
            )} />
          </>
        ) : null}

        {step === 1 ? (
          minor ? (
            <>
              <Alert tone="info" icon={ShieldCheck} title={t("youthTitle")}>
                {t("youthBody")}
              </Alert>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("guardianName")} required error={form.formState.errors.guardianName?.message}>
                  <Input {...form.register("guardianName")} autoComplete="off" />
                </Field>
                <Field label={t("guardianEmail")} required error={form.formState.errors.guardianEmail?.message} description={t("guardianEmailNote")}>
                  <Input {...form.register("guardianEmail")} type="email" autoComplete="off" />
                </Field>
              </div>
              <Controller control={form.control} name="consent" render={({ field, fieldState }) => (
                <>
                  <CheckboxField checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} label={t("consentLabel")} description={t("consentDescription")} />
                  {fieldState.error ? <p className="text-small text-danger" role="alert">{fieldState.error.message}</p> : null}
                </>
              )} />
            </>
          ) : (
            <Alert tone="success" icon={CircleCheck} title={t("adultTitle")}>
              {t("adultBody")}
            </Alert>
          )
        ) : null}

        {step === 2 ? (
          <>
            <Controller control={form.control} name="interests" render={({ field }) => (
              <Field label={t("interestsLabel")} optional description={t("interestsDescription")}>
                <TagInput value={field.value} onValueChange={field.onChange} maxTags={8} suggestions={["Low-tech design", "Education", "Sustainability", "Accessibility", "Community", "Health", "Craft", "Agriculture"]} placeholder={t("interestsPlaceholder")} aria-label={t("interestsAria")} />
              </Field>
            )} />
            {!minor ? (
              <Controller control={form.control} name="discoverable" render={({ field }) => (
                <CheckboxField checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} label={t("discoverable")} description={t("discoverableDescription")} />
              )} />
            ) : null}
            <Controller control={form.control} name="agree" render={({ field, fieldState }) => (
              <>
                <CheckboxField checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} label={<span>{t("agreeBefore")} <Link href="/terms" className="font-semibold text-brand underline underline-offset-4">{t("agreeTerms")}</Link> {t("agreeAnd")} <Link href="/privacy" className="font-semibold text-brand underline underline-offset-4">{t("agreePrivacy")}</Link></span>} description={t("agreeDescription")} />
                {fieldState.error ? <p className="text-small text-danger" role="alert">{fieldState.error.message}</p> : null}
              </>
            )} />
          </>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          {step > 0 ? <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))}>{t("back")}</Button> : <span />}
          {step < 2 ? (
            <Button trailingIcon={ArrowRight} onClick={next}>{t("continue")}</Button>
          ) : (
            <Button type="submit" leadingIcon={UserPlus} loading={form.formState.isSubmitting}>{t("createAccount")}</Button>
          )}
        </div>
      </form>
      <p className="text-small text-fg-secondary">
        {t("haveAccount")} <Link href="/sign-in" className="font-semibold text-brand underline-offset-4 hover:underline">{t("signIn")}</Link>
      </p>
      <p className="flex items-center gap-1.5 text-caption text-fg-secondary"><ShieldCheck className="size-3.5" aria-hidden /> {t("localNote")}</p>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Forgot password                                                     */
/* ------------------------------------------------------------------ */

export function ForgotPasswordView() {
  const t = useTranslations("Auth.forgot");
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState<"rateLimited" | "unavailable" | null>(null);
  const schema = useMemo(
    () => z.object({ email: z.string().trim().email(t("emailError")).max(254) }),
    [t],
  );
  const form = useForm<{ email: string }>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { email: "" },
  });

  const onSubmit = form.handleSubmit(async (v) => {
    setFailed(null);
    try {
      // Uniform answer for any valid email (anti-enumeration): the same screen
      // is shown whether or not an account exists.
      await authApi.requestPasswordReset({ email: v.email });
      setSent(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) setFailed("rateLimited");
      else setFailed("unavailable");
    }
  });

  if (sent) {
    return (
      <Card padding="lg" className="space-y-5">
        <h2 className="text-h2 text-fg">{t("sentTitle")}</h2>
        <Alert tone="success" icon={CircleCheck} title={t("sentTitle")}>
          {t("sentBody")}
        </Alert>
        <p className="text-small"><Link href="/sign-in" className="font-semibold text-brand underline-offset-4 hover:underline">{t("backToSignIn")}</Link></p>
      </Card>
    );
  }

  return (
    <Card padding="lg" className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-h2 text-fg">{t("heading")}</h2>
        <p className="text-small text-fg-secondary">{t("sub")}</p>
      </div>
      {failed ? (
        <Alert tone="danger" icon={Info} title={t("failedTitle")}>
          {t(failed === "rateLimited" ? "failedBody" : "failedBody")}
        </Alert>
      ) : null}
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label={t("emailLabel")} required error={form.formState.errors.email?.message}>
          <Input {...form.register("email")} type="email" autoComplete="email" autoFocus placeholder={t("emailPlaceholder")} />
        </Field>
        <Button type="submit" fullWidth size="lg" leadingIcon={Mail} loading={form.formState.isSubmitting}>
          {t("send")}
        </Button>
      </form>
      <p className="text-small"><Link href="/sign-in" className="font-semibold text-brand underline-offset-4 hover:underline">{t("backToSignIn")}</Link></p>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Email confirmation / recovery link landing (/auth/confirm)          */
/* ------------------------------------------------------------------ */

/**
 * Verifies an emailed link (sign-up confirmation or password recovery) and
 * establishes the session, then routes to the next step:
 *  - finished by the backend through the BFF (POST /api/backend/auth/confirm)
 *  - sign-up confirmation -> /dashboard
 *  - recovery -> /reset-password (renders <ResetPasswordView />)
 * The destination is always derived server-side; a `next` query param is only
 * honoured after sanitizeNextPath.
 */
export function ConfirmEmailView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("Auth.confirm");
  const bootstrap = useAppStore((s) => s.bootstrap);
  const [state, setState] = useState<"processing" | "confirmed" | "recovery" | "invalid">("processing");
  const [next, setNext] = useState("/dashboard");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const code = searchParams.get("code");
    const tokenHash = searchParams.get("token_hash");
    const type = searchParams.get("type") ?? undefined;
    const explicitNext = searchParams.get("next");
    void (async () => {
      if (!code && !tokenHash) {
        setState("invalid");
        return;
      }
      try {
        const res = await authApi.confirm({
          ...(code ? { code } : {}),
          ...(tokenHash ? { token_hash: tokenHash } : {}),
          ...(tokenHash && type ? { type } : {}),
        });
        const target = res.data.recovery ? "/reset-password" : explicitNext ? sanitizeNextPath(explicitNext, res.data.next) : res.data.next;
        setNext(target);
        if (res.data.recovery) {
          setState("recovery");
        } else {
          await bootstrap();
          setState("confirmed");
        }
      } catch {
        setState("invalid");
      }
    })();
  }, [searchParams, bootstrap]);

  if (state === "processing") {
    return (
      <Card padding="lg" className="space-y-4">
        <h2 className="text-h2 text-fg">{t("title")}</h2>
        <p className="text-small text-fg-secondary" role="status">{t("processing")}</p>
      </Card>
    );
  }
  if (state === "invalid") {
    return (
      <Card padding="lg" className="space-y-5">
        <h2 className="text-h2 text-fg">{t("invalidTitle")}</h2>
        <Alert tone="danger" icon={Info} title={t("invalidTitle")}>{t("invalidBody")}</Alert>
        <div className="flex flex-wrap gap-2">
          <Link href="/forgot-password" className="text-small font-semibold text-brand underline-offset-4 hover:underline">{t("resetLink")}</Link>
          <Link href="/sign-in" className="text-small font-semibold text-brand underline-offset-4 hover:underline">{t("toSignIn")}</Link>
        </div>
      </Card>
    );
  }
  return (
    <Card padding="lg" className="space-y-5">
      <h2 className="text-h2 text-fg">{t("successTitle")}</h2>
      <Alert tone="success" icon={CircleCheck} title={t("successTitle")}>{t("successBody")}</Alert>
      <Button type="button" size="lg" trailingIcon={ArrowRight} onClick={() => router.replace(next)}>
        {t("continue")}
      </Button>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Choose a new password (/reset-password)                             */
/* ------------------------------------------------------------------ */

export function ResetPasswordView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("Auth.reset");
  const [state, setState] = useState<"checking" | "form" | "invalid" | "done">("checking");
  const [failed, setFailed] = useState<"rateLimited" | "weak" | "unavailable" | null>(null);
  const ran = useRef(false);
  const schema = useMemo(
    () =>
      z
        .object({ password: z.string().min(8, t("passwordError")).max(72), confirm: z.string() })
        .refine((v) => v.password === v.confirm, { path: ["confirm"], message: t("confirmError") }),
    [t],
  );
  const form = useForm<{ password: string; confirm: string }>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { password: "", confirm: "" },
  });

  // The recovery link may land here directly (token_hash template) or after
  // /auth/confirm has already exchanged the code (session cookies set).
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const code = searchParams.get("code");
    const tokenHash = searchParams.get("token_hash");
    const type = searchParams.get("type") ?? "recovery";
    void (async () => {
      if (code || tokenHash) {
        try {
          await authApi.confirm({
            ...(code ? { code } : {}),
            ...(tokenHash ? { token_hash: tokenHash } : {}),
            ...(tokenHash ? { type } : {}),
          });
        } catch {
          setState("invalid");
          return;
        }
      }
      try {
        // A recovery session must exist before the password can be changed.
        const me = await authApi.me();
        setState(me.data.user ? "form" : "invalid");
      } catch {
        setState("invalid");
      }
    })();
  }, [searchParams]);

  const onSubmit = form.handleSubmit(async (v) => {
    setFailed(null);
    try {
      await authApi.updatePassword({ password: v.password });
      setState("done");
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 422) setFailed("weak");
        else if (error.status === 429) setFailed("rateLimited");
        else if (error.status === 401) setState("invalid");
        else setFailed("unavailable");
      } else setFailed("unavailable");
    }
  });

  if (state === "checking") {
    return (
      <Card padding="lg" className="space-y-4">
        <h2 className="text-h2 text-fg">{t("title")}</h2>
        <p className="text-small text-fg-secondary" role="status">{t("checking")}</p>
      </Card>
    );
  }
  if (state === "invalid") {
    return (
      <Card padding="lg" className="space-y-5">
        <h2 className="text-h2 text-fg">{t("invalidTitle")}</h2>
        <Alert tone="danger" icon={Info} title={t("invalidTitle")}>{t("invalidBody")}</Alert>
        <div className="flex flex-wrap gap-2">
          <Link href="/forgot-password" className="text-small font-semibold text-brand underline-offset-4 hover:underline">{t("requestNew")}</Link>
          <Link href="/sign-in" className="text-small font-semibold text-brand underline-offset-4 hover:underline">{t("toSignIn")}</Link>
        </div>
      </Card>
    );
  }
  if (state === "done") {
    return (
      <Card padding="lg" className="space-y-5">
        <h2 className="text-h2 text-fg">{t("successTitle")}</h2>
        <Alert tone="success" icon={CircleCheck} title={t("successTitle")}>{t("successBody")}</Alert>
        <Button type="button" size="lg" onClick={() => router.replace("/sign-in")}>{t("toSignIn")}</Button>
      </Card>
    );
  }
  return (
    <Card padding="lg" className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-h2 text-fg">{t("title")}</h2>
        <p className="text-small text-fg-secondary">{t("sub")}</p>
      </div>
      {failed ? (
        <Alert tone="danger" icon={Info} title={t("failedTitle")}>
          {failed === "weak" ? t("passwordError") : failed === "rateLimited" ? t("failedBody") : t("failedBody")}
        </Alert>
      ) : null}
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label={t("passwordLabel")} required error={form.formState.errors.password?.message}>
          <Input {...form.register("password")} type="password" autoComplete="new-password" autoFocus />
        </Field>
        <Field label={t("confirmLabel")} required error={form.formState.errors.confirm?.message}>
          <Input {...form.register("confirm")} type="password" autoComplete="new-password" />
        </Field>
        <Button type="submit" fullWidth size="lg" loading={form.formState.isSubmitting}>
          {t("submit")}
        </Button>
      </form>
    </Card>
  );
}

export { errorMessage };
