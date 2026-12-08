import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getReport } from "@/lib/agente/api";
import { errorText } from "@/lib/agente/hooks";
import { ReportForm } from "@/components/report-form";

export const Route = createFileRoute("/_app/relatorios/$reportId")({
  component: ReportPage,
});

function ReportPage() {
  const { reportId } = Route.useParams();
  const query = useQuery({
    queryKey: ["report", reportId],
    queryFn: () => getReport({ data: reportId }),
  });
  if (query.isLoading) return <p className="card p-4">A abrir o relatório…</p>;
  if (query.isError || !query.data) return <p className="card p-4">{errorText(query.error)}</p>;
  return <ReportForm key={reportId} mode="edit" detail={query.data} lines={query.data.lines} />;
}
