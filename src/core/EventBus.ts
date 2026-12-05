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
    for (const cb of set) {
      try { (cb as (p: BusEvents[E]) => void)(payload); }
      catch (e) { console.error(`[bus] handler for "${name}" threw:`, e); }
    }
  }
}
