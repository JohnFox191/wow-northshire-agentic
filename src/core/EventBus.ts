import type { BusEvents, EventName } from '../state/types';

type Handler<E extends EventName> = (p: BusEvents[E]) => void;

/** Typed event bus — the cross-system API. See state/types.ts BusEvents for the contract. */
export class EventBus {
  private map = new Map<string, Set<Handler<EventName>>>();

  on<E extends EventName>(name: E, cb: Handler<E>): () => void {
    let set = this.map.get(name);
    if (!set) { set = new Set(); this.map.set(name, set); }
    set.add(cb as Handler<EventName>);
    return () => { set!.delete(cb as Handler<EventName>); };
  }

  emit<E extends EventName>(name: E, payload: BusEvents[E]): void {
    const set = this.map.get(name);
    if (!set) return;
    // Snapshot iteration (AUDIT P2-1, CI1 re-apply): an emit sees a STABLE listener list. A
    // handler that subscribes during the emit (QuestSystem accepting a quest while handling
    // 'quest.accepted') no longer fires twice in one emit, and an unsubscribe can no longer
    // skip a neighbour. One small array per emit buys determinism for the whole codebase.
    for (const cb of [...set]) {
      try { (cb as (p: BusEvents[E]) => void)(payload); }
      catch (e) { console.error(`[bus] handler for "${name}" threw:`, e); }
    }
  }
}
