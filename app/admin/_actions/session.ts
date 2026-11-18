"use server";

import { revalidatePath } from "next/cache";
import { endAdminSession, passwordMatches, startAdminSession } from "@/lib/admin-auth";

export async function login(_previous: { error: string | null }, formData: FormData) {
  const password = formData.get("password");
  if (typeof password !== "string" || !passwordMatches(password)) {
    return { error: "That password isn't right." };
  }
  await startAdminSession();
  revalidatePath("/admin", "layout");
  return { error: null };
}

export async function logout() {
  await endAdminSession();
  revalidatePath("/admin", "layout");
}
