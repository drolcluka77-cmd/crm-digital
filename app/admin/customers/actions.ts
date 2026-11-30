"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/session";
import { getManagedSellerIds } from "@/lib/access";
import { logActivity } from "@/lib/activity";
import { notify } from "@/lib/notify";

/** Staff (admin, or the seller's manager) add a note to a seller's customer. The seller is notified. */
export async function addStaffNote(customerId: string, body: string): Promise<{ error?: string; success?: string }> {
  const user = await requireStaff();
  const text = String(body || "").trim().slice(0, 4000);
  if (!text) return { error: "Napiši opombo." };
  const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true, ownerId: true, name: true, company: true } });
  if (!c?.ownerId) return { error: "Stranka ne obstaja." };
  const ids = await getManagedSellerIds(user);
  if (!ids.includes(c.ownerId)) return { error: "Ni dovoljeno." };
  await logActivity(c.id, user.id, "NOTE", text);
  await notify([c.ownerId], {
    type: "STAFF_NOTE",
    title: `${user.name}: opomba pri ${c.company || c.name}`,
    body: text.slice(0, 300),
    link: `/crm/customers/${c.id}`,
  });
  revalidatePath(`/admin/customers/${c.id}`);
  revalidatePath(`/crm/customers/${c.id}`);
  return { success: "Opomba dodana. Prodajalec je obveščen." };
}
