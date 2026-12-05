import { NextResponse } from "next/server";
import { requestContext } from "./server";

/** The body of a 500 answered by withErrors. */
export const SERVER_ERROR = "Something went wrong on the server; try again in a moment.";

/**
 * Wraps a route handler so an unexpected error (the database is down, a query fails) is logged with the request's
 * correlation id and answered with a JSON 500, instead of escaping as Next's bare HTML error page with nothing in
 * the structured log. Expected failures (bad input, not found) stay in the handler as 4xx answers.
 */
export function withErrors<A extends unknown[]>(
  handler: (...args: A) => Promise<Response>,
): (...args: A) => Promise<Response> {
  return async (...args: A) => {
    try {
      return await handler(...args);
    } catch (err) {
      const req = args[0] instanceof Request ? args[0] : null;
      const where = req ? { method: req.method, path: new URL(req.url).pathname } : {};
      let requestId: string | undefined;
      try {
        const ctx = await requestContext();
        requestId = ctx.requestId;
        ctx.log.error({ err, ...where }, "request failed");
      } catch {
        console.error("request failed", where, err);
      }
      return NextResponse.json(
        requestId ? { error: SERVER_ERROR, request_id: requestId } : { error: SERVER_ERROR },
        { status: 500 },
      );
    }
  };
}
