import type { SymbolName } from './ui/icons';
import { complete, completeButton, waitForCompletion } from './ui/button-state';
import { showDialog } from './ui/dialog';
import { symbolPill } from './ui/forms';
import { button } from './ui/elements';
import type { Reply } from './messages';
import { kindLabels, type OwnerCopy } from './owner-copy';
import { ownerCall, type OwnerCommand } from './owner-transport';

export type Language = 'en' | 'de';
export type Page<T> = { items: T[]; next: number | null };

export interface OwnerView {
  copy: OwnerCopy;
  language: Language;
  stage: HTMLElement;
  reload(): Promise<void>;
  locked(message?: string): Promise<void>;
  report(reply: Reply, output?: HTMLElement): boolean;
  banner(message: string, extra?: HTMLElement): void;
}

const symbols: Record<keyof typeof kindLabels, SymbolName> = {
  health: 'favorite', travel: 'flight', food: 'restaurant', private: 'lock', credentials: 'lock',
  identity: 'badge', contact: 'call', preferences: 'tune', work: 'work', education: 'school',
  location: 'location_on', schedule: 'schedule', activities: 'directions_run', finances: 'paid', relationships: 'person',
  'working-rules': 'checklist',
};

export function kindLabel(view: OwnerView, kind: keyof typeof kindLabels) {
  return kindLabels[kind][view.language === 'de' ? 1 : 0];
}

export function kindPill(view: OwnerView, kind: keyof typeof kindLabels) {
  return symbolPill(kindLabel(view, kind), kindSymbol(kind));
}

export const kindSymbol = (kind: keyof typeof kindLabels) => symbols[kind];

export function doneAction(view: OwnerView, title: string, done: string, run: () => Promise<Reply>,
  output?: HTMLElement, after?: (reply: Reply) => void | Promise<void>) {
  const control = completeButton(title, done, async () => {
    const reply = await run();
    if (!view.report(reply, output)) return;
    complete(control);
    await waitForCompletion(control);
    await after?.(reply);
  });
  return control;
}

export function dialog(view: OwnerView, title: string, build: Parameters<typeof showDialog>[2], closeLabel = view.copy.cancel) {
  return showDialog(view.stage, title, build, closeLabel);
}

export async function paginate<T>(view: OwnerView, root: HTMLElement, read: (offset: number) => OwnerCommand,
  render: (items: T[]) => void) {
  const load = async (offset: number) => {
    const reply = await ownerCall(read(offset));
    if (!view.report(reply)) return;
    const { items, next } = reply.value as Page<T>;
    render(items);
    if (next !== null) {
      root.append(button(view.copy.more, async () => {
        root.replaceChildren();
        await load(next);
      }));
    }
  };
  await load(0);
}
