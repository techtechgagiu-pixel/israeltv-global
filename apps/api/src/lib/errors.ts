export class HttpError extends Error {
  constructor(public statusCode: number, public code: string, message?: string, public details?: unknown) {
    super(message ?? code);
  }
}
export const notFound = (what = 'resource') => new HttpError(404, 'not_found', `${what} not found`);
export const forbidden = (msg = 'forbidden') => new HttpError(403, 'forbidden', msg);
export const unauthorized = (msg = 'authentication required') => new HttpError(401, 'unauthorized', msg);
export const badRequest = (code: string, msg?: string) => new HttpError(400, code, msg);
