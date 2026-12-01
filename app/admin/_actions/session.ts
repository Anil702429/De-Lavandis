"use server";

import { revalidatePath } from "next/cache";
import { signIn, signOut } from "@/lib/admin-auth";

export type LoginState = { error: string | null; email: string };

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").slice(0, 254);
  const password = String(formData.get("password") ?? "");
  if (!email.trim() || !password) return { error: "Enter your email and password.", email };
  const result = await signIn(email, password);
  if (!result.ok) return { error: result.message, email };
  revalidatePath("/admin", "layout");
  return { error: null, email: "" };
}

export async function logout() {
  await signOut();
  revalidatePath("/admin", "layout");
}
