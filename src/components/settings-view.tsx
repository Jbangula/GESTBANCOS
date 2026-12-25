import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { changeOwnPassword, deleteOwnAccount, updateCompany, updateOwnAgentDetails, updateOwnName } from "@/lib/agente/api";
import { signOut } from "@/lib/auth/client";
import { errorText, useMe, usePublicMeta } from "@/lib/agente/hooks";
import { AndroidInstall } from "@/components/android-install";
import { ThemeChooser } from "@/components/theme";
import { canDeleteOwnAccount } from "@/lib/agente/account-deletion-policy";
import { LogOut } from "lucide-react";

export function SettingsView() {
  const me = useMe();
  const meta = usePublicMeta();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const profile = me.data?.ok ? me.data : null;
  const [company, setCompany] = useState(profile?.companyName ?? "");
  const [name, setName] = useState(profile?.name ?? "");
  const [accountNumber, setAccountNumber] = useState<string | null>(null);
  const [agentPost, setAgentPost] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");

  const saveCompany = useMutation({
    mutationFn: () => updateCompany({ data: company || profile?.companyName || "" }),
    onSuccess: async () => {
      toast.success("Nome da empresa actualizado.");
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["meta"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const saveName = useMutation({
    mutationFn: () => updateOwnName({ data: name }),
    onSuccess: async () => {
      toast.success("Nome actualizado.");
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const saveAgentDetails = useMutation({
    mutationFn: () =>
      updateOwnAgentDetails({
        data: {
          accountNumber: accountNumber ?? profile?.accountNumber ?? "",
          agentPost: agentPost ?? profile?.agentPost ?? "",
        },
      }),
    onSuccess: async () => {
      setAccountNumber(null);
      setAgentPost(null);
      toast.success("Dados do agente actualizados.");
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const savePassword = useMutation({
    mutationFn: () => changeOwnPassword({ data: { currentPassword, nextPassword } }),
    onSuccess: async () => {
      setCurrentPassword("");
      setNextPassword("");
      toast.success("Palavra-passe alterada.");
      await queryClient.invalidateQueries({ queryKey: ["meta"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const remove = useMutation({
    mutationFn: () => deleteOwnAccount({ data: confirmDelete }),
    onSuccess: async () => {
      toast.success("Conta eliminada.");
      await signOut("/login");
      await navigate({ to: "/login" });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  if (!profile) return null;

  const companyValue = company || profile.companyName;
  const nameValue = name || profile.name;
  const accountNumberValue = accountNumber ?? profile.accountNumber;
  const agentPostValue = agentPost ?? profile.agentPost;

  return (
    <div className="grid gap-5">
      <header>
        <p className="text-sm font-semibold tracking-[0.14em] text-baby-deep">CONTA</p>
        <h1 className="text-3xl sm:text-4xl">Definições</h1>
      </header>

      <section className="card grid gap-3 p-4">
        <h2 className="text-xl">Aparência</h2>
        <p className="hint">O tema fica guardado neste dispositivo.</p>
        <ThemeChooser />
      </section>

      <section className="card grid gap-3 p-4">
        <h2 className="text-xl">Sessão</h2>
        <p className="hint">
          Terminar a sessão pede o email e a palavra-passe outra vez. Se a consola ficar 15 minutos sem actividade, no site ou na aplicação Android, a sessão fecha sozinha.
        </p>
        <button
          type="button"
          className="btn btn-ghost w-fit"
          onClick={() => {
            void signOut("/login").catch(() => toast.error("Não foi possível terminar a sessão."));
          }}
        >
          <LogOut size={16} /> Terminar sessão
        </button>
      </section>

      <section className="card grid gap-3 p-4">
        <h2 className="text-xl">Aplicação Android</h2>
        <AndroidInstall compact />
      </section>

      {profile.role === "admin" && (
        <section className="card grid gap-3 p-4">
          <h2 className="text-xl">Empresa que o agente representa</h2>
          <label>
            <span className="label">Nome visível no cabeçalho e nos relatórios</span>
            <input className="field" value={companyValue} onChange={(event) => setCompany(event.target.value)} />
          </label>
          <button type="button" className="btn btn-primary w-fit" disabled={saveCompany.isPending} onClick={() => saveCompany.mutate()}>
            Guardar nome da empresa
          </button>
        </section>
      )}

      {meta.data?.masterHint && profile.role === "admin" && (
        <section className="card bg-baby/30 p-4">
          <h2 className="text-xl">Acesso mestre inicial</h2>
          <p className="hint mt-1">Use estes dados num browser normal. Desaparecem da página de entrada depois de alterar a palavra-passe.</p>
          <p className="mt-3 font-semibold">Email: {meta.data.masterEmail}</p>
          <p className="num font-semibold">Palavra-passe: {meta.data.masterPassword}</p>
        </section>
      )}

      <section className="card grid gap-3 p-4">
        <h2 className="text-xl">O seu nome</h2>
        <input className="field" value={nameValue} onChange={(event) => setName(event.target.value)} />
        <button type="button" className="btn btn-primary w-fit" disabled={saveName.isPending} onClick={() => saveName.mutate()}>Actualizar nome</button>
      </section>

      <section className="card grid gap-3 p-4">
        <h2 className="text-xl">Dados do agente</h2>
        <p className="hint">Registe o seu número de conta e o posto onde opera.</p>
        <label>
          <span className="label">Número de conta</span>
          <input
            className="field"
            value={accountNumberValue}
            maxLength={60}
            placeholder="Ex.: 0040.0000.0000.0000"
            onChange={(event) => setAccountNumber(event.target.value)}
          />
        </label>
        <label>
          <span className="label">Posto do agente</span>
          <input
            className="field"
            value={agentPostValue}
            maxLength={120}
            placeholder="Ex.: Posto Maianga / Balcão 02"
            onChange={(event) => setAgentPost(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn btn-primary w-fit"
          disabled={saveAgentDetails.isPending}
          onClick={() => saveAgentDetails.mutate()}
        >
          Guardar dados do agente
        </button>
      </section>

      <section className="card grid gap-3 p-4">
        <h2 className="text-xl">Alterar palavra-passe</h2>
        <label>
          <span className="label">Palavra-passe actual</span>
          <input className="field" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
        </label>
        <label>
          <span className="label">Nova palavra-passe</span>
          <input className="field" type="password" value={nextPassword} onChange={(event) => setNextPassword(event.target.value)} />
        </label>
        <button type="button" className="btn btn-primary w-fit" disabled={savePassword.isPending} onClick={() => savePassword.mutate()}>Guardar palavra-passe</button>
      </section>

      <section className="card grid gap-3 p-4">
        <h2 className="text-xl">Protecção dos dados</h2>
        <p className="hint">
          As palavras-passe ficam com hash scrypt e não podem ser lidas de volta. O email do receptor e as notas são cifrados com AES-256-GCM.
          No endereço publicado, o tráfego segue por HTTPS. Os valores dos movimentos ficam protegidos por perfil, porque o painel precisa de os somar:
          uma cifra em que nem o administrador conseguisse ler impediria os gráficos e a reconciliação.
        </p>
      </section>

      {canDeleteOwnAccount(profile.role) && (
        <section className="card grid gap-3 p-4">
          <h2 className="text-xl">Eliminar a minha conta</h2>
          <p className="hint">Os relatórios desta conta são apagados. Se for o único administrador, crie outro primeiro.</p>
          <label>
            <span className="label">Confirme com a palavra-passe</span>
            <input className="field" type="password" value={confirmDelete} onChange={(event) => setConfirmDelete(event.target.value)} />
          </label>
          <button type="button" className="btn btn-ghost w-fit" disabled={remove.isPending} onClick={() => remove.mutate()}>Eliminar conta</button>
        </section>
      )}
    </div>
  );
}
