export const hccDirectory =
  "https://services1.arcgis.com/R6s0QqCMQdwKY6yp/ArcGIS/rest/services";

export interface ArcGisSource {
  id: string;
  name: string;
  service: string;
  layer: number;
  category: string;
  itemId: string;
  caveat: string;
  baseUrl?: string;
  briefFields?: string[];
  briefEditDate?: string;
  briefPageLimit?: number;
}

export const endpoint = (source: ArcGisSource): string =>
  `${source.baseUrl ?? hccDirectory}/${source.service}/FeatureServer/${source.layer}`;

export const itemUrl = (source: ArcGisSource): string =>
  `https://www.arcgis.com/home/item.html?id=${source.itemId}`;

export const itemMetadataUrl = (source: ArcGisSource): string =>
  `https://www.arcgis.com/sharing/rest/content/items/${source.itemId}?f=json`;

export const queryUrl = (
  source: ArcGisSource,
  parameters: Record<string, string>
): string =>
  `${endpoint(source)}/query?${new URLSearchParams({
    f: "json",
    where: "1=1",
    ...parameters,
  })}`;

export const countUrl = (source: ArcGisSource): string =>
  queryUrl(source, { returnCountOnly: "true" });

export const evidenceLicence = (info: string): string | null => {
  if (
    /creativecommons\.org\/licenses\/by\/4\.0\b|creative commons attribution 4\.0 international/iu.test(
      info
    )
  ) {
    return "CC BY 4.0";
  }

  if (/creativecommons\.org\/licenses\/by\/3\.0\/nz\b/iu.test(info)) {
    return "CC BY 3.0 NZ";
  }

  return null;
};
