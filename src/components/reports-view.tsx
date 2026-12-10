import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listAgents, listReports } from "@/lib/agente/api";
import { formatDate, formatWhen, money, monthStartISO, shiftISO, todayISO } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { ReportSummary } from "@/lib/agente/types";

export function ReportsView() {
  const me = useMe();
  const role = me.data?.ok ? me.data.role : "agente";
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [userId, setUserId] = useState("all");
  const agents = useQuery({ queryKey: ["agents"], queryFn: () => listAgents(), enabled: role !== "agente" });
  const reports = useQuery({
    queryKey: ["reports", from, to, userId, true],
    queryFn: () => listReports({ data: { from, to, userId, drafts: true } }),
    refetchInterval: 8000,
    enabled: me.data?.ok === true,
  });

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">MOVIMENTOS</p>
          <h1 className="text-3xl sm:text-4xl">Relatórios</h1>
          <p className="hint mt-1">Rascunhos e envios. O agente corrige o envio durante 24 horas; administrador e supervisor podem corrigir sempre.</p>
        </div>
        <Link to="/relatorios/novo" className="btn btn-primary">Novo relatório</Link>
      </header>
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
                <option key={agent.id} value={agent.id}>{agent.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => { setFrom(shiftISO(-6)); setTo(todayISO()); }}>7 dias</button>
        <button type="button" className="btn btn-ghost" onClick={() => { setFrom(monthStartISO()); setTo(todayISO()); }}>Este mês</button>
        {(role === "admin" || role === "supervisor") && <>
          <button type="button" className="btn btn-ghost" disabled={!(reports.data ?? []).length} onClick={() => downloadExcel(reports.data ?? [])}>Descarregar Excel</button>
          <button type="button" className="btn btn-ghost" disabled={!(reports.data ?? []).length} onClick={() => printReports(reports.data ?? [])}>Descarregar PDF</button>
        </>}
      </div>
      {reports.isError && <p className="card p-4">{errorText(reports.error)}</p>}
      <article className="card p-2 sm:p-4">
        {(reports.data ?? []).length === 0 ? (
          <p className="hint p-3">Nenhum relatório neste período.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  {role !== "agente" && <th>Agente</th>}
                  <th>Estado</th>
                  <th>Mov.</th>
                  <th>Rendimento</th>
                  <th>Valor físico</th>
                  <th>Receptor</th>
                </tr>
              </thead>
              <tbody>
                {(reports.data ?? []).map((row) => (
                  <tr key={row.id}>
                    <td className="num whitespace-nowrap">
                      <Link to="/relatorios/$reportId" params={{ reportId: row.id }} className="font-semibold">
                        {formatDate(row.businessDate)}
                      </Link>
                      <p className="hint">{formatWhen(row.submittedAt ?? row.updatedAt)}</p>
                    </td>
                    {role !== "agente" && <td>{row.agentName}</td>}
                    <td>
                      <span className="badge">{row.status === "enviado" ? "Enviado" : "Rascunho"}</span>
                      {row.editable && row.status === "enviado" && <p className="hint">Editável</p>}
                    </td>
                    <td className="num">{row.movements}</td>
                    <td className="num font-semibold">{money(row.earnings)}</td>
                    <td className="num">{row.physicalValue == null ? "—" : money(row.physicalValue)}</td>
                    <td className="max-w-36 truncate">{row.recipientEmail || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
}

function downloadExcel(rows: ReportSummary[]) {
  const head = ["Data", "Agente", "Estado", "Movimentos", "Rendimento", "Valor físico", "Receptor"];
  const body = rows.map((row) => [row.businessDate, row.agentName, row.status === "enviado" ? "Enviado" : "Rascunho", row.movements, row.earnings.toFixed(2), row.physicalValue == null ? "" : row.physicalValue.toFixed(2), row.recipientEmail]);
  const html = `<table><tr>${head.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("")}</tr>${body.map((line) => `<tr>${line.map((cell) => `<td>${escapeHtml(String(cell))}</td>`).join("")}</tr>`).join("")}</table>`;
  download(new Blob([`\ufeff<html><meta charset="utf-8"><body>${html}</body></html>`], { type: "application/vnd.ms-excel" }), "relatorios.xls");
}

function printReports(rows: ReportSummary[]) {
  const popup = window.open("", "_blank", "noopener,noreferrer");
  if (!popup) return;
  const lines = rows.map((row) => `<tr><td>${escapeHtml(formatDate(row.businessDate))}</td><td>${escapeHtml(row.agentName)}</td><td>${escapeHtml(row.status === "enviado" ? "Enviado" : "Rascunho")}</td><td>${row.movements}</td><td>${escapeHtml(money(row.earnings))}</td><td>${escapeHtml(row.physicalValue == null ? "—" : money(row.physicalValue))}</td></tr>`).join("");
  popup.document.write(`<html><head><title>Relatórios GESTBANCOS</title><style>body{font-family:Arial;color:#111}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:6px;text-align:left}h1{font-size:20px}</style></head><body><h1>Relatórios GESTBANCOS</h1><table><tr><th>Data</th><th>Agente</th><th>Estado</th><th>Movimentos</th><th>Rendimento</th><th>Valor físico</th></tr>${lines}</table><script>window.onload=()=>window.print()</script></body></html>`);
  popup.document.close();
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}
