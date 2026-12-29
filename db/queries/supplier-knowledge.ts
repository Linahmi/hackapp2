import type { SupplierKnowledge } from "@/lib/supplier-knowledge";

/** Knowledge from this user's own requests only. Suppliers without records are left out. */
export async function getSupplierKnowledge(userId: string, supplierIds: string[]): Promise<SupplierKnowledge[]> {
  void userId;
  void supplierIds;
  return [];
}
