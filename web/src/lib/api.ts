/**
 * Browser-side API client. Every call goes to /api/* on this same origin, which
 * Next rewrites to the NestJS API, so the httpOnly session cookie is first-party.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: string[] = [],
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface ErrorBody {
  message?: string;
  details?: string[];
  code?: string;
}

const FALLBACK_MESSAGES: Record<number, string> = {
  429: "Too many requests. Wait a moment and try again.",
  502: "The server is unreachable right now. Try again shortly.",
  503: "The server is starting up. Try again in a few seconds.",
};

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      credentials: "same-origin",
      // FormData sets its own multipart Content-Type (with the boundary), so leave it alone.
      headers: {
        Accept: "application/json",
        ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, "You appear to be offline. Check your connection and try again.");
  }

  if (response.status === 204) return undefined as T;

  const body = (await response.json().catch(() => null)) as (T & ErrorBody) | null;
  if (!response.ok) {
    const message = body?.message ?? FALLBACK_MESSAGES[response.status] ?? `Request failed (${response.status}).`;
    throw new ApiError(response.status, message, body?.details ?? [], body?.code);
  }
  return body as T;
}

export const json = (value: unknown): RequestInit["body"] => JSON.stringify(value);
