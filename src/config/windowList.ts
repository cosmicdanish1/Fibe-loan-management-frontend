import { navConfig, type MenuItem } from '../components/navigation/navConfig';

export interface WindowGroup { label: string; options: { value: string; label: string }[] }

// Menus whose entries are windows. File, Help, Exit and Settings hold commands, not windows.
const WINDOW_MENUS = ['admin', 'masters', 'transaction', 'reports', 'utility'];

/** "4.2 Cash Book Monthly" -> "Cash Book Monthly" */
export const plainTitle = (title: string): string => title.replace(/^\d+(\.\d+)*\.?\s+/, '').trim();

function leaves(items: MenuItem[], out: { action: string; label: string }[] = []) {
  for (const it of items) {
    if (it.submenu) leaves(it.submenu, out);
    else if (it.action) out.push({ action: it.action, label: plainTitle(it.title) });
  }
  return out;
}

/** Every window of the navigation bar, grouped by its menu. A window listed twice in the menu appears once. */
export function windowGroups(): WindowGroup[] {
  const seen = new Set<string>();
  const groups: WindowGroup[] = [];
  for (const menu of navConfig.filter((m) => WINDOW_MENUS.includes(m.id))) {
    const options = leaves(menu.items)
      .filter((l) => { const k = `${l.action}|${l.label}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .map((l) => ({ value: l.label, label: l.label }));
    if (options.length) groups.push({ label: plainTitle(menu.title), options });
  }
  return groups;
}
