"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/lib/auth";
import type { FormState } from "@/components/action-form";

export async function login(_: FormState, data: FormData): Promise<FormState> {
  try {
    await signIn("credentials", {
      email: data.get("email"),
      password: data.get("password"),
      redirectTo: "/dashboard",
    });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Incorrect email or password, or the account is inactive." };
    throw e; // the redirect after a successful sign-in
  }
}

export async function logout() {
  await signOut({ redirectTo: "/login" });
}
