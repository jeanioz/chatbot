import type { Session } from "next-auth";
import type { z } from "zod";
import { auth } from "@/app/(auth)/auth";
import { ChatbotError, type Surface } from "@/lib/errors";

/**
 * Reads a search parameter, failing with `bad_request:api` when it is absent.
 */
export function requireSearchParam(request: Request, name: string): string {
  const value = new URL(request.url).searchParams.get(name);

  if (!value) {
    throw new ChatbotError("bad_request:api", `Parameter ${name} is required.`);
  }

  return value;
}

/**
 * Resolves the current session, failing with `unauthorized:<surface>` when the
 * request is not authenticated.
 */
export async function requireSession(
  surface: Surface
): Promise<Session & { user: NonNullable<Session["user"]> }> {
  const session = await auth();

  if (!session?.user) {
    throw new ChatbotError(`unauthorized:${surface}`);
  }

  return session as Session & { user: NonNullable<Session["user"]> };
}

/**
 * Fails with `forbidden:<surface>` when a resource belongs to another user.
 */
export function requireOwnership({
  ownerId,
  session,
  surface,
}: {
  ownerId: string | null | undefined;
  session: Session;
  surface: Surface;
}) {
  if (ownerId !== session.user?.id) {
    throw new ChatbotError(`forbidden:${surface}`);
  }
}

/**
 * Parses a JSON body against a schema, failing with `bad_request:api` when the
 * body does not match.
 */
export async function parseJsonBody<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
  message = "Invalid request body."
): Promise<z.infer<TSchema>> {
  const body = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    throw new ChatbotError("bad_request:api", message);
  }

  return parsed.data as z.infer<TSchema>;
}

/**
 * Turns thrown ChatbotErrors into their HTTP responses so route handlers can
 * use the helpers above instead of branching on every failure case.
 */
export function withErrorHandling<TArgs extends unknown[]>(
  handler: (...args: TArgs) => Promise<Response>
): (...args: TArgs) => Promise<Response> {
  return async (...args: TArgs) => {
    try {
      return await handler(...args);
    } catch (error) {
      if (error instanceof ChatbotError) {
        return error.toResponse();
      }

      throw error;
    }
  };
}
