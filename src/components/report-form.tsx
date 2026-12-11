import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { deleteReport, listAgents, saveReport } from "@/lib/agente/api";
import { formatDate, formatWhen, money, payerLabel, todayISO } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { ReportDetail, ReportLine } from "@/lib/agente/types";

export function ReportForm({
  mode,
  detail,
  lines,
}: {
  mode: "new" | "edit";
  detail: ReportDetail | null;
  lines: ReportLine[];
}) {
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const editable = mode === "new" || detail?.editable !== false;
  const canChooseAgent = mode === "new" && me.data?.ok === true && me.data.role === "admin";
  const agents = useQuery({
    queryKey: ["agents"],
    queryFn: () => listAgents(),
    enabled: canChooseAgent,
  });
  const [businessDate, setBusinessDate] = useState(detail?.businessDate ?? todayISO());
  const [selectedAgentId, setSelectedAgentId] = useState(detail?.userId ?? "");
  const [recipientEmail, setRecipientEmail] = useState(detail?.recipientEmail ?? "");
  const [physicalRaw, setPhysicalRaw] = useState(
    detail?.physicalValue == null ? "" : String(detail.physicalValue).replace(".", ","),
  );
  const [note, setNote] = useState(detail?.note ?? "");
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(lines.map((line) => [line.movementId, line.quantity])),
  );
  const [sentTo, setSentTo] = useState<string | null>(null);
  useEffect(() => {
    if (canChooseAgent && !selectedAgentId && agents.data?.[0]) {
      setSelectedAgentId(agents.data[0].id);
    }
  }, [agents.data, canChooseAgent, selectedAgentId]);
  const ownerId = detail?.userId ?? (selectedAgentId || (me.data?.ok ? me.data.id : ""));
  const selectedAgent = agents.data?.find((agent) => agent.id === ownerId);

  const groups = useMemo(() => {
    const map = new Map<string, ReportLine[]>();
    for (const line of lines) {
      const bucket = map.get(line.groupName) ?? [];
      bucket.push(line);
      map.set(line.groupName, bucket);
    }
    return [...map.entries()];
  }, [lines]);

  const totals = useMemo(() => {
    let earnings = 0;
    let movements = 0;
    const byPayer = { BAI: 0, AB: 0, MISTO: 0 };
    for (const line of lines) {
      const quantity = qty[line.movementId] ?? 0;
      const amount = quantity * line.unitValue;
      earnings += amount;
      movements += quantity;
      byPayer[line.payer] += amount;
    }
    return { earnings, movements, byPayer };
  }, [lines, qty]);

  const save = useMutation({
    mutationFn: (submit: boolean) =>
      saveReport({
        data: {
          id: detail?.id,
          userId: ownerId,
          businessDate,
          recipientEmail,
          physicalRaw,
          note,
          submit,
          lines: lines.map((line) => ({
            movementId: line.movementId,
            quantity: qty[line.movementId] ?? 0,
          })),
        },
      }),
    onSuccess: async (result, submit) => {
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      if (submit) {
        setSentTo(recipientEmail.trim());
        toast.success("Relatório enviado.");
      } else {
        toast.success("Rascunho guardado.");
      }
      if (mode === "new") {
        await navigate({ to: "/relatorios/$reportId", params: { reportId: result.id } });
      }
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const remove = useMutation({
    mutationFn: () => deleteReport({ data: detail?.id ?? "" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      toast.success("Relatório eliminado.");
      await navigate({ to: "/relatorios" });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const mailto = sentTo
    ? buildMailto({
        company: detail?.companyName ?? (me.data?.ok ? me.data.companyName : "Agente"),
        agent: detail?.agentName ?? selectedAgent?.name ?? (me.data?.ok ? me.data.name : "Agente"),
        date: businessDate,
        email: sentTo,
        lines,
        qty,
        physicalRaw,
        earnings: totals.earnings,
      })
    : "";

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">RELATÓRIO</p>
          <h1 className="text-3xl">
            {mode === "new" ? "Registar movimentos" : `Relatório de ${formatDate(businessDate)}`}
          </h1>
          {detail && (
            <p className="hint mt-1">
              {detail.agentName} · {detail.status === "enviado" ? "Enviado" : "Rascunho"}
              {detail.submittedAt ? ` · ${formatWhen(detail.submittedAt)}` : ""}
            </p>
          )}
        </div>
        <Link to="/relatorios" className="btn btn-ghost">
          Voltar à lista
        </Link>
      </header>

      {!editable && (
        <p className="card p-4 text-sm">
          Este relatório já não pode ser alterado pelo agente. O prazo de 24 horas terminou.
        </p>
      )}
      {editable &&
        detail?.status === "enviado" &&
        detail.editUntil &&
        me.data?.ok &&
        me.data.role === "agente" && (
          <p className="card bg-baby/30 p-4 text-sm">
            Pode corrigir este envio até {formatWhen(detail.editUntil)}. Depois disso, só o
            administrador ou supervisor edita.
          </p>
        )}
      {editable &&
        me.data?.ok &&
        (me.data.role === "admin" || me.data.role === "supervisor") &&
        detail?.status === "enviado" && (
          <p className="card p-4 text-sm">
            Como {me.data.role === "admin" ? "administrador" : "supervisor"}, pode corrigir este
            relatório sem limite de tempo.
          </p>
        )}

      <section className="grid gap-3 sm:grid-cols-3">
        <article className="card p-4">
          <p className="text-sm text-muted">Rendimento</p>
          <p className="num text-2xl font-semibold">{money(totals.earnings)}</p>
        </article>
        <article className="card p-4">
          <p className="text-sm text-muted">Movimentos</p>
          <p className="num text-2xl font-semibold">{totals.movements}</p>
        </article>
        <article className="card p-4">
          <p className="text-sm text-muted">Valor físico</p>
          <p className="text-sm font-semibold">Não entra no cálculo</p>
          <p className="hint">Obrigatório só no envio.</p>
        </article>
      </section>

      <section className="card grid gap-4 p-4 sm:grid-cols-2">
        {canChooseAgent && (
          <label>
            <span className="label">Agente</span>
            <select
              className="select"
              value={selectedAgentId}
              onChange={(event) => setSelectedAgentId(event.target.value)}
              disabled={!editable || agents.isLoading}
            >
              {(agents.data ?? []).map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name} · {agent.role === "agente" ? "Agente" : agent.role}
                </option>
              ))}
            </select>
            <span className="hint">O relatório ficará registado em nome do agente escolhido.</span>
          </label>
        )}
        <label>
          <span className="label">Data de serviço</span>
          <input
            className="field"
            type="date"
            value={businessDate}
            disabled={!editable}
            onChange={(event) => setBusinessDate(event.target.value)}
          />
        </label>
        <label>
          <span className="label">Email do receptor</span>
          <input
            className="field"
            type="email"
            placeholder="supervisor@empresa.ao"
            value={recipientEmail}
            disabled={!editable}
            onChange={(event) => setRecipientEmail(event.target.value)}
          />
        </label>
        <label>
          <span className="label">Valor físico (Kz)</span>
          <input
            className="field num"
            inputMode="decimal"
            placeholder="0,00"
            value={physicalRaw}
            disabled={!editable}
            onChange={(event) => setPhysicalRaw(event.target.value)}
          />
          <span className="hint">
            Declarado à parte. Não multiplica nem soma com os movimentos.
          </span>
        </label>
        <label>
          <span className="label">Nota</span>
          <input
            className="field"
            value={note}
            disabled={!editable}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Opcional"
          />
        </label>
      </section>

      {groups.map(([group, groupLines]) => (
        <section key={group} className="card p-4">
          <h2 className="text-lg">{group}</h2>
          {/* Mosaic / grid of movement cards */}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {groupLines.map((line) => {
              const quantity = qty[line.movementId] ?? 0;
              const lineTotal = quantity * line.unitValue;
              return (
                <article
                  key={line.movementId}
                  className={`flex flex-col gap-3 rounded-2xl border border-line bg-canvas/60 p-3 transition-shadow ${
                    quantity > 0 ? "ring-2 ring-baby-deep/40 shadow-sm" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{line.name}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                      <span className="badge">{payerLabel(line.payer)}</span>
                      <span className="num text-muted">{money(line.unitValue)} / un.</span>
                    </p>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2">
                    <div className="stepper">
                      <button
                        type="button"
                        disabled={!editable || quantity <= 0}
                        onClick={() =>
                          setQty((prev) => ({
                            ...prev,
                            [line.movementId]: Math.max(0, quantity - 1),
                          }))
                        }
                        aria-label={`Menos ${line.name}`}
                      >
                        −
                      </button>
                      <input
                        className="num"
                        inputMode="numeric"
                        aria-label={`Quantidade de ${line.name}`}
                        value={quantity}
                        disabled={!editable}
                        onChange={(event) => {
                          const next = Math.max(
                            0,
                            Math.floor(Number(event.target.value.replace(/\D/g, "")) || 0),
                          );
                          setQty((prev) => ({ ...prev, [line.movementId]: next }));
                        }}
                      />
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() =>
                          setQty((prev) => ({ ...prev, [line.movementId]: quantity + 1 }))
                        }
                        aria-label={`Mais ${line.name}`}
                      >
                        +
                      </button>
                    </div>
                    <p className="num min-w-20 text-right text-base font-semibold">
                      {money(lineTotal)}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      <section className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm text-muted">Total a remunerar</p>
          <p className="num text-2xl font-semibold">{money(totals.earnings)}</p>
          <p className="hint">
            BAI {money(totals.byPayer.BAI)} · AB {money(totals.byPayer.AB)} · BAI / AB{" "}
            {money(totals.byPayer.MISTO)}
          </p>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={save.isPending}
              onClick={() => save.mutate(false)}
            >
              Guardar rascunho
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={save.isPending}
              onClick={() => save.mutate(true)}
            >
              Enviar relatório
            </button>
          </div>
        )}
      </section>

      {sentTo && (
        <section className="card p-4">
          <p className="font-semibold">Relatório pronto para o receptor.</p>
          <p className="hint mt-1">
            O envio abre o seu programa de email com o resumo. O valor físico vai indicado, mas fora
            da soma.
          </p>
          <a className="btn btn-baby mt-3" href={mailto}>
            Abrir email para {sentTo}
          </a>
        </section>
      )}

      {detail &&
        (detail.status === "rascunho" ||
          (me.data?.ok && (me.data.role === "admin" || me.data.role === "supervisor"))) && (
          <button
            type="button"
            className="btn btn-ghost w-fit"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Eliminar relatório
          </button>
        )}
    </div>
  );
}

function buildMailto(input: {
  company: string;
  agent: string;
  date: string;
  email: string;
  lines: ReportLine[];
  qty: Record<string, number>;
  physicalRaw: string;
  earnings: number;
}) {
  const body = [
    input.company,
    "Relatório de movimentos",
    `Agente: ${input.agent}`,
    `Data: ${formatDate(input.date)}`,
    "",
    ...input.lines
      .filter((line) => (input.qty[line.movementId] ?? 0) > 0)
      .map((line) => {
        const quantity = input.qty[line.movementId] ?? 0;
        return `${line.name}: ${quantity} x ${money(line.unitValue)} = ${money(quantity * line.unitValue)} (${payerLabel(line.payer)})`;
      }),
    "",
    `Rendimento: ${money(input.earnings)}`,
    `Valor físico (não entra no cálculo): ${input.physicalRaw || "—"}`,
  ].join("\n");
  return `mailto:${input.email}?subject=${encodeURIComponent(`Relatório ${formatDate(input.date)} — ${input.agent}`)}&body=${encodeURIComponent(body)}`;
}
