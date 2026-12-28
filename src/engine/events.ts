/**
 * Strongly-typed publish/subscribe event bus.
 * Skills, quests, achievements, and UI panels all subscribe here instead of
 * coupling core engine logic to specific game content.
 */
export type EventHandler<T> = (payload: T) => void;

export class EventBus<Events extends object> {
  private listeners = new Map<keyof Events, Set<EventHandler<unknown>>>();

  on<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    let bucket = this.listeners.get(event);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(event, bucket);
    }
    const wrapped = handler as EventHandler<unknown>;
    bucket.add(wrapped);
    return () => this.off(event, handler);
  }

  once<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    const unsub = this.on(event, (payload) => {
      unsub();
      handler(payload);
    });
    return unsub;
  }

  off<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): void {
    const bucket = this.listeners.get(event);
    if (!bucket) return;
    bucket.delete(handler as EventHandler<unknown>);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const bucket = this.listeners.get(event);
    if (!bucket || bucket.size === 0) return;
    // Snapshot to stay safe if a listener unsubscribes during emit.
    for (const fn of [...bucket]) {
      fn(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
