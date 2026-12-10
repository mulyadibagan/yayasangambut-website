export function financeOwner(user) {
  return !!user && user.role === 'admin' && user.email?.toLowerCase() === 'mulyadi@yayasangambut.org' && !user.disabled;
}

export function financeDashboardAccess(user) {
  return financeOwner(user) || (!!user && !user.disabled && user.email?.toLowerCase() === 'rienaprasiddha@yayasangambut.org');
}

const aprilCashViewers = new Set(['zamharier@yayasangambut.org', 'rafimerbamas@yayasangambut.org']);

export function aprilCashAccess(user) {
  return financeDashboardAccess(user) || (!!user && !user.disabled && aprilCashViewers.has(user.email?.toLowerCase()));
}
