import "server-only";
import { unstable_rethrow } from "next/navigation";

export const answer = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Keeps people's data out of the server log. An error from the database quotes
 * everything that was being saved, so only the reason beneath it is written down.
 */
export function guarded(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    try {
      return await handler(request);
    } catch (error) {
      unstable_rethrow(error);
      const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      const words = reason instanceof Error ? `${reason.name}: ${reason.message.split("\n", 1)[0]}` : "unknown";
      console.error(`${request.method} ${new URL(request.url).pathname} failed. ${words}`);
      return answer({}, 500);
    }
  };
}
