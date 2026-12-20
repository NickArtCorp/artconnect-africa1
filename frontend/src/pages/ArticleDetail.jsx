import { useEffect, useState, useMemo } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import axios from 'axios';
import { useLanguageStore } from '@/store';
import { SeoHead } from '@/components/SeoHead';
import { ArtistCard } from '@/components/ArtistCard';
import { BRAND_NAME, getApiBaseUrl, getBaseUrl } from '@/lib/seo';
import { getMediaUrl, getSafeEmbedUrl, isEmbedVideo, isDirectVideo } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ArrowLeft, BookOpen, Calendar, ChevronRight, Loader2, Palette } from 'lucide-react';

export default function ArticleDetail() {
  const { slug } = useParams();
  const { pathname } = useLocation();
  const { language } = useLanguageStore();
  const isEn = pathname.startsWith('/en') || language === 'en';

  const [article, setArticle] = useState(null);
  const [relatedArtists, setRelatedArtists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    let active = true;
    const base = getApiBaseUrl();
    setLoading(true);
    setImgBroken(false);

    axios
      .get(`${base}/api/news/${encodeURIComponent(slug || '')}`)
      .then(async (res) => {
        if (!active) return;
        const item = res.data;
        setArticle(item);
        const searchTerm = [item.related_discipline, item.related_location].filter(Boolean).join(' ');
        const artRes = await axios.get(`${base}/api/artists`, {
          params: {
            search: searchTerm || undefined,
            sortBy: 'collabs',
          },
        });
        if (!active) return;
        let list = artRes.data?.artists || [];
        if (list.length === 0 && searchTerm) {
          const fallbackRes = await axios.get(`${base}/api/artists`, {
            params: { sortBy: 'collabs' },
          });
          if (!active) return;
          list = fallbackRes.data?.artists || [];
        }
        setRelatedArtists(list.slice(0, 4));
      })
      .catch((err) => {
        console.error('Error loading article:', err);
        if (active) setArticle(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const baseUrl = getBaseUrl();

  const seoMeta = useMemo(() => {
    if (!article) {
      return {
        title: isEn ? `Cultural Guides & Editorial | ${BRAND_NAME}` : `Guides & Dossiers | ${BRAND_NAME}`,
        description: `Guides, portraits et dossiers artistiques africains sur ${BRAND_NAME}.`,
        jsonLd: null,
      };
    }
    const artTitle = isEn ? article.title_en || article.title : article.title;
    const artSummary = isEn ? article.summary_en || article.summary : article.summary || article.content;
    const title = `${artTitle} | ${BRAND_NAME}`;
    const description = (artSummary || '').slice(0, 158);
    const encodedSlug = encodeURIComponent(article.slug || article.id);
    const fullUrl = `${baseUrl}${isEn ? '/en/guides' : '/fr/guides'}/${encodedSlug}`;
    const safeMedia = getMediaUrl(article.media_url);
    const fullImg = safeMedia
      ? (safeMedia.startsWith('http') ? safeMedia : `${baseUrl}${safeMedia}`)
      : `${baseUrl}/og-image.png`;

    return {
      title,
      description,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Article',
            headline: artTitle,
            description,
            image: fullImg,
            datePublished: article.created_at,
            author: { '@type': 'Organization', name: article.author || BRAND_NAME },
            publisher: { '@type': 'Organization', name: BRAND_NAME, url: baseUrl },
            mainEntityOfPage: fullUrl,
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: isEn ? 'Home' : 'Accueil', item: `${baseUrl}${isEn ? '/en' : '/'}` },
              { '@type': 'ListItem', position: 2, name: isEn ? 'Guides & News' : 'Guides & Actualités', item: `${baseUrl}${isEn ? '/en/guides' : '/actualites'}` },
              { '@type': 'ListItem', position: 3, name: artTitle, item: fullUrl },
            ],
          },
        ],
      },
    };
  }, [article, isEn, baseUrl]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center pt-20">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!article) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center pt-20 px-4 text-center space-y-4">
        <h1 className="text-2xl font-bold">{isEn ? 'Article not found' : 'Article introuvable'}</h1>
        <Link to={isEn ? '/en/guides' : '/actualites'}>
          <Button variant="outline" className="rounded-full gap-2">
            <ArrowLeft className="w-4 h-4" />
            {isEn ? 'Back to Guides & News' : 'Retour aux actualités & guides'}
          </Button>
        </Link>
      </div>
    );
  }

  const artTitle = isEn ? article.title_en || article.title : article.title;
  const artSummary = isEn ? article.summary_en || article.summary : article.summary;
  const artBody = isEn ? article.content_en || article.content : article.content;
  const imgAlt = isEn
    ? article.image_alt_en || `${artTitle} — ${BRAND_NAME}`
    : article.image_alt_fr || `${artTitle} — ${BRAND_NAME}`;
  const isEmbed = isEmbedVideo(article.media_url);
  const embedUrl = isEmbed ? getSafeEmbedUrl(article.media_url) : null;
  const isVideoFile = article.media_type === 'video' || isDirectVideo(article.media_url);
  const mediaSrc = getMediaUrl(article.media_url);
  const encodedSlug = encodeURIComponent(article.slug || article.id);

  return (
    <div className="min-h-screen pt-24 pb-20 px-4 md:px-8 bg-background">
      <SeoHead
        title={seoMeta.title}
        description={seoMeta.description}
        canonicalPath={pathname}
        frPath={`/fr/guides/${encodedSlug}`}
        enPath={`/en/guides/${encodedSlug}`}
        image={mediaSrc}
        type="article"
        lang={isEn ? 'en' : 'fr'}
        jsonLd={seoMeta.jsonLd}
      />

      <article className="max-w-4xl mx-auto space-y-10">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Link to={isEn ? '/en' : '/'} className="hover:text-primary transition-colors">
            {isEn ? 'Home' : 'Accueil'}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
          <Link to={isEn ? '/en/guides' : '/actualites'} className="hover:text-primary transition-colors">
            {isEn ? 'Guides & News' : 'Guides & Actualités'}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
          <span className="font-semibold text-foreground line-clamp-1">{artTitle}</span>
        </nav>

        {/* Article Header */}
        <header className="space-y-4 border-b border-border/50 pb-8">
          <div className="flex flex-wrap items-center gap-3 text-xs uppercase tracking-widest text-primary font-semibold">
            <BookOpen className="w-4 h-4" />
            <span>{article.category || 'Editorial'}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 text-muted-foreground font-normal normal-case tracking-normal">
              <Calendar className="w-3.5 h-3.5" />
              {article.created_at ? new Date(article.created_at).toLocaleDateString(isEn ? 'en-US' : 'fr-FR') : '2026'}
            </span>
            <span>·</span>
            <span className="text-muted-foreground font-normal normal-case tracking-normal">
              {article.author || BRAND_NAME}
            </span>
          </div>

          <h1 className="text-3xl md:text-5xl font-bold tracking-tight leading-tight">
            {artTitle}
          </h1>

          {artSummary && (
            <p className="text-lg text-muted-foreground leading-relaxed">
              {artSummary}
            </p>
          )}
        </header>

        {/* Hero Media */}
        {(embedUrl || mediaSrc) && (
          <div className="rounded-2xl overflow-hidden border border-border/50 bg-secondary/20 aspect-[16/9]">
            {embedUrl ? (
              <iframe src={embedUrl} className="w-full h-full" allowFullScreen title={artTitle} />
            ) : isVideoFile && mediaSrc ? (
              <video controls playsInline preload="metadata" className="w-full h-full object-cover">
                <source src={mediaSrc} />
              </video>
            ) : !imgBroken && mediaSrc ? (
              <img
                src={mediaSrc}
                alt={imgAlt}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={() => setImgBroken(true)}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-muted-foreground">
                <Palette className="w-10 h-10 mb-2 text-primary/60" />
                <span className="text-xs">{artTitle}</span>
              </div>
            )}
          </div>
        )}

        {/* Body Content */}
        <div className="prose prose-neutral dark:prose-invert max-w-none space-y-5 text-base md:text-lg leading-relaxed text-foreground/90 whitespace-pre-line">
          {artBody}
        </div>

        {/* Related Artists */}
        {relatedArtists.length > 0 && (
          <section className="pt-8 border-t border-border/50 space-y-6">
            <h2 className="text-2xl font-bold tracking-tight">
              {isEn ? 'Featured Creators & Professionals' : 'Artistes et professionnels liés à ce dossier'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {relatedArtists.map((artist) => (
                <ArtistCard key={artist.id} artist={artist} />
              ))}
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
