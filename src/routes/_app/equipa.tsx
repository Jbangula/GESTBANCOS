import { createFileRoute } from "@tanstack/react-router";
import { TeamView } from "@/components/team-view";

export const Route = createFileRoute("/_app/equipa")({
  component: TeamView,
});
