import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { BRAND_NAME, getBaseUrl, resolveHreflangPaths } from '@/lib/seo';

function upsertMetaTag(attrName, attrValue, content) {
  if (!content) return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLinkTag(rel, attrs) {
  const selectorParts = [`link[rel="${rel}"]`];
  if (attrs.hreflang) selectorParts.push(`[hreflang="${attrs.hreflang}"]`);
  let el = document.head.querySelector(selectorParts.join(''));
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  Object.entries(attrs).forEach(([k, v]) => {
    if (v) el.setAttribute(k, v);
  });
}

export function SeoHead({
  title,
  description,
  canonicalPath,
  frPath,
  enPath,
  image,
  type = 'website',
  lang,
  jsonLd,
}) {
  const { pathname } = useLocation();
  const serializedJsonLd = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    const baseUrl = getBaseUrl();
    const effectivePath = canonicalPath || pathname || '/';
    const mapped = resolveHreflangPaths(effectivePath);
    const resolvedFr = frPath || mapped.frPath;
    const resolvedEn = enPath || mapped.enPath;
    const canonicalUrl = `${baseUrl}${effectivePath === '' ? '/' : effectivePath}`;
    let fullImage = `${baseUrl}/og-image.png`;
    if (typeof image === 'string' && image.trim()) {
      const imgTrimmed = image.trim();
      if (/^https?:\/\/[^/]+/i.test(imgTrimmed)) {
        try {
          const parsedImg = new URL(imgTrimmed);
          if ((parsedImg.protocol === 'http:' || parsedImg.protocol === 'https:') && !parsedImg.username && !parsedImg.password) {
            fullImage = parsedImg.toString();
          }
        } catch {
          fullImage = `${baseUrl}/og-image.png`;
        }
      } else if (imgTrimmed.startsWith('/') && !imgTrimmed.startsWith('//') && !imgTrimmed.includes('..')) {
        fullImage = `${baseUrl}${imgTrimmed}`;
      }
    }

    const detectedLang = lang || (effectivePath.startsWith('/en') ? 'en' : 'fr');
    document.documentElement.lang = detectedLang;

    const finalTitle = title || `${BRAND_NAME} — Écosystème Artistique Africain`;
    const finalDesc =
      description ||
      'ArtConnectAfrica connecte peintres, sculpteurs, photographes, musiciens, galeries et événements culturels à travers l’Afrique et la diaspora.';

    document.title = finalTitle;
    upsertMetaTag('name', 'description', finalDesc);
    upsertMetaTag('name', 'application-name', BRAND_NAME);

    upsertMetaTag('property', 'og:type', type);
    upsertMetaTag('property', 'og:site_name', BRAND_NAME);
    upsertMetaTag('property', 'og:title', finalTitle);
    upsertMetaTag('property', 'og:description', finalDesc);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:image', fullImage);

    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', finalTitle);
    upsertMetaTag('name', 'twitter:description', finalDesc);
    upsertMetaTag('name', 'twitter:image', fullImage);

    upsertLinkTag('canonical', { href: canonicalUrl });
    upsertLinkTag('alternate', { hreflang: 'fr', href: `${baseUrl}${resolvedFr}` });
    upsertLinkTag('alternate', { hreflang: 'en', href: `${baseUrl}${resolvedEn}` });
    upsertLinkTag('alternate', { hreflang: 'x-default', href: `${baseUrl}${resolvedFr}` });

    const existingDynamic = document.head.querySelector('script[data-seo-dynamic="true"]');
    if (serializedJsonLd) {
      let scriptEl = existingDynamic;
      if (!scriptEl) {
        scriptEl = document.createElement('script');
        scriptEl.type = 'application/ld+json';
        scriptEl.setAttribute('data-seo-dynamic', 'true');
        document.head.appendChild(scriptEl);
      }
      scriptEl.textContent = serializedJsonLd;
    } else if (existingDynamic) {
      existingDynamic.remove();
    }
  }, [title, description, canonicalPath, frPath, enPath, image, type, lang, pathname, serializedJsonLd]);

  return null;
}
