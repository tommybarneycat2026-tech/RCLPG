export const ADMINISTRATOR_ROLES = new Set(['Administrator', 'Admin', 'Owner', 'SuperAdmin', 'Super-Admin']);

export function isAdministratorRole(role) {
  return ADMINISTRATOR_ROLES.has(role);
}
