/**
 * The delivery being typed (M4), kept while the app is open: leaving the page to look at something
 * and coming back finds it. And the way a new piece, saved in its own form, joins it.
 */
import { EMPTY_DELIVERY, type DeliveryForm } from '@/features/receiving/model';
import type { SystemId } from '@/theme';

import { readDraft } from './drafts';
import { currentActorKey } from './session';

const open = new Map<string, DeliveryForm>();
const keyOf = (system: SystemId) => `${system}:${currentActorKey()}`;

export const keepDelivery = (system: SystemId, form: DeliveryForm) =>
  void open.set(keyOf(system), form);

/** The delivery as it was left: in this session, or when the app locked. */
export const openDelivery = (system: SystemId): DeliveryForm =>
  readDraft<DeliveryForm>(system, 'delivery') ?? open.get(keyOf(system)) ?? EMPTY_DELIVERY;

let joins: ((productIds: number[]) => void) | null = null;
/** The receiving page waits for pieces saved in the form it opened. */
export function onNewPieces(join: (productIds: number[]) => void): () => void {
  joins = join;
  return () => {
    if (joins === join) joins = null;
  };
}
export const newPiecesSaved = (productIds: number[]) => joins?.(productIds);
