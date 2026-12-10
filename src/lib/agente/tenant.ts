const LAST_TENANT_KEY = "gestbancos.last-tenant";
const LAST_USER_KEY = "gestbancos.last-user";

export type TenantPath = { companySlug: string; username: string };

function validPart(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,62}$/.test(value);
}

export function readTenantPath(pathname = window.location.pathname): TenantPath | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length !== 2 || !validPart(parts[0]) || !validPart(parts[1])) return null;
  return { companySlug: parts[0], username: parts[1] };
}

export function readRememberedTenant(): TenantPath | null {
  const companySlug = localStorage.getItem(LAST_TENANT_KEY) ?? "";
  const username = localStorage.getItem(LAST_USER_KEY) ?? "";
  return validPart(companySlug) && validPart(username) ? { companySlug, username } : null;
}

export function rememberTenant(path: TenantPath): void {
  if (!validPart(path.companySlug) || !validPart(path.username)) return;
  localStorage.setItem(LAST_TENANT_KEY, path.companySlug);
  localStorage.setItem(LAST_USER_KEY, path.username);
}

export function tenantLoginPath(path: TenantPath): string {
  return `/${encodeURIComponent(path.companySlug)}/${encodeURIComponent(path.username)}`;
}
