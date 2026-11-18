"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure, isFailure, openGate, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";

const serviceSchema = z.object({
  name: z.string().trim().min(2, "Give the service a name").max(80),
  category: z.string().trim().min(2, "Choose or type a category").max(40),
  description: z.string().trim().max(240),
  price_npr: z.number().int().min(0, "Price can't be negative").max(1_000_000),
  duration_min: z
    .number()
    .int()
    .min(15, "At least 15 minutes")
    .max(480)
    .refine((m) => m % 15 === 0, "Use steps of 15 minutes"),
});

export type ServiceInput = z.infer<typeof serviceSchema>;

// Services appear on the home, services, about and booking pages.
function refreshPublicPages() {
  revalidatePath("/", "layout");
}

function slugify(name: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // Names with no Latin letters, such as Devanagari, still need an id.
  return slug || `service-${Date.now()}`;
}

export async function addService(input: ServiceInput): Promise<ActionResult> {
  const gate = await openGate();
  if (isFailure(gate)) return gate;
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);

  const { error } = await gate.from("services").insert({
    id: slugify(parsed.data.name),
    ...parsed.data,
    description: parsed.data.description || null,
  });
  if (error) {
    console.error("Could not add service:", error.message);
    return failure(error.code === "23505" ? "A service with that name already exists." : SAVE_FAILED);
  }
  refreshPublicPages();
  return { ok: true };
}

export async function updateService(id: string, input: ServiceInput): Promise<ActionResult> {
  const gate = await openGate();
  if (isFailure(gate)) return gate;
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);

  const { data, error } = await gate
    .from("services")
    .update({ ...parsed.data, description: parsed.data.description || null })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) {
    if (error) console.error("Could not update service:", error.message);
    return failure(SAVE_FAILED);
  }
  refreshPublicPages();
  return { ok: true };
}

export async function setServiceActive(id: string, active: boolean): Promise<ActionResult> {
  const gate = await openGate();
  if (isFailure(gate)) return gate;

  const { data, error } = await gate
    .from("services")
    .update({ active: active === true })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) {
    if (error) console.error("Could not update service:", error.message);
    return failure(SAVE_FAILED);
  }
  refreshPublicPages();
  return { ok: true };
}
