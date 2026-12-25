import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  createMember,
  deleteMember,
  listTeam,
  resetMemberPassword,
  updateMember,
} from "@/lib/agente/api";
import { formatNumericInput, parseMoneyInput, roleLabel } from "@/lib/agente/format";
import { NumericInput } from "@/components/numeric-input";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { Permission, Role, TeamMember } from "@/lib/agente/types";

const permissionOptions: { value: Permission; label: string }[] = [
  { value: "editReports", label: "Editar relatórios" },
  { value: "deleteReports", label: "Eliminar relatórios" },
  { value: "editReconciliations", label: "Editar reconciliações" },
  { value: "deleteReconciliations", label: "Eliminar reconciliações" },
  { value: "manageMovements", label: "Gerir movimentos" },
  { value: "manageTeam", label: "Gerir equipa" },
];

function PermissionFields({
  permissions,
  setPermissions,
}: {
  permissions: Permission[];
  setPermissions: (value: Permission[]) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <p className="label sm:col-span-2">Permissões</p>
      {permissionOptions.map((option) => (
        <label key={option.value} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={permissions.includes(option.value)}
            onChange={(event) =>
              setPermissions(
                event.target.checked
                  ? [...permissions, option.value]
                  : permissions.filter((value) => value !== option.value),
              )
            }
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
function AccessFields({
  start,
  end,
  days,
  setStart,
  setEnd,
  setDays,
}: {
  start: string;
  end: string;
  days: string;
  setStart: (v: string) => void;
  setEnd: (v: string) => void;
  setDays: (v: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label>
        <span className="label">Hora de início</span>
        <input
          className="field"
          type="time"
          value={start}
          onChange={(event) => setStart(event.target.value)}
        />
      </label>
      <label>
        <span className="label">Hora de fim</span>
        <input
          className="field"
          type="time"
          value={end}
          onChange={(event) => setEnd(event.target.value)}
        />
      </label>
      <label>
        <span className="label">Dias</span>
        <input
          className="field"
          value={days}
          onChange={(event) => setDays(event.target.value)}
          placeholder="1,2,3,4,5,6,7"
        />
        <span className="hint">Vazio significa todos.</span>
      </label>
    </div>
  );
}

export function TeamView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const canManage =
    me.data?.ok === true &&
    (me.data.role === "admin" || me.data.permissions.includes("manageTeam"));
  const team = useQuery({
    queryKey: ["team"],
    queryFn: () => listTeam(),
    refetchInterval: 8000,
    enabled: canManage,
  });
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("supervisor");
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [accessStart, setAccessStart] = useState("");
  const [accessEnd, setAccessEnd] = useState("");
  const [accessDays, setAccessDays] = useState("");
  const [saldoInicial, setSaldoInicial] = useState("0");
  const [accountNumber, setAccountNumber] = useState("");
  const [agentPost, setAgentPost] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["team"] });
  const create = useMutation({
    mutationFn: () =>
      createMember({
        data: {
          name,
          username,
          email,
          password,
          role,
          permissions,
          accessStart: accessStart || null,
          accessEnd: accessEnd || null,
          accessDays,
          saldoInicial: parseMoneyInput(saldoInicial) ?? 0,
          accountNumber,
          agentPost,
        },
      }),
    onSuccess: async () => {
      setName("");
      setUsername("");
      setEmail("");
      setPassword("");
      setPermissions([]);
      setAccessStart("");
      setAccessEnd("");
      setAccessDays("");
      setSaldoInicial("0");
      setAccountNumber("");
      setAgentPost("");
      toast.success("Utilizador criado. Já pode entrar com o email e a palavra-passe.");
      await refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });
  if (!canManage || !me.data?.ok)
    return (
      <article className="card p-6">
        <h1 className="text-3xl">Equipa reservada</h1>
        <p className="hint mt-2">Não tem permissão para gerir a equipa.</p>
      </article>
    );
  const profile = me.data;
  const isPrincipal = profile.isPrincipal;
  return (
    <div className="grid gap-5">
      <header>
        <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">ACESSOS</p>
        <h1 className="text-3xl sm:text-4xl">Equipa</h1>
        <p className="hint mt-1">Configure perfis, permissões e janelas de acesso.</p>
      </header>
      <section className="card grid gap-3 p-4 md:grid-cols-2">
        <label>
          <span className="label">Nome</span>
          <input className="field" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          <span className="label">Nome de utilizador</span>
          <input
            className="field"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="ex.: joao.silva"
          />
        </label>
        <label>
          <span className="label">Email de acesso</span>
          <input
            className="field"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          <span className="label">Palavra-passe inicial</span>
          <input
            className="field"
            type="text"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label>
          <span className="label">Perfil</span>
          <select
            className="select"
            value={role}
            onChange={(event) => setRole(event.target.value as Role)}
          >
            {isPrincipal && <option value="agente">Agente</option>}
            <option value="supervisor">Supervisor</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
        <label>
          <span className="label">Número de conta</span>
          <input
            className="field"
            value={accountNumber}
            maxLength={60}
            onChange={(event) => setAccountNumber(event.target.value)}
            placeholder="Ex.: 0040.0000.0000.0000"
          />
        </label>
        <label className="md:col-span-2">
          <span className="label">Posto do agente</span>
          <input
            className="field"
            value={agentPost}
            maxLength={120}
            onChange={(event) => setAgentPost(event.target.value)}
            placeholder="Ex.: Posto Maianga / Balcão 02"
          />
        </label>
        <div className="md:col-span-2">
          <AccessFields
            start={accessStart}
            end={accessEnd}
            days={accessDays}
            setStart={setAccessStart}
            setEnd={setAccessEnd}
            setDays={setAccessDays}
          />
        </div>
        <div className="md:col-span-2">
          <label>
            <span className="label">Saldo inicial (Kz)</span>
            <NumericInput
              className="field num"
              value={saldoInicial}
              onValueChange={setSaldoInicial}
              placeholder="0,00"
            />
            <span className="hint">
              Será pré-preenchido em novas reconciliações deste utilizador.
            </span>
          </label>
        </div>
        <div className="md:col-span-2">
          <PermissionFields permissions={permissions} setPermissions={setPermissions} />
        </div>
        <div className="md:col-span-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={create.isPending}
            onClick={() => create.mutate()}
          >
            Criar utilizador
          </button>
        </div>
      </section>
      {team.isError && <p className="card p-4">{errorText(team.error)}</p>}
      <section className="grid gap-3">
        {(team.data?.members ?? []).map((member) => (
          <MemberCard key={member.id} member={member} selfId={profile.id} onChanged={refresh} />
        ))}
      </section>
    </div>
  );
}

function MemberCard({
  member,
  selfId,
  onChanged,
}: {
  member: TeamMember;
  selfId: string;
  onChanged: () => Promise<void>;
}) {
  const [name, setName] = useState(member.name);
  const [username, setUsername] = useState(member.username);
  const [email, setEmail] = useState(member.email);
  const [role, setRole] = useState<Role>(member.role);
  const [password, setPassword] = useState("");
  const [permissions, setPermissions] = useState<Permission[]>(member.permissions);
  const [accessStart, setAccessStart] = useState(member.accessStart ?? "");
  const [accessEnd, setAccessEnd] = useState(member.accessEnd ?? "");
  const [accessDays, setAccessDays] = useState(
    member.accessDays === "1,2,3,4,5,6,7" ? "" : member.accessDays,
  );
  const [saldoInicial, setSaldoInicial] = useState(formatNumericInput(String(member.saldoInicial).replace(".", ",")));
  const [accountNumber, setAccountNumber] = useState(member.accountNumber);
  const [agentPost, setAgentPost] = useState(member.agentPost);
  const save = useMutation({
    mutationFn: () =>
      updateMember({
        data: {
          id: member.id,
          name,
          username,
          email,
          role,
          permissions,
          accessStart: accessStart || null,
          accessEnd: accessEnd || null,
          accessDays,
          saldoInicial: parseMoneyInput(saldoInicial) ?? 0,
          accountNumber,
          agentPost,
        },
      }),
    onSuccess: async () => {
      toast.success("Utilizador actualizado.");
      await onChanged();
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const reset = useMutation({
    mutationFn: () =>
      resetMemberPassword({ data: { id: member.id, password, email: member.email } }),
    onSuccess: async () => {
      setPassword("");
      toast.success("Palavra-passe restaurada. Comunique-a ao utilizador.");
      await onChanged();
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const remove = useMutation({
    mutationFn: () => deleteMember({ data: member.id }),
    onSuccess: async () => {
      toast.success("Conta eliminada.");
      await onChanged();
    },
    onError: (error) => toast.error(errorText(error)),
  });
  return (
    <article className="card grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{roleLabel(member.role)}</p>
        {member.passwordInitial && <span className="badge">Palavra-passe inicial</span>}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <input
          className="field"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Nome"
        />
        <input
          className="field"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          aria-label="Nome de utilizador"
        />
        <input
          className="field"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-label="Email"
        />
        <select
          className="select"
          value={role}
          onChange={(event) => setRole(event.target.value as Role)}
          aria-label="Perfil"
        >
          <option value="agente">Agente</option>
          <option value="supervisor">Supervisor</option>
          <option value="admin">Administrador</option>
        </select>
      </div>
      <AccessFields
        start={accessStart}
        end={accessEnd}
        days={accessDays}
        setStart={setAccessStart}
        setEnd={setAccessEnd}
        setDays={setAccessDays}
      />
      <div className="grid gap-3 md:grid-cols-2">
        <label>
          <span className="label">Número de conta</span>
          <input
            className="field"
            value={accountNumber}
            maxLength={60}
            onChange={(event) => setAccountNumber(event.target.value)}
            placeholder="Ex.: 0040.0000.0000.0000"
          />
        </label>
        <label>
          <span className="label">Posto do agente</span>
          <input
            className="field"
            value={agentPost}
            maxLength={120}
            onChange={(event) => setAgentPost(event.target.value)}
            placeholder="Ex.: Posto Maianga / Balcão 02"
          />
        </label>
      </div>
      <label>
        <span className="label">Saldo inicial (Kz)</span>
        <NumericInput
          className="field num"
          value={saldoInicial}
          onValueChange={setSaldoInicial}
          placeholder="0,00"
        />
      </label>
      <PermissionFields permissions={permissions} setPermissions={setPermissions} />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary"
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          Guardar alterações
        </button>
        {member.id !== selfId && (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Eliminar conta
          </button>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input
          className="field"
          type="text"
          placeholder="Nova palavra-passe"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button
          type="button"
          className="btn btn-baby"
          disabled={reset.isPending || password.length < 8}
          onClick={() => reset.mutate()}
        >
          Definir nova palavra-passe
        </button>
      </div>
    </article>
  );
}
