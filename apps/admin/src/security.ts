export type Role = 'member'|'reviewer'|'manager'|'director'|'admin'
const valid = new Set<Role>(['member','reviewer','manager','director','admin'])
export function isAdminReader(roles: readonly string[]): boolean { return roles.some(role => role==='manager'||role==='director'||role==='admin') }
export function isAdminWriter(roles: readonly string[]): boolean { return roles.some(role => role==='manager'||role==='admin') }
export function safeMinutes(value: unknown): number { const n=Number(value); return Number.isSafeInteger(n)&&n>=0?n:0 }
export function formatHours(value: unknown): string { const n=safeMinutes(value); return `${Math.floor(n/60)}h ${n%60}m` }
export function escapeHtml(value: unknown): string {
  const map: Record<string,string> = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
  return String(value??'').replace(/[&<>"']/g, c => map[c]!)
}
export function normalizeRoleList(values: readonly string[]): Role[] { return [...new Set(values.filter((v):v is Role=>valid.has(v as Role)))] }
