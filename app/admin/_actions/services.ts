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
  buffer_min: z
    .number()
    .int()
    .min(0, "Can't be negative")
    .max(60, "At most 60 minutes")
    .refine((m) => m % 5 === 0, "Use steps of 5 minutes"),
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
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);

  const d = parsed.data;
  const { error } = await gate.query(
    `insert into services (id, name, category, description, price_npr, duration_min, buffer_min)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [slugify(d.name), d.name, d.category, d.description || null, d.price_npr, d.duration_min, d.buffer_min],
  );
  if (error) {
    console.error("Could not add service:", error.message);
    return failure(error.code === "23505" ? "A service with that name already exists." : SAVE_FAILED);
  }
  refreshPublicPages();
  return { ok: true };
}

export async function updateService(id: string, input: ServiceInput): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);

  const d = parsed.data;
  const { data, error } = await gate.query(
    `update services
        set name = $1, category = $2, description = $3, price_npr = $4, duration_min = $5, buffer_min = $6
      where id = $7
      returning id`,
    [d.name, d.category, d.description || null, d.price_npr, d.duration_min, d.buffer_min, id],
  );
  if (error || !data?.length) {
    if (error) console.error("Could not update service:", error.message);
    return failure(SAVE_FAILED);
  }
  refreshPublicPages();
  return { ok: true };
}

export async function setServiceActive(id: string, active: boolean): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;

  const { data, error } = await gate.query("update services set active = $1 where id = $2 returning id", [
    active === true,
    id,
  ]);
  if (error || !data?.length) {
    if (error) console.error("Could not update service:", error.message);
    return failure(SAVE_FAILED);
  }
  refreshPublicPages();
  return { ok: true };
}
