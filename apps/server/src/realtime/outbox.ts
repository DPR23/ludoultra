import type { ServerToClient } from '@ludo/shared';

/** The only way server code talks to browsers. Every tab of a player gets every message. */
export interface Outbox {
  send<E extends keyof ServerToClient>(playerIds: Iterable<string>, event: E, ...payload: Parameters<ServerToClient[E]>): void;
}
