import type { CrmLogEntry } from '../src/shared/domain';
/** Keep payment and delivery audit records even when pruning routine CRM events. */
export function retainCrmLogs(logs: CrmLogEntry[]): CrmLogEntry[] {
  let ordinary = 0;
  return logs.filter(log => {
    if (log.event.startsWith('tribute.') || log.event.startsWith('delivery.')) return true;
    ordinary += 1;
    return ordinary <= 50;
  });
}
