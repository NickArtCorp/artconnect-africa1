import { useEffect, useState, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import axios from 'axios';
import { useLanguageStore } from '@/store';
import { SeoHead } from '@/components/SeoHead';
import { BRAND_NAME, getApiBaseUrl, getBaseUrl } from '@/lib/seo';
import { ArtistCard } from '@/components/ArtistCard';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { ArrowRight, Check, ChevronRight, Copy, ExternalLink, Globe, Share2 } from 'lucide-react';

export default function PartnersPage() {
  const { pathname } = useLocation();
  const { language } = useLanguageStore();
  const isEn = pathname.startsWith('/en') || language === 'en';

  const [partners, setPartners] = useState([]);
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    let active = true;
    const base = getApiBaseUrl();
    axios
      .get(`${base}/api/artists`, { params: { profile_tag: 'media', sortBy: 'collabs' } })
      .then((res) => {
        if (!active) return;
        const list = res.data?.artists || [];
        setPartners(list.slice(0, 8));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const baseUrl = getBaseUrl();
  const title = isEn
    ? `Cultural Partners, Galleries & Media Backlink Hub | ${BRAND_NAME}`
    : `Partenaires culturels, galeries & kit de visibilité | ${BRAND_NAME}`;
  const description = isEn
    ? `Official visibility kit, embeddable HTML badge, and partner network for galleries, art schools, festivals, and cultural media referencing ${BRAND_NAME}.`
    : `Kit officiel de citation et réseau des galeries, festivals, écoles d’art et médias culturels partenaires d’${BRAND_NAME}.`;

  const htmlSnippet = `<a href="${baseUrl}/" target="_blank" rel="noopener noreferrer">${BRAND_NAME} — Écosystème Artistique Africain</a>`;
  const catalogSnippet = `${isEn ? 'Official portfolio & profile on' : 'Profil et portfolio officiel sur'} ${BRAND_NAME} (${baseUrl})`;

  const copySnippet = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success(isEn ? 'Copied to clipboard!' : 'Copié dans le presse-papiers !');
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      toast.info(text);
    }
  };

  const jsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          name: title,
          description,
          url: `${baseUrl}${isEn ? '/en/partners' : '/fr/partenaires'}`,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: isEn ? 'Home' : 'Accueil', item: `${baseUrl}${isEn ? '/en' : '/'}` },
            { '@type': 'ListItem', position: 2, name: isEn ? 'Partners' : 'Partenaires', item: `${baseUrl}${isEn ? '/en/partners' : '/fr/partenaires'}` },
          ],
        },
      ],
    }),
    [title, description, baseUrl, isEn]
  );

  return (
    <div className="min-h-screen pt-24 pb-20 px-4 md:px-8 bg-background">
      <SeoHead
        title={title}
        description={description}
        canonicalPath={pathname}
        frPath="/fr/partenaires"
        enPath="/en/partners"
        lang={isEn ? 'en' : 'fr'}
        jsonLd={jsonLd}
      />

      <div className="max-w-6xl mx-auto space-y-12">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Link to={isEn ? '/en' : '/'} className="hover:text-primary transition-colors">
            {isEn ? 'Home' : 'Accueil'}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
          <span className="font-semibold text-foreground">{isEn ? 'Partners & Press Kit' : 'Partenaires & Kit de visibilité'}</span>
        </nav>

        <header className="border-b border-border/50 pb-8 space-y-4">
          <p className="text-xs uppercase tracking-[0.25em] text-primary font-semibold flex items-center gap-2">
            <Share2 className="w-4 h-4" />
            {BRAND_NAME} · {isEn ? 'Official Brand Identity' : 'Rayonnement & Liens Officiels'}
          </p>
          <h1 className="text-3xl md:text-5xl font-bold tracking-tight max-w-4xl">
            {isEn
              ? `Reference ${BRAND_NAME} across galleries, schools & cultural media`
              : `Relier vos galeries, festivals et ateliers à ${BRAND_NAME}`}
          </h1>
          <p className="text-base md:text-lg text-muted-foreground max-w-3xl leading-relaxed">
            {isEn
              ? `${BRAND_NAME} connects artists and cultural professionals across all 54 African countries and the diaspora. Cite our exact brand name "${BRAND_NAME}" and link directly to your public artist profile or exhibition sheet.`
              : `${BRAND_NAME} (orthographe officielle sans espace) fédère les créateurs et acteurs culturels d’Afrique. Intégrez un lien vers votre profil public sur vos sites d’artistes, dossiers de presse, galeries, écoles d’art et réseaux sociaux.`}
          </p>
        </header>

        {/* Attribution & Backlink Kit */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl border border-border/50 bg-card space-y-4">
            <h2 className="text-lg font-bold">
              {isEn ? '1. HTML Website Badge / Link' : '1. Lien HTML pour site d’artiste ou galerie'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {isEn
                ? 'Paste this clean link inside your bio, exhibitions page, or footer so collectors and search engines verify your presence.'
                : 'Copiez ce lien propre sur votre site personnel, page « Expositions » ou pied de page pour renforcer l’indexation de votre fiche.'}
            </p>
            <pre className="p-3 rounded-xl bg-secondary/40 border border-border/50 text-xs overflow-x-auto font-mono">
              {htmlSnippet}
            </pre>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full gap-2"
              onClick={() => copySnippet('html', htmlSnippet)}
            >
              {copiedId === 'html' ? <Check className="w-4 h-4 text-primary" /> : <Copy className="w-4 h-4" />}
              {isEn ? 'Copy HTML snippet' : 'Copier le code HTML'}
            </Button>
          </div>

          <div className="p-6 rounded-2xl border border-border/50 bg-card space-y-4">
            <h2 className="text-lg font-bold">
              {isEn ? '2. Press Kit & Social Bio Line' : '2. Mention officielle pour bio, catalogue & réseaux'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {isEn
                ? `Always spell the platform name as "${BRAND_NAME}" to distinguish our pan-African catalogue cleanly in search results.`
                : `Utilisez la graphie exacte « ${BRAND_NAME} » dans vos interviews, dossiers de subvention, Instagram, LinkedIn et communiqués.`}
            </p>
            <div className="p-3 rounded-xl bg-secondary/40 border border-border/50 text-xs leading-relaxed">
              {catalogSnippet}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full gap-2"
                onClick={() => copySnippet('bio', catalogSnippet)}
              >
                {copiedId === 'bio' ? <Check className="w-4 h-4 text-primary" /> : <Copy className="w-4 h-4" />}
                {isEn ? 'Copy official credit' : 'Copier la mention'}
              </Button>
              <a
                href="mailto:info@artconnectafrica.com?subject=Partenariat%20ArtConnectAfrica"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary px-3 py-1.5 hover:underline"
              >
                info@artconnectafrica.com <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </section>

        {/* Featured Cultural Media & Institutional Actors */}
        {partners.length > 0 && (
          <section className="space-y-6 pt-6 border-t border-border/50">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold flex items-center gap-2">
                  <Globe className="w-4 h-4" />
                  {isEn ? 'Cultural Network' : 'Médias, fondations & institutions'}
                </p>
                <h2 className="text-2xl font-bold tracking-tight mt-1">
                  {isEn ? 'Connected Media & Cultural Organizations' : 'Médias et structures référencés sur ArtConnectAfrica'}
                </h2>
              </div>
              <Link to={isEn ? '/en/artists' : '/discover'} className="text-sm text-primary hover:underline inline-flex items-center gap-1">
                {isEn ? 'All members' : 'Tous les membres'} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {partners.map((p) => (
                <ArtistCard key={p.id} artist={p} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
