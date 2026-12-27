import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Cloud, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { ImportDialog } from "@/components/import-dialog";
import { importReports, listAgents, listReports } from "@/lib/agente/api";
import { formatDate, formatWhen, money, monthStartISO, shiftISO, todayISO } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import { exportReportsExcel, exportReportsPdf } from "@/lib/agente/io";

export function ReportsView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const role = me.data?.ok ? me.data.role : "agente";
  const canManageDocuments = role === "admin" || role === "supervisor";
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [userId, setUserId] = useState("all");
  const [importOpen, setImportOpen] = useState(false);

  const agents = useQuery({
    queryKey: ["agents"],
    queryFn: () => listAgents(),
    enabled: role !== "agente",
  });
  const reports = useQuery({
    queryKey: ["reports", from, to, userId, true],
    queryFn: () => listReports({ data: { from, to, userId, drafts: true } }),
    refetchInterval: 8000,
    enabled: me.data?.ok === true,
  });

  const importMut = useMutation({
    mutationFn: importReports,
    onSuccess: async (res) => {
      setImportOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      toast.success(`${res.created} relatório(s) importado(s).`);
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const rows = [...(reports.data ?? [])].sort((a, b) => {
    const byDate = b.businessDate.localeCompare(a.businessDate);
    if (byDate !== 0) return byDate;
    const byName = a.agentName.trim().localeCompare(b.agentName.trim(), "pt", { sensitivity: "base" });
    if (byName !== 0) return byName;
    const timeA = new Date(a.submittedAt ?? a.updatedAt).getTime() || 0;
    const timeB = new Date(b.submittedAt ?? b.updatedAt).getTime() || 0;
    return timeB - timeA;
  });
  const totals = rows.reduce(
    (sum, row) => ({
      movements: sum.movements + row.movements,
      earnings: sum.earnings + row.earnings,
      photos: sum.photos + row.photoCount,
    }),
    { movements: 0, earnings: 0, photos: 0 },
  );

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">MOVIMENTOS</p>
          <h1 className="text-3xl sm:text-4xl">Relatórios</h1>
          <p className="hint mt-1">
            Rascunhos e envios. O agente corrige o envio durante 24 horas; administrador e supervisor podem corrigir sempre.
          </p>
        </div>
        <Link to="/relatorios/novo" className="btn btn-primary">
          Novo relatório
        </Link>
      </header>
      <section className="card p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label>
            <span className="label">De</span>
            <input className="field" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label>
            <span className="label">Até</span>
            <input className="field" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
          {role !== "agente" && (
            <label>
              <span className="label">Agente</span>
              <select className="select" value={userId} onChange={(event) => setUserId(event.target.value)}>
                <option value="all">Todos</option>
                {(agents.data ?? []).map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setFrom(shiftISO(-6));
              setTo(todayISO());
            }}
          >
            7 dias
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setFrom(monthStartISO());
              setTo(todayISO());
            }}
          >
            Este mês
          </button>
          {canManageDocuments && (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setImportOpen(true)}
              >
                <Upload size={16} />
                Importar (Excel / PDF)
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!rows.length}
                onClick={() => exportReportsExcel(rows)}
              >
                <Download size={16} />
                Excel (.xlsx)
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!rows.length}
                onClick={() => exportReportsPdf(rows)}
              >
                <Download size={16} />
                PDF (.pdf)
              </button>
              <Link to="/workspace" className="btn btn-ghost">
                <Cloud size={16} />
                Google Workspace
              </Link>
            </>
          )}
        </div>
        {reports.isError && <p className="mt-3 text-sm">{errorText(reports.error)}</p>}
        <div className="table-wrap mt-4">
          <table className="data">
            <thead>
              <tr>
                <th>Data</th>
                {role !== "agente" && <th>Agente</th>}
                <th>Estado</th>
                <th>Mov.</th>
                <th>Rendimento</th>
                <th>Valor físico</th>
                <th>Fotos</th>
                <th>Receptor</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="num whitespace-nowrap">
                    <Link to="/relatorios/$reportId" params={{ reportId: row.id }} className="font-semibold">
                      {formatDate(row.businessDate)}
                    </Link>
                    <p className="hint">{formatWhen(row.submittedAt ?? row.updatedAt)}</p>
                  </td>
                  {role !== "agente" && (
                    <td>
                      <div>{row.agentName}</div>
                      {(row.accountNumber || row.agentPost) && (
                        <p className="hint">
                          {[row.accountNumber ? `Conta: ${row.accountNumber}` : "", row.agentPost]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </td>
                  )}
                  <td>
                    <span className="badge">{row.status === "enviado" ? "Enviado" : "Rascunho"}</span>
                    {row.editable && row.status === "enviado" && <p className="hint">Editável</p>}
                  </td>
                  <td className="num whitespace-nowrap">{row.movements}</td>
                  <td className="num whitespace-nowrap font-semibold">{money(row.earnings)}</td>
                  <td className="num whitespace-nowrap">{row.physicalValue == null ? "—" : money(row.physicalValue)}</td>
                  <td className="num whitespace-nowrap">
                    {row.photoCount > 0 ? (
                      <span className="inline-flex items-center gap-1 text-baby-deep">
                        <Camera size={14} />
                        {row.photoCount}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="max-w-36 truncate">{row.recipientEmail || "—"}</td>
                </tr>
              ))}
              {rows.length > 0 && (
                <tr className="font-semibold">
                  <td colSpan={role !== "agente" ? 3 : 2}>Totais do período</td>
                  <td className="num whitespace-nowrap">{totals.movements}</td>
                  <td className="num whitespace-nowrap">{money(totals.earnings)}</td>
                  <td className="num whitespace-nowrap">—</td>
                  <td className="num whitespace-nowrap">{totals.photos}</td>
                  <td />
                </tr>
              )}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={role !== "agente" ? 8 : 7} className="hint">
                    Nenhum relatório neste período.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {canManageDocuments && (
        <ImportDialog
          open={importOpen}
          mode="reports"
          busy={importMut.isPending}
          onClose={() => setImportOpen(false)}
          onImportReports={(importedRows) => importMut.mutate({ data: importedRows })}
        />
      )}
    </div>
  );
}
