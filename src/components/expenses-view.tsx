import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NumericInput } from "@/components/numeric-input";
import {
  deleteExpense,
  listAgents,
  listExpenses,
  saveExpense,
} from "@/lib/agente/api";
import {
  formatDate,
  formatNumericInput,
  formatWhen,
  money,
  monthStartISO,
  parseMoneyInput,
  todayISO,
} from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { Expense } from "@/lib/agente/types";
import { exportExpensesExcel, exportExpensesPdf } from "@/lib/agente/io";

export function ExpensesView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const role = me.data?.ok ? me.data.role : "agente";
  const canManageDocuments = role === "admin" || role === "supervisor";

  const agents = useQuery({
    queryKey: ["agents"],
    queryFn: () => listAgents(),
    enabled: me.data?.ok === true && role !== "agente",
  });

  const sortedAgents = useMemo(
    () =>
      [...(agents.data ?? [])].sort((a, b) =>
        a.name.trim().localeCompare(b.name.trim(), "pt", { sensitivity: "base" }),
      ),
    [agents.data],
  );

  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());

  const [agentName, setAgentName] = useState(me.data?.ok ? me.data.name : "");
  const [businessDate, setBusinessDate] = useState(todayISO());
  const [accountNumber, setAccountNumber] = useState("");
  const [description, setDescription] = useState("");
  const [amountRaw, setAmountRaw] = useState("");
  const [note, setNote] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ["expenses", from, to],
    queryFn: () => listExpenses({ data: { from, to } }),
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

  const totalAmount = rows.reduce((sum, row) => sum + row.amount, 0);

  const resetForm = () => {
    setEditingId(null);
    setBusinessDate(todayISO());
    setAgentName(me.data?.ok ? me.data.name : "");
    setAccountNumber("");
    setDescription("");
    setAmountRaw("");
    setNote("");
  };

  const editRow = (row: Expense) => {
    setEditingId(row.id);
    setAgentName(row.agentName);
    setBusinessDate(row.businessDate);
    setAccountNumber(row.accountNumber);
    setDescription(row.description);
    setAmountRaw(formatNumericInput(String(row.amount).replace(".", ",")));
    setNote(row.note);
  };

  const save = useMutation({
    mutationFn: () =>
      saveExpense({
        data: {
          id: editingId ?? undefined,
          agentName: agentName.trim() || "Desconhecido",
          businessDate,
          accountNumber,
          description,
          amount: parseMoneyInput(amountRaw) ?? 0,
          note,
        },
      }),
    onSuccess: async () => {
      toast.success(editingId ? "Despesa actualizada." : "Despesa registada com sucesso.");
      resetForm();
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteExpense({ data: id }),
    onSuccess: async () => {
      toast.success("Despesa eliminada.");
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const amountNumber = parseMoneyInput(amountRaw) ?? 0;
  const ready = Boolean(description.trim() && amountNumber > 0 && agentName.trim() && businessDate);

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Receipt size={24} className="text-baby-deep" />
            <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">FINANÇAS</p>
          </div>
          <h1 className="text-3xl sm:text-4xl">Despesas</h1>
          <p className="hint mt-1">
            Registe e controle as despesas operacionais indicando a conta de retirada, descrição, valor e quem fez (qualquer nome livre).
          </p>
        </div>
      </header>

      <section className="card grid gap-4 p-4 lg:grid-cols-2">
        <h2 className="text-lg font-semibold lg:col-span-2">
          {editingId ? "Editar despesa" : "Registar nova despesa"}
        </h2>
        <label>
          <span className="label">Quem fez</span>
          <input
            className="field"
            type="text"
            list="team-agents-list"
            value={agentName}
            onChange={(event) => setAgentName(event.target.value)}
            placeholder="Nome de quem fez (ex: João Silva, Agente X...)"
          />
          <datalist id="team-agents-list">
            {sortedAgents.map((agent) => (
              <option key={agent.id} value={agent.name} />
            ))}
          </datalist>
          <span className="hint">Pode escrever qualquer nome livremente.</span>
        </label>
        <label>
          <span className="label">Data da despesa</span>
          <input
            className="field"
            type="date"
            value={businessDate}
            onChange={(event) => setBusinessDate(event.target.value)}
          />
        </label>
        <label>
          <span className="label">Número da conta onde foi retirado</span>
          <input
            className="field font-mono"
            type="text"
            value={accountNumber}
            onChange={(event) => setAccountNumber(event.target.value)}
            placeholder="Ex: 000123456789"
          />
        </label>
        <label>
          <span className="label">Valor da despesa (Kz)</span>
          <NumericInput
            className="field num"
            value={amountRaw}
            onValueChange={setAmountRaw}
            placeholder="0,00"
          />
        </label>
        <label className="lg:col-span-2">
          <span className="label">Descrição da despesa</span>
          <input
            className="field"
            type="text"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Ex: Compra de material de escritório, transporte, manutenção..."
          />
        </label>
        <label className="lg:col-span-2">
          <span className="label">Observação (opcional)</span>
          <input
            className="field"
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Detalhes adicionais ou recibo n.º"
          />
        </label>

        <div className="flex flex-wrap items-center gap-2 lg:col-span-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!ready || save.isPending}
            onClick={() => save.mutate()}
          >
            <Plus size={16} />
            {editingId ? "Guardar alterações" : "Registar despesa"}
          </button>
          {editingId && (
            <button type="button" className="btn btn-ghost" onClick={resetForm}>
              Cancelar
            </button>
          )}
        </div>
      </section>

      <section className="card p-4">
        <div className="grid gap-3 sm:grid-cols-2">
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
        </div>

        {canManageDocuments && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={rows.length === 0}
              onClick={() => exportExpensesExcel(rows)}
            >
              <Download size={16} />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={rows.length === 0}
              onClick={() => exportExpensesPdf(rows)}
            >
              <Download size={16} />
              PDF (.pdf)
            </button>
          </div>
        )}

        {list.isError && <p className="mt-3 text-sm">{errorText(list.error)}</p>}

        <div className="table-wrap mt-4">
          <table className="data">
            <thead>
              <tr>
                <th>Data</th>
                <th>Quem fez</th>
                <th>N.º de conta</th>
                <th>Descrição da despesa</th>
                <th>Valor</th>
                <th>Observação</th>
                <th>Acções</th>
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
                    <div className="font-semibold">{row.agentName}</div>
                  </td>
                  <td className="font-mono">{row.accountNumber || "—"}</td>
                  <td>
                    <div className="font-semibold">{row.description}</div>
                  </td>
                  <td className="num font-semibold text-red-700">{money(row.amount)}</td>
                  <td>{row.note || "—"}</td>
                  <td className="flex gap-2">
                    <button
                      type="button"
                      className="btn btn-ghost text-xs"
                      onClick={() => editRow(row)}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost text-xs text-red-700 hover:bg-red-50"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(row.id)}
                    >
                      <Trash2 size={14} />
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
              {rows.length > 0 && (
                <tr className="font-semibold">
                  <td colSpan={4}>Totais do período</td>
                  <td className="num text-red-700">{money(totalAmount)}</td>
                  <td colSpan={2} />
                </tr>
              )}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="hint">
                    Nenhuma despesa registada neste período.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
