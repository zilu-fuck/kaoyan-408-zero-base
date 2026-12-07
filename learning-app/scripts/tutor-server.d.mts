import type { IncomingMessage, ServerResponse } from 'node:http'

export function createTutorHandler(options?: { signal?: AbortSignal }): (request: IncomingMessage, response: ServerResponse) => boolean
export function findCodex(): string | null
