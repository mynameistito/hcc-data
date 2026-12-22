import { useState } from "react";

import { number } from "../model.ts";
import { frame, riverPath } from "../river.ts";
import type { CityStories } from "../stories.ts";

interface Label {
  anchor?: "start" | "end";
  small?: boolean;
}

// Suburbs with room for a label. Those beside the river, or each other, run
// sideways. Phones show the small set. The full list sits further down the page.
const labels = new Map<string, Label>([
  ["pukete", { anchor: "end" }],
  ["flagstaff", { anchor: "start", small: true }],
  ["rototuna-north", {}],
  ["te-rapa", { small: true }],
  ["chartwell", { small: true }],
  ["nawton", {}],
  ["dinsdale", { anchor: "end" }],
  ["frankton", { anchor: "end" }],
  ["hamilton-central", { anchor: "end", small: true }],
  ["claudelands", { anchor: "start" }],
  ["hamilton-east", { anchor: "start" }],
  ["hillcrest", { small: true }],
  ["melville", { small: true }],
  ["temple-view", {}],
  ["peacocke", {}],
]);

export const CityMap = ({ stories }: { stories: CityStories }) => {
  const [active, setActive] = useState("Playgrounds");

  const layer =
    stories.map.find((item) => item.name === active) ?? stories.map[0];

  const linkedLayer = layer?.ids.length === 1 ? layer.ids[0] : undefined;

  return (
    <section className="city">
      <div className="city-copy">
        <h1>How Hamilton is changing</h1>
        <p>
          Whether homes keep up with people, where the traffic went, and which
          suburbs miss out. All from public records you can check.
        </p>
        <div className="actions">
          <a className="button primary" href="/explore">
            Explore data
          </a>
          <a className="button" href="/map">
            Open street map
          </a>
        </div>
        <fieldset className="city-layers">
          <legend>Show on the map</legend>
          {stories.map.map(({ name, count }) => (
            <label key={name}>
              <input
                type="radio"
                name="city-layer"
                value={name}
                checked={name === layer?.name}
                onChange={() => {
                  setActive(name);
                }}
              />
              <span>{name}</span>
              <span>{number.format(count)}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <figure className="city-figure">
        <svg
          aria-label="Suburbs of Hamilton along the Waikato River"
          viewBox={`0 0 ${frame.width} ${frame.height}`}
        >
          <path className="city-river" d={riverPath} />
          {stories.map.map(({ name, path }) => (
            <path
              className={name === layer?.name ? "city-dots on" : "city-dots"}
              d={path}
              key={name}
            />
          ))}
          <text
            className="city-river-name"
            transform="translate(56 30) rotate(56)"
          >
            Waikato River
          </text>
          {stories.suburbs.flatMap(({ name, slug, point }) => {
            const place = labels.get(slug);

            return point && place
              ? [
                  <a
                    className={
                      place.small === true
                        ? "city-label"
                        : "city-label wide-only"
                    }
                    href={`/suburbs/${slug}`}
                    key={slug}
                  >
                    <text
                      textAnchor={place.anchor ?? "middle"}
                      x={point.x}
                      y={point.y}
                    >
                      {name}
                    </text>
                  </a>,
                ]
              : [];
          })}
        </svg>
        <figcaption>
          {layer && (
            <span aria-live="polite">
              {number.format(layer.count)} {layer.unit}.{" "}
              <a
                href={
                  linkedLayer === undefined
                    ? "/cycling/infrastructure"
                    : `/map?layer=${linkedLayer}`
                }
              >
                See each one
              </a>
            </span>
          )}
          <span>
            River line{" "}
            <a href="https://www.openstreetmap.org/copyright">
              © OpenStreetMap contributors
            </a>
          </span>
        </figcaption>
      </figure>
    </section>
  );
};
