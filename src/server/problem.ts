/** An error the client can act on, sent as RFC 9457 `application/problem+json`. */
export class Problem extends Error {
  readonly status: number;
  readonly type: string;
  readonly extra: Record<string, unknown>;

  constructor(status: number, type: string, detail: string, extra: Record<string, unknown> = {}) {
    super(detail);
    this.name = "Problem";
    this.status = status;
    this.type = type;
    this.extra = extra;
  }

  toResponse(): Response {
    return Response.json(
      { type: this.type, status: this.status, detail: this.message, ...this.extra },
      { status: this.status, headers: { "content-type": "application/problem+json" } },
    );
  }
}
