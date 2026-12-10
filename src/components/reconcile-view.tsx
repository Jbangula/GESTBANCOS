import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { deleteReconciliation, listAgents, listReports, listReconciliations, saveReconciliation } from "@/lib/agente/api";
import { cents, formatDate, formatWhen, money, monthStartISO, parseMoneyInput, todayISO } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { Reconciliation } from "@/lib/agente/types";

export function ReconcileView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const agents = useQuery({ queryKey: ["agents"], queryFn: () => listAgents(), enabled: me.data?.ok === true && me.data.role !== "agente" });
  const [userId, setUserId] = useState("");
  const [filterUser, setFilterUser] = useState("all");
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [businessDate, setBusinessDate] = useState(todayISO());
  const [inicial, setInicial] = useState("");
  const [mao, setMao] = useState("");
  const [conta, setConta] = useState("");
  const [saida, setSaida] = useState("0");
  const [justificacaoSaida, setJustificacaoSaida] = useState("");
  const [note, setNote] = useState("");

  const selectedUser = userId || agents.data?.[0]?.id || "";
  const sourceReports = useQuery({
    queryKey: ["recon-report-source", selectedUser, businessDate],
    queryFn: () => listReports({ data: { from: businessDate, to: businessDate, userId: selectedUser, drafts: false } }),
    enabled: Boolean(selectedUser && businessDate),
  });
  const reportPhysical = sourceReports.data?.find((row) => row.userId === selectedUser)?.physicalValue ?? null;
  useEffect(() => {
    if (reportPhysical != null && !mao) setMao(String(reportPhysical).replace(".", ","));
  }, [reportPhysical, mao]);

  const preview = useMemo(() => {
    const valorInicial = parseMoneyInput(inicial) ?? 0;
    const valorEmMao = parseMoneyInput(mao) ?? 0;
    const valorEmConta = parseMoneyInput(conta) ?? 0;
    const saidaJustificada = parseMoneyInput(saida) ?? 0;
    const valorFinal = Math.round((valorEmMao + valorEmConta - saidaJustificada) * 100) / 100;
    return {
      valorInicial, valorEmMao, valorEmConta, saidaJustificada, valorFinal,
      balanced: cents(valorInicial) === cents(valorFinal),
      difference: Math.round((valorInicial - valorFinal) * 100) / 100,
      ready: parseMoneyInput(inicial) != null && parseMoneyInput(mao) != null && parseMoneyInput(conta) != null && parseMoneyInput(saida) != null,
    };
  }, [inicial, mao, conta, saida]);

  const list = useQuery({
    queryKey: ["recon", from, to, filterUser],
    queryFn: () => listReconciliations({ data: { from, to, userId: filterUser } }),
    refetchInterval: 8000,
    enabled: me.data?.ok === true,
  });

  const save = useMutation({
    mutationFn: () => saveReconciliation({ data: {
      userId: selectedUser, businessDate, valorInicial: preview.valorInicial,
      valorEmMao: preview.valorEmMao, valorEmConta: preview.valorEmConta,
      saidaJustificada: preview.saidaJustificada, justificacaoSaida, note,
    } }),
    onSuccess: async () => {
      toast.success(preview.balanced ? "Reconciliação equilibrada." : "Reconciliação guardada com diferença.");
      await queryClient.invalidateQueries({ queryKey: ["recon"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const rows = list.data ?? [];
  const totals = rows.reduce((sum, row) => ({ inicial: sum.inicial + row.valorInicial, mao: sum.mao + row.valorEmMao, conta: sum.conta + row.valorEmConta, saida: sum.saida + row.saidaJustificada, final: sum.final + row.valorFinal }), { inicial: 0, mao: 0, conta: 0, saida: 0, final: 0 });
  const remove = useMutation({
    mutationFn: (id: string) => deleteReconciliation({ data: id }),
    onSuccess: async () => {
      toast.success("Reconciliação eliminada.");
      await queryClient.invalidateQueries({ queryKey: ["recon"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  if (me.data?.ok && me.data.role === "agente") return <div className="grid gap-5">
    <header><p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">FECHO</p><h1 className="text-3xl sm:text-4xl">A minha reconciliação</h1><p className="hint mt-1">Os seus valores são visíveis em modo só leitura. Apenas o administrador e o supervisor podem editar ou eliminar.</p></header>
    <ReconciliationTable rows={rows} totals={totals} readOnly />
  </div>;

  return <div className="grid gap-5">
    <header><p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">FECHO</p><h1 className="text-3xl sm:text-4xl">Reconciliação</h1><p className="hint mt-1">O valor final é em mão + em conta − saída justificada. Deve ser igual ao valor inicial.</p></header>
    <section className="card grid gap-4 p-4 lg:grid-cols-2">
      <label><span className="label">Utilizador</span><select className="select" value={selectedUser} onChange={(event) => setUserId(event.target.value)}>{(agents.data ?? []).map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select></label>
      <label><span className="label">Data</span><input className="field" type="date" value={businessDate} onChange={(event) => setBusinessDate(event.target.value)} /></label>
      <label><span className="label">Saldo inicial</span><input className="field num" inputMode="decimal" value={inicial} onChange={(event) => setInicial(event.target.value)} placeholder="0,00" /></label>
      <label><span className="label">Valor em mão</span><input className="field num" inputMode="decimal" value={mao} onChange={(event) => setMao(event.target.value)} placeholder="0,00" />{reportPhysical != null && <span className="hint">Pré-preenchido do relatório enviado: {money(reportPhysical)}. Pode ser editado.</span>}</label>
      <label><span className="label">Valor em conta</span><input className="field num" inputMode="decimal" value={conta} onChange={(event) => setConta(event.target.value)} placeholder="0,00" /></label>
      <label><span className="label">Saída justificada</span><input className="field num" inputMode="decimal" value={saida} onChange={(event) => setSaida(event.target.value)} placeholder="0,00" /></label>
      <label><span className="label">Justificação da saída</span><input className="field" value={justificacaoSaida} onChange={(event) => setJustificacaoSaida(event.target.value)} placeholder="Opcional" /></label>
      <label><span className="label">Nota</span><input className="field" value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <div className="rounded-2xl bg-canvas p-4 lg:col-span-2"><p className="text-sm">Valor final = em mão + em conta − saída justificada</p><p className="num mt-1 text-3xl font-semibold">{money(preview.valorFinal)}</p><p className="mt-2 font-semibold">{preview.ready ? (preview.balanced ? "Equilibrado: inicial igual ao final." : `Divergente: diferença de ${money(preview.difference)}.`) : "Preencha os valores."}</p><button type="button" className="btn btn-primary mt-4" disabled={!preview.ready || !selectedUser || save.isPending} onClick={() => save.mutate()}>Guardar reconciliação</button></div>
    </section>
    <section className="card p-4"><div className="grid gap-3 sm:grid-cols-3"><label><span className="label">De</span><input className="field" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label><span className="label">Até</span><input className="field" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label><label><span className="label">Agente</span><select className="select" value={filterUser} onChange={(event) => setFilterUser(event.target.value)}><option value="all">Todos</option>{(agents.data ?? []).map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select></label></div>{list.isError && <p className="mt-3 text-sm">{errorText(list.error)}</p>}<ReconciliationTable rows={rows} totals={totals} onDelete={(id) => remove.mutate(id)} deleting={remove.isPending} /></section>
  </div>;
}

function ReconciliationTable({ rows, totals, readOnly = false, onDelete, deleting = false }: { rows: Reconciliation[]; totals: { inicial: number; mao: number; conta: number; saida: number; final: number }; readOnly?: boolean; onDelete?: (id: string) => void; deleting?: boolean }) {
  return <div className="table-wrap mt-4"><table className="data"><thead><tr><th>Data</th><th>Agente</th><th>Inicial</th><th>Em mão</th><th>Em conta</th><th>Saída justificada</th><th>Final</th><th>Estado</th>{!readOnly && <th>Acções</th>}</tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td className="num whitespace-nowrap">{formatDate(row.businessDate)}<p className="hint">{formatWhen(row.updatedAt)}</p></td><td>{row.agentName}</td><td className="num">{money(row.valorInicial)}</td><td className="num">{money(row.valorEmMao)}</td><td className="num">{money(row.valorEmConta)}</td><td className="num" title={row.justificacaoSaida || undefined}>{money(row.saidaJustificada)}</td><td className="num font-semibold">{money(row.valorFinal)}</td><td>{row.balanced ? "Equilibrado" : `Diferença ${money(row.difference)}`}</td>{!readOnly && <td><button type="button" className="btn btn-ghost" disabled={deleting} onClick={() => onDelete?.(row.id)}>Eliminar</button></td>}</tr>)}{rows.length > 0 && <tr className="font-semibold"><td colSpan={2}>Totais do período</td><td className="num">{money(totals.inicial)}</td><td className="num">{money(totals.mao)}</td><td className="num">{money(totals.conta)}</td><td className="num">{money(totals.saida)}</td><td className="num">{money(totals.final)}</td><td colSpan={readOnly ? 1 : 2} /></tr>}{rows.length === 0 && <tr><td colSpan={readOnly ? 8 : 9} className="hint">Ainda sem fechos neste período.</td></tr>}</tbody></table></div>;
}
