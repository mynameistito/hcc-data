import type { Dataset } from "../../../packages/core/types.ts";

const canonicalOrigin = "https://hcc-data.mynameistito.com";

const tagline =
  "Explore Hamilton’s public data. Find verified releases, city maps, source notes and downloads.";

export const pageHead = (
  path: string,
  name = "Hamilton public data",
  description = tagline,
  dataset?: Dataset
) => {
  const url = [canonicalOrigin, path].join("/");
  const title = `${name} · HCC-Data`;

  const jsonLd = dataset
    ? {
        description,
        url,
        "@context": "https://schema.org",
        "@type": "Dataset",
        name: dataset.name,
        isBasedOn: dataset.sourceUrl,
        creator: { "@type": "Organization", name: dataset.publisher },
        license: dataset.licence ?? undefined,
      }
    : {
        description,
        url,
        "@context": "https://schema.org",
        "@type": path ? "WebPage" : "WebSite",
        name: title,
        inLanguage: "en-NZ",
      };

  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:locale", content: "en_NZ" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(jsonLd).replaceAll("<", "\\u003c"),
      },
    ],
  };
};
