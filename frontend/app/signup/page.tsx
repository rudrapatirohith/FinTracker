"use client";

/** Dedicated account-creation route. Registration remains owned by the shared AuthForm. */
import AuthForm from "@/components/auth/auth-form";

export default function SignupPage() {
  return <AuthForm initialTab="signup" />;
}
