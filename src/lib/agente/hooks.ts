import { useQuery } from "@tanstack/react-query";
import { loadMe, publicMeta } from "./api";

export function useMe(enabled = true) {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => loadMe(),
    enabled,
    refetchInterval: enabled ? 20_000 : false,
  });
}

export function usePublicMeta() {
  return useQuery({
    queryKey: ["meta"],
    queryFn: () => publicMeta(),
    staleTime: 30_000,
  });
}

export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (!message || message === "Unauthorized") return "A sessão expirou. Entre novamente.";
  const cleaned = message.replace(/^\[.*?\]\s*/, "");
  return cleaned || "Não foi possível concluir a operação.";
}
