import { useState, useEffect, useMemo } from 'react';
import { useLanguageStore, useAuthStore } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowRight, Calendar, Plus } from 'lucide-react';
import { motion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import axios from 'axios';
import { SeoHead } from '@/components/SeoHead';
import { BRAND_NAME, getApiBaseUrl, getBaseUrl } from '@/lib/seo';
import { getMediaUrl, getSafeEmbedUrl, isEmbedVideo, isDirectVideo } from '@/lib/utils';

export default function Actualites() {
  const { pathname } = useLocation();
  const { t, language } = useLanguageStore();
  const { user } = useAuthStore();
  const [news, setNews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');

  const isEn = pathname.startsWith('/en') || language === 'en';
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    const fetchNews = async () => {
      try {
        const base = getApiBaseUrl();
        const response = await axios.get(`${base}/api/news`);
        setNews(response.data || []);
      } catch (error) {
        console.error('Error fetching news:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchNews();
  }, []);

  const filteredNews = useMemo(() => {
    if (categoryFilter === 'all') return news;
    return news.filter((item) => (item.category || 'actualite') === categoryFilter);
  }, [news, categoryFilter]);

  const baseUrl = getBaseUrl();
  const seoTitle = isEn
    ? `Buying Guides, Artist Portraits & Cultural Calendar | ${BRAND_NAME}`
    : `Guides d'achat, Portraits d'artistes & Calendrier culturel | ${BRAND_NAME}`;
  const seoDesc = isEn
    ? `Explore buying guides for contemporary African art, sculptors dossiers, 2026 exhibition calendars, and artist portraits on ${BRAND_NAME}.`
    : `Guides pratiques pour acheter une œuvre d’art au Cameroun et en Afrique, portraits de créateurs, dossiers techniques et calendrier des expositions 2026 sur ${BRAND_NAME}.`;

  const jsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: seoTitle,
      description: seoDesc,
      url: `${baseUrl}${isEn ? '/en/guides' : '/actualites'}`,
    }),
    [seoTitle, seoDesc, baseUrl, isEn]
  );

  return (
    <div className="container mx-auto px-4 pt-24 pb-16 max-w-6xl">
      <SeoHead
        title={seoTitle}
        description={seoDesc}
        canonicalPath={pathname}
        frPath="/actualites"
        enPath="/en/guides"
        lang={isEn ? 'en' : 'fr'}
        jsonLd={jsonLd}
      />

      <div className="flex flex-col md:flex-row justify-between md:items-end gap-6 mb-8 border-b border-border/50 pb-6">
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-[0.25em] text-primary font-semibold">
            {BRAND_NAME} · {isEn ? 'Editorial & Resources' : 'Magazine, Guides & Calendrier'}
          </p>
          <h1 className="text-3xl md:text-5xl font-bold tracking-tight">
            {isEn ? 'Guides, Artist Portraits & News' : 'Guides, Portraits & Actualités'}
          </h1>
          <p className="text-muted-foreground max-w-2xl text-sm md:text-base">
            {seoDesc}
          </p>
        </div>
        {isAdmin && (
          <Button asChild className="rounded-full shadow-lg hover:shadow-primary/20 transition-all shrink-0">
            <Link to="/admin/news">
              <Plus className="w-4 h-4 mr-2" />
              {t.news.addNews}
            </Link>
          </Button>
        )}
      </div>

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 mb-8">
        {[
          { id: 'all', fr: 'Tous les dossiers', en: 'All' },
          { id: 'guide', fr: 'Guides & Techniques', en: 'Guides & Techniques' },
          { id: 'portrait', fr: 'Portraits d’artistes', en: 'Artist Portraits' },
          { id: 'calendrier', fr: 'Calendrier 2026', en: '2026 Calendar' },
          { id: 'actualite', fr: 'Actualités', en: 'News' },
        ].map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter(cat.id)}
            className={`px-3.5 py-1.5 rounded-lg border text-xs transition-colors ${
              categoryFilter === cat.id
                ? 'border-primary text-primary font-semibold bg-primary/5'
                : 'border-border/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            {isEn ? cat.en : cat.fr}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 rounded-2xl bg-secondary/20 animate-pulse" />
          ))}
        </div>
      ) : filteredNews.length === 0 ? (
        <div className="text-center py-20 bg-secondary/10 rounded-3xl border border-dashed border-border">
          <p className="text-muted-foreground text-lg">{t.news.noNews}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredNews.map((item, index) => {
            const isEmbed = isEmbedVideo(item.media_url);
            const embedUrl = isEmbed ? getSafeEmbedUrl(item.media_url) : null;
            const isVideoFile = item.media_type === 'video' || isDirectVideo(item.media_url);
            const mediaSrc = getMediaUrl(item.media_url);
            const hasMedia = Boolean(embedUrl || mediaSrc);
            const articleTitle = isEn ? item.title_en || item.title : item.title;
            const articleSummary = isEn ? item.summary_en || item.summary : item.summary || item.content;
            const articleAlt = isEn ? item.image_alt_en || articleTitle : item.image_alt_fr || articleTitle;
            const detailUrl = `${isEn ? '/en/guides' : '/fr/guides'}/${encodeURIComponent(item.slug || item.id)}`;

            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
              >
                <Card className="h-full overflow-hidden border-border/50 bg-card hover:border-primary/40 transition-all duration-300 group rounded-2xl flex flex-col justify-between">
                  <div>
                    {hasMedia && (
                      <Link to={detailUrl} className="block aspect-video overflow-hidden bg-black relative shrink-0">
                        {embedUrl ? (
                          <iframe
                            src={embedUrl}
                            className="w-full h-full"
                            allowFullScreen
                            title={articleTitle}
                          />
                        ) : isVideoFile && mediaSrc ? (
                          <video
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full h-full object-cover"
                          >
                            <source src={mediaSrc} />
                            Your browser does not support the video tag.
                          </video>
                        ) : mediaSrc ? (
                          <img
                            src={mediaSrc}
                            alt={articleAlt}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        ) : null}
                      </Link>
                    )}
                    <CardHeader className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground mb-1">
                        <span className="uppercase tracking-wider text-primary font-semibold">
                          {item.category || 'Editorial'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {(() => {
                            try {
                              const d = item.created_at ? new Date(item.created_at) : new Date();
                              return isNaN(d.getTime()) ? '' : d.toLocaleDateString(isEn ? 'en-US' : 'fr-FR');
                            } catch (e) {
                              return '';
                            }
                          })()}
                        </span>
                      </div>
                      <Link to={detailUrl}>
                        <CardTitle className="text-xl line-clamp-2 group-hover:text-primary transition-colors">
                          {articleTitle}
                        </CardTitle>
                      </Link>
                    </CardHeader>
                    <CardContent>
                      <p className="text-muted-foreground text-sm line-clamp-3 leading-relaxed">
                        {articleSummary}
                      </p>
                    </CardContent>
                  </div>
                  <div className="px-6 pb-5 pt-2 border-t border-border/30 flex justify-between items-center">
                    <span className="text-xs text-muted-foreground">{item.author || BRAND_NAME}</span>
                    <Link
                      to={detailUrl}
                      className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
                    >
                      {isEn ? 'Read dossier' : 'Lire la suite'} <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

