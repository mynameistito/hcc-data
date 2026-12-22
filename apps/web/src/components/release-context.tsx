import { Effect, Schema } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { useEffect, useRef, useState } from "react";

const ReleaseCard = Html.component({
  name: "ReleaseContext",
  props: Schema.Struct({ version: Schema.String, details: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ({ model }) => model,
  view: (h) =>
    h.div.children(
      h.p.children(h.props.version),
      h.p.children(h.props.details)
    ),
});

interface ReleaseProps {
  version: string;
  details: string;
}

const startReleaseCard = (
  node: HTMLElement | null,
  props: ReleaseProps,
  onRender: (props: ReleaseProps | null) => void
) => {
  const controller = new AbortController();

  if (node) {
    const program = BrowserHost.mountEffect(ReleaseCard, props, node).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          if (!controller.signal.aborted) {
            onRender(props);
          }
        })
      ),
      Effect.andThen(Effect.never),
      Effect.scoped
    );

    void Effect.runPromise(program, { signal: controller.signal }).catch(() => {
      if (!controller.signal.aborted) {
        onRender(null);
      }
    });
  }

  return () => {
    controller.abort();
  };
};

export const ReleaseContext = ({ version, details }: ReleaseProps) => {
  const root = useRef<HTMLDivElement>(null);

  const [rendered, setRendered] = useState<ReleaseProps | null>(null);

  const mounted = rendered?.version === version && rendered.details === details;

  useEffect(
    () => startReleaseCard(root.current, { version, details }, setRendered),
    [version, details]
  );

  return (
    <details className="release-island">
      <summary>Release details</summary>
      <div ref={root} hidden={!mounted} />
      {!mounted && (
        <>
          <p>{version}</p>
          <p>{details}</p>
        </>
      )}
    </details>
  );
};
