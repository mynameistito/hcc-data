import type { FeatureCollection, Point } from "geojson";
import { Layers2, MapPin, Maximize2 } from "lucide-react";
import type {
  GeoJSONSource,
  Map as CityMap,
  MapLayerMouseEvent,
  MapOptions,
} from "maplibre-gl";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import type { Location, MapLayer } from "../model.ts";
import { number } from "../model.ts";

import "maplibre-gl/dist/maplibre-gl.css";

const centre: [number, number] = [175.279, -37.784];
const minZoom = 7;
const maxZoom = 18;
const maxLatitude = 85.051129;
const pageSize = 50;

const palette = [
  "#bd1029",
  "#0b5f6b",
  "#6b4aa0",
  "#a85a00",
  "#1b1a17",
  "#3f7a2b",
];

const colourAt = (index: number) =>
  palette[index % palette.length] ?? "#bd1029";

type MapMode = "points" | "heat";

const loading = "loading";
const contextLost = "context-lost";

type MapStatus = typeof loading | typeof contextLost | "ready" | "unavailable";

interface LocationEntry {
  key: string;
  item: Location;
  colour: string;
}

type LocationFeatures = FeatureCollection<
  Point,
  { key: string; colour: string }
>;

const emptyFeatures: LocationFeatures = {
  type: "FeatureCollection",
  features: [],
};

const style: MapOptions["style"] = {
  version: 8,
  sources: {
    basemap: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
    },
    published: {
      type: "geojson",
      data: emptyFeatures,
      promoteId: "key",
      cluster: true,
      clusterRadius: 34,
      clusterMaxZoom: 14,
    },
    density: { type: "geojson", data: emptyFeatures },
  },
  layers: [
    {
      id: "basemap",
      type: "raster",
      source: "basemap",
      paint: { "raster-saturation": -0.52 },
    },
    {
      id: "heat",
      type: "heatmap",
      source: "density",
      layout: { visibility: "none" },
      paint: { "heatmap-opacity": 0.9, "heatmap-radius": 24 },
    },
    {
      id: "clusters",
      type: "circle",
      source: "published",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": "#1b1a17",
        "circle-radius": ["step", ["get", "point_count"], 10, 15, 15, 50, 20],
        "circle-stroke-color": "white",
        "circle-stroke-width": 2,
      },
    },
    {
      id: "points",
      type: "circle",
      source: "published",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": ["get", "colour"],
        "circle-radius": 6,
        "circle-stroke-color": "white",
        "circle-stroke-width": 1.5,
      },
    },
  ],
};

const validCoordinates = (lon: number, lat: number) =>
  Math.abs(lon) <= 180 && Math.abs(lat) <= maxLatitude;

const parseView = (view: string): [number, number, number] => {
  const parts = view
    .split(",")
    .map((part) => (part.trim() ? Number(part) : Number.NaN));

  const [lon = Number.NaN, lat = Number.NaN, zoom = Number.NaN] = parts;

  if (
    parts.length !== 3 ||
    !validCoordinates(lon, lat) ||
    !Number.isFinite(zoom)
  ) {
    return [...centre, 11.4];
  }

  return [lon, lat, Math.max(minZoom, Math.min(maxZoom, zoom))];
};

const locationEntries = (layers: MapLayer[]) =>
  layers.map((layer, index) => {
    const duplicates = new Map<string, number>();
    const entries: LocationEntry[] = [];

    for (const item of layer.locations) {
      if (validCoordinates(item.longitude, item.latitude)) {
        const identity = JSON.stringify([
          layer.id,
          item.name,
          item.suburb,
          item.longitude,
          item.latitude,
          item.date,
          item.value,
        ]);

        const occurrence = (duplicates.get(identity) ?? 0) + 1;
        duplicates.set(identity, occurrence);
        entries.push({
          item,
          key: `${identity}-${occurrence}`,
          colour: colourAt(index),
        });
      }
    }

    return { layer, entries };
  });

const makeFeatures = (entries: LocationEntry[]): LocationFeatures => ({
  type: "FeatureCollection",
  features: entries.map(({ item, key, colour }) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [item.longitude, item.latitude] },
    properties: { colour, key },
  })),
});

const loadMapLibre = async () => {
  const [
    { Map: LibreMap, NavigationControl, setWorkerUrl },
    { default: workerUrl },
  ] = await Promise.all([
    import("maplibre-gl"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
  ]);

  setWorkerUrl(workerUrl);

  return { LibreMap, NavigationControl };
};

const attachMapListeners = (
  instance: CityMap,
  onPosition: (position: string) => void,
  onPick: (id: string) => void,
  isActive: () => boolean
) => {
  instance.on("moveend", () => {
    const { lng, lat } = instance.getCenter().wrap();
    onPosition(
      `${lng.toFixed(5)},${lat.toFixed(5)},${instance.getZoom().toFixed(2)}`
    );
  });
  instance.on("click", "points", (event) => {
    const id = event.features?.[0]?.id;

    if (id !== undefined) {
      onPick(String(id));
    }
  });
  instance.on("click", "clusters", (event: MapLayerMouseEvent) => {
    const rawId: unknown = event.features?.[0]?.properties.cluster_id;
    const clusterId = Number(rawId);
    const source = instance.getSource<GeoJSONSource>("published");

    if (source && Number.isInteger(clusterId)) {
      void source
        .getClusterExpansionZoom(clusterId)
        .then((zoom) => {
          if (isActive()) {
            instance.easeTo({ center: event.lngLat, zoom });
          }

          return zoom;
        })
        .catch(() => {
          // A filter change can invalidate the clicked cluster while its zoom is resolving.
        });
    }
  });
};

const mapMessages = {
  [loading]: "Loading Hamilton map…",
  unavailable: "Interactive map unavailable. Browse the locations below.",
  [contextLost]:
    "The map’s graphics context was lost. Browse the locations below.",
};

interface MapCallbacks {
  onError: (failed: boolean) => void;
  onInstance: (instance: CityMap | null) => void;
  onPick: (id: string) => void;
  onPosition: (position: string) => void;
  onStatus: (status: MapStatus) => void;
}

const mountMap = (node: HTMLElement | null, callbacks: MapCallbacks) => {
  let active = true;
  let map: CityMap | null = null;
  let styleReady = false;

  const start = async () => {
    try {
      const { LibreMap, NavigationControl } = await loadMapLibre();

      if (!node || !active) {
        return;
      }

      const current = new LibreMap({
        container: node,
        center: centre,
        zoom: 11.4,
        cooperativeGestures: true,
        maxPitch: 0,
        dragRotate: false,
        minZoom,
        maxZoom,
        style,
      });

      map = current;
      current.addControl(
        new NavigationControl({ showCompass: false }),
        "top-right"
      );
      attachMapListeners(
        current,
        callbacks.onPosition,
        callbacks.onPick,
        () => active
      );
      current.on("error", () => {
        callbacks.onError(true);

        if (!styleReady) {
          callbacks.onStatus("unavailable");
        }
      });
      current.on("webglcontextlost", () => {
        callbacks.onInstance(null);
        callbacks.onStatus(contextLost);
      });
      current.on("style.load", () => {
        styleReady = true;
        callbacks.onInstance(current);
        callbacks.onStatus("ready");
      });
    } catch {
      if (active) {
        map?.remove();

        map = null;
        callbacks.onStatus("unavailable");
      }
    }
  };

  void start();

  return () => {
    active = false;
    map?.remove();
  };
};

const MapSurface = ({
  features,
  instance,
  mode,
  onError,
  onInstance,
  onPick,
  onPosition,
  onStatus,
  opacity,
  status,
  viewport,
}: MapCallbacks & {
  features: LocationFeatures;
  instance: CityMap | null;
  mode: MapMode;
  opacity: number;
  status: MapStatus;
  viewport: string;
}) => {
  const root = useRef<HTMLDivElement>(null);

  useEffect(
    () =>
      mountMap(root.current, {
        onError,
        onInstance,
        onPick,
        onPosition,
        onStatus,
      }),
    [onError, onInstance, onPick, onPosition, onStatus]
  );

  useEffect(() => {
    if (instance) {
      const [lon, lat, zoom] = parseView(viewport);
      instance.jumpTo({ zoom, center: [lon, lat] });
    }
  }, [instance, viewport]);

  useEffect(() => {
    let active = true;

    const update = async () => {
      if (!instance) {
        return;
      }

      try {
        await Promise.all([
          instance.getSource<GeoJSONSource>("published")?.setData(features),
          instance.getSource<GeoJSONSource>("density")?.setData(features),
        ]);
      } catch {
        if (active) {
          onError(true);
        }
      }
    };

    void update();

    return () => {
      active = false;
    };
  }, [features, instance, onError]);

  useEffect(() => {
    if (instance) {
      instance.setLayoutProperty(
        "heat",
        "visibility",
        mode === "heat" ? "visible" : "none"
      );
      instance.setPaintProperty("heat", "heatmap-opacity", opacity);

      for (const id of ["points", "clusters"]) {
        instance.setLayoutProperty(
          id,
          "visibility",
          mode === "points" ? "visible" : "none"
        );
        instance.setPaintProperty(id, "circle-opacity", opacity);
      }
    }
  }, [instance, mode, opacity]);

  return (
    <div className="map-frame">
      {status !== "ready" && (
        <output className="map-loading">
          <MapPin aria-hidden="true" size={28} />
          <span>{mapMessages[status]}</span>
        </output>
      )}
      <section
        aria-label="Interactive map of Hamilton"
        className="map-canvas"
        ref={root}
        style={{ visibility: status === "ready" ? "visible" : "hidden" }}
      />
    </div>
  );
};

const LocationList = ({
  attribution,
  canLocate,
  locations,
  onMore,
  onSelect,
  total,
}: {
  attribution: Set<string>;
  canLocate: boolean;
  locations: LocationEntry[];
  onMore: () => void;
  onSelect: (entry: LocationEntry) => void;
  total: number;
}) => (
  <details className="location-list">
    <summary>Browse locations without the map</summary>
    {total === 0 ? (
      <p>No locations match this selection.</p>
    ) : (
      <ul>
        {locations.map((entry) => (
          <li key={entry.key}>
            {canLocate ? (
              <button
                type="button"
                onClick={() => {
                  onSelect(entry);
                }}
              >
                {entry.item.name}
              </button>
            ) : (
              <strong>{entry.item.name}</strong>
            )}{" "}
            <span>
              {[
                entry.item.suburb,
                entry.item.date,
                `${entry.item.latitude.toFixed(4)}, ${entry.item.longitude.toFixed(4)}`,
              ]
                .filter(Boolean)
                .join(", ")}
            </span>
          </li>
        ))}
      </ul>
    )}
    {locations.length < total && (
      <button
        className="button"
        type="button"
        onClick={() => {
          onMore();
        }}
      >
        Show more locations
      </button>
    )}
    {attribution.size > 0 && <p>{[...attribution].join(", ")}</p>}
  </details>
);

const mapHref = (position: string, enabled: Set<string>) => {
  const share = new URLSearchParams();

  if (position) {
    share.set("viewport", position);
  }

  const [onlyLayer] = enabled;

  if (enabled.size === 1 && onlyLayer !== undefined) {
    share.set("layer", onlyLayer);
  }

  const query = share.toString();

  return query ? `/map?${query}` : "/map";
};

export const MapView = ({
  layers,
  selected = "",
  viewport = "",
}: {
  layers: MapLayer[];
  selected?: string;
  viewport?: string;
}) => {
  const [instance, setInstance] = useState<CityMap | null>(null);
  const [status, setStatus] = useState<MapStatus>(loading);
  const [mapError, setMapError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const [choice, setChoice] = useState({
    selected,
    toggled: new Set<string>(),
  });

  const [term, setTerm] = useState("");
  const query = useDeferredValue(term.trim().toLowerCase());
  const [opacity, setOpacity] = useState(0.9);
  const [mode, setMode] = useState<MapMode>("points");
  const [picked, setPicked] = useState<string | null>(null);
  const [position, setPosition] = useState(viewport);
  const [visibleCount, setVisibleCount] = useState(pageSize);

  const indexed = useMemo(() => locationEntries(layers), [layers]);

  const selection = useMemo(() => {
    const enabled = new Set<string>();
    const attribution = new Set<string>();
    const matches = new Map<string, LocationEntry>();

    for (const { layer, entries } of indexed) {
      const defaultEnabled = !selected || layer.id === selected;

      const toggled =
        choice.selected === selected && choice.toggled.has(layer.id);

      if (defaultEnabled !== toggled) {
        enabled.add(layer.id);
        attribution.add(layer.attribution);

        for (const entry of entries) {
          if (
            `${entry.item.name} ${entry.item.suburb}`
              .toLowerCase()
              .includes(query)
          ) {
            matches.set(entry.key, entry);
          }
        }
      }
    }

    return { enabled, attribution, matches };
  }, [choice, indexed, query, selected]);

  const features = useMemo(
    () => makeFeatures([...selection.matches.values()]),
    [selection.matches]
  );

  const select = ({ key, item }: LocationEntry) => {
    instance?.easeTo({ center: [item.longitude, item.latitude], zoom: 15 });
    setPicked(key);
  };

  const toggle = (id: string) => {
    setChoice((previous) => {
      const toggled = new Set(
        previous.selected === selected ? previous.toggled : []
      );

      if (toggled.has(id)) {
        toggled.delete(id);
      } else {
        toggled.add(id);
      }

      return { selected, toggled };
    });
  };

  const retry = () => {
    setInstance(null);
    setStatus(loading);
    setMapError(false);
    setAttempt((current) => current + 1);
  };

  const details =
    picked === null ? undefined : selection.matches.get(picked)?.item;

  const visibleLocations = useMemo(
    () => [...selection.matches.values()].slice(0, visibleCount),
    [selection.matches, visibleCount]
  );

  return (
    <section className="panel map-panel">
      <div className="panel-head">
        <div>
          <h2>Map and locations</h2>
          <p aria-live="polite">
            {number.format(selection.matches.size)} published locations in this
            selection
          </p>
        </div>
        <a
          aria-label="Link to current map viewport"
          className="icon-button"
          href={mapHref(position, selection.enabled)}
        >
          <Maximize2 size={17} />
        </a>
      </div>
      <div className="map-controls">
        <label>
          <Layers2 aria-hidden="true" size={15} /> Display
          <select
            value={mode}
            onChange={(event) => {
              setMode(event.currentTarget.value === "heat" ? "heat" : "points");
            }}
          >
            <option value="points">Clustered locations</option>
            <option value="heat">Location density</option>
          </select>
        </label>
        <label>
          Opacity
          <input
            type="range"
            min="0.1"
            max="1"
            step="0.1"
            value={opacity}
            onChange={(event) => {
              setOpacity(event.currentTarget.valueAsNumber);
            }}
          />
        </label>
        <input
          aria-label="Find mapped locations"
          placeholder="Find a name or suburb"
          type="search"
          value={term}
          onChange={(event) => {
            setTerm(event.currentTarget.value);
            setVisibleCount(pageSize);
          }}
        />
      </div>
      <MapSurface
        key={attempt}
        features={features}
        instance={instance}
        mode={mode}
        onError={setMapError}
        onInstance={setInstance}
        onPick={setPicked}
        onPosition={setPosition}
        onStatus={setStatus}
        opacity={opacity}
        status={status}
        viewport={viewport}
      />
      {mapError && status === "ready" && (
        <output>
          Some map data could not load. Location records are available below.
        </output>
      )}
      {(status === "unavailable" || status === contextLost || mapError) && (
        <button className="button" type="button" onClick={retry}>
          Reload map
        </button>
      )}
      {layers.length > 0 && (
        <fieldset className="legend" aria-label="Map layers">
          {indexed.map(({ layer, entries }, index) => (
            <label key={layer.id}>
              <input
                type="checkbox"
                checked={selection.enabled.has(layer.id)}
                onChange={() => {
                  toggle(layer.id);
                }}
              />
              <i aria-hidden="true" style={{ background: colourAt(index) }} />
              {layer.name}
              {layer.count > entries.length &&
                ` (${number.format(entries.length)} of ${number.format(layer.count)})`}
            </label>
          ))}
        </fieldset>
      )}
      <div aria-live="polite">
        {details && (
          <div className="map-picked">
            <strong>{details.name}</strong>
            <span>
              {[details.suburb, details.date].filter(Boolean).join(", ")}
            </span>
            <span>
              {details.latitude.toFixed(5)}, {details.longitude.toFixed(5)}
            </span>
          </div>
        )}
      </div>
      <LocationList
        attribution={selection.attribution}
        canLocate={instance !== null}
        locations={visibleLocations}
        onMore={() => {
          setVisibleCount((count) => count + pageSize);
        }}
        onSelect={select}
        total={selection.matches.size}
      />
    </section>
  );
};
