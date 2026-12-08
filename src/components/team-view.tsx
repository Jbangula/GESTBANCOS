import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { createMember, deleteMember, listTeam, resetMemberPassword, updateMember } from "@/lib/agente/api";
import { roleLabel } from "@/lib/agente/format";
import { errorText, useMe } from "@/lib/agente/hooks";
import type { Role, TeamMember } from "@/lib/agente/types";

export function TeamView() {
  const me = useMe();
  const queryClient = useQueryClient();
  const team = useQuery({
    queryKey: ["team"],
    queryFn: () => listTeam(),
    refetchInterval: 8000,
    enabled: me.data?.ok && me.data.role === "admin",
  });
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("agente");

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["team"] });
  const create = useMutation({
    mutationFn: () => createMember({ data: { name, username, email, password, role } }),
    onSuccess: async () => {
      setName("");
      setUsername("");
      setEmail("");
      setPassword("");
      toast.success("Utilizador criado. Já pode entrar com o email e a palavra-passe.");
      await refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  if (me.data?.ok && me.data.role !== "admin") {
    return <article className="card p-6"><h1 className="text-3xl">Equipa reservada</h1><p className="hint mt-2">Só o administrador cria contas e define supervisores.</p></article>;
  }

  return (
    <div className="grid gap-5">
      <header>
        <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">ACESSOS</p>
        <h1 className="text-3xl sm:text-4xl">Equipa</h1>
        <p className="hint mt-1">Sem limite de utilizadores. O supervisor vê painéis e reconciliação. O agente envia os seus relatórios.</p>
      </header>

      <section className="card grid gap-3 p-4 md:grid-cols-2">
        <label>
          <span className="label">Nome</span>
          <input className="field" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          <span className="label">Nome de utilizador</span>
          <input className="field" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="ex.: joao.silva" />
        </label>
        <label>
          <span className="label">Email de acesso</span>
          <input className="field" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label>
          <span className="label">Palavra-passe inicial</span>
          <input className="field" type="text" value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        <label>
          <span className="label">Perfil</span>
          <select className="select" value={role} onChange={(event) => setRole(event.target.value as Role)}>
            <option value="agente">Agente</option>
            <option value="supervisor">Supervisor</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
        <div className="md:col-span-2">
          <button type="button" className="btn btn-primary" disabled={create.isPending} onClick={() => create.mutate()}>Criar utilizador</button>
        </div>
      </section>

      {(team.data?.resets.length ?? 0) > 0 && (
        <section className="card p-4">
          <h2 className="text-xl">Pedidos para restaurar a palavra-passe</h2>
          <ul className="mt-3 grid gap-2">
            {team.data?.resets.map((reset) => (
              <li key={reset.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-canvas px-3 py-2">
                <span>{reset.email}</span>
                <span className="hint">Defina uma nova palavra-passe na linha do utilizador.</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {team.isError && <p className="card p-4">{errorText(team.error)}</p>}

      <section className="grid gap-3">
        {(team.data?.members ?? []).map((member) => (
          <MemberCard key={member.id} member={member} selfId={me.data?.ok ? me.data.id : ""} onChanged={refresh} />
        ))}
      </section>
    </div>
  );
}

function MemberCard({ member, selfId, onChanged }: { member: TeamMember; selfId: string; onChanged: () => Promise<void> }) {
  const [name, setName] = useState(member.name);
  const [username, setUsername] = useState(member.username);
  const [email, setEmail] = useState(member.email);
  const [role, setRole] = useState<Role>(member.role);
  const [password, setPassword] = useState("");
  const save = useMutation({
    mutationFn: () => updateMember({ data: { id: member.id, name, username, email, role } }),
    onSuccess: async () => {
      toast.success("Utilizador actualizado.");
      await onChanged();
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const reset = useMutation({
    mutationFn: () => resetMemberPassword({ data: { id: member.id, password, email: member.email } }),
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
        <input className="field" value={name} onChange={(event) => setName(event.target.value)} aria-label="Nome" />
        <input className="field" value={username} onChange={(event) => setUsername(event.target.value)} aria-label="Nome de utilizador" />
        <input className="field" value={email} onChange={(event) => setEmail(event.target.value)} aria-label="Email" />
        <select className="select" value={role} onChange={(event) => setRole(event.target.value as Role)} aria-label="Perfil">
          <option value="agente">Agente</option>
          <option value="supervisor">Supervisor</option>
          <option value="admin">Administrador</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>Guardar nome e perfil</button>
        {member.id !== selfId && (
          <button type="button" className="btn btn-ghost" disabled={remove.isPending} onClick={() => remove.mutate()}>Eliminar conta</button>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input className="field" type="text" placeholder="Nova palavra-passe" value={password} onChange={(event) => setPassword(event.target.value)} />
        <button type="button" className="btn btn-baby" disabled={reset.isPending || password.length < 8} onClick={() => reset.mutate()}>Restaurar palavra-passe</button>
      </div>
    </article>
  );
}
