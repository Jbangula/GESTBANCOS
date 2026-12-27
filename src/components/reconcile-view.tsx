import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cloud, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { ImportDialog } from "@/components/import-dialog";
import { NumericInput } from "@/components/numeric-input";
import {
  deleteReconciliation,
  importReconciliations,
  listAgents,
  listReports,
  listReconciliations,
  saveReconciliation,
} from "@/lib/agente/api";
import {
  cents,
  formatDate,
  formatNumericInput,
  formatWhen,
  money,
  monthStartISO,
  parseMoneyInput,
  todayISO,
} from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import { exportReconciliationsExcel, exportReconciliationsPdf } from "@/lib/agente/io";
import { reconciliationBalanceStatus, reconciliationDifference } from "@/lib/agente/reconciliation-balance";
import type { Permission, Reconciliation } from "@/lib/agente/types";

export function ReconcileView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const hasPermission = (permission: Permission) =>
    me.data?.ok === true && (me.data.role === "admin" || me.data.permissions.includes(permission));
  const canEdit = hasPermission("editReconciliations");
  const canDelete = hasPermission("deleteReconciliations");
  const canManageDocuments =
    me.data?.ok === true && (me.data.role === "admin" || me.data.role === "supervisor");
  const readOnly = !canEdit;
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
  const [saida, setSaida] = useState("0");
  const [justificacaoSaida, setJustificacaoSaida] = useState("");
  const [note, setNote] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const sortedAgents = useMemo(
    () =>
      [...(agents.data ?? [])].sort((a, b) =>
        a.name.trim().localeCompare(b.name.trim(), "pt", { sensitivity: "base" }),
      ),
    [agents.data],
  );
  const selectedUser =
    userId || (me.data?.ok && me.data.role === "agente" ? me.data.id : sortedAgents[0]?.id || "");
  const selectedAgent = sortedAgents.find((agent) => agent.id === selectedUser);
  const sourceReports = useQuery({
    queryKey: ["recon-report-source", selectedUser, businessDate],
    queryFn: () =>
      listReports({
        data: { from: businessDate, to: businessDate, userId: selectedUser, drafts: false },
      }),
    enabled: Boolean(selectedUser && businessDate && !editingId),
  });
  const reportPhysical =
    sourceReports.data?.find((row) => row.userId === selectedUser)?.physicalValue ?? null;
  useEffect(() => {
    if (reportPhysical != null && !mao && !editingId)
      setMao(formatNumericInput(String(reportPhysical).replace(".", ",")));
  }, [reportPhysical, mao, editingId]);
  useEffect(() => {
    if (!editingId && selectedAgent) {
      setInicial(formatNumericInput(String(selectedAgent.saldoInicial).replace(".", ",")));
    }
  }, [editingId, selectedAgent]);
  const preview = useMemo(() => {
    const valorInicial = parseMoneyInput(inicial) ?? 0;
    const valorEmMao = parseMoneyInput(mao) ?? 0;
    const valorEmConta = parseMoneyInput(conta) ?? 0;
    const saidaJustificada = parseMoneyInput(saida) ?? 0;
    const valorFinal = Math.round((valorEmMao + valorEmConta - saidaJustificada) * 100) / 100;
    return {
      valorInicial,
      valorEmMao,
      valorEmConta,
      saidaJustificada,
      valorFinal,
      balanced: cents(valorInicial) === cents(valorFinal),
      difference: reconciliationDifference(valorInicial, valorFinal),
      ready:
        parseMoneyInput(inicial) != null &&
        parseMoneyInput(mao) != null &&
        parseMoneyInput(conta) != null &&
        parseMoneyInput(saida) != null,
    };
  }, [inicial, mao, conta, saida]);
  const list = useQuery({
    queryKey: ["recon", from, to, filterUser],
    queryFn: () => listReconciliations({ data: { from, to, userId: filterUser } }),
    refetchInterval: 8000,
    enabled: me.data?.ok === true,
  });
  const rows = useMemo(
    () =>
      [...(list.data ?? [])].sort((a, b) => {
        const byDate = b.businessDate.localeCompare(a.businessDate);
        if (byDate !== 0) return byDate;
        const byName = a.agentName.trim().localeCompare(b.agentName.trim(), "pt", { sensitivity: "base" });
        if (byName !== 0) return byName;
        const timeA = new Date(a.updatedAt).getTime() || 0;
        const timeB = new Date(b.updatedAt).getTime() || 0;
        return timeB - timeA;
      }),
    [list.data],
  );
  const totals = rows.reduce(
    (sum, row) => ({
      inicial: sum.inicial + row.valorInicial,
      mao: sum.mao + row.valorEmMao,
      conta: sum.conta + row.valorEmConta,
      saida: sum.saida + row.saidaJustificada,
      final: sum.final + row.valorFinal,
    }),
    { inicial: 0, mao: 0, conta: 0, saida: 0, final: 0 },
  );
  const resetForm = () => {
    setEditingId(null);
    setBusinessDate(todayISO());
    setInicial("");
    setMao("");
    setConta("");
    setSaida("0");
    setJustificacaoSaida("");
    setNote("");
  };
  const editRow = (row: Reconciliation) => {
    setEditingId(row.id);
    setUserId(row.userId);
    setBusinessDate(row.businessDate);
    setInicial(formatNumericInput(String(row.valorInicial).replace(".", ",")));
    setMao(formatNumericInput(String(row.valorEmMao).replace(".", ",")));
    setConta(formatNumericInput(String(row.valorEmConta).replace(".", ",")));
    setSaida(formatNumericInput(String(row.saidaJustificada).replace(".", ",")));
    setJustificacaoSaida(row.justificacaoSaida);
    setNote(row.note);
  };
  const save = useMutation({
    mutationFn: () =>
      saveReconciliation({
        data: {
          userId: selectedUser,
          businessDate,
          valorInicial: preview.valorInicial,
          valorEmMao: preview.valorEmMao,
          valorEmConta: preview.valorEmConta,
          saidaJustificada: preview.saidaJustificada,
          justificacaoSaida,
          note,
        },
      }),
    onSuccess: async (result) => {
      if (result.negativeBalanceNotified) {
        toast.warning("Saldo negativo detectado. Notificação enviada ao agente e supervisores.");
      } else {
        toast.success(
          preview.balanced ? "Reconciliação equilibrada." : "Reconciliação guardada com diferença.",
        );
      }
      resetForm();
      await queryClient.invalidateQueries({ queryKey: ["recon"] });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const importMut = useMutation({
    mutationFn: importReconciliations,
    onSuccess: async (result) => {
      setImportOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["recon"] });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      if (result.negativeCount > 0) {
        toast.warning(
          `${result.imported} reconciliação(ões) importada(s). ${result.negativeCount} alerta(s) de saldo negativo enviado(s).`,
        );
      } else {
        toast.success(`${result.imported} reconciliação(ões) importada(s).`);
      }
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteReconciliation({ data: id }),
    onSuccess: async () => {
      toast.success("Reconciliação eliminada.");
      await queryClient.invalidateQueries({ queryKey: ["recon"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });
  return (
    <div className="grid gap-5">
      <header>
        <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">FECHO</p>
        <h1 className="text-3xl sm:text-4xl">
          {me.data?.ok && me.data.role === "agente" ? "A minha reconciliação" : "Reconciliação"}
        </h1>
        <p className="hint mt-1">
          {readOnly
            ? "Os seus valores são visíveis em modo só leitura. Não tem permissão para editar reconciliações."
            : "O valor final é em mão + em conta − saída justificada. Pode editar reconciliações conforme a sua permissão."}
        </p>
      </header>
      {!readOnly && (
        <section className="card grid gap-4 p-4 lg:grid-cols-2">
          <label>
            <span className="label">Utilizador</span>
            <select
              className="select"
              value={selectedUser}
              onChange={(event) => setUserId(event.target.value)}
              disabled={me.data?.ok === true && me.data.role === "agente"}
            >
              {(me.data?.ok && me.data.role === "agente"
                ? [
                    {
                      id: me.data.id,
                      name: me.data.name,
                      saldoInicial: selectedAgent?.saldoInicial ?? 0,
                    },
                  ]
                : sortedAgents
              ).map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
            {selectedAgent && (selectedAgent.accountNumber || selectedAgent.agentPost) && (
              <span className="hint">
                {[selectedAgent.accountNumber ? `Conta: ${selectedAgent.accountNumber}` : "", selectedAgent.agentPost ? `Posto: ${selectedAgent.agentPost}` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </label>
          <label>
            <span className="label">Data</span>
            <input
              className="field"
              type="date"
              value={businessDate}
              onChange={(event) => setBusinessDate(event.target.value)}
            />
          </label>
          <label>
            <span className="label">Saldo inicial</span>
            <NumericInput
              className="field num"
              value={inicial}
              onValueChange={setInicial}
              placeholder="0,00"
            />
            {!editingId && selectedAgent && (
              <span className="hint">
                Pré-preenchido do perfil: {money(selectedAgent.saldoInicial)}. Pode ser editado.
              </span>
            )}
          </label>
          <label>
            <span className="label">Valor em mão</span>
            <NumericInput
              className="field num"
              value={mao}
              onValueChange={setMao}
              placeholder="0,00"
            />
            {reportPhysical != null && (
              <span className="hint">
                Pré-preenchido do relatório enviado: {money(reportPhysical)}. Pode ser editado.
              </span>
            )}
          </label>
          <label>
            <span className="label">Valor em conta</span>
            <NumericInput
              className="field num"
              value={conta}
              onValueChange={setConta}
              placeholder="0,00"
            />
          </label>
          <label>
            <span className="label">Saída justificada</span>
            <NumericInput
              className="field num"
              value={saida}
              onValueChange={setSaida}
              placeholder="0,00"
            />
          </label>
          <label>
            <span className="label">Justificação da saída</span>
            <input
              className="field"
              value={justificacaoSaida}
              onChange={(event) => setJustificacaoSaida(event.target.value)}
              placeholder="Opcional"
            />
          </label>
          <label>
            <span className="label">Nota</span>
            <input
              className="field"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="rounded-2xl bg-canvas p-4 lg:col-span-2">
            <p className="text-sm">{editingId ? "A editar reconciliação" : "Nova reconciliação"}</p>
            <p className="num mt-1 text-3xl font-semibold">{money(preview.valorFinal)}</p>
            <p className={`mt-2 font-semibold ${!preview.ready || preview.balanced ? "" : preview.difference > 0 ? "text-green-700" : "text-red-700"}`}>
              {preview.ready
                ? reconciliationBalanceStatus(preview.difference) === "balanced"
                  ? "Equilibrado."
                  : `${differenceLabel(preview.difference)}.`
                : "Preencha os valores."}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary mt-4"
                disabled={!preview.ready || !selectedUser || save.isPending}
                onClick={() => save.mutate()}
              >
                {editingId ? "Guardar alterações" : "Guardar reconciliação"}
              </button>
              {editingId && (
                <button type="button" className="btn btn-ghost mt-4" onClick={resetForm}>
                  Cancelar
                </button>
              )}
            </div>
          </div>
        </section>
      )}
      <section className="card p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label>
            <span className="label">De</span>
            <input
              className="field"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label>
            <span className="label">Até</span>
            <input
              className="field"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          <label>
            <span className="label">Agente</span>
            <select
              className="select"
              value={filterUser}
              onChange={(event) => setFilterUser(event.target.value)}
            >
              <option value="all">Todos</option>
              {sortedAgents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {canManageDocuments && (
          <div className="mt-4 flex flex-wrap gap-2">
            {canEdit && (
              <button type="button" className="btn btn-ghost" onClick={() => setImportOpen(true)}>
                <Upload size={16} />
                Importar (Excel / PDF)
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              disabled={rows.length === 0}
              onClick={() => exportReconciliationsExcel(rows)}
            >
              <Download size={16} />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={rows.length === 0}
              onClick={() => exportReconciliationsPdf(rows)}
            >
              <Download size={16} />
              PDF (.pdf)
            </button>
            <Link to="/workspace" className="btn btn-ghost">
              <Cloud size={16} />
              Google Workspace
            </Link>
          </div>
        )}
        {list.isError && <p className="mt-3 text-sm">{errorText(list.error)}</p>}
        <ReconciliationTable
          rows={rows}
          totals={totals}
          readOnly={readOnly}
          onEdit={canEdit ? editRow : undefined}
          onDelete={canDelete ? (id) => remove.mutate(id) : undefined}
          deleting={remove.isPending}
        />
      </section>
      {canManageDocuments && canEdit && (
        <ImportDialog
          open={importOpen}
          mode="reconciliations"
          busy={importMut.isPending}
          onClose={() => setImportOpen(false)}
          onImportRecons={(importedRows) => importMut.mutate({ data: importedRows })}
        />
      )}
    </div>
  );
}

function ReconciliationTable({
  rows,
  totals,
  readOnly = false,
  onEdit,
  onDelete,
  deleting = false,
}: {
  rows: Reconciliation[];
  totals: { inicial: number; mao: number; conta: number; saida: number; final: number };
  readOnly?: boolean;
  onEdit?: (row: Reconciliation) => void;
  onDelete?: (id: string) => void;
  deleting?: boolean;
}) {
  const canAct = !readOnly && (onEdit || onDelete);
  return (
    <div className="table-wrap mt-4">
      <table className="data">
        <thead>
          <tr>
            <th>Data</th>
            <th>Agente</th>
            <th>Inicial</th>
            <th>Em mão</th>
            <th>Em conta</th>
            <th>Saída justificada</th>
            <th>Final</th>
            <th>Estado</th>
            {canAct && <th>Acções</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="num whitespace-nowrap">
                {formatDate(row.businessDate)}
                <p className="hint">{formatWhen(row.updatedAt)}</p>
              </td>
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
              <td className="num">{money(row.valorInicial)}</td>
              <td className="num">{money(row.valorEmMao)}</td>
              <td className="num">{money(row.valorEmConta)}</td>
              <td className="num" title={row.justificacaoSaida || undefined}>
                {money(row.saidaJustificada)}
              </td>
              <td className={`num font-semibold ${row.balanced ? "" : reconciliationBalanceStatus(row.difference) === "positive" ? "text-green-700" : "text-red-700"}`}>{money(row.valorFinal)}</td>
              <td>
                <span className={row.balanced ? "" : `inline-flex rounded-full px-2 py-1 text-sm font-semibold ${reconciliationBalanceStatus(row.difference) === "positive" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {reconciliationBalanceStatus(row.difference) === "balanced" ? "Equilibrado" : differenceLabel(row.difference)}
                </span>
              </td>
              {canAct && (
                <td className="flex gap-2">
                  <>
                    {onEdit && (
                      <button type="button" className="btn btn-ghost" onClick={() => onEdit(row)}>
                        Editar
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={deleting}
                        onClick={() => onDelete(row.id)}
                      >
                        Eliminar
                      </button>
                    )}
                  </>
                </td>
              )}
            </tr>
          ))}
          {rows.length > 0 && (
            <tr className="font-semibold">
              <td colSpan={2}>Totais do período</td>
              <td className="num">{money(totals.inicial)}</td>
              <td className="num">{money(totals.mao)}</td>
              <td className="num">{money(totals.conta)}</td>
              <td className="num">{money(totals.saida)}</td>
              <td className="num">{money(totals.final)}</td>
              <td colSpan={canAct ? 2 : 1} />
            </tr>
          )}
          {rows.length === 0 && (
            <tr>
              <td colSpan={canAct ? 9 : 8} className="hint">
                Ainda sem fechos neste período.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function differenceLabel(difference: number): string {
  return reconciliationBalanceStatus(difference) === "positive"
    ? `Saldo positivo: +${money(Math.abs(difference))}`
    : `Saldo negativo: ${money(difference)}`;
}
