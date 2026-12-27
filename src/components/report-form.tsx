import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  deleteReport,
  deleteReportPhoto,
  listAgents,
  saveReport,
  saveReportPhoto,
} from "@/lib/agente/api";
import { formatDate, formatNumericInput, formatWhen, money, payerLabel, todayISO } from "@/lib/agente/format";
import { NumericInput } from "@/components/numeric-input";
import { errorText, useMe } from "@/lib/agente/hooks";
import { compressPhotoFile } from "@/lib/agente/photos";
import type { ReportDetail, ReportLine, ReportPhoto, ReportPhotoInput } from "@/lib/agente/types";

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
    detail?.physicalValue == null ? "" : formatNumericInput(String(detail.physicalValue).replace(".", ",")),
  );
  const [note, setNote] = useState(detail?.note ?? "");
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(lines.map((line) => [line.movementId, line.quantity])),
  );
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [savedPhotos, setSavedPhotos] = useState<ReportPhoto[]>(detail?.photos ?? []);
  const [pendingPhotos, setPendingPhotos] = useState<ReportPhotoInput[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setSavedPhotos(detail?.photos ?? []);
  }, [detail?.photos]);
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
          photos: detail ? [] : pendingPhotos,
        },
      }),
    onSuccess: async (result, submit) => {
      setPendingPhotos([]);
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      if (submit) {
        await queryClient.invalidateQueries({ queryKey: ["notifications"] });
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

  const handlePhotoFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const totalNow = savedPhotos.length + pendingPhotos.length;
    if (totalNow >= 5) {
      toast.error("Limite de 5 fotos por relatório.");
      return;
    }
    setPhotoBusy(true);
    try {
      const files = Array.from(fileList).slice(0, 5 - totalNow);
      for (const file of files) {
        const compressed = await compressPhotoFile(file);
        if (detail?.id) {
          const uploaded = await saveReportPhoto({
            data: { reportId: detail.id, photo: compressed },
          });
          setSavedPhotos((prev) => [...prev, uploaded]);
        } else {
          setPendingPhotos((prev) => [...prev, compressed]);
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      toast.success(files.length === 1 ? "Foto anexada." : `${files.length} fotos anexadas.`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setPhotoBusy(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const handleRemoveSavedPhoto = async (photoId: string) => {
    if (!detail?.id) return;
    setPhotoBusy(true);
    try {
      await deleteReportPhoto({ data: { reportId: detail.id, photoId } });
      setSavedPhotos((prev) => prev.filter((p) => p.id !== photoId));
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      toast.success("Foto removida.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setPhotoBusy(false);
    }
  };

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
        accountNumber: detail?.accountNumber ?? selectedAgent?.accountNumber ?? "",
        agentPost: detail?.agentPost ?? selectedAgent?.agentPost ?? "",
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
              {detail.agentName}
              {detail.accountNumber ? ` · Conta: ${detail.accountNumber}` : ""}
              {detail.agentPost ? ` · ${detail.agentPost}` : ""}
              {" · "}
              {detail.status === "enviado" ? "Enviado" : "Rascunho"}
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
            <span className="hint">
              O relatório ficará registado em nome do agente escolhido.
              {selectedAgent && (selectedAgent.accountNumber || selectedAgent.agentPost) && (
                <>
                  {" "}
                  {[selectedAgent.accountNumber ? `Conta: ${selectedAgent.accountNumber}` : "", selectedAgent.agentPost ? `Posto: ${selectedAgent.agentPost}` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </>
              )}
            </span>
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
          <NumericInput
            className="field num"
            inputMode="decimal"
            placeholder="0,00"
            value={physicalRaw}
            disabled={!editable}
            onValueChange={setPhysicalRaw}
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

      <section className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg">Fotos / Comprovativos (opcional)</h2>
            <p className="hint">
              Pode anexar até 5 imagens (JPG, PNG ou WebP, máx. 2 MB cada). Não é obrigatório para enviar o relatório.
            </p>
          </div>
          {editable && savedPhotos.length + pendingPhotos.length < 5 && (
            <>
              <input
                ref={photoInputRef}
                id="report-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                disabled={photoBusy}
                onChange={(event) => void handlePhotoFiles(event.target.files)}
              />
              <label htmlFor="report-photo-input" className="btn btn-ghost cursor-pointer">
                <Camera size={16} />
                {photoBusy ? "A processar…" : "Adicionar foto"}
              </label>
            </>
          )}
        </div>
        {savedPhotos.length === 0 && pendingPhotos.length === 0 ? (
          <p className="hint mt-3">Nenhuma foto anexada.</p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {savedPhotos.map((photo) => (
              <div key={photo.id} className="group relative overflow-hidden rounded-xl border border-line bg-canvas">
                <button
                  type="button"
                  className="block w-full"
                  onClick={() => setLightboxUrl(photo.dataUrl)}
                  aria-label={`Ver ${photo.fileName}`}
                >
                  <img
                    src={photo.dataUrl}
                    alt={photo.fileName}
                    className="h-28 w-full object-cover"
                  />
                </button>
                <p className="truncate px-2 py-1 text-xs text-muted">{photo.fileName}</p>
                {editable && (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => void handleRemoveSavedPhoto(photo.id)}
                    aria-label={`Remover ${photo.fileName}`}
                    className="absolute right-1.5 top-1.5 rounded-full bg-black/65 p-1.5 text-white hover:bg-red-700"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
            {pendingPhotos.map((photo, idx) => (
              <div
                key={`${photo.fileName}-${idx}`}
                className="relative overflow-hidden rounded-xl border border-dashed border-baby-deep bg-canvas"
              >
                <button
                  type="button"
                  className="block w-full"
                  onClick={() => setLightboxUrl(photo.dataUrl)}
                  aria-label={`Ver ${photo.fileName}`}
                >
                  <img
                    src={photo.dataUrl}
                    alt={photo.fileName}
                    className="h-28 w-full object-cover"
                  />
                </button>
                <p className="truncate px-2 py-1 text-xs text-muted">{photo.fileName}</p>
                <button
                  type="button"
                  onClick={() => setPendingPhotos((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`Remover ${photo.fileName}`}
                  className="absolute right-1.5 top-1.5 rounded-full bg-black/65 p-1.5 text-white hover:bg-red-700"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            aria-label="Fechar imagem"
            className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-navy"
            onClick={() => setLightboxUrl(null)}
          >
            <X size={20} />
          </button>
          <img
            src={lightboxUrl}
            alt="Pré-visualização do comprovativo"
            className="max-h-[88vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}

      {groups.map(([group, groupLines]) => {
        const groupCount = groupLines.reduce((sum, line) => sum + (qty[line.movementId] ?? 0), 0);
        const groupTotal = groupLines.reduce(
          (sum, line) => sum + (qty[line.movementId] ?? 0) * line.unitValue,
          0,
        );
        return (
          <section key={group} className="card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg">{group}</h2>
              <p className="hint num">
                {groupCount} mov. · <span className="font-semibold text-ink">{money(groupTotal)}</span>
              </p>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {groupLines.map((line) => {
                const quantity = qty[line.movementId] ?? 0;
                const active = quantity > 0;
                return (
                  <div
                    key={line.movementId}
                    className={`flex h-full flex-col justify-between gap-3 rounded-2xl border p-3.5 transition-colors ${
                      active
                        ? "border-baby-deep bg-chip/45"
                        : "border-line bg-canvas/55"
                    }`}
                  >
                    <div className="grid gap-1.5">
                      <p className="font-semibold leading-snug">{line.name}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="badge">{payerLabel(line.payer)}</span>
                        <span className="hint num">{money(line.unitValue)} / mov.</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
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
                        <NumericInput
                          className="num"
                          allowDecimals={false}
                          aria-label={`Quantidade de ${line.name}`}
                          value={String(quantity)}
                          disabled={!editable}
                          onValueChange={(input) => {
                            const next = Math.max(
                              0,
                              Math.floor(Number(input.replace(/\D/g, "")) || 0),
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
                      <p
                        className={`num text-right text-sm font-semibold ${
                          active ? "text-ink" : "text-muted"
                        }`}
                      >
                        {money(quantity * line.unitValue)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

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
  accountNumber: string;
  agentPost: string;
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
    ...(input.accountNumber ? [`N.º de conta: ${input.accountNumber}`] : []),
    ...(input.agentPost ? [`Posto: ${input.agentPost}`] : []),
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
