import { createFileRoute } from "@tanstack/react-router";
import { MovementsView } from "@/components/movements-view";

export const Route = createFileRoute("/_app/movimentos")({
  component: MovementsView,
});
