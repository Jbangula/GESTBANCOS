import { createFileRoute } from "@tanstack/react-router";
import { ReconcileView } from "@/components/reconcile-view";

export const Route = createFileRoute("/_app/reconciliacao")({
  component: ReconcileView,
});
