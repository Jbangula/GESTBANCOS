import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, type Sql } from "@/lib/db";
import { AGENT_ACCOUNT_DELETION_MESSAGE, canDeleteOwnAccount } from "./account-deletion-policy";
import { reconciliationDifference } from "./reconciliation-balance";
import type {
  AgentOption,
  AppNotification,
  Expense,
  ImportedReconRow,
  ImportedReportRow,
  Me,
  Movement,
  Payer,
  PublicMeta,
  Reconciliation,
  ReportDetail,
  ReportLine,
  ReportPhoto,
  ReportPhotoInput,
  ReportSummary,
  Role,
  TeamMember,
  Permission,
} from "./types";

const MASTER_EMAIL = "administrador@agentebai.ao";
const MASTER_PASSWORD = "Mestre#BAI2026";
const MASTER_NAME = "Administrador";
const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

const PAYER_SET = new Set<Payer>(["BAI", "AB", "MISTO"]);
const ROLE_SET = new Set<Role>(["admin", "supervisor", "agente"]);

type Actor = {
  id: string;
  name: string;
  username: string;
  email: string;
  role: Role;
  passwordInitial: boolean;
  companyName: string;
  companyId: string;
  companySlug: string;
  permissions: Permission[];
  accessStart: string | null;
  accessEnd: string | null;
  accessDays: string;
  isPrincipal: boolean;
};

function fail(message: string): never {
  throw new Error(message);
}

function num(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function money2(value: number): number {
  return Math.round(value * 100) / 100;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asBool(value: unknown): boolean {
  return value === true || value === "true" || value === "t";
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeUsername(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "");
}

function isUsername(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value);
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isUnique(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === "object" && error && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  return code === "23505" || /duplicate key|unique constraint/i.test(message);
}

let sealKey: Buffer | null = null;
function encryptionKey(): Buffer {
  if (!sealKey) {
    const secret = process.env.BETTER_AUTH_SECRET?.trim() || "agente-bai-preview-at-rest";
    sealKey = scryptSync(secret, "agente-bai-seal-v1", 32);
  }
  return sealKey;
}

function seal(plain: string): string {
  if (!plain) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${data.toString("base64")}`;
}

function openSeal(payload: string): string {
  if (!payload) return "";
  if (!payload.startsWith("v1:")) return payload;
  try {
    const [, ivB64, tagB64, dataB64] = payload.split(":");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return plain.toString("utf8");
  } catch {
    return "";
  }
}

let masterReady: Promise<void> | null = null;

async function ensureMaster(): Promise<void> {
  masterReady ??= seedMaster().catch((error) => {
    masterReady = null;
    throw error;
  });
  await masterReady;
}

async function seedMaster(): Promise<void> {
  const sql = await getSql();
  const existing = await sql<{ id: string }>`
    select id from "user" where lower(email) = ${MASTER_EMAIL} limit 1
  `;
  if (existing.length > 0) {
    await sql`
      insert into profiles (user_id, company_id, role, username, password_is_initial)
      values (${existing[0].id}, 'company-legacy', 'admin', 'administrador', true)
      on conflict (user_id) do nothing
    `;
    return;
  }
  const id = randomBytes(16).toString("hex");
  const now = new Date();
  const password = await hashPassword(MASTER_PASSWORD);
  try {
    await sql`
      insert into "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
      values (${id}, ${MASTER_NAME}, ${MASTER_EMAIL}, true, ${now}, ${now})
    `;
    await sql`
      insert into "account" (
        "id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt"
      ) values (
        ${randomBytes(16).toString("hex")}, ${id}, 'credential', ${id}, ${password}, ${now}, ${now}
      )
    `;
    await sql`
      insert into profiles (user_id, company_id, role, username, password_is_initial)
      values (${id}, 'company-legacy', 'admin', 'administrador', true)
      on conflict (user_id) do nothing
    `;
  } catch (error) {
    if (!isUnique(error)) throw error;
  }
}

async function isPristine(sql: Sql): Promise<boolean> {
  const rows = await sql<{ email: string; password_is_initial: boolean }>`
    select u.email, p.password_is_initial
    from profiles p
    join "user" u on u.id = p.user_id
  `;
  return (
    rows.length > 0 &&
    rows.every((row) => row.email.toLowerCase() === MASTER_EMAIL && asBool(row.password_is_initial))
  );
}

async function companyName(sql: Sql, companyId = "company-legacy"): Promise<string> {
  const rows = await sql<{ company_name: string }>`
    select company_name from settings where id = 1 and company_id = ${companyId}
  `;
  return rows[0]?.company_name ?? "Agente Bancário BAI";
}

async function readActor(
  userId: string,
  claim: boolean,
  sessionEmail?: string | null,
): Promise<Actor | null> {
  await ensureMaster();
  const sql = await getSql();
  if (await isPristine(sql)) {
    await sql`update settings set claim_open = true where id = 1 and company_id = 'company-legacy' and claim_open = false`;
  }
  let rows = await sql<{
    id: string;
    name: string;
    email: string;
    username: string | null;
    role: Role | null;
    password_is_initial: boolean | null;
    access_start: string | null;
    access_end: string | null;
    access_days: string | null;
    can_edit_reports: boolean | null;
    can_delete_reports: boolean | null;
    can_edit_reconciliations: boolean | null;
    can_delete_reconciliations: boolean | null;
    can_manage_movements: boolean | null;
    can_manage_team: boolean | null;
    company_id: string | null;
    company_slug: string | null;
    company_name: string | null;
    company_active: boolean | null;
  }>`
    select u.id, u.name, u.email, p.username, p.role, p.password_is_initial,
           p.access_start, p.access_end, p.access_days, p.can_edit_reports, p.can_delete_reports,
           p.can_edit_reconciliations, p.can_delete_reconciliations, p.can_manage_movements, p.can_manage_team, p.company_id,
           c.slug as company_slug, c.name as company_name, c.active as company_active
    from "user" u
    left join profiles p on p.user_id = u.id
    left join companies c on c.id = p.company_id
    where u.id = ${userId}
    limit 1
  `;
  if (!rows[0] && claim && sessionEmail?.toLowerCase() === MASTER_EMAIL) {
    const pristine = await isPristine(sql);
    if (pristine) {
      const now = new Date();
      await sql`
        insert into "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
        values (${userId}, ${MASTER_NAME}, ${MASTER_EMAIL}, true, ${now}, ${now})
        on conflict ("id") do nothing
      `;
      await sql`
        insert into profiles (user_id, company_id, role, username, password_is_initial)
        values (${userId}, 'company-legacy', 'admin', 'administrador', false)
        on conflict (user_id) do nothing
      `;
      rows = await sql<{
        id: string;
        name: string;
        email: string;
        username: string | null;
        role: Role | null;
        password_is_initial: boolean | null;
        access_start: string | null;
        access_end: string | null;
        access_days: string | null;
        can_edit_reports: boolean | null;
        can_delete_reports: boolean | null;
        can_edit_reconciliations: boolean | null;
        can_delete_reconciliations: boolean | null;
        can_manage_movements: boolean | null;
        can_manage_team: boolean | null;
        company_id: string | null;
        company_slug: string | null;
        company_name: string | null;
        company_active: boolean | null;
      }>`
        select u.id, u.name, u.email, p.username, p.role, p.password_is_initial,
           p.access_start, p.access_end, p.access_days, p.can_edit_reports, p.can_delete_reports,
           p.can_edit_reconciliations, p.can_delete_reconciliations, p.can_manage_movements, p.can_manage_team, p.company_id,
               c.slug as company_slug, c.name as company_name, c.active as company_active
        from "user" u
        left join profiles p on p.user_id = u.id
        left join companies c on c.id = p.company_id
        where u.id = ${userId}
        limit 1
      `;
    }
  }
  if (!rows[0]) return null;
  if (!rows[0].role && claim && (await isPristine(sql))) {
    const won = await sql<{ id: number }>`
      update settings set claim_open = false, updated_at = now()
      where id = 1 and company_id = 'company-legacy' and claim_open = true
      returning id
    `;
    if (won.length > 0) {
      await sql`
        insert into profiles (user_id, company_id, role, username, password_is_initial)
        values (${userId}, 'company-legacy', 'admin', 'administrador', false)
        on conflict (user_id) do nothing
      `;
      rows = await sql<{
        id: string;
        name: string;
        email: string;
        username: string | null;
        role: Role | null;
        password_is_initial: boolean | null;
        access_start: string | null;
        access_end: string | null;
        access_days: string | null;
        can_edit_reports: boolean | null;
        can_delete_reports: boolean | null;
        can_edit_reconciliations: boolean | null;
        can_delete_reconciliations: boolean | null;
        can_manage_movements: boolean | null;
        can_manage_team: boolean | null;
        company_id: string | null;
        company_slug: string | null;
        company_name: string | null;
        company_active: boolean | null;
      }>`
        select u.id, u.name, u.email, p.username, p.role, p.password_is_initial,
           p.access_start, p.access_end, p.access_days, p.can_edit_reports, p.can_delete_reports,
           p.can_edit_reconciliations, p.can_delete_reconciliations, p.can_manage_movements, p.can_manage_team, p.company_id,
               c.slug as company_slug, c.name as company_name, c.active as company_active
        from "user" u
        left join profiles p on p.user_id = u.id
        left join companies c on c.id = p.company_id
        where u.id = ${userId}
        limit 1
      `;
    }
  }
  const row = rows[0];
  if (!row?.role || !ROLE_SET.has(row.role)) return null;
  if (!row.company_id || !row.company_slug || !row.company_name || row.company_active !== true)
    return null;
  return {
    id: row.id,
    name: row.name,
    username: row.username || normalizeUsername(row.email.split("@")[0]) || row.id.slice(0, 8),
    email: row.email,
    role: row.role,
    passwordInitial: asBool(row.password_is_initial),
    companyName: await companyName(sql, row.company_id),
    companyId: row.company_id,
    companySlug: row.company_slug,
    permissions:
      row.role === "admin"
        ? [
            "editReports",
            "deleteReports",
            "editReconciliations",
            "deleteReconciliations",
            "manageMovements",
            "manageTeam",
          ]
        : ([
            ...(row.role === "supervisor"
              ? ["editReports", "deleteReports", "editReconciliations", "deleteReconciliations"]
              : []),
            ...(asBool(row.can_edit_reports) ? ["editReports"] : []),
            ...(asBool(row.can_delete_reports) ? ["deleteReports"] : []),
            ...(asBool(row.can_edit_reconciliations) ? ["editReconciliations"] : []),
            ...(asBool(row.can_delete_reconciliations) ? ["deleteReconciliations"] : []),
            ...(asBool(row.can_manage_movements) ? ["manageMovements"] : []),
            ...(asBool(row.can_manage_team) ? ["manageTeam"] : []),
          ] as Permission[]),
    accessStart: row.access_start,
    accessEnd: row.access_end,
    accessDays: row.access_days || "1,2,3,4,5,6,7",
    isPrincipal: row.email.toLowerCase() === MASTER_EMAIL,
  };
}

async function requireActor(userId: string): Promise<Actor> {
  const actor = await readActor(userId, true);
  if (!actor) fail("A sua conta ainda não tem permissão. Peça ao administrador para a criar.");
  assertAccessWindow(actor);
  return actor;
}

function assertRole(actor: Actor, roles: Role[]) {
  if (!roles.includes(actor.role)) fail("Não tem permissão para esta operação.");
}

export function hasPermission(actor: Actor, permission: Permission): boolean {
  return actor.isPrincipal || actor.role === "admin" || actor.permissions.includes(permission);
}

function assertPermission(actor: Actor, permission: Permission) {
  if (!hasPermission(actor, permission)) fail("Não tem permissão para esta operação.");
}

function assertAccessWindow(actor: Actor) {
  if (actor.isPrincipal || actor.accessStart == null || actor.accessEnd == null) return;
  const parse = (value: string) => {
    const match = /^(\d{2}):(\d{2})$/.exec(value);
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return hour <= 23 && minute <= 59 ? hour * 60 + minute : null;
  };
  const start = parse(actor.accessStart);
  const end = parse(actor.accessEnd);
  const days = actor.accessDays
    .split(",")
    .map((day) => Number(day.trim()))
    .filter((day) => day >= 1 && day <= 7);
  if (start == null || end == null || !days.length)
    fail("A sua conta não está dentro da janela de acesso.");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Luanda",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const weekday = (
    { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 } as Record<string, number>
  )[parts.find((part) => part.type === "weekday")?.value ?? ""];
  const now =
    Number(parts.find((part) => part.type === "hour")?.value) * 60 +
    Number(parts.find((part) => part.type === "minute")?.value);
  const allowed =
    start <= end
      ? days.includes(weekday) && now >= start && now <= end
      : (days.includes(weekday) && now >= start) ||
        (days.includes(weekday === 1 ? 7 : weekday - 1) && now <= end);
  if (!allowed) fail("A sua conta não está dentro da janela de acesso.");
}

function canEdit(
  actor: Actor,
  report: { user_id: string; status: string; submitted_at: string | null },
): boolean {
  if (hasPermission(actor, "editReports")) return true;
  if (report.user_id !== actor.id) return false;
  if (report.status !== "enviado" || !report.submitted_at) return true;
  return Date.now() - new Date(report.submitted_at).getTime() <= EDIT_WINDOW_MS;
}

async function setPassword(sql: Sql, userId: string, password: string) {
  if (password.length < 8 || password.length > 72) {
    fail("A palavra-passe deve ter entre 8 e 72 caracteres.");
  }
  const hash = await hashPassword(password);
  const now = new Date();
  const updated = await sql<{ id: string }>`
    update "account"
    set "password" = ${hash}, "updatedAt" = ${now}
    where "userId" = ${userId} and "providerId" = 'credential'
    returning "id"
  `;
  if (!updated.length) {
    const existing = await sql<{ id: string }>`
      select id from "account" where "userId" = ${userId} and "providerId" = 'credential' limit 1
    `;
    if (!existing.length) {
      await sql`
        insert into "account" (
          "id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt"
        ) values (
          ${randomBytes(16).toString("hex")}, ${userId}, 'credential', ${userId}, ${hash}, ${now}, ${now}
        )
      `;
    }
  }
}

export const publicMeta = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicMeta> => {
    await ensureMaster();
    const sql = await getSql();
    const name = await companyName(sql);
    const rows = await sql<{ password_is_initial: boolean }>`
    select p.password_is_initial
    from profiles p
    join "user" u on u.id = p.user_id
    where lower(u.email) = ${MASTER_EMAIL}
    limit 1
  `;
    const hint = rows.length > 0 && asBool(rows[0].password_is_initial);
    return {
      companyName: name,
      masterHint: hint,
      masterEmail: hint ? MASTER_EMAIL : null,
      masterPassword: hint ? MASTER_PASSWORD : null,
    };
  },
);

export const resolveLoginIdentifier = createServerFn({ method: "POST" })
  .validator((input: string | { identifier: string; companySlug?: string }) => {
    const identifier = typeof input === "string" ? input : input.identifier;
    return {
      identifier: identifier.trim().toLowerCase(),
      companySlug: typeof input === "string" ? "" : (input.companySlug ?? "").trim().toLowerCase(),
    };
  })
  .handler(async ({ data }) => {
    await ensureMaster();
    const sql = await getSql();
    const companySlug = data.companySlug;
    if (isEmail(data.identifier)) {
      const users = await sql<{ email: string; company_slug: string | null }>`
        select u.email, c.slug as company_slug
        from "user" u
        left join profiles p on p.user_id = u.id
        left join companies c on c.id = p.company_id
        where lower(u.email) = ${data.identifier}
        limit 1
      `;
      return {
        email: users[0]?.email ?? data.identifier,
        companySlug: users[0]?.company_slug ?? companySlug,
      };
    }
    const username = normalizeUsername(data.identifier);
    if (!isUsername(username)) fail("Indique um email ou nome de utilizador válido.");
    const users = await sql<{
      id: string;
      email: string;
      username: string | null;
      company_slug: string | null;
    }>`
      select u.id, u.email, p.username, c.slug as company_slug
      from "user" u
      left join profiles p on p.user_id = u.id
      left join companies c on c.id = p.company_id
      where (${companySlug}::text = '' or lower(c.slug) = ${companySlug})
        and (lower(p.username) = ${username}
         or (p.username is null and lower(regexp_replace(split_part(u.email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g')) = ${username})
        )
      limit 2
    `;
    if (!users[0]) fail("Nome de utilizador ou email incorrecto.");
    if (!companySlug && users.length > 1) fail("Indique a empresa para este nome de utilizador.");
    if (!users[0].username) {
      await sql`update profiles set username = ${username} where user_id = ${users[0].id} and company_id = (select company_id from profiles where user_id = ${users[0].id}) and username is null`;
    }
    return { email: users[0].email, companySlug: users[0].company_slug ?? companySlug };
  });

export const loadMe = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Me> => {
    await ensureMaster();
    const sql = await getSql();
    const actor = await readActor(context.userId, true, context.userEmail);
    const name = await companyName(sql);
    if (!actor) {
      const user = await sql<{ id: string; name: string; email: string }>`
        select id, name, email from "user" where id = ${context.userId} limit 1
      `;
      return {
        ok: false,
        id: user[0]?.id ?? context.userId,
        name: user[0]?.name ?? "Utilizador",
        email: user[0]?.email ?? "",
        companyName: name,
      };
    }
    return {
      ok: true,
      id: actor.id,
      name: actor.name,
      username: actor.username,
      email: actor.email,
      role: actor.role,
      passwordInitial: actor.passwordInitial,
      claimOpen: await isPristine(sql),
      companyName: actor.companyName,
      permissions: actor.permissions,
      accessStart: actor.accessStart,
      accessEnd: actor.accessEnd,
      accessDays: actor.accessDays,
      isPrincipal: actor.isPrincipal,
    };
  });

export const listMovements = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((includeInactive?: boolean) => includeInactive === true)
  .handler(async ({ context, data: includeInactive }): Promise<Movement[]> => {
    const actor = await requireActor(context.userId);
    if (includeInactive && !hasPermission(actor, "manageMovements"))
      fail("Não tem permissão para esta operação.");
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      name: string;
      group_name: string;
      payer: Payer;
      unit_value: string;
      sort_order: number;
      active: boolean;
    }>`
      select id, name, group_name, payer, unit_value, sort_order, active
      from movements
      where company_id = ${actor.companyId}
        and (${includeInactive}::boolean or active = true)
      order by sort_order, name
    `;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      groupName: row.group_name,
      payer: row.payer,
      unitValue: num(row.unit_value),
      sortOrder: num(row.sort_order),
      active: asBool(row.active),
    }));
  });

type MovementInput = {
  id?: string;
  name: string;
  groupName: string;
  payer: Payer;
  unitValue: number;
};

export const saveMovement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: MovementInput) => {
    const name = input.name?.trim() ?? "";
    const groupName = input.groupName?.trim() || "Outros";
    if (name.length < 3 || name.length > 140) fail("O nome do movimento é inválido.");
    if (!PAYER_SET.has(input.payer)) fail("Entidade pagadora inválida.");
    if (!Number.isFinite(input.unitValue) || Math.abs(input.unitValue) > 100000000) {
      fail("Valor do movimento inválido.");
    }
    return {
      id: input.id?.trim() || undefined,
      name,
      groupName,
      payer: input.payer,
      unitValue: money2(input.unitValue),
    };
  })
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "manageMovements");
    const sql = await getSql();
    if (data.id) {
      const updated = await sql`
        update movements
        set company_id = company_id,
            name = ${data.name},
            group_name = ${data.groupName},
            payer = ${data.payer},
            unit_value = ${data.unitValue}
        where id = ${data.id} and company_id = ${actor.companyId}
        returning id
      `;
      if (!updated.length) fail("Movimento não encontrado.");
      return { id: data.id };
    }
    const order = await sql<{ next: number }>`
      select coalesce(max(sort_order), 0) + 10 as next from movements where company_id = ${actor.companyId}
    `;
    const id = randomBytes(8).toString("hex");
    await sql`
      insert into movements (id, company_id, name, group_name, payer, unit_value, sort_order, active)
      values (${id}, ${actor.companyId}, ${data.name}, ${data.groupName}, ${data.payer}, ${data.unitValue}, ${num(order[0]?.next) || 10}, true)
    `;
    return { id };
  });

export const setMovementActive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; active: boolean }) => input)
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "manageMovements");
    const sql = await getSql();
    await sql`update movements set active = ${data.active} where id = ${data.id} and company_id = ${actor.companyId}`;
    return { ok: true as const };
  });

export const deleteMovement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => id)
  .handler(async ({ context, data: id }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "manageMovements");
    const sql = await getSql();
    const used = await sql<{ n: number }>`
      select count(*)::int as n from report_lines where movement_id = ${id} and company_id = ${actor.companyId}
    `;
    if (num(used[0]?.n) > 0) {
      fail("Este movimento já foi usado em relatórios. Arquive-o em vez de eliminar.");
    }
    await sql`delete from movements where id = ${id} and company_id = ${actor.companyId}`;
    return { ok: true as const };
  });

type ReportFilters = { from: string; to: string; userId: string; drafts: boolean };

export const listReports = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: ReportFilters) => {
    if (!isDate(input.from) || !isDate(input.to)) fail("Período inválido.");
    return input;
  })
  .handler(async ({ context, data }): Promise<ReportSummary[]> => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const scope = actor.role === "agente" ? actor.id : data.userId || "all";
    const rows = await sql<{
      id: string;
      user_id: string;
      agent_name: string;
      account_number: string | null;
      agent_post: string | null;
      business_date: string;
      status: "rascunho" | "enviado";
      submitted_at: string | null;
      updated_at: string;
      recipient_email: string;
      physical_value: string | null;
      movements: number;
      earnings: string | null;
      bai: string | null;
      ab: string | null;
      misto: string | null;
      photo_count: number;
    }>`
      select r.id, r.user_id, u.name as agent_name,
             coalesce(p.account_number, '') as account_number,
             coalesce(p.agent_post, '') as agent_post,
             r.business_date::text as business_date,
             r.status, r.submitted_at, r.updated_at, r.recipient_email, r.physical_value,
             coalesce(sum(l.quantity), 0)::int as movements,
             coalesce(sum(l.quantity * l.unit_value_snapshot), 0) as earnings,
             coalesce(sum(case when l.payer_snapshot = 'BAI' then l.quantity * l.unit_value_snapshot else 0 end), 0) as bai,
             coalesce(sum(case when l.payer_snapshot = 'AB' then l.quantity * l.unit_value_snapshot else 0 end), 0) as ab,
             coalesce(sum(case when l.payer_snapshot = 'MISTO' then l.quantity * l.unit_value_snapshot else 0 end), 0) as misto,
             (select count(*)::int from report_photos rp where rp.report_id = r.id and rp.company_id = r.company_id) as photo_count
      from reports r
      join "user" u on u.id = r.user_id
      left join profiles p on p.user_id = r.user_id and p.company_id = r.company_id
      left join report_lines l on l.report_id = r.id and l.company_id = r.company_id
      where r.company_id = ${actor.companyId}
        and r.business_date between ${data.from} and ${data.to}
        and (${data.drafts}::boolean or r.status = 'enviado')
        and (${scope}::text = 'all' or r.user_id = ${scope})
      group by r.id, r.user_id, u.name, p.account_number, p.agent_post, r.business_date, r.status, r.submitted_at,
               r.updated_at, r.recipient_email, r.physical_value, r.created_at
      order by r.business_date desc, lower(u.name) asc, r.created_at desc
      limit 1000
    `;
    return rows
      .map((row) => {
        const summary: ReportSummary = {
          id: row.id,
          userId: row.user_id,
          agentName: row.agent_name,
          accountNumber: asText(row.account_number),
          agentPost: asText(row.agent_post),
          businessDate: asText(row.business_date).slice(0, 10),
          status: row.status,
          submittedAt: row.submitted_at,
          updatedAt: row.updated_at,
          recipientEmail: openSeal(row.recipient_email),
          physicalValue: row.physical_value == null ? null : num(row.physical_value),
          movements: num(row.movements),
          earnings: num(row.earnings),
          bai: num(row.bai),
          ab: num(row.ab),
          misto: num(row.misto),
          photoCount: num(row.photo_count),
          editable: false,
        };
        summary.editable = canEdit(actor, {
          user_id: row.user_id,
          status: row.status,
          submitted_at: row.submitted_at,
        });
        return summary;
      })
      .sort((a, b) => {
        const byDate = b.businessDate.localeCompare(a.businessDate);
        if (byDate !== 0) return byDate;
        const byName = a.agentName.trim().localeCompare(b.agentName.trim(), "pt", { sensitivity: "base" });
        if (byName !== 0) return byName;
        const timeA = new Date(a.submittedAt ?? a.updatedAt).getTime() || 0;
        const timeB = new Date(b.submittedAt ?? b.updatedAt).getTime() || 0;
        return timeB - timeA;
      });
  });

export const getReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => id)
  .handler(async ({ context, data: id }): Promise<ReportDetail> => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const reports = await sql<{
      id: string;
      user_id: string;
      agent_name: string;
      account_number: string | null;
      agent_post: string | null;
      business_date: string;
      recipient_email: string;
      physical_value: string | null;
      note: string;
      status: "rascunho" | "enviado";
      submitted_at: string | null;
      updated_at: string;
    }>`
      select r.id, r.user_id, u.name as agent_name,
             coalesce(p.account_number, '') as account_number,
             coalesce(p.agent_post, '') as agent_post,
             r.business_date::text as business_date,
             r.recipient_email, r.physical_value, r.note, r.status, r.submitted_at, r.updated_at
      from reports r
      join "user" u on u.id = r.user_id
      left join profiles p on p.user_id = r.user_id and p.company_id = r.company_id
      where r.id = ${id} and r.company_id = ${actor.companyId}
      limit 1
    `;
    const report = reports[0];
    if (!report) fail("Relatório não encontrado.");
    if (actor.role === "agente" && report.user_id !== actor.id) {
      fail("Não tem permissão para ver este relatório.");
    }
    const movements = await sql<{
      id: string;
      name: string;
      group_name: string;
      payer: Payer;
      unit_value: string;
      sort_order: number;
      active: boolean;
    }>`
      select id, name, group_name, payer, unit_value, sort_order, active
      from movements
      where company_id = ${actor.companyId}
      order by sort_order
    `;
    const lines = await sql<{
      movement_id: string;
      quantity: number;
      unit_value_snapshot: string;
      payer_snapshot: Payer;
      name_snapshot: string;
    }>`
      select movement_id, quantity, unit_value_snapshot, payer_snapshot, name_snapshot
      from report_lines
      where report_id = ${id} and company_id = ${actor.companyId}
    `;
    const byId = new Map(lines.map((line) => [line.movement_id, line]));
    const freeze = report.status === "enviado";
    const merged: ReportLine[] = movements
      .filter((movement) => asBool(movement.active) || byId.has(movement.id))
      .map((movement) => {
        const saved = byId.get(movement.id);
        return {
          movementId: movement.id,
          name: freeze && saved ? saved.name_snapshot : movement.name,
          groupName: movement.group_name,
          payer: freeze && saved ? saved.payer_snapshot : movement.payer,
          unitValue: freeze && saved ? num(saved.unit_value_snapshot) : num(movement.unit_value),
          quantity: saved ? num(saved.quantity) : 0,
          active: asBool(movement.active),
        };
      });
    const editable = canEdit(actor, report);
    const editUntil =
      report.status === "enviado" &&
      report.submitted_at &&
      report.user_id === actor.id &&
      actor.role === "agente"
        ? new Date(new Date(report.submitted_at).getTime() + EDIT_WINDOW_MS).toISOString()
        : report.status === "enviado" && (actor.role === "admin" || actor.role === "supervisor")
          ? null
          : report.submitted_at
            ? new Date(new Date(report.submitted_at).getTime() + EDIT_WINDOW_MS).toISOString()
            : null;
    const photoRows = await sql<{
      id: string;
      file_name: string;
      mime_type: "image/jpeg" | "image/png" | "image/webp";
      size_bytes: number;
      data_url: string;
      created_at: string;
    }>`
      select id, file_name, mime_type, size_bytes, data_url, created_at
      from report_photos
      where report_id = ${id} and company_id = ${actor.companyId}
      order by created_at asc
    `;
    const photos: ReportPhoto[] = photoRows.map((p) => ({
      id: p.id,
      fileName: p.file_name,
      mimeType: p.mime_type,
      sizeBytes: num(p.size_bytes),
      dataUrl: p.data_url,
      createdAt: p.created_at,
    }));
    return {
      id: report.id,
      userId: report.user_id,
      agentName: report.agent_name,
      accountNumber: asText(report.account_number),
      agentPost: asText(report.agent_post),
      businessDate: asText(report.business_date).slice(0, 10),
      recipientEmail: openSeal(report.recipient_email),
      physicalValue: report.physical_value == null ? null : num(report.physical_value),
      note: openSeal(report.note),
      status: report.status,
      submittedAt: report.submitted_at,
      updatedAt: report.updated_at,
      editable,
      editUntil,
      lines: merged,
      photos,
      companyName: await companyName(sql, actor.companyId),
    };
  });

export const blankReport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ReportLine[]> => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const movements = await sql<{
      id: string;
      name: string;
      group_name: string;
      payer: Payer;
      unit_value: string;
      active: boolean;
    }>`
      select id, name, group_name, payer, unit_value, active
      from movements
      where company_id = ${actor.companyId} and active = true
      order by sort_order
    `;
    return movements.map((movement) => ({
      movementId: movement.id,
      name: movement.name,
      groupName: movement.group_name,
      payer: movement.payer,
      unitValue: num(movement.unit_value),
      quantity: 0,
      active: true,
    }));
  });

type SaveReportInput = {
  id?: string;
  userId?: string;
  businessDate: string;
  recipientEmail: string;
  physicalRaw: string;
  note: string;
  lines: { movementId: string; quantity: number }[];
  submit: boolean;
  photos?: ReportPhotoInput[];
};

const ALLOWED_PHOTO_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_PHOTOS_PER_REPORT = 5;

function validatePhoto(photo: ReportPhotoInput) {
  const mimeType = String(photo.mimeType ?? "").toLowerCase();
  if (!ALLOWED_PHOTO_MIMES.has(mimeType)) {
    fail("Formato de imagem não suportado. Use JPG, PNG ou WebP.");
  }
  const dataUrl = String(photo.dataUrl ?? "");
  const expectedPrefix = `data:${mimeType};base64,`;
  if (!dataUrl.startsWith(expectedPrefix)) {
    fail("Dados de imagem inválidos.");
  }
  const b64 = dataUrl.slice(expectedPrefix.length);
  const sizeBytes = Math.floor((b64.length * 3) / 4);
  if (sizeBytes <= 0 || sizeBytes > MAX_PHOTO_BYTES) {
    fail("Cada foto deve ter no máximo 2 MB.");
  }
  const fileName = String(photo.fileName ?? "foto")
    .replace(/[\r\n]/g, "")
    .trim()
    .slice(0, 120) || "foto";
  return {
    fileName,
    mimeType: mimeType as "image/jpeg" | "image/png" | "image/webp",
    sizeBytes,
    dataUrl,
  };
}

export const saveReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: SaveReportInput) => {
    if (!isDate(input.businessDate)) fail("Data do relatório inválida.");
    const recipientEmail = (input.recipientEmail ?? "").trim().toLowerCase();
    const physicalRaw = (input.physicalRaw ?? "").trim();
    if (input.submit) {
      if (!isEmail(recipientEmail)) fail("Indique o email do receptor antes de enviar.");
      if (!physicalRaw) fail("O valor físico é obrigatório antes de enviar. Não entra no cálculo.");
    }
    if (recipientEmail && !isEmail(recipientEmail)) fail("Email do receptor inválido.");
    let physical: number | null = null;
    if (physicalRaw) {
      const normalized =
        physicalRaw.includes(",") && physicalRaw.includes(".")
          ? physicalRaw.replace(/\./g, "").replace(",", ".")
          : physicalRaw.replace(",", ".");
      const value = Number(normalized.replace(/\s/g, ""));
      if (!Number.isFinite(value) || value < 0 || value > 100000000000) {
        fail("Valor físico inválido.");
      }
      physical = money2(value);
    }
    const lines = (input.lines ?? []).map((line) => ({
      movementId: String(line.movementId ?? ""),
      quantity: Math.floor(Number(line.quantity) || 0),
    }));
    for (const line of lines) {
      if (line.quantity < 0 || line.quantity > 100000) fail("Quantidade inválida.");
    }
    const rawPhotos = Array.isArray(input.photos) ? input.photos : [];
    if (rawPhotos.length > MAX_PHOTOS_PER_REPORT) {
      fail(`Pode anexar no máximo ${MAX_PHOTOS_PER_REPORT} fotos por relatório.`);
    }
    const photos = rawPhotos.map(validatePhoto);
    return {
      id: input.id?.trim() || undefined,
      userId: input.userId?.trim() || undefined,
      businessDate: input.businessDate,
      recipientEmail,
      physical,
      note: (input.note ?? "").trim().slice(0, 2000),
      lines,
      submit: input.submit === true,
      photos,
    };
  })
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    let reportId = data.id;
    let existing: {
      id: string;
      user_id: string;
      status: "rascunho" | "enviado";
      submitted_at: string | null;
    } | null = null;
    if (reportId) {
      const found = await sql<{
        id: string;
        user_id: string;
        status: "rascunho" | "enviado";
        submitted_at: string | null;
      }>`
        select id, user_id, status, submitted_at from reports where id = ${reportId} and company_id = ${actor.companyId} limit 1
      `;
      existing = found[0] ?? null;
      if (!existing) fail("Relatório não encontrado.");
      if (!canEdit(actor, existing)) {
        fail("O prazo de 24 horas para editar este relatório já terminou.");
      }
    }
    const requestedOwnerId = data.userId || actor.id;
    if (!existing && requestedOwnerId !== actor.id && actor.role !== "admin") {
      fail("Só um administrador pode criar relatórios em nome de outro utilizador.");
    }
    const owner = await sql<{ id: string; name: string }>`
      select p.user_id as id, u.name
      from profiles p
      join "user" u on u.id = p.user_id
      where p.user_id = ${requestedOwnerId} and p.company_id = ${actor.companyId}
      limit 1
    `;
    if (!owner.length) fail("Agente não encontrado.");
    const ownerId = existing?.user_id ?? requestedOwnerId;
    let ownerName = owner[0].name;
    if (existing && existing.user_id !== owner[0].id) {
      const existingOwner = await sql<{ name: string }>`
        select name from "user" where id = ${existing.user_id} limit 1
      `;
      ownerName = existingOwner[0]?.name ?? ownerName;
    }
    const catalog = await sql<{
      id: string;
      name: string;
      payer: Payer;
      unit_value: string;
      active: boolean;
    }>`
      select id, name, payer, unit_value, active from movements where company_id = ${actor.companyId}
    `;
    const catalogById = new Map(catalog.map((item) => [item.id, item]));
    const previous = reportId
      ? await sql<{
          movement_id: string;
          unit_value_snapshot: string;
          payer_snapshot: Payer;
          name_snapshot: string;
        }>`
          select movement_id, unit_value_snapshot, payer_snapshot, name_snapshot
          from report_lines where report_id = ${reportId} and company_id = ${actor.companyId}
        `
      : [];
    const previousById = new Map(previous.map((line) => [line.movement_id, line]));
    const freeze = existing?.status === "enviado";
    const nextLines: {
      movementId: string;
      quantity: number;
      unit: number;
      payer: string;
      name: string;
    }[] = [];
    for (const line of data.lines) {
      if (line.quantity <= 0) continue;
      const prev = previousById.get(line.movementId);
      const item = catalogById.get(line.movementId);
      if (!item && !prev) fail("Movimento inválido.");
      if (!freeze && item && !asBool(item.active) && !prev) {
        fail("Um dos movimentos já não está activo.");
      }
      nextLines.push({
        movementId: line.movementId,
        quantity: line.quantity,
        unit: freeze && prev ? num(prev.unit_value_snapshot) : num(item?.unit_value),
        payer:
          freeze && prev ? prev.payer_snapshot : (item?.payer ?? prev?.payer_snapshot ?? "MISTO"),
        name:
          freeze && prev ? prev.name_snapshot : (item?.name ?? prev?.name_snapshot ?? "Movimento"),
      });
    }
    const status = data.submit || existing?.status === "enviado" ? "enviado" : "rascunho";
    const submittedAt =
      existing?.status === "enviado"
        ? existing.submitted_at
        : data.submit
          ? new Date().toISOString()
          : null;
    const sealedEmail = seal(data.recipientEmail);
    const sealedNote = seal(data.note);
    if (!reportId) {
      reportId = randomBytes(16).toString("hex");
      await sql`
        insert into reports (
          id, company_id, user_id, business_date, recipient_email, physical_value, note, status, submitted_at, edited_by
        ) values (
          ${reportId}, ${actor.companyId}, ${ownerId}, ${data.businessDate}, ${sealedEmail}, ${data.physical},
          ${sealedNote}, ${status}, ${submittedAt}, ${actor.id}
        )
      `;
    } else {
      await sql`
        update reports set
          business_date = ${data.businessDate},
          recipient_email = ${sealedEmail},
          physical_value = ${data.physical},
          note = ${sealedNote},
          status = ${status},
          submitted_at = ${submittedAt},
          updated_at = now(),
          edited_by = ${actor.id}
        where id = ${reportId} and company_id = ${actor.companyId}
      `;
      await sql`delete from report_lines where report_id = ${reportId} and company_id = ${actor.companyId}`;
    }
    for (const line of nextLines) {
      await sql`
        insert into report_lines (
          id, company_id, report_id, movement_id, quantity, unit_value_snapshot, payer_snapshot, name_snapshot
        ) values (
          ${randomBytes(16).toString("hex")}, ${actor.companyId}, ${reportId}, ${line.movementId}, ${line.quantity},
          ${line.unit}, ${line.payer}, ${line.name}
        )
      `;
    }
    if (data.photos.length > 0) {
      const countRows = await sql<{ count: number }>`
        select count(*)::int as count from report_photos
        where report_id = ${reportId} and company_id = ${actor.companyId}
      `;
      const existingCount = num(countRows[0]?.count);
      if (existingCount + data.photos.length > MAX_PHOTOS_PER_REPORT) {
        fail(`Limite de ${MAX_PHOTOS_PER_REPORT} fotos por relatório excedido.`);
      }
      for (const photo of data.photos) {
        await sql`
          insert into report_photos (
            id, company_id, report_id, file_name, mime_type, size_bytes, data_url, created_by
          ) values (
            ${randomBytes(16).toString("hex")}, ${actor.companyId}, ${reportId},
            ${photo.fileName}, ${photo.mimeType}, ${photo.sizeBytes}, ${photo.dataUrl}, ${actor.id}
          )
        `;
      }
    }
    if (data.submit && existing?.status !== "enviado") {
      const movements = nextLines.reduce((sum, line) => sum + line.quantity, 0);
      const earnings = nextLines.reduce((sum, line) => sum + line.quantity * line.unit, 0);
      await notifyReportSubmitted(sql, {
        companyId: actor.companyId,
        actorId: actor.id,
        agentId: ownerId,
        agentName: ownerName,
        reportId,
        businessDate: data.businessDate,
        movements,
        earnings,
      });
    }
    return { id: reportId, status };
  });

export const saveReportPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { reportId: string; photo: ReportPhotoInput }) => ({
    reportId: String(input.reportId ?? "").trim(),
    photo: validatePhoto(input.photo),
  }))
  .handler(async ({ context, data }): Promise<ReportPhoto> => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const found = await sql<{
      id: string;
      user_id: string;
      status: "rascunho" | "enviado";
      submitted_at: string | null;
    }>`
      select id, user_id, status, submitted_at from reports
      where id = ${data.reportId} and company_id = ${actor.companyId}
      limit 1
    `;
    const report = found[0];
    if (!report) fail("Relatório não encontrado.");
    if (!canEdit(actor, report)) fail("Não pode adicionar fotos a este relatório.");
    const countRows = await sql<{ count: number }>`
      select count(*)::int as count from report_photos
      where report_id = ${report.id} and company_id = ${actor.companyId}
    `;
    if (num(countRows[0]?.count) >= MAX_PHOTOS_PER_REPORT) {
      fail(`Limite de ${MAX_PHOTOS_PER_REPORT} fotos por relatório atingido.`);
    }
    const id = randomBytes(16).toString("hex");
    const createdAt = new Date().toISOString();
    await sql`
      insert into report_photos (
        id, company_id, report_id, file_name, mime_type, size_bytes, data_url, created_by
      ) values (
        ${id}, ${actor.companyId}, ${report.id},
        ${data.photo.fileName}, ${data.photo.mimeType}, ${data.photo.sizeBytes}, ${data.photo.dataUrl}, ${actor.id}
      )
    `;
    return {
      id,
      fileName: data.photo.fileName,
      mimeType: data.photo.mimeType,
      sizeBytes: data.photo.sizeBytes,
      dataUrl: data.photo.dataUrl,
      createdAt,
    };
  });

export const deleteReportPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { reportId: string; photoId: string }) => ({
    reportId: String(input.reportId ?? "").trim(),
    photoId: String(input.photoId ?? "").trim(),
  }))
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const found = await sql<{
      id: string;
      user_id: string;
      status: "rascunho" | "enviado";
      submitted_at: string | null;
    }>`
      select id, user_id, status, submitted_at from reports
      where id = ${data.reportId} and company_id = ${actor.companyId}
      limit 1
    `;
    const report = found[0];
    if (!report) fail("Relatório não encontrado.");
    if (!canEdit(actor, report)) fail("Não pode remover fotos deste relatório.");
    await sql`
      delete from report_photos
      where id = ${data.photoId} and report_id = ${report.id} and company_id = ${actor.companyId}
    `;
    return { ok: true as const };
  });

export const deleteReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => id)
  .handler(async ({ context, data: id }) => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const found = await sql<{ user_id: string; status: string; submitted_at: string | null }>`
      select user_id, status, submitted_at from reports where id = ${id} and company_id = ${actor.companyId} limit 1
    `;
    const report = found[0];
    if (!report) fail("Relatório não encontrado.");
    if (report.status === "enviado") {
      assertPermission(actor, "deleteReports");
    } else if (report.user_id !== actor.id) {
      assertPermission(actor, "deleteReports");
    }
    await sql`delete from reports where id = ${id} and company_id = ${actor.companyId}`;
    return { ok: true as const };
  });

export const listAgents = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<AgentOption[]> => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    if (actor.role === "agente") {
      const profile = await sql<{
        initial_balance: string | null;
        account_number: string | null;
        agent_post: string | null;
      }>`
        select initial_balance, coalesce(account_number, '') as account_number,
               coalesce(agent_post, '') as agent_post
        from profiles
        where user_id = ${actor.id} and company_id = ${actor.companyId}
        limit 1
      `;
      return [
        {
          id: actor.id,
          name: actor.name,
          email: actor.email,
          role: actor.role,
          saldoInicial: num(profile[0]?.initial_balance),
          accountNumber: asText(profile[0]?.account_number),
          agentPost: asText(profile[0]?.agent_post),
        },
      ];
    }
    const rows = await sql<{
      id: string;
      name: string;
      email: string;
      role: Role;
      initial_balance: string | null;
      account_number: string | null;
      agent_post: string | null;
    }>`
      select u.id, u.name, u.email, p.role, p.initial_balance,
             coalesce(p.account_number, '') as account_number,
             coalesce(p.agent_post, '') as agent_post
      from profiles p
      join "user" u on u.id = p.user_id
      where p.company_id = ${actor.companyId}
      order by lower(u.name) asc
    `;
    return rows
      .map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        saldoInicial: num(row.initial_balance),
        accountNumber: asText(row.account_number),
        agentPost: asText(row.agent_post),
      }))
      .sort((a, b) => a.name.trim().localeCompare(b.name.trim(), "pt", { sensitivity: "base" }));
  });

type ReconInput = {
  userId: string;
  businessDate: string;
  valorInicial: number;
  valorEmMao: number;
  valorEmConta: number;
  saidaJustificada: number;
  justificacaoSaida: string;
  note: string;
};

function cleanMoney(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0 || value > 100000000000) fail(`${label} inválido.`);
  return money2(value);
}

export const saveReconciliation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: ReconInput) => ({
    userId: input.userId,
    businessDate: isDate(input.businessDate) ? input.businessDate : fail("Data inválida."),
    valorInicial: cleanMoney(input.valorInicial, "Valor inicial"),
    valorEmMao: cleanMoney(input.valorEmMao, "Valor em mão"),
    valorEmConta: cleanMoney(input.valorEmConta, "Valor em conta"),
    saidaJustificada: cleanMoney(input.saidaJustificada ?? 0, "Saída justificada"),
    justificacaoSaida: (input.justificacaoSaida ?? "").trim().slice(0, 2000),
    note: (input.note ?? "").trim().slice(0, 2000),
  }))
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "editReconciliations");
    const sql = await getSql();
    const target = await sql<{ id: string; name: string }>`
      select p.user_id as id, u.name
      from profiles p
      join "user" u on u.id = p.user_id
      where p.user_id = ${data.userId} and p.company_id = ${actor.companyId}
      limit 1
    `;
    if (!target.length) fail("Utilizador não encontrado.");
    const note = seal(data.note);
    const justification = seal(data.justificacaoSaida);
    const existing = await sql<{ id: string }>`
      select id from reconciliations
      where company_id = ${actor.companyId} and user_id = ${data.userId} and business_date = ${data.businessDate}
      limit 1
    `;
    let savedId: string;
    if (existing[0]) {
      await sql`
        update reconciliations set
          valor_inicial = ${data.valorInicial},
          valor_em_mao = ${data.valorEmMao},
          valor_em_conta = ${data.valorEmConta},
          justified_exit = ${data.saidaJustificada},
          justified_exit_note = ${justification},
          note = ${note},
          created_by = ${actor.id},
          updated_at = now()
        where id = ${existing[0].id} and company_id = ${actor.companyId}
      `;
      savedId = existing[0].id;
    } else {
      savedId = randomBytes(16).toString("hex");
      await sql`
        insert into reconciliations (
          id, company_id, user_id, business_date, valor_inicial, valor_em_mao, valor_em_conta,
          justified_exit, justified_exit_note, note, created_by
        ) values (
          ${savedId}, ${actor.companyId}, ${data.userId}, ${data.businessDate}, ${data.valorInicial},
          ${data.valorEmMao}, ${data.valorEmConta}, ${data.saidaJustificada},
          ${justification}, ${note}, ${actor.id}
        )
      `;
    }
    const finalValue = money2(data.valorEmMao + data.valorEmConta - data.saidaJustificada);
    const difference = reconciliationDifference(data.valorInicial, finalValue);
    let negativeBalanceNotified = false;
    if (difference < 0) {
      await notifyNegativeBalance(sql, {
        companyId: actor.companyId,
        agentId: target[0].id,
        agentName: target[0].name,
        businessDate: data.businessDate,
        difference,
      });
      negativeBalanceNotified = true;
    }
    return { id: savedId, difference, negativeBalanceNotified };
  });

async function notifyNegativeBalance(
  sql: Sql,
  input: {
    companyId: string;
    agentId: string;
    agentName: string;
    businessDate: string;
    difference: number;
  },
) {
  const managers = await sql<{ user_id: string }>`
    select user_id from profiles
    where company_id = ${input.companyId} and role in ('admin', 'supervisor')
  `;
  const recipients = new Set<string>([input.agentId, ...managers.map((m) => m.user_id)]);
  const formattedDiff = new Intl.NumberFormat("pt-AO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(input.difference);
  const title = `Saldo negativo: ${formattedDiff} Kz`;
  const message = `${input.agentName} registou saldo negativo de ${formattedDiff} Kz na reconciliação de ${input.businessDate}.`;
  for (const recipientId of recipients) {
    await sql`
      insert into notifications (
        id, company_id, user_id, kind, title, message, related_date, related_agent_id, difference
      ) values (
        ${randomBytes(16).toString("hex")}, ${input.companyId}, ${recipientId},
        'saldo_negativo', ${title}, ${message}, ${input.businessDate}, ${input.agentId}, ${input.difference}
      )
    `;
  }
}

async function notifyReportSubmitted(
  sql: Sql,
  input: {
    companyId: string;
    actorId: string;
    agentId: string;
    agentName: string;
    reportId: string;
    businessDate: string;
    movements: number;
    earnings: number;
  },
) {
  const admins = await sql<{ user_id: string }>`
    select user_id from profiles
    where company_id = ${input.companyId} and role = 'admin'
  `;
  const recipients = admins
    .map((admin) => admin.user_id)
    .filter((id) => id !== input.actorId);
  if (recipients.length === 0) return;
  const formattedEarnings = new Intl.NumberFormat("pt-AO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(input.earnings);
  const title = `Novo relatório: ${input.agentName}`;
  const message = `${input.agentName} enviou o relatório de ${input.businessDate} (${input.movements} mov. · ${formattedEarnings} Kz).`;
  for (const recipientId of recipients) {
    await sql`
      insert into notifications (
        id, company_id, user_id, kind, title, message, related_date, related_agent_id, related_report_id, difference
      ) values (
        ${randomBytes(16).toString("hex")}, ${input.companyId}, ${recipientId},
        'geral', ${title}, ${message}, ${input.businessDate}, ${input.agentId}, ${input.reportId}, null
      )
    `;
  }
}

export const listNotifications = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<AppNotification[]> => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      kind: "saldo_negativo" | "geral";
      title: string;
      message: string;
      related_date: string | null;
      related_agent_id: string | null;
      related_report_id: string | null;
      difference: string | null;
      read_at: string | null;
      created_at: string;
    }>`
      select id, kind, title, message, related_date::text as related_date,
             related_agent_id, related_report_id, difference, read_at, created_at
      from notifications
      where company_id = ${actor.companyId} and user_id = ${actor.id}
      order by created_at desc
      limit 50
    `;
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      message: row.message,
      relatedDate: row.related_date ? asText(row.related_date).slice(0, 10) : null,
      relatedAgentId: row.related_agent_id,
      relatedReportId: row.related_report_id ?? null,
      difference: row.difference == null ? null : num(row.difference),
      readAt: row.read_at,
      createdAt: row.created_at,
    }));
  });

export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => String(id ?? "").trim())
  .handler(async ({ context, data: id }) => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    await sql`
      update notifications set read_at = now()
      where id = ${id} and company_id = ${actor.companyId} and user_id = ${actor.id} and read_at is null
    `;
    return { ok: true as const };
  });

export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    await sql`
      update notifications set read_at = now()
      where company_id = ${actor.companyId} and user_id = ${actor.id} and read_at is null
    `;
    return { ok: true as const };
  });

export const importReports = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((rows: ImportedReportRow[]) => {
    if (!Array.isArray(rows) || rows.length === 0) fail("Nenhum relatório para importar.");
    if (rows.length > 500) fail("Pode importar no máximo 500 linhas de cada vez.");
    return rows.map((row) => {
      if (!isDate(String(row.businessDate ?? ""))) {
        fail(`Data inválida encontrada: ${row.businessDate || "(vazia)"}. Use AAAA-MM-DD.`);
      }
      const physical =
        row.physicalValue == null || !Number.isFinite(Number(row.physicalValue))
          ? null
          : cleanMoney(Number(row.physicalValue), "Valor físico");
      const qty =
        row.quantity == null || !Number.isFinite(Number(row.quantity))
          ? null
          : Math.max(0, Math.min(100000, Math.floor(Number(row.quantity))));
      const status = row.status === "enviado" ? "enviado" : "rascunho";
      const email = String(row.recipientEmail ?? "").trim().toLowerCase();
      return {
        businessDate: String(row.businessDate),
        agentIdentifier: String(row.agentIdentifier ?? "").trim().toLowerCase(),
        status: status as "rascunho" | "enviado",
        recipientEmail: email && isEmail(email) ? email : "",
        physicalValue: physical,
        note: String(row.note ?? "").trim().slice(0, 2000),
        movementName: String(row.movementName ?? "").trim().toLowerCase(),
        quantity: qty,
        earnings:
          row.earnings == null || !Number.isFinite(Number(row.earnings))
            ? null
            : cleanMoney(Number(row.earnings), "Rendimento"),
      };
    });
  })
  .handler(async ({ context, data: rows }) => {
    const actor = await requireActor(context.userId);
    assertRole(actor, ["admin", "supervisor"]);
    const sql = await getSql();
    const companyUsers = await sql<{ id: string; name: string; email: string; username: string | null }>`
      select u.id, u.name, u.email, p.username
      from profiles p
      join "user" u on u.id = p.user_id
      where p.company_id = ${actor.companyId}
    `;
    const movements = await sql<{ id: string; name: string; payer: Payer; unit_value: string }>`
      select id, name, payer, unit_value
      from movements
      where company_id = ${actor.companyId} and active = true
      order by sort_order
    `;
    const findUser = (identifier: string) => {
      if (actor.role === "agente" || !identifier) return actor.id;
      const match = companyUsers.find(
        (u) =>
          u.name.toLowerCase() === identifier ||
          u.email.toLowerCase() === identifier ||
          (u.username ?? "").toLowerCase() === identifier,
      );
      return match?.id ?? actor.id;
    };
    let created = 0;
    for (const row of rows) {
      const ownerId = findUser(row.agentIdentifier);
      const reportId = randomBytes(16).toString("hex");
      const submittedAt = row.status === "enviado" ? new Date().toISOString() : null;
      await sql`
        insert into reports (
          id, company_id, user_id, business_date, recipient_email, physical_value, note, status, submitted_at, edited_by
        ) values (
          ${reportId}, ${actor.companyId}, ${ownerId}, ${row.businessDate},
          ${seal(row.recipientEmail)}, ${row.physicalValue}, ${seal(row.note)},
          ${row.status}, ${submittedAt}, ${actor.id}
        )
      `;
      if (movements.length > 0 && ((row.quantity ?? 0) > 0 || (row.earnings ?? 0) > 0)) {
        const matched =
          (row.movementName
            ? movements.find((m) => m.name.toLowerCase().includes(row.movementName))
            : null) ?? movements[0];
        const qty = row.quantity && row.quantity > 0 ? row.quantity : 1;
        const unit =
          row.earnings != null && row.earnings > 0 ? money2(row.earnings / qty) : num(matched.unit_value);
        await sql`
          insert into report_lines (
            id, company_id, report_id, movement_id, quantity, unit_value_snapshot, payer_snapshot, name_snapshot
          ) values (
            ${randomBytes(16).toString("hex")}, ${actor.companyId}, ${reportId},
            ${matched.id}, ${qty}, ${unit}, ${matched.payer}, ${row.movementName || matched.name}
          )
        `;
      }
      created += 1;
    }
    return { created };
  });

export const importReconciliations = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((rows: ImportedReconRow[]) => {
    if (!Array.isArray(rows) || rows.length === 0) fail("Nenhuma reconciliação para importar.");
    if (rows.length > 500) fail("Pode importar no máximo 500 linhas de cada vez.");
    return rows.map((row) => {
      if (!isDate(String(row.businessDate ?? ""))) {
        fail(`Data inválida encontrada: ${row.businessDate || "(vazia)"}. Use AAAA-MM-DD.`);
      }
      return {
        businessDate: String(row.businessDate),
        agentIdentifier: String(row.agentIdentifier ?? "").trim().toLowerCase(),
        valorInicial: cleanMoney(Number(row.valorInicial ?? 0), "Valor inicial"),
        valorEmMao: cleanMoney(Number(row.valorEmMao ?? 0), "Valor em mão"),
        valorEmConta: cleanMoney(Number(row.valorEmConta ?? 0), "Valor em conta"),
        saidaJustificada: cleanMoney(Number(row.saidaJustificada ?? 0), "Saída justificada"),
        justificacaoSaida: String(row.justificacaoSaida ?? "").trim().slice(0, 2000),
        note: String(row.note ?? "").trim().slice(0, 2000),
      };
    });
  })
  .handler(async ({ context, data: rows }) => {
    const actor = await requireActor(context.userId);
    assertRole(actor, ["admin", "supervisor"]);
    assertPermission(actor, "editReconciliations");
    const sql = await getSql();
    const companyUsers = await sql<{ id: string; name: string; email: string; username: string | null }>`
      select u.id, u.name, u.email, p.username
      from profiles p
      join "user" u on u.id = p.user_id
      where p.company_id = ${actor.companyId}
    `;
    const findUser = (identifier: string) => {
      if (actor.role === "agente" || !identifier) {
        const self = companyUsers.find((u) => u.id === actor.id);
        return self ?? { id: actor.id, name: actor.name };
      }
      const match = companyUsers.find(
        (u) =>
          u.name.toLowerCase() === identifier ||
          u.email.toLowerCase() === identifier ||
          (u.username ?? "").toLowerCase() === identifier,
      );
      return match ?? { id: actor.id, name: actor.name };
    };
    let imported = 0;
    let negativeCount = 0;
    for (const row of rows) {
      const target = findUser(row.agentIdentifier);
      const existing = await sql<{ id: string }>`
        select id from reconciliations
        where company_id = ${actor.companyId} and user_id = ${target.id} and business_date = ${row.businessDate}
        limit 1
      `;
      if (existing[0]) {
        await sql`
          update reconciliations set
            valor_inicial = ${row.valorInicial},
            valor_em_mao = ${row.valorEmMao},
            valor_em_conta = ${row.valorEmConta},
            justified_exit = ${row.saidaJustificada},
            justified_exit_note = ${seal(row.justificacaoSaida)},
            note = ${seal(row.note)},
            created_by = ${actor.id},
            updated_at = now()
          where id = ${existing[0].id} and company_id = ${actor.companyId}
        `;
      } else {
        await sql`
          insert into reconciliations (
            id, company_id, user_id, business_date, valor_inicial, valor_em_mao, valor_em_conta,
            justified_exit, justified_exit_note, note, created_by
          ) values (
            ${randomBytes(16).toString("hex")}, ${actor.companyId}, ${target.id}, ${row.businessDate},
            ${row.valorInicial}, ${row.valorEmMao}, ${row.valorEmConta}, ${row.saidaJustificada},
            ${seal(row.justificacaoSaida)}, ${seal(row.note)}, ${actor.id}
          )
        `;
      }
      const finalValue = money2(row.valorEmMao + row.valorEmConta - row.saidaJustificada);
      const difference = reconciliationDifference(row.valorInicial, finalValue);
      if (difference < 0) {
        await notifyNegativeBalance(sql, {
          companyId: actor.companyId,
          agentId: target.id,
          agentName: target.name,
          businessDate: row.businessDate,
          difference,
        });
        negativeCount += 1;
      }
      imported += 1;
    }
    return { imported, negativeCount };
  });

export const listReconciliations = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { from: string; to: string; userId: string }) => {
    if (!isDate(input.from) || !isDate(input.to)) fail("Período inválido.");
    return input;
  })
  .handler(async ({ context, data }): Promise<Reconciliation[]> => {
    const actor = await requireActor(context.userId);
    assertRole(actor, ["admin", "supervisor", "agente"]);
    const sql = await getSql();
    const scope = actor.role === "agente" ? actor.id : data.userId;
    const rows = await sql<{
      id: string;
      user_id: string;
      agent_name: string;
      account_number: string | null;
      agent_post: string | null;
      business_date: string;
      valor_inicial: string;
      valor_em_mao: string;
      valor_em_conta: string;
      justified_exit: string;
      justified_exit_note: string;
      note: string;
      updated_at: string;
    }>`
      select c.id, c.user_id, u.name as agent_name,
             coalesce(p.account_number, '') as account_number,
             coalesce(p.agent_post, '') as agent_post,
             c.business_date::text as business_date,
             c.valor_inicial, c.valor_em_mao, c.valor_em_conta,
             c.justified_exit, c.justified_exit_note, c.note, c.updated_at
      from reconciliations c
      join "user" u on u.id = c.user_id
      left join profiles p on p.user_id = c.user_id and p.company_id = c.company_id
      where c.company_id = ${actor.companyId}
        and c.business_date between ${data.from} and ${data.to}
        and (${scope}::text = 'all' or c.user_id = ${scope})
      order by c.business_date desc, lower(u.name) asc, c.updated_at desc
    `;
    return rows
      .map((row) => {
        const inicial = num(row.valor_inicial);
        const mao = num(row.valor_em_mao);
        const conta = num(row.valor_em_conta);
        const exit = num(row.justified_exit);
        const finalValue = money2(mao + conta - exit);
        const difference = reconciliationDifference(inicial, finalValue);
        return {
          id: row.id,
          userId: row.user_id,
          agentName: row.agent_name,
          accountNumber: asText(row.account_number),
          agentPost: asText(row.agent_post),
          businessDate: asText(row.business_date).slice(0, 10),
          valorInicial: inicial,
          valorEmMao: mao,
          valorEmConta: conta,
          saidaJustificada: exit,
          justificacaoSaida: openSeal(row.justified_exit_note),
          valorFinal: finalValue,
          balanced: Math.round(inicial * 100) === Math.round(finalValue * 100),
          difference,
          note: openSeal(row.note),
          updatedAt: row.updated_at,
        };
      })
      .sort((a, b) => {
        const byDate = b.businessDate.localeCompare(a.businessDate);
        if (byDate !== 0) return byDate;
        const byName = a.agentName.trim().localeCompare(b.agentName.trim(), "pt", { sensitivity: "base" });
        if (byName !== 0) return byName;
        const timeA = new Date(a.updatedAt).getTime() || 0;
        const timeB = new Date(b.updatedAt).getTime() || 0;
        return timeB - timeA;
      });
  });

export const deleteReconciliation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => id.trim())
  .handler(async ({ context, data: id }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "deleteReconciliations");
    const sql = await getSql();
    const deleted = await sql`
      delete from reconciliations where id = ${id} and company_id = ${actor.companyId} returning id
    `;
    if (!deleted.length) fail("Reconciliação não encontrada.");
    return { ok: true as const };
  });

type NewUser = {
  name: string;
  username: string;
  email: string;
  password: string;
  role: Role;
  permissions?: Permission[];
  accessStart?: string | null;
  accessEnd?: string | null;
  accessDays?: string;
  saldoInicial?: number;
  accountNumber?: string;
  agentPost?: string;
};

const PERMISSIONS: Permission[] = [
  "editReports",
  "deleteReports",
  "editReconciliations",
  "deleteReconciliations",
  "manageMovements",
  "manageTeam",
];
function validateAccessWindow(start?: string | null, end?: string | null, days?: string) {
  const validTime = (value: string | null | undefined) =>
    value == null || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (!validTime(start) || !validTime(end)) fail("A hora deve estar no formato HH:MM.");
  if ((start == null) !== (end == null))
    fail("Indique a hora de início e a hora de fim, ou deixe ambas vazias.");
  const normalized = (days?.trim() || "1,2,3,4,5,6,7").split(",").map((day) => day.trim());
  if (!normalized.length || normalized.some((day) => !/^[1-7]$/.test(day)))
    fail("Os dias devem ser números de 1 a 7 separados por vírgulas.");
  return { start: start ?? null, end: end ?? null, days: normalized.join(",") };
}
function permissionFlags(permissions: Permission[] | undefined) {
  const values = new Set(
    (permissions ?? []).filter((permission) => PERMISSIONS.includes(permission)),
  );
  return {
    can_edit_reports: values.has("editReports"),
    can_delete_reports: values.has("deleteReports"),
    can_edit_reconciliations: values.has("editReconciliations"),
    can_delete_reconciliations: values.has("deleteReconciliations"),
    can_manage_movements: values.has("manageMovements"),
    can_manage_team: values.has("manageTeam"),
  };
}

export const createMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: NewUser) => {
    const name = input.name?.trim() ?? "";
    const username = normalizeUsername(input.username ?? "");
    const email = input.email?.trim().toLowerCase() ?? "";
    const password = input.password ?? "";
    if (name.length < 2 || name.length > 80) fail("Nome inválido.");
    if (!isEmail(email)) fail("Email inválido.");
    if (!isUsername(username)) fail("O nome de utilizador deve ter 3 a 32 caracteres.");
    if (password.length < 8 || password.length > 72) {
      fail("A palavra-passe deve ter entre 8 e 72 caracteres.");
    }
    if (input.role !== "agente" && input.role !== "supervisor" && input.role !== "admin") {
      fail("Perfil inválido.");
    }
    const saldoInicial = cleanMoney(input.saldoInicial ?? 0, "Saldo inicial");
    const accountNumber = String(input.accountNumber ?? "").trim();
    const agentPost = String(input.agentPost ?? "").trim();
    if (accountNumber.length > 60) fail("O número de conta deve ter no máximo 60 caracteres.");
    if (agentPost.length > 120) fail("O posto do agente deve ter no máximo 120 caracteres.");
    const access = validateAccessWindow(input.accessStart, input.accessEnd, input.accessDays);
    return {
      name,
      username,
      email,
      password,
      role: input.role,
      saldoInicial,
      accountNumber,
      agentPost,
      permissions: input.permissions ?? [],
      ...access,
    };
  })
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "manageTeam");
    if (data.role === "agente" && !actor.isPrincipal)
      fail("Só o administrador principal pode criar agentes.");
    const sql = await getSql();
    const id = randomBytes(16).toString("hex");
    const now = new Date();
    const password = await hashPassword(data.password);
    try {
      await sql`
        insert into "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
        values (${id}, ${data.name}, ${data.email}, true, ${now}, ${now})
      `;
      await sql`
        insert into "account" (
          "id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt"
        ) values (
          ${randomBytes(16).toString("hex")}, ${id}, 'credential', ${id}, ${password}, ${now}, ${now}
        )
      `;
      await sql`
        insert into profiles (user_id, company_id, role, username, password_is_initial, initial_balance, account_number, agent_post, access_start, access_end, access_days, can_edit_reports, can_delete_reports, can_edit_reconciliations, can_delete_reconciliations, can_manage_movements, can_manage_team)
        values (${id}, ${actor.companyId}, ${data.role}, ${data.username}, false, ${data.saldoInicial}, ${data.accountNumber}, ${data.agentPost}, ${data.start}, ${data.end}, ${data.days}, ${permissionFlags(data.permissions).can_edit_reports}, ${permissionFlags(data.permissions).can_delete_reports}, ${permissionFlags(data.permissions).can_edit_reconciliations}, ${permissionFlags(data.permissions).can_delete_reconciliations}, ${permissionFlags(data.permissions).can_manage_movements}, ${permissionFlags(data.permissions).can_manage_team})
      `;
    } catch (error) {
      if (isUnique(error)) fail("Já existe um utilizador com este email ou nome de utilizador.");
      throw error;
    }
    await sql`update settings set claim_open = false, updated_at = now() where id = 1 and company_id = ${actor.companyId}`;
    return { id };
  });

export const listTeam = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ members: TeamMember[] }> => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "manageTeam");
    const sql = await getSql();
    const members = await sql<{
      id: string;
      name: string;
      username: string;
      email: string;
      role: Role;
      password_is_initial: boolean;
      created_at: string;
      access_start: string | null;
      access_end: string | null;
      access_days: string | null;
      initial_balance: string | null;
      account_number: string | null;
      agent_post: string | null;
      can_edit_reports: boolean | null;
      can_delete_reports: boolean | null;
      can_edit_reconciliations: boolean | null;
      can_delete_reconciliations: boolean | null;
      can_manage_movements: boolean | null;
      can_manage_team: boolean | null;
    }>`
      select u.id, u.name, coalesce(p.username, split_part(u.email, '@', 1)) as username, u.email, p.role, p.password_is_initial, p.created_at, p.initial_balance, p.account_number, p.agent_post, p.access_start, p.access_end, p.access_days, p.can_edit_reports, p.can_delete_reports, p.can_edit_reconciliations, p.can_delete_reconciliations, p.can_manage_movements, p.can_manage_team
      from profiles p
      join "user" u on u.id = p.user_id
      where p.company_id = ${actor.companyId}
      order by u.name
    `;
    return {
      members: members.map((member) => ({
        id: member.id,
        name: member.name,
        username: member.username,
        email: member.email,
        role: member.role,
        passwordInitial: asBool(member.password_is_initial),
        createdAt: member.created_at,
        permissions: [
          ...(asBool(member.can_edit_reports) ? ["editReports"] : []),
          ...(asBool(member.can_delete_reports) ? ["deleteReports"] : []),
          ...(asBool(member.can_edit_reconciliations) ? ["editReconciliations"] : []),
          ...(asBool(member.can_delete_reconciliations) ? ["deleteReconciliations"] : []),
          ...(asBool(member.can_manage_movements) ? ["manageMovements"] : []),
          ...(asBool(member.can_manage_team) ? ["manageTeam"] : []),
        ] as Permission[],
        accessStart: member.access_start,
        accessEnd: member.access_end,
        accessDays: member.access_days || "1,2,3,4,5,6,7",
        saldoInicial: num(member.initial_balance),
        accountNumber: asText(member.account_number),
        agentPost: asText(member.agent_post),
      })),
    };
  });

export const updateMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      id: string;
      name: string;
      username: string;
      email: string;
      role: Role;
      permissions?: Permission[];
      accessStart?: string | null;
      accessEnd?: string | null;
      accessDays?: string;
      saldoInicial?: number;
      accountNumber?: string;
      agentPost?: string;
    }) => {
      const name = input.name?.trim() ?? "";
      const username = normalizeUsername(input.username ?? "");
      const email = input.email?.trim().toLowerCase() ?? "";
      if (name.length < 2) fail("Nome inválido.");
      if (!isEmail(email)) fail("Email inválido.");
      if (!isUsername(username)) fail("O nome de utilizador deve ter 3 a 32 caracteres.");
      if (!ROLE_SET.has(input.role)) fail("Perfil inválido.");
      const saldoInicial = cleanMoney(input.saldoInicial ?? 0, "Saldo inicial");
      const accountNumber = String(input.accountNumber ?? "").trim();
      const agentPost = String(input.agentPost ?? "").trim();
      if (accountNumber.length > 60) fail("O número de conta deve ter no máximo 60 caracteres.");
      if (agentPost.length > 120) fail("O posto do agente deve ter no máximo 120 caracteres.");
      const access = validateAccessWindow(input.accessStart, input.accessEnd, input.accessDays);
      return {
        id: input.id,
        name,
        username,
        email,
        role: input.role,
        saldoInicial,
        accountNumber,
        agentPost,
        permissions: input.permissions ?? [],
        ...access,
      };
    },
  )
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "manageTeam");
    const sql = await getSql();
    if (data.role !== "admin") {
      const admins = await sql<{ n: number }>`
        select count(*)::int as n from profiles where company_id = ${actor.companyId} and role = 'admin' and user_id <> ${data.id}
      `;
      const current = await sql<{ role: Role }>`
        select role from profiles where user_id = ${data.id} and company_id = ${actor.companyId} limit 1
      `;
      if (current[0]?.role === "admin" && num(admins[0]?.n) === 0) {
        fail("Tem de permanecer pelo menos um administrador.");
      }
    }
    try {
      await sql`
        update "user" set name = ${data.name}, email = ${data.email}, "updatedAt" = now()
        where id = ${data.id} and exists (select 1 from profiles p where p.user_id = ${data.id} and p.company_id = ${actor.companyId})
      `;
    } catch (error) {
      if (isUnique(error)) fail("Já existe um utilizador com este email.");
      throw error;
    }
    await sql`update profiles set role = ${data.role}, username = ${data.username}, initial_balance = ${data.saldoInicial}, account_number = ${data.accountNumber}, agent_post = ${data.agentPost}, access_start = ${data.start}, access_end = ${data.end}, access_days = ${data.days}, can_edit_reports = ${permissionFlags(data.permissions).can_edit_reports}, can_delete_reports = ${permissionFlags(data.permissions).can_delete_reports}, can_edit_reconciliations = ${permissionFlags(data.permissions).can_edit_reconciliations}, can_delete_reconciliations = ${permissionFlags(data.permissions).can_delete_reconciliations}, can_manage_movements = ${permissionFlags(data.permissions).can_manage_movements}, can_manage_team = ${permissionFlags(data.permissions).can_manage_team} where user_id = ${data.id} and company_id = ${actor.companyId}`;
    return { ok: true as const };
  });

export const resetMemberPassword = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; password: string; email?: string }) => {
    if (!input.password || input.password.length < 8) {
      fail("A nova palavra-passe deve ter pelo menos 8 caracteres.");
    }
    return input;
  })
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "manageTeam");
    const sql = await getSql();
    const target = await sql<{ id: string }>`
      select user_id as id from profiles where user_id = ${data.id} and company_id = ${actor.companyId} limit 1
    `;
    if (!target.length) fail("Utilizador não encontrado.");
    await setPassword(sql, data.id, data.password);
    const initial = data.id === actor.id ? false : false;
    await sql`
      update profiles set password_is_initial = ${initial} where user_id = ${data.id} and company_id = ${actor.companyId}
    `;
    if (data.id !== actor.id) {
      await sql`delete from "session" where "userId" = ${data.id}`;
    }
    if (data.email) {
      await sql`
        update password_resets
        set status = 'concluido', resolved_at = now()
        where company_id = ${actor.companyId} and lower(email) = ${data.email.toLowerCase()} and status = 'pendente'
      `;
    }
    return { ok: true as const };
  });

export const deleteMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => id)
  .handler(async ({ context, data: id }) => {
    const actor = await requireActor(context.userId);
    assertPermission(actor, "manageTeam");
    if (id === actor.id) fail("Elimine a sua conta em Definições, com confirmação.");
    const sql = await getSql();
    const role = await sql<{ role: Role; email: string }>`
      select p.role, u.email from profiles p join "user" u on u.id = p.user_id where p.user_id = ${id} and p.company_id = ${actor.companyId} limit 1
    `;
    if (role[0]?.role === "admin") {
      const others = await sql<{ n: number }>`
        select count(*)::int as n from profiles where company_id = ${actor.companyId} and role = 'admin' and user_id <> ${id}
      `;
      if (num(others[0]?.n) === 0) fail("Não pode eliminar o último administrador.");
    }
    if (!role[0]) fail("Utilizador não encontrado.");
    const email = role[0].email?.toLowerCase();
    await sql`delete from "user" where id = ${id} and exists (select 1 from profiles p where p.user_id = ${id} and p.company_id = ${actor.companyId})`;
    if (email) {
      await sql`delete from password_resets where company_id = ${actor.companyId} and lower(email) = ${email}`;
    }
    return { ok: true as const };
  });

export const updateCompany = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((name: string) => {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) fail("Nome da empresa inválido.");
    return trimmed;
  })
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    assertRole(actor, ["admin"]);
    const sql = await getSql();
    await sql`update settings set company_name = ${data}, updated_at = now() where id = 1 and company_id = ${actor.companyId}`;
    return { ok: true as const };
  });

export const updateOwnName = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((name: string) => {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) fail("Nome inválido.");
    return trimmed;
  })
  .handler(async ({ context, data }) => {
    await requireActor(context.userId);
    const sql = await getSql();
    await sql`update "user" set name = ${data}, "updatedAt" = now() where id = ${context.userId}`;
    return { ok: true as const };
  });

export const changeOwnPassword = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { currentPassword: string; nextPassword: string }) => {
    if (!input.nextPassword || input.nextPassword.length < 8) {
      fail("A nova palavra-passe deve ter pelo menos 8 caracteres.");
    }
    return input;
  })
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const accounts = await sql<{ password: string | null }>`
      select password from "account"
      where "userId" = ${context.userId} and "providerId" = 'credential'
      limit 1
    `;
    const hash = accounts[0]?.password;
    if (!hash) fail("Esta conta não tem palavra-passe local. Peça ao administrador.");
    const valid = await verifyPassword({ hash, password: data.currentPassword });
    if (!valid) fail("A palavra-passe actual está incorrecta.");
    await setPassword(sql, context.userId, data.nextPassword);
    await sql`
      update profiles set password_is_initial = false where user_id = ${context.userId} and company_id = ${actor.companyId}
    `;
    return { ok: true as const };
  });

export const deleteOwnAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((password: string) => password)
  .handler(async ({ context, data: password }) => {
    const actor = await requireActor(context.userId);
    if (!canDeleteOwnAccount(actor.role)) fail(AGENT_ACCOUNT_DELETION_MESSAGE);
    const sql = await getSql();
    if (actor.role === "admin") {
      const others = await sql<{ n: number }>`
        select count(*)::int as n from profiles where company_id = ${actor.companyId} and role = 'admin' and user_id <> ${actor.id}
      `;
      if (num(others[0]?.n) === 0) {
        fail("Crie outro administrador antes de eliminar a única conta de administração.");
      }
    }
    const accounts = await sql<{ password: string | null }>`
      select password from "account"
      where "userId" = ${actor.id} and "providerId" = 'credential'
      limit 1
    `;
    if (accounts[0]?.password) {
      const valid = await verifyPassword({ hash: accounts[0].password, password });
      if (!valid) fail("Palavra-passe incorrecta.");
    }
    await sql`delete from "user" where id = ${actor.id}`;
    return { ok: true as const };
  });

type ExpenseInput = {
  id?: string;
  agentName: string;
  businessDate: string;
  accountNumber: string;
  description: string;
  amount: number;
  note: string;
};

export const listExpenses = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { from: string; to: string }) => {
    if (!isDate(input.from) || !isDate(input.to)) fail("Período inválido.");
    return input;
  })
  .handler(async ({ context, data }): Promise<Expense[]> => {
    const actor = await requireActor(context.userId);
    assertRole(actor, ["admin", "supervisor", "agente"]);
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      user_id: string;
      agent_name: string;
      business_date: string;
      account_number: string;
      description: string;
      amount: string;
      note: string;
      updated_at: string;
    }>`
      select e.id, e.user_id,
             coalesce(nullif(e.agent_name, ''), u.name, 'Desconhecido') as agent_name,
             e.business_date::text as business_date,
             coalesce(e.account_number, '') as account_number,
             e.description, e.amount, e.note, e.updated_at
      from expenses e
      left join "user" u on u.id = e.user_id
      where e.company_id = ${actor.companyId}
        and e.business_date between ${data.from} and ${data.to}
      order by e.business_date desc, lower(coalesce(nullif(e.agent_name, ''), u.name, '')) asc, e.updated_at desc
    `;
    return rows
      .map((row) => ({
        id: row.id,
        userId: row.user_id,
        agentName: asText(row.agent_name),
        accountNumber: asText(row.account_number),
        agentPost: "",
        businessDate: asText(row.business_date).slice(0, 10),
        description: openSeal(row.description),
        amount: num(row.amount),
        note: openSeal(row.note),
        updatedAt: row.updated_at,
      }))
      .sort((a, b) => {
        const byDate = b.businessDate.localeCompare(a.businessDate);
        if (byDate !== 0) return byDate;
        const byName = a.agentName.trim().localeCompare(b.agentName.trim(), "pt", { sensitivity: "base" });
        if (byName !== 0) return byName;
        const timeA = new Date(a.updatedAt).getTime() || 0;
        const timeB = new Date(b.updatedAt).getTime() || 0;
        return timeB - timeA;
      });
  });

export const saveExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: ExpenseInput) => ({
    id: String(input.id ?? "").trim(),
    agentName: (input.agentName ?? "").trim().slice(0, 100) || "Desconhecido",
    businessDate: isDate(input.businessDate) ? input.businessDate : fail("Data inválida."),
    accountNumber: (input.accountNumber ?? "").trim().slice(0, 100),
    description: (input.description ?? "").trim().slice(0, 500),
    amount: cleanMoney(input.amount, "Valor da despesa"),
    note: (input.note ?? "").trim().slice(0, 2000),
  }))
  .handler(async ({ context, data }) => {
    const actor = await requireActor(context.userId);
    assertRole(actor, ["admin", "supervisor", "agente"]);
    const sql = await getSql();
    const description = seal(data.description);
    const note = seal(data.note);
    let savedId: string;
    if (data.id) {
      const existing = await sql<{ id: string; user_id: string }>`
        select id, user_id from expenses
        where id = ${data.id} and company_id = ${actor.companyId}
        limit 1
      `;
      if (!existing[0]) fail("Despesa não encontrada.");
      await sql`
        update expenses set
          agent_name = ${data.agentName},
          business_date = ${data.businessDate},
          account_number = ${data.accountNumber},
          description = ${description},
          amount = ${data.amount},
          note = ${note},
          updated_at = now()
        where id = ${data.id} and company_id = ${actor.companyId}
      `;
      savedId = data.id;
    } else {
      savedId = randomBytes(16).toString("hex");
      await sql`
        insert into expenses (
          id, company_id, user_id, agent_name, business_date, account_number, description, amount, note
        ) values (
          ${savedId}, ${actor.companyId}, ${actor.id}, ${data.agentName}, ${data.businessDate},
          ${data.accountNumber}, ${description}, ${data.amount}, ${note}
        )
      `;
    }
    return { id: savedId };
  });

export const deleteExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => id.trim())
  .handler(async ({ context, data: id }) => {
    const actor = await requireActor(context.userId);
    const sql = await getSql();
    const found = await sql<{ user_id: string }>`
      select user_id from expenses where id = ${id} and company_id = ${actor.companyId} limit 1
    `;
    if (!found[0]) fail("Despesa não encontrada.");
    await sql`
      delete from expenses where id = ${id} and company_id = ${actor.companyId}
    `;
    return { ok: true as const };
  });

