import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle } from "lucide-react";
import { listAgents, listNotifications, listReports } from "@/lib/agente/api";
import { formatDate, formatWhen, money, monthStartISO, shiftISO, todayISO } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { ReportSummary } from "@/lib/agente/types";

const PERIODS = [
  { id: "hoje", label: "Hoje" },
  { id: "7", label: "7 dias" },
  { id: "30", label: "30 dias" },
  { id: "mes", label: "Este mês" },
] as const;

const CHART_TICK_STYLE = { fill: "var(--color-chart-text)", fontSize: 15, fontWeight: 600 };
const EMPTY_ROWS: ReportSummary[] = [];
const tooltipStyle = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-line)",
  borderRadius: 12,
  color: "var(--color-chart-text)",
  fontSize: 15,
};

function rangeFor(period: string) {
  const to = todayISO();
  if (period === "hoje") return { from: to, to };
  if (period === "7") return { from: shiftISO(-6), to };
  if (period === "mes") return { from: monthStartISO(), to };
  return { from: shiftISO(-29), to };
}

export function DashboardView() {
  const me = useMe();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"] | "custom">("7");
  const [dateRange, setDateRange] = useState(() => rangeFor("7"));
  const [agentId, setAgentId] = useState("all");
  const range = dateRange;
  const validRange = Boolean(range.from && range.to && range.from <= range.to);
  const role = me.data?.ok ? me.data.role : "agente";
  const agents = useQuery({
    queryKey: ["agents"],
    queryFn: () => listAgents(),
    enabled: role !== "agente",
  });
  const reports = useQuery({
    queryKey: ["reports", range.from, range.to, agentId, false],
    queryFn: () => listReports({ data: { ...range, userId: agentId, drafts: false } }),
    refetchInterval: 8000,
    enabled: me.data?.ok === true && validRange,
  });
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: () => listNotifications(),
    enabled: me.data?.ok === true,
    refetchInterval: 15_000,
  });
  const unreadNegative = (notifications.data ?? []).filter(
    (item) => !item.readAt && item.kind === "saldo_negativo",
  );

  const rows = reports.data ?? EMPTY_ROWS;
  const totals = useMemo(() => summarize(rows), [rows]);
  const byDay = useMemo(() => groupDays(rows), [rows]);
  const byAgent = useMemo(() => groupAgents(rows), [rows]);

  function choosePeriod(next: (typeof PERIODS)[number]["id"]) {
    setPeriod(next);
    setDateRange(rangeFor(next));
  }

  function changeDate(key: "from" | "to", value: string) {
    setPeriod("custom");
    setDateRange((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">RENDIMENTO</p>
          <h1 className="text-3xl sm:text-4xl">Painel de movimentos</h1>
          <p className="hint mt-1">Actualiza sozinho a cada poucos segundos.</p>
        </div>
        <Link to="/relatorios/novo" className="btn btn-primary">Novo relatório</Link>
      </header>

      {me.data?.ok && me.data.passwordInitial && (
        <div className="card border-baby bg-baby/30 p-4">
          <p className="font-semibold">Altere a palavra-passe mestre antes de partilhar o link.</p>
          <p className="hint">Enquanto estiver a inicial, aparece na página de entrada. Faça-o em Definições.</p>
        </div>
      )}

      {unreadNegative.length > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-red-300 bg-red-50/80 p-4 text-red-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 shrink-0 text-red-700" size={18} />
            <div>
              <p className="font-semibold">
                {unreadNegative.length} alerta(s) de saldo negativo por ler
              </p>
              <p className="text-sm">{unreadNegative[0].message}</p>
            </div>
          </div>
          <Link to="/reconciliacao" className="btn btn-ghost border-red-300 text-red-900">
            Ver reconciliação
          </Link>
        </div>
      )}

      <section className="card grid gap-3 p-4" aria-label="Filtros dos relatórios">
        <div className="flex flex-wrap gap-2">
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={item.id === period ? "btn btn-primary" : "btn btn-ghost"}
              onClick={() => choosePeriod(item.id)}
            >
              {item.label}
            </button>
          ))}
          {role !== "agente" && (
            <select className="select max-w-xs" value={agentId} onChange={(event) => setAgentId(event.target.value)} aria-label="Filtrar agente">
              <option value="all">Todos os agentes</option>
              {(agents.data ?? []).map((agent) => (
                <option key={agent.id} value={agent.id}>{agent.name}</option>
              ))}
            </select>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1">
            <span className="label">Data inicial</span>
            <input className="field min-w-44" type="date" required value={range.from} max={range.to || undefined} onChange={(event) => changeDate("from", event.target.value)} />
          </label>
          <label className="grid gap-1">
            <span className="label">Data final</span>
            <input className="field min-w-44" type="date" required value={range.to} min={range.from || undefined} onChange={(event) => changeDate("to", event.target.value)} />
          </label>
        </div>
        {!validRange && <p className="text-sm font-semibold text-red-700">A data inicial não pode ser posterior à data final.</p>}
      </section>

      {reports.isError && <p className="card p-4 text-sm">{errorText(reports.error)}</p>}

      <section className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Rendimento" value={money(totals.earnings)} note="Quantidade × valor do movimento" />
        <Kpi label="Movimentos" value={String(totals.movements)} note="Operações registadas" />
        <Kpi label="Relatórios" value={String(rows.length)} note={validRange ? `${formatDate(range.from)} – ${formatDate(range.to)}` : "Escolha um intervalo válido"} />
      </section>

      <section className="grid gap-4">
        <article className="card p-4">
          <h2 className="text-xl">Rendimento por dia</h2>
          <div className="mt-3 h-64 text-muted">
            {byDay.length === 0 ? (
              <p className="hint pt-10">Ainda não há relatórios enviados neste período.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byDay}>
                  <CartesianGrid vertical={false} stroke="var(--color-line)" />
                  <XAxis dataKey="label" tick={CHART_TICK_STYLE} axisLine={false} tickLine={false} />
                  <YAxis tick={CHART_TICK_STYLE} axisLine={false} tickLine={false} width={64} />
                  <Tooltip
                    formatter={(value) => money(Number(value ?? 0))}
                    contentStyle={tooltipStyle}
                    labelStyle={{ color: "var(--color-chart-text)", fontSize: 15 }}
                    itemStyle={{ color: "var(--color-chart-text)", fontSize: 15 }}
                  />
                  <Bar dataKey="earnings" fill="var(--color-chart)" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>
      </section>

      {role !== "agente" && (
        <article className="card p-4">
          <h2 className="text-xl">Rendimento por agente</h2>
          <div className="mt-3 h-64 text-muted">
            {byAgent.length === 0 ? (
              <p className="hint pt-10">Sem rendimento individual neste filtro.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byAgent} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid horizontal={false} stroke="var(--color-line)" />
                  <XAxis type="number" tick={CHART_TICK_STYLE} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={120} tick={CHART_TICK_STYLE} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(value) => money(Number(value ?? 0))}
                    contentStyle={tooltipStyle}
                    labelStyle={{ color: "var(--color-chart-text)", fontSize: 15 }}
                    itemStyle={{ color: "var(--color-chart-text)", fontSize: 15 }}
                  />
                  <Bar dataKey="earnings" fill="var(--color-baby-deep)" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>
      )}

      <article className="card p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-xl">Quadro de resumo</h2>
          <Link to="/relatorios" className="text-sm font-semibold text-baby-deep">Ver relatórios</Link>
        </div>
        <SummaryTable rows={rows} showAgent={role !== "agente"} />
      </article>
    </div>
  );
}

function summarize(rows: ReportSummary[]) {
  return rows.reduce(
    (acc, row) => ({
      earnings: acc.earnings + row.earnings,
      movements: acc.movements + row.movements,
      physical: acc.physical + (row.physicalValue ?? 0),
      bai: acc.bai + row.bai,
      ab: acc.ab + row.ab,
      misto: acc.misto + row.misto,
    }),
    { earnings: 0, movements: 0, physical: 0, bai: 0, ab: 0, misto: 0 },
  );
}

function groupDays(rows: ReportSummary[]) {
  const map = new Map<string, number>();
  for (const row of rows) map.set(row.businessDate, (map.get(row.businessDate) ?? 0) + row.earnings);
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, earnings]) => ({ label: formatDate(date).slice(0, 5), earnings }));
}

function groupAgents(rows: ReportSummary[]) {
  const map = new Map<string, number>();
  for (const row of rows) map.set(row.agentName, (map.get(row.agentName) ?? 0) + row.earnings);
  return [...map.entries()]
    .map(([name, earnings]) => ({ name, earnings }))
    .sort((a, b) => b.earnings - a.earnings)
    .slice(0, 8);
}

function Kpi({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <article className="card p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="num mt-1 text-2xl font-semibold">{value}</p>
      <p className="hint mt-1">{note}</p>
    </article>
  );
}

export function SummaryTable({ rows, showAgent }: { rows: ReportSummary[]; showAgent: boolean }) {
  if (rows.length === 0) {
    return <p className="hint">Nenhum relatório enviado neste filtro.</p>;
  }
  const totals = summarize(rows);
  const sortedRows = [...rows].sort((a, b) => {
    const byDate = b.businessDate.localeCompare(a.businessDate);
    if (byDate !== 0) return byDate;
    const byName = a.agentName.trim().localeCompare(b.agentName.trim(), "pt", { sensitivity: "base" });
    if (byName !== 0) return byName;
    const timeA = new Date(a.submittedAt ?? a.updatedAt).getTime() || 0;
    const timeB = new Date(b.submittedAt ?? b.updatedAt).getTime() || 0;
    return timeB - timeA;
  });
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th>Data</th>
            {showAgent && <th>Agente</th>}
            <th>Mov.</th>
            <th>Rendimento</th>
            <th>BAI</th>
            <th>AB</th>
            <th>Valor físico</th>
            <th>Receptor</th>
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row) => (
            <tr key={row.id}>
              <td className="num whitespace-nowrap">
                <Link to="/relatorios/$reportId" params={{ reportId: row.id }} className="font-semibold">
                  {formatDate(row.businessDate)}
                </Link>
                <p className="hint">{formatWhen(row.submittedAt ?? row.updatedAt)}</p>
              </td>
              {showAgent && (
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
              <td className="num whitespace-nowrap">{row.movements}</td>
              <td className="num whitespace-nowrap font-semibold">{money(row.earnings)}</td>
              <td className="num whitespace-nowrap">{money(row.bai)}</td>
              <td className="num whitespace-nowrap">{money(row.ab)}</td>
              <td className="num whitespace-nowrap">{row.physicalValue == null ? "—" : money(row.physicalValue)}</td>
              <td className="max-w-40 truncate">{row.recipientEmail || "—"}</td>
            </tr>
          ))}
          <tr>
            <td className="font-semibold">Total</td>
            {showAgent && <td />}
            <td className="num whitespace-nowrap font-semibold">{totals.movements}</td>
            <td className="num whitespace-nowrap font-semibold">{money(totals.earnings)}</td>
            <td className="num whitespace-nowrap font-semibold">{money(totals.bai)}</td>
            <td className="num whitespace-nowrap font-semibold">{money(totals.ab)}</td>
            <td className="num whitespace-nowrap font-semibold">{money(totals.physical)}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
