/** Tells search engines what a page is about. */
export const JsonLd = ({ data }: { data: object }) => (
  <script
    type="application/ld+json"
    // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON, and no "<" can get out of it
    dangerouslySetInnerHTML={{
      __html: JSON.stringify({
        "@context": "https://schema.org",
        publisher: {
          "@type": "Organization",
          name: "Hack Club",
          url: "https://hackclub.com",
        },
        ...data,
      }).replace(/</g, "\\u003c"),
    }}
  />
);
