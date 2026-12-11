export type Role = "admin" | "supervisor" | "agente";

export type Permission =
  | "editReports"
  | "deleteReports"
  | "editReconciliations"
  | "deleteReconciliations"
  | "manageMovements"
  | "manageTeam";

export type Payer = "BAI" | "AB" | "MISTO";

export type PublicMeta = {
  companyName: string;
  masterHint: boolean;
  masterEmail: string | null;
  masterPassword: string | null;
};

export type MeOk = {
  ok: true;
  id: string;
  name: string;
  username: string;
  email: string;
  role: Role;
  passwordInitial: boolean;
  claimOpen: boolean;
  companyName: string;
  permissions: Permission[];
  accessStart: string | null;
  accessEnd: string | null;
  accessDays: string;
  isPrincipal: boolean;
};

export type MeDenied = {
  ok: false;
  id: string;
  name: string;
  email: string;
  companyName: string;
};

export type Me = MeOk | MeDenied;

export type Movement = {
  id: string;
  name: string;
  groupName: string;
  payer: Payer;
  unitValue: number;
  sortOrder: number;
  active: boolean;
};

export type ReportLine = {
  movementId: string;
  name: string;
  groupName: string;
  payer: Payer;
  unitValue: number;
  quantity: number;
  active: boolean;
};

export type ReportDetail = {
  id: string;
  userId: string;
  agentName: string;
  businessDate: string;
  recipientEmail: string;
  physicalValue: number | null;
  note: string;
  status: "rascunho" | "enviado";
  submittedAt: string | null;
  updatedAt: string;
  editable: boolean;
  editUntil: string | null;
  lines: ReportLine[];
  companyName: string;
};

export type ReportSummary = {
  id: string;
  userId: string;
  agentName: string;
  businessDate: string;
  status: "rascunho" | "enviado";
  submittedAt: string | null;
  updatedAt: string;
  recipientEmail: string;
  physicalValue: number | null;
  movements: number;
  earnings: number;
  bai: number;
  ab: number;
  misto: number;
  editable: boolean;
};

export type Reconciliation = {
  id: string;
  userId: string;
  agentName: string;
  businessDate: string;
  valorInicial: number;
  valorEmMao: number;
  valorEmConta: number;
  saidaJustificada: number;
  justificacaoSaida: string;
  valorFinal: number;
  balanced: boolean;
  difference: number;
  note: string;
  updatedAt: string;
};

export type TeamMember = {
  id: string;
  name: string;
  username: string;
  email: string;
  role: Role;
  passwordInitial: boolean;
  createdAt: string;
  permissions: Permission[];
  accessStart: string | null;
  accessEnd: string | null;
  accessDays: string;
  saldoInicial: number;
};

export type PendingReset = {
  id: string;
  email: string;
  createdAt: string;
};

export type AgentOption = {
  id: string;
  name: string;
  email: string;
  role: Role;
  saldoInicial: number;
};
