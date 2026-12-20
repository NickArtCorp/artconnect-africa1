import { useEffect, useState, useMemo } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import axios from 'axios';
import { useLanguageStore, useAuthStore, useProjectsStore } from '@/store';
import { SeoHead } from '@/components/SeoHead';
import { BRAND_NAME, getApiBaseUrl, getBaseUrl } from '@/lib/seo';
import { getMediaUrl } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { ArrowLeft, Calendar, ChevronRight, Loader2, MapPin, Users } from 'lucide-react';

export default function EventDetail() {
  const { slug } = useParams();
  const { pathname } = useLocation();
  const { language, t } = useLanguageStore();
  const { user } = useAuthStore();
  const { applyToProject } = useProjectsStore();
  const isEn = pathname.startsWith('/en') || language === 'en';
  const canParticipateInProjects = Boolean(
    user &&
    (user.approval_status === 'approved' || user.role === 'admin') &&
    user.role !== 'visitor' &&
    user.role !== 'partenaire'
  );

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyMessage, setApplyMessage] = useState('');
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    let active = true;
    const base = getApiBaseUrl();
    setLoading(true);
    setImgBroken(false);

    axios
      .get(`${base}/api/projects/${encodeURIComponent(slug || '')}`)
      .then((res) => {
        if (active) setEvent(res.data);
      })
      .catch((err) => {
        console.error('Error loading event:', err);
        if (active) setEvent(null);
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
    if (!event) {
      return {
        title: isEn ? `Cultural Event & Collaboration | ${BRAND_NAME}` : `Événement & Collaboration | ${BRAND_NAME}`,
        description: `Événements et appels à projets artistiques africains sur ${BRAND_NAME}.`,
        jsonLd: null,
      };
    }
    const evTitle = isEn ? event.title_en || event.title : event.title;
    const safeEventSlug = encodeURIComponent(event.slug || event.id);
    const fullUrl = `${baseUrl}${isEn ? '/en/events' : '/fr/evenements'}/${safeEventSlug}`;
    const safeImg = getMediaUrl(event.image_url);
    const imgUrl = safeImg
      ? (safeImg.startsWith('http://') || safeImg.startsWith('https://') ? safeImg : `${baseUrl}${safeImg}`)
      : `${baseUrl}/og-image.png`;

    return {
      title: `${evTitle} (${event.location || 'Afrique'}) | ${BRAND_NAME}`,
      description: (event.description || '').slice(0, 158),
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Event',
            name: evTitle,
            startDate: event.start_date,
            endDate: event.end_date,
            location: {
              '@type': 'Place',
              name: event.location || 'Africa',
            },
            image: imgUrl,
            description: event.description,
            organizer: {
              '@type': 'Organization',
              name: BRAND_NAME,
              url: baseUrl,
            },
            url: fullUrl,
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: isEn ? 'Home' : 'Accueil', item: `${baseUrl}${isEn ? '/en' : '/'}` },
              { '@type': 'ListItem', position: 2, name: isEn ? 'Events & Collaborations' : 'Collaborations & Événements', item: `${baseUrl}${isEn ? '/en/events' : '/projects'}` },
              { '@type': 'ListItem', position: 3, name: evTitle, item: fullUrl },
            ],
          },
        ],
      },
    };
  }, [event, isEn, baseUrl]);

  const handleApply = async () => {
    if (!event) return;
    const result = await applyToProject(event.id, applyMessage);
    if (result.success) {
      toast.success(t.projects?.applicationSent || (isEn ? 'Application sent!' : 'Candidature envoyée !'));
      setApplyOpen(false);
      setApplyMessage('');
    } else {
      toast.error(result.error || (isEn ? 'Error' : 'Erreur'));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center pt-20">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center pt-20 px-4 text-center space-y-4">
        <h1 className="text-2xl font-bold">{isEn ? 'Event not found' : 'Événement ou projet introuvable'}</h1>
        <Link to={isEn ? '/en/events' : '/projects'}>
          <Button variant="outline" className="rounded-full gap-2">
            <ArrowLeft className="w-4 h-4" />
            {isEn ? 'Back to Events & Projects' : 'Retour aux collaborations'}
          </Button>
        </Link>
      </div>
    );
  }

  const evTitle = isEn ? event.title_en || event.title : event.title;
  const creator = event.creator;
  const creatorName = creator
    ? creator.organization_name || `${creator.first_name || ''} ${creator.last_name || ''}`.trim()
    : BRAND_NAME;
  const creatorUrl = creator
    ? `${isEn ? '/en/artists' : '/fr/artistes'}/${encodeURIComponent(creator.slug || creator.id)}`
    : isEn
      ? '/en/artists'
      : '/discover';
  const imgSrc = getMediaUrl(event.image_url);

  return (
    <div className="min-h-screen pt-24 pb-20 px-4 md:px-8 bg-background">
      <SeoHead
        title={seoMeta.title}
        description={seoMeta.description}
        canonicalPath={pathname}
        frPath={`/fr/evenements/${encodeURIComponent(event.slug || event.id)}`}
        enPath={`/en/events/${encodeURIComponent(event.slug || event.id)}`}
        image={imgSrc}
        lang={isEn ? 'en' : 'fr'}
        jsonLd={seoMeta.jsonLd}
      />

      <div className="max-w-5xl mx-auto space-y-10">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Link to={isEn ? '/en' : '/'} className="hover:text-primary transition-colors">
            {isEn ? 'Home' : 'Accueil'}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
          <Link to={isEn ? '/en/events' : '/projects'} className="hover:text-primary transition-colors">
            {isEn ? 'Events & Collaborations' : 'Collaborations & Événements'}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
          <span className="font-semibold text-foreground line-clamp-1">{evTitle}</span>
        </nav>

        <header className="border-b border-border/50 pb-8 space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.2em] text-primary font-semibold">
            <span>{event.sector || (isEn ? 'Cultural Event' : 'Projet culturel')}</span>
            <span>·</span>
            <span>{event.status === 'past' ? (isEn ? 'Past' : 'Passé') : event.status === 'upcoming' ? (isEn ? 'Upcoming' : 'À venir') : isEn ? 'Ongoing' : 'En cours'}</span>
          </div>

          <h1 className="text-3xl md:text-5xl font-bold tracking-tight">
            {evTitle}
          </h1>

          <div className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground">
            {event.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-primary" />
                {event.location}
              </span>
            )}
            {event.start_date && (
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-primary" />
                {event.start_date}
                {event.end_date ? ` → ${event.end_date}` : ''}
              </span>
            )}
          </div>
        </header>

        {imgSrc && !imgBroken && (
          <div className="aspect-[16/8] rounded-2xl overflow-hidden border border-border/50 bg-secondary/20">
            <img
              src={imgSrc}
              alt={`${evTitle} — ${event.location || 'Afrique'} | ${BRAND_NAME}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={() => setImgBroken(true)}
            />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          <div className="lg:col-span-2 space-y-6">
            <section className="space-y-3">
              <h2 className="text-xl font-bold tracking-tight">
                {isEn ? 'About This Event & Call' : 'Présentation du projet & appel à collaboration'}
              </h2>
              <p className="text-base leading-relaxed text-foreground/90 whitespace-pre-line">
                {event.description}
              </p>
            </section>

            {event.looking_for?.length > 0 && (
              <section className="pt-6 border-t border-border/50 space-y-3">
                <h3 className="text-sm uppercase tracking-[0.18em] text-muted-foreground font-semibold flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  {isEn ? 'Professions Sought' : 'Métiers recherchés'}
                </h3>
                <div className="flex flex-wrap gap-2 text-sm font-medium text-foreground">
                  {event.looking_for.map((m, idx) => (
                    <span key={m}>
                      {m}
                      {idx < event.looking_for.length - 1 ? ' · ' : ''}
                    </span>
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="p-6 rounded-2xl border border-border/50 bg-card space-y-5">
            {creator && (
              <Link to={creatorUrl} className="flex items-center gap-3 group">
                <Avatar className="w-12 h-12 border border-border/60">
                  <AvatarImage src={getMediaUrl(creator.avatar)} alt={creatorName} />
                  <AvatarFallback>{creatorName[0]}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{isEn ? 'Initiated by' : 'Porté par'}</p>
                  <p className="font-bold group-hover:text-primary transition-colors truncate">{creatorName}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {creator.city}, {countryLabel(creator.country, language)}
                  </p>
                </div>
              </Link>
            )}

            {canParticipateInProjects && user.id !== event.creator_id && event.status !== 'past' ? (
              <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
                <DialogTrigger asChild>
                  <Button className="w-full rounded-full">
                    {t.projects?.apply || (isEn ? 'Apply to Collaborate' : 'Postuler à ce projet')}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{evTitle}</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 pt-3">
                    <Textarea
                      rows={4}
                      value={applyMessage}
                      onChange={(e) => setApplyMessage(e.target.value)}
                      placeholder={
                        isEn ? 'Introduce your discipline and portfolio link...' : 'Présentez votre pratique et votre démarche...'
                      }
                    />
                    <Button onClick={handleApply} className="w-full rounded-full">
                      {t.projects?.sendApplication || (isEn ? 'Send Application' : 'Envoyer la candidature')}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            ) : !user && event.status !== 'past' ? (
              <div className="space-y-2">
                <Link to="/register" className="block">
                  <Button className="w-full rounded-full">
                    {isEn ? 'Join ArtConnectAfrica to Apply' : 'Créer un compte pour postuler'}
                  </Button>
                </Link>
                <Link to="/login" className="block">
                  <Button variant="outline" className="w-full rounded-full">
                    {t.nav?.signIn || (isEn ? 'Sign In' : 'Se connecter')}
                  </Button>
                </Link>
              </div>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}
