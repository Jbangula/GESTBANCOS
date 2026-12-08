import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { listAgents, listReconciliations, saveReconciliation } from "@/lib/agente/api";
import { cents, formatDate, formatWhen, money, monthStartISO, parseMoneyInput, todayISO } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";

export function ReconcileView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const agents = useQuery({
    queryKey: ["agents"],
    queryFn: () => listAgents(),
    enabled: me.data?.ok === true && me.data.role !== "agente",
  });
  const [userId, setUserId] = useState("");
  const [filterUser, setFilterUser] = useState("all");
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [businessDate, setBusinessDate] = useState(todayISO());
  const [inicial, setInicial] = useState("");
  const [mao, setMao] = useState("");
  const [conta, setConta] = useState("");
  const [note, setNote] = useState("");

  const selectedUser = userId || agents.data?.[0]?.id || "";
  const preview = useMemo(() => {
    const valorInicial = parseMoneyInput(inicial) ?? 0;
    const valorEmMao = parseMoneyInput(mao) ?? 0;
    const valorEmConta = parseMoneyInput(conta) ?? 0;
    const valorFinal = Math.round((valorEmMao + valorEmConta) * 100) / 100;
    return {
      valorInicial,
      valorEmMao,
      valorEmConta,
      valorFinal,
      balanced: cents(valorInicial) === cents(valorFinal),
      difference: Math.round((valorInicial - valorFinal) * 100) / 100,
      ready: parseMoneyInput(inicial) != null && parseMoneyInput(mao) != null && parseMoneyInput(conta) != null,
    };
  }, [inicial, mao, conta]);

  const list = useQuery({
    queryKey: ["recon", from, to, filterUser],
    queryFn: () => listReconciliations({ data: { from, to, userId: filterUser } }),
    refetchInterval: 8000,
    enabled: me.data?.ok === true && me.data.role !== "agente",
  });

  const save = useMutation({
    mutationFn: () =>
      saveReconciliation({
        data: {
          userId: selectedUser,
          businessDate,
          valorInicial: preview.valorInicial,
          valorEmMao: preview.valorEmMao,
          valorEmConta: preview.valorEmConta,
          note,
        },
      }),
    onSuccess: async () => {
      toast.success(preview.balanced ? "Reconciliação equilibrada." : "Reconciliação guardada com diferença.");
      await queryClient.invalidateQueries({ queryKey: ["recon"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  if (me.data?.ok && me.data.role === "agente") {
    return (
      <article className="card p-6">
        <h1 className="text-3xl">Reconciliação reservada</h1>
        <p className="hint mt-2">Só o administrador e o supervisor vêem valores em mão, em conta e o fecho do dia.</p>
      </article>
    );
  }

  return (
    <div className="grid gap-5">
      <header>
        <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">FECHO</p>
        <h1 className="text-3xl sm:text-4xl">Reconciliação</h1>
        <p className="hint mt-1">O valor final é o valor em mão mais o valor em conta. Deve ser igual ao valor inicial.</p>
      </header>

      <section className="card grid gap-4 p-4 lg:grid-cols-2">
        <label>
          <span className="label">Utilizador</span>
          <select className="select" value={selectedUser} onChange={(event) => setUserId(event.target.value)}>
            {(agents.data ?? []).map((agent) => (
              <option key={agent.id} value={agent.id}>{agent.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Data</span>
          <input className="field" type="date" value={businessDate} onChange={(event) => setBusinessDate(event.target.value)} />
        </label>
        <label>
          <span className="label">Valor inicial</span>
          <input className="field num" inputMode="decimal" value={inicial} onChange={(event) => setInicial(event.target.value)} placeholder="0,00" />
        </label>
        <label>
          <span className="label">Valor em mão</span>
          <input className="field num" inputMode="decimal" value={mao} onChange={(event) => setMao(event.target.value)} placeholder="0,00" />
        </label>
        <label>
          <span className="label">Valor em conta</span>
          <input className="field num" inputMode="decimal" value={conta} onChange={(event) => setConta(event.target.value)} placeholder="0,00" />
        </label>
        <label>
          <span className="label">Nota</span>
          <input className="field" value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="rounded-2xl bg-canvas p-4 lg:col-span-2">
          <p className="text-sm">Valor final = valor em mão + valor em conta</p>
          <p className="num mt-1 text-3xl font-semibold">{money(preview.valorFinal)}</p>
          <p className="mt-2 font-semibold">
            {preview.ready ? (preview.balanced ? "Equilibrado: inicial igual ao final." : `Divergente: diferença de ${money(preview.difference)}.`) : "Preencha os três valores."}
          </p>
          <button type="button" className="btn btn-primary mt-4" disabled={!preview.ready || !selectedUser || save.isPending} onClick={() => save.mutate()}>
            Guardar reconciliação
          </button>
        </div>
      </section>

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
          <label>
            <span className="label">Agente</span>
            <select className="select" value={filterUser} onChange={(event) => setFilterUser(event.target.value)}>
              <option value="all">Todos</option>
              {(agents.data ?? []).map((agent) => (
                <option key={agent.id} value={agent.id}>{agent.name}</option>
              ))}
            </select>
          </label>
        </div>
        {list.isError && <p className="mt-3 text-sm">{errorText(list.error)}</p>}
        <div className="table-wrap mt-4">
          <table className="data">
            <thead>
              <tr>
                <th>Data</th>
                <th>Agente</th>
                <th>Inicial</th>
                <th>Em mão</th>
                <th>Em conta</th>
                <th>Final</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {(list.data ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="num whitespace-nowrap">
                    {formatDate(row.businessDate)}
                    <p className="hint">{formatWhen(row.updatedAt)}</p>
                  </td>
                  <td>{row.agentName}</td>
                  <td className="num">{money(row.valorInicial)}</td>
                  <td className="num">{money(row.valorEmMao)}</td>
                  <td className="num">{money(row.valorEmConta)}</td>
                  <td className="num font-semibold">{money(row.valorFinal)}</td>
                  <td>{row.balanced ? "Equilibrado" : `Diferença ${money(row.difference)}`}</td>
                </tr>
              ))}
              {(list.data ?? []).length === 0 && (
                <tr><td colSpan={7} className="hint">Ainda sem fechos neste período.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
