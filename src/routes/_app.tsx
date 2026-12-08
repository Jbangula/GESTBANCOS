import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/shell";

export const Route = createFileRoute("/_app")({
  component: AppFrame,
});
