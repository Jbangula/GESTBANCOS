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

export type ReportPhoto = {
  id: string;
  fileName: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  dataUrl: string;
  createdAt: string;
};

export type ReportPhotoInput = {
  fileName: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  dataUrl: string;
};

export type ReportDetail = {
  id: string;
  userId: string;
  agentName: string;
  accountNumber: string;
  agentPost: string;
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
  photos: ReportPhoto[];
  companyName: string;
};

export type ReportSummary = {
  id: string;
  userId: string;
  agentName: string;
  accountNumber: string;
  agentPost: string;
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
  photoCount: number;
  editable: boolean;
};

export type Reconciliation = {
  id: string;
  userId: string;
  agentName: string;
  accountNumber: string;
  agentPost: string;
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
  accountNumber: string;
  agentPost: string;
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
  accountNumber: string;
  agentPost: string;
};

export type AppNotification = {
  id: string;
  kind: "saldo_negativo" | "geral";
  title: string;
  message: string;
  relatedDate: string | null;
  relatedAgentId: string | null;
  relatedReportId: string | null;
  difference: number | null;
  readAt: string | null;
  createdAt: string;
};

export type ImportedReportRow = {
  businessDate: string;
  agentIdentifier?: string;
  status?: "rascunho" | "enviado";
  recipientEmail?: string;
  physicalValue?: number | null;
  note?: string;
  movementName?: string;
  quantity?: number;
  earnings?: number;
};

export type ImportedReconRow = {
  businessDate: string;
  agentIdentifier?: string;
  valorInicial: number;
  valorEmMao: number;
  valorEmConta: number;
  saidaJustificada?: number;
  justificacaoSaida?: string;
  note?: string;
};

export type Expense = {
  id: string;
  userId: string;
  agentName: string;
  accountNumber: string;
  agentPost: string;
  businessDate: string;
  description: string;
  amount: number;
  note: string;
  updatedAt: string;
};


