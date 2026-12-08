import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { blankReport } from "@/lib/agente/api";
import { errorText } from "@/lib/agente/hooks";
import { ReportForm } from "@/components/report-form";

export const Route = createFileRoute("/_app/relatorios/novo")({
  component: NewReportPage,
});

function NewReportPage() {
  const query = useQuery({ queryKey: ["blank-report"], queryFn: () => blankReport() });
  if (query.isLoading) return <p className="card p-4">A preparar os movimentos…</p>;
  if (query.isError || !query.data) return <p className="card p-4">{errorText(query.error)}</p>;
  return <ReportForm mode="new" detail={null} lines={query.data} />;
}
