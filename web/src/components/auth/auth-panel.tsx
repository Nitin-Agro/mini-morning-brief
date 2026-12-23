"use client";

import { Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { useAuthMutation } from "@/lib/queries";

type Mode = "login" | "register";
type FieldErrors = Partial<Record<"name" | "email" | "password", string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EASE = [0.23, 1, 0.32, 1] as const;

const COPY: Record<Mode, { title: string; submit: string; switchPrompt: string; switchAction: string }> = {
  login: { title: "Sign in", submit: "Sign in", switchPrompt: "New here?", switchAction: "Create an account" },
  register: { title: "Create your account", submit: "Create account", switchPrompt: "Already have an account?", switchAction: "Sign in" },
};

/** Mirrors the API's rules so most mistakes are caught before a round trip. */
function validate(mode: Mode, values: { name: string; email: string; password: string }): FieldErrors {
  const errors: FieldErrors = {};
  if (mode === "register" && !values.name.trim()) errors.name = "Enter your name.";
  if (!EMAIL.test(values.email.trim())) errors.email = "Enter a valid email address.";
  if (!values.password) errors.password = "Enter your password.";
  else if (mode === "register" && (values.password.length < 8 || !/[A-Za-z]/.test(values.password) || !/\d/.test(values.password))) {
    errors.password = "Use at least 8 characters, with a letter and a number.";
  }
  return errors;
}

/**
 * Only allow paths on this site, so ?next= can't send a user off-site after sign-in.
 * Resolving against our origin catches tricks like "//evil.com" and "/\\evil.com".
 */
function safeNext(next: string | null): string {
  if (!next) return "/brief";
  try {
    const url = new URL(next, window.location.origin);
    return url.origin === window.location.origin ? url.pathname + url.search : "/brief";
  } catch {
    return "/brief";
  }
}

function Field({
  id,
  label,
  error,
  ...props
}: React.ComponentProps<typeof Input> & { id: string; label: string; error?: string }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} className="h-10" {...props} />
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            id={`${id}-error`}
            className="text-xs text-destructive"
            initial={{ opacity: 0, transform: "translateY(-4px)" }}
            animate={{ opacity: 1, transform: "translateY(0px)" }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.18, ease: EASE }}
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

export function AuthPanel() {
  const router = useRouter();
  const params = useSearchParams();

  const [mode, setMode] = useState<Mode>("login");
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const login = useAuthMutation<{ email: string; password: string }>("/auth/login");
  const register = useAuthMutation<{ name: string; email: string; password: string }>("/auth/register");
  const busy = login.isPending || register.isPending;
  const copy = COPY[mode];

  useEffect(() => {
    if (params.get("expired")) toast.info("Your session ended. Please sign in again.");
  }, [params]);

  const onSuccess = () => router.replace(safeNext(params.get("next")));
  const onError = (error: Error) => {
    if (error instanceof ApiError && error.status === 409) setErrors({ email: error.message });
    else setFormError(error instanceof ApiError && error.details.length ? error.details.join(" ") : error.message);
  };

  const switchMode = () => {
    setMode((m) => (m === "login" ? "register" : "login"));
    setErrors({});
    setFormError(null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const found = validate(mode, values);
    setErrors(found);
    if (Object.keys(found).length) return;

    const email = values.email.trim();
    if (mode === "login") login.mutate({ email, password: values.password }, { onSuccess, onError });
    else register.mutate({ name: values.name.trim(), email, password: values.password }, { onSuccess, onError });
  };

  const update = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [key]: event.target.value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  return (
    <div className="w-full max-w-sm">
      <AnimatePresence mode="wait" initial={false}>
        <motion.h1
          key={copy.title}
          className="text-2xl font-semibold tracking-tight"
          initial={{ opacity: 0, filter: "blur(2px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={{ duration: 0.18, ease: EASE }}
        >
          {copy.title}
        </motion.h1>
      </AnimatePresence>


      <form onSubmit={submit} noValidate className="mt-6 grid gap-4">
        <AnimatePresence initial={false} mode="popLayout">
          {mode === "register" && (
            <motion.div
              key="name"
              initial={{ opacity: 0, filter: "blur(2px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.2, ease: EASE }}
            >
              <Field id="name" label="Name" autoComplete="name" value={values.name} onChange={update("name")} error={errors.name} />
            </motion.div>
          )}
        </AnimatePresence>
        <motion.div layout="position" transition={{ duration: 0.2, ease: EASE }} className="grid gap-4">
          <Field id="email" label="Email" type="email" inputMode="email" autoComplete="email" value={values.email} onChange={update("email")} error={errors.email} />
          <Field
            id="password"
            label="Password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={values.password}
            onChange={update("password")}
            error={errors.password}
          />

          {formError && (
            <p role="alert" className="rounded-md bg-critical-soft px-3 py-2 text-sm text-critical">
              {formError}
            </p>
          )}

          <Button type="submit" size="lg" className="mt-1 h-10 w-full gap-2" disabled={busy}>
            {(login.isPending || register.isPending) && <Loader2 className="animate-spin" />}
            {copy.submit}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            {copy.switchPrompt}{" "}
            <button type="button" onClick={switchMode} className="font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:underline">
              {copy.switchAction}
            </button>
          </p>
        </motion.div>
      </form>
    </div>
  );
}
