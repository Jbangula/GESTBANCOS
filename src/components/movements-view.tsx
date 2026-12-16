import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { deleteMovement, listMovements, saveMovement, setMovementActive } from "@/lib/agente/api";
import { formatNumericInput, money, parseMoneyInput, payerLabel } from "@/lib/agente/format";
import { NumericInput } from "@/components/numeric-input";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { Payer } from "@/lib/agente/types";

export function MovementsView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const movements = useQuery({
    queryKey: ["movements", "all"],
    queryFn: () => listMovements({ data: true }),
    enabled:
      me.data?.ok === true &&
      (me.data.role === "admin" || me.data.permissions.includes("manageMovements")),
  });
  const [name, setName] = useState("");
  const [groupName, setGroupName] = useState("Outros");
  const [payer, setPayer] = useState<Payer>("AB");
  const [unit, setUnit] = useState("200");

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["movements"] });
  const create = useMutation({
    mutationFn: () =>
      saveMovement({
        data: {
          name,
          groupName,
          payer,
          unitValue: parseMoneyInput(unit) ?? 0,
        },
      }),
    onSuccess: async () => {
      setName("");
      toast.success("Movimento adicionado. O valor aplica-se aos próximos relatórios.");
      await refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  if (me.data?.ok && me.data.role !== "admin" && !me.data.permissions.includes("manageMovements")) {
    return (
      <article className="card p-6">
        <h1 className="text-3xl">Tabela reservada</h1>
        <p className="hint mt-2">Só o administrador altera movimentos e valores.</p>
      </article>
    );
  }

  return (
    <div className="grid gap-5">
      <header>
        <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">TARIFÁRIO</p>
        <h1 className="text-3xl sm:text-4xl">Movimentos</h1>
        <p className="hint mt-1">
          Cada quantidade multiplica este valor. O histórico enviado mantém o preço da altura.
        </p>
      </header>
      <section className="card grid gap-3 p-4 md:grid-cols-4">
        <label className="md:col-span-2">
          <span className="label">Novo movimento</span>
          <input
            className="field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nome da operação"
          />
        </label>
        <label>
          <span className="label">Grupo</span>
          <input
            className="field"
            value={groupName}
            onChange={(event) => setGroupName(event.target.value)}
          />
        </label>
        <label>
          <span className="label">Valor (Kz)</span>
          <NumericInput
            className="field num"
            value={unit}
            onValueChange={setUnit}
          />
        </label>
        <label>
          <span className="label">Pago por</span>
          <select
            className="select"
            value={payer}
            onChange={(event) => setPayer(event.target.value as Payer)}
          >
            <option value="BAI">BAI</option>
            <option value="AB">AB</option>
            <option value="MISTO">BAI / AB</option>
          </select>
        </label>
        <div className="md:col-span-3 md:self-end">
          <button
            type="button"
            className="btn btn-primary"
            disabled={create.isPending}
            onClick={() => create.mutate()}
          >
            Adicionar movimento
          </button>
        </div>
      </section>
      {movements.isError && <p className="card p-4">{errorText(movements.error)}</p>}
      <article className="card p-2 sm:p-4">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Movimento</th>
                <th>Pago por</th>
                <th>Valor</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {(movements.data ?? []).map((movement) => (
                <MovementRow key={movement.id} movement={movement} onChanged={refresh} />
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
}

function MovementRow({
  movement,
  onChanged,
}: {
  movement: {
    id: string;
    name: string;
    groupName: string;
    payer: Payer;
    unitValue: number;
    active: boolean;
  };
  onChanged: () => Promise<void>;
}) {
  const [unit, setUnit] = useState(formatNumericInput(String(movement.unitValue).replace(".", ",")));
  const [name, setName] = useState(movement.name);
  const save = useMutation({
    mutationFn: () =>
      saveMovement({
        data: {
          id: movement.id,
          name,
          groupName: movement.groupName,
          payer: movement.payer,
          unitValue: parseMoneyInput(unit) ?? 0,
        },
      }),
    onSuccess: async () => {
      toast.success("Valor actualizado.");
      await onChanged();
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const toggle = useMutation({
    mutationFn: () => setMovementActive({ data: { id: movement.id, active: !movement.active } }),
    onSuccess: onChanged,
    onError: (error) => toast.error(errorText(error)),
  });
  const remove = useMutation({
    mutationFn: () => deleteMovement({ data: movement.id }),
    onSuccess: async () => {
      toast.success("Movimento eliminado.");
      await onChanged();
    },
    onError: (error) => toast.error(errorText(error)),
  });
  return (
    <tr className={movement.active ? "" : "opacity-60"}>
      <td>
        <input className="field" value={name} onChange={(event) => setName(event.target.value)} />
        <p className="hint mt-1">{movement.groupName}</p>
      </td>
      <td>
        <span className="badge">{payerLabel(movement.payer)}</span>
      </td>
      <td>
        <NumericInput
          className="field num w-28"
          value={unit}
          onValueChange={setUnit}
          aria-label={`Valor de ${movement.name}`}
        />
      </td>
      <td>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            Guardar
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => toggle.mutate()}>
            {movement.active ? "Arquivar" : "Activar"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => remove.mutate()}>
            Eliminar
          </button>
        </div>
        <p className="hint mt-1">Actual: {money(movement.unitValue)}</p>
      </td>
    </tr>
  );
}
