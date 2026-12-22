import { HccError } from "../../packages/sdk/index.ts";
import type { HccClientOptions } from "../../packages/sdk/index.ts";

export const MAX_REQUEST_BYTES = 64 * 1024;
const MAX_REST_BYTES = 256 * 1024;

export const readText = async (
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
  signal: AbortSignal
) => {
  if (!body) {
    return "";
  }

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";

  await body.pipeTo(
    new WritableStream({
      write(chunk: Uint8Array) {
        size += chunk.byteLength;

        if (size > maxBytes) {
          throw new HccError("The payload exceeds the byte limit.", {
            code: "PAYLOAD_TOO_LARGE",
          });
        }

        text += decoder.decode(chunk, { stream: true });
      },
    }),
    { signal }
  );

  return text + decoder.decode();
};

type Dispatch = NonNullable<HccClientOptions["fetch"]>;

const boundedResponse = async (request: Request, dispatch: Dispatch) => {
  const response = await dispatch(request);
  const body = await readText(response.body, MAX_REST_BYTES, request.signal);

  return new Response(body === "" ? null : body, {
    headers: response.headers,
    status: response.status,
  });
};

export const boundedFetch =
  (dispatch: Dispatch) => async (request: Request) => {
    const { signal } = request;

    signal.throwIfAborted();

    const aborted = Promise.withResolvers<never>();

    const onAbort = () => {
      aborted.reject(new Error("The API call was aborted."));
    };

    signal.addEventListener("abort", onAbort, { once: true });

    try {
      return await Promise.race([
        boundedResponse(request, dispatch),
        aborted.promise,
      ]);
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  };
