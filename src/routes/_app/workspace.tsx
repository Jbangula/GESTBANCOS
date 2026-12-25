import { createFileRoute } from "@tanstack/react-router";
import { GoogleWorkspaceView } from "@/components/google-workspace-view";

export const Route = createFileRoute("/_app/workspace")({
  component: GoogleWorkspaceView,
});
