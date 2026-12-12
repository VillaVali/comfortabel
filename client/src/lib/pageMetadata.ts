/**
 * Page metadata management for SEO and social sharing
 * Updates document title, meta tags, and Open Graph tags
 */

export interface PageMetadata {
  title: string;
  description: string;
  canonicalUrl?: string;
  ogImage?: string;
  ogType?: string;
}

export function setPageMetadata(metadata: PageMetadata): void {
  if (typeof document === "undefined") return;

  // Set document title
  document.title = metadata.title;

  // Update or create meta description
  let descriptionMeta = document.querySelector('meta[name="description"]');
  if (!descriptionMeta) {
    descriptionMeta = document.createElement("meta");
    descriptionMeta.setAttribute("name", "description");
    document.head.appendChild(descriptionMeta);
  }
  descriptionMeta.setAttribute("content", metadata.description);

  // Update or create canonical link
  if (metadata.canonicalUrl) {
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", metadata.canonicalUrl);
  }

  // Update Open Graph tags
  updateOrCreateMetaTag("og:title", metadata.title);
  updateOrCreateMetaTag("og:description", metadata.description);
  if (metadata.ogImage) {
    updateOrCreateMetaTag("og:image", metadata.ogImage);
  }
  if (metadata.ogType) {
    updateOrCreateMetaTag("og:type", metadata.ogType);
  }

  // Update Twitter Card tags
  updateOrCreateMetaTag("twitter:title", metadata.title);
  updateOrCreateMetaTag("twitter:description", metadata.description);
  if (metadata.ogImage) {
    updateOrCreateMetaTag("twitter:image", metadata.ogImage);
  }
}

function updateOrCreateMetaTag(property: string, content: string): void {
  let tag = document.querySelector(`meta[property="${property}"]`);
  if (!tag) {
    tag = document.querySelector(`meta[name="${property}"]`);
  }
  if (!tag) {
    tag = document.createElement("meta");
    const isProperty = property.startsWith("og:") || property.startsWith("twitter:");
    if (isProperty) {
      tag.setAttribute("property", property);
    } else {
      tag.setAttribute("name", property);
    }
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}
