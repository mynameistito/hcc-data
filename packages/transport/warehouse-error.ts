export class WarehouseError extends Error {
  override name = "WarehouseError";
  readonly kind: string;
  readonly status?: number;
  readonly retryAfterMs?: number;

  constructor(
    kind: string,
    message: string,
    status?: number,
    retryAfterMs?: number
  ) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}
