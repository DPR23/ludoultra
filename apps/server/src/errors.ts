import type { ErrorCode } from '@ludo/shared';

/** An expected failure with a message that is safe to show to the player. Anything else is logged and becomes a 500. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

/** Same for socket intents; the code is part of the wire protocol. */
export class IntentError extends Error {
  constructor(readonly code: ErrorCode, message: string) { super(message); }
}
