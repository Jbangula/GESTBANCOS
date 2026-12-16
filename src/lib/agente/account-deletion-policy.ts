import type { Role } from "./types";

export function canDeleteOwnAccount(role: Role): boolean {
  return role !== "agente";
}

export const AGENT_ACCOUNT_DELETION_MESSAGE =
  "Os agentes não podem eliminar a própria conta. Peça ao administrador da equipa.";
