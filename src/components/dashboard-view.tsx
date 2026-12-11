import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { listAgents, listReports } from "@/lib/agente/api";
import { formatDate, money, monthStartISO, payerLabel, shiftISO, todayISO } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { ReportSummary } from "@/lib/agente/types";

const PERIODS = [
  { id: "hoje", label: "Hoje" },
  { id: "7", label: "7 dias" },
  { id: "30", label: "30 dias" },
  { id: "mes", label: "Este mês" },
] as const;

const tooltipStyle = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-line)",
  borderRadius: 12,
  color: "var(--color-ink)",
  fontWeight: 600,
};

/** High-contrast tick style so labels stay readable on light and dark themes */
const axisTick = {
  fill: "var(--color-ink)",
  fontSize: 13,
  fontWeight: 600 as const,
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
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("7");
  const [agentId, setAgentId] = useState("all");
  const range = rangeFor(period);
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
    enabled: me.data?.ok === true,
  });

  const rows = reports.data ?? [];
  const totals = useMemo(() => summarize(rows), [rows]);
  const byDay = useMemo(() => groupDays(rows), [rows]);
  const byAgent = useMemo(() => groupAgents(rows), [rows]);

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">RENDIMENTO</p>
          <h1 className="text-3xl sm:text-4xl">Painel de movimentos</h1>
          <p className="hint mt-1">Actualiza sozinho a cada poucos segundos. O valor físico não entra na soma.</p>
        </div>
        <Link to="/relatorios/novo" className="btn btn-primary">Novo relatório</Link>
      </header>

      {me.data?.ok && me.data.passwordInitial && (
        <div className="card border-baby bg-baby/30 p-4">
          <p className="font-semibold">Altere a palavra-passe mestre antes de partilhar o link.</p>
          <p className="hint">Enquanto estiver a inicial, aparece na página de entrada. Faça-o em Definições.</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {PERIODS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === period ? "btn btn-primary" : "btn btn-ghost"}
            onClick={() => setPeriod(item.id)}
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

      {reports.isError && <p className="card p-4 text-sm">{errorText(reports.error)}</p>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Rendimento" value={money(totals.earnings)} note="Quantidade × valor do movimento" />
        <Kpi label="Movimentos" value={String(totals.movements)} note="Operações registadas" />
        <Kpi label="Relatórios" value={String(rows.length)} note={`${formatDate(range.from)} – ${formatDate(range.to)}`} />
        <Kpi label="Valor físico" value={money(totals.physical)} note="Informativo. Fora do cálculo." />
      </section>

      <section className="grid gap-4 lg:grid-cols-5">
        <article className="card p-4 lg:col-span-3">
          <h2 className="text-xl">Rendimento por dia</h2>
          <div className="mt-3 h-64">
            {byDay.length === 0 ? (
              <p className="hint pt-10 text-muted">Ainda não há relatórios enviados neste período.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byDay} margin={{ top: 8, right: 8, left: 4, bottom: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="label"
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    dy={6}
                  />
                  <YAxis
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <Tooltip
                    formatter={(value) => money(Number(value ?? 0))}
                    contentStyle={tooltipStyle}
                    labelStyle={{ color: "var(--color-ink)", fontWeight: 700 }}
                    itemStyle={{ color: "var(--color-ink)" }}
                  />
                  <Bar dataKey="earnings" fill="var(--color-chart)" radius={[8, 8, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>
        <article className="card p-4 lg:col-span-2">
          <h2 className="text-xl">Quem paga</h2>
          <ul className="mt-4 grid gap-3">
            <PayerRow label={payerLabel("BAI")} value={totals.bai} total={totals.earnings} />
            <PayerRow label={payerLabel("AB")} value={totals.ab} total={totals.earnings} />
            <PayerRow label={payerLabel("MISTO")} value={totals.misto} total={totals.earnings} />
          </ul>
          <p className="hint mt-4">BAI, AB ou ambos, conforme a tabela de movimentos. Não há dupla contagem.</p>
        </article>
      </section>

      {role !== "agente" && (
        <article className="card p-4">
          <h2 className="text-xl">Rendimento por agente</h2>
          <div className="mt-3 h-64">
            {byAgent.length === 0 ? (
              <p className="hint pt-10 text-muted">Sem rendimento individual neste filtro.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byAgent} layout="vertical" margin={{ left: 8, right: 12, top: 4, bottom: 4 }}>
                  <CartesianGrid horizontal={false} stroke="var(--color-line)" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={130}
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => money(Number(value ?? 0))}
                    contentStyle={tooltipStyle}
                    labelStyle={{ color: "var(--color-ink)", fontWeight: 700 }}
                    itemStyle={{ color: "var(--color-ink)" }}
                  />
                  <Bar dataKey="earnings" fill="var(--color-baby-deep)" radius={[0, 8, 8, 0]} maxBarSize={28} />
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

function PayerRow({ label, value, total }: { label: string; value: number; total: number }) {
  const width = total > 0 ? Math.max(4, Math.round((value / total) * 100)) : 0;
  return (
    <li>
      <div className="mb-1 flex items-center justify-between text-sm">
        <span className="font-semibold">{label}</span>
        <span className="num font-semibold">{money(value)}</span>
      </div>
      <div className="h-2.5 rounded-full bg-canvas">
        <div className="h-2.5 rounded-full bg-chart" style={{ width: `${value > 0 ? width : 0}%` }} />
      </div>
    </li>
  );
}

export function SummaryTable({ rows, showAgent }: { rows: ReportSummary[]; showAgent: boolean }) {
  if (rows.length === 0) {
    return <p className="hint">Nenhum relatório enviado neste filtro.</p>;
  }
  const totals = summarize(rows);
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
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="num whitespace-nowrap">
                <Link to="/relatorios/$reportId" params={{ reportId: row.id }} className="font-semibold">
                  {formatDate(row.businessDate)}
                </Link>
              </td>
              {showAgent && <td>{row.agentName}</td>}
              <td className="num">{row.movements}</td>
              <td className="num font-semibold">{money(row.earnings)}</td>
              <td className="num">{money(row.bai)}</td>
              <td className="num">{money(row.ab)}</td>
              <td className="num">{row.physicalValue == null ? "—" : money(row.physicalValue)}</td>
              <td className="max-w-40 truncate">{row.recipientEmail || "—"}</td>
            </tr>
          ))}
          <tr>
            <td className="font-semibold">Total</td>
            {showAgent && <td />}
            <td className="num font-semibold">{totals.movements}</td>
            <td className="num font-semibold">{money(totals.earnings)}</td>
            <td className="num font-semibold">{money(totals.bai)}</td>
            <td className="num font-semibold">{money(totals.ab)}</td>
            <td className="num font-semibold">{money(totals.physical)}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
