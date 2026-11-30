"use client";

/** Dedicated sign-in route. Authentication remains owned by the shared AuthForm. */
import AuthForm from "@/components/auth/auth-form";

export default function LoginPage() {
  return <AuthForm initialTab="signin" />;
}
