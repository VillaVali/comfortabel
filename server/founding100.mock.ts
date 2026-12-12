import { z } from "zod";
import { founding100LeadSchema } from "./founding100.schema";

type Founding100Lead = z.infer<typeof founding100LeadSchema>;

const mockLeads: Map<string, Founding100Lead & { id: string }> = new Map();
let nextId = 1;

export function saveMockFounding100Lead(
  lead: Founding100Lead
): string {
  const id = String(nextId++);
  mockLeads.set(id, { ...lead, id });
  return id;
}

export function getMockFounding100Leads(): (Founding100Lead & { id: string })[] {
  return Array.from(mockLeads.values());
}

export function clearMockFounding100Leads(): void {
  mockLeads.clear();
  nextId = 1;
}
