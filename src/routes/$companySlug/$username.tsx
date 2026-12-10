import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/$companySlug/$username")({
  component: TenantLoginRoute,
});

function TenantLoginRoute() {
  const { companySlug, username } = Route.useParams();
  return <Navigate to="/login" search={{ empresa: companySlug, utilizador: username }} />;
}
