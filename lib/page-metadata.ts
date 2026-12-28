import type { Metadata } from "next";

/**
 * Title, description and social-card text for one page.
 * The card image comes from the `opengraph-image.jpg` next to the page.
 */
export function pageMetadata(title: string, description: string): Metadata {
  const social = `${title} · myk clawd`;
  return {
    title,
    description,
    openGraph: {
      title: social,
      description,
      type: "website",
      siteName: "myk clawd",
      locale: "en_US",
    },
    twitter: { card: "summary_large_image", title: social, description },
  };
}
