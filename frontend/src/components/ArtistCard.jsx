import { Link } from 'react-router-dom';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import { Badge } from '@/components/ui/badge';
import { useLanguageStore, useReferenceStore } from '@/store';
import { motion } from 'framer-motion';
import { MapPin, Users, Eye } from 'lucide-react';
import { getMediaUrl, translateSector, translateDomain, translateProfession, translateStructureType } from '@/lib/utils';

export function ArtistCard({ artist, featured = false }) {
  const { t, language } = useLanguageStore();
  const { sectors, domains } = useReferenceStore();
  const fullName = artist.organization_name
    ? artist.organization_name
    : `${artist.first_name || ''} ${artist.last_name || ''}`.trim() || 'Membre';
  const initials = artist.organization_name
    ? artist.organization_name.substring(0, 2).toUpperCase()
    : `${artist.first_name?.[0] || ''}${artist.last_name?.[0] || ''}`.toUpperCase() || 'ACA';
  const avatarUrl = getMediaUrl(artist.avatar);
  const fallbackUrl = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(fullName)}`;

  // FEATURE 1 Logic: Collaboration Counter
  const collabCount = artist.collaborations_count || 0;
  const collabLabel = collabCount === 0 
    ? t.common.noCollaborations 
    : `${collabCount} ${collabCount > 1 ? t.common.collaborations : t.common.collaboration}`;

  const getTagLabel = (tag) => {
    if (tag === 'professional') return t.auth.professionalTag;
    if (tag === 'media') return t.auth.mediaTag;
    return t.auth.artistTag;
  };

  const rawProfession = artist.profession || artist.metier;
  const translatedProfession = rawProfession ? translateProfession(rawProfession, language) : '';
  const jobLabel =
    translatedProfession ||
    translateSector(artist.sector || artist.domain, sectors, language) ||
    t.auth?.artistTag ||
    'Artiste';
  const locText = [artist.city, artist.country === 'Diaspora' && artist.diaspora_country ? `${countryLabel(artist.country, language)} (${artist.diaspora_country})` : countryLabel(artist.country, language)]
    .filter(Boolean)
    .join(', ');
  const seoAlt = `${fullName} — ${jobLabel}${locText ? ` (${locText})` : ''} | ArtConnectAfrica`;
  const profileUrl = `/${language === 'en' ? 'en/artists' : 'fr/artistes'}/${encodeURIComponent(artist.slug || artist.id || '')}`;

  return (
    <motion.div
      whileHover={{ scale: 1.02 }}
      transition={{ duration: 0.3 }}
    >
      <Link 
        to={profileUrl}
        className={`group relative block overflow-hidden rounded-2xl border border-border/50 bg-card card-hover ${
          featured ? 'aspect-[3/4]' : 'aspect-square'
        }`}
        data-testid={`artist-card-${artist.id}`}
      >
        {/* Background Image */}
        <div className="absolute inset-0">
          <img
            src={avatarUrl || fallbackUrl}
            alt={seoAlt}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
            onError={(e) => { e.target.src = fallbackUrl; }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1d1d1b]/95 via-[#1d1d1b]/45 to-transparent" />
        </div>

        {/* Content */}
        <div className="absolute bottom-0 left-0 right-0 p-5">
          <div className="flex flex-wrap gap-2 items-center mb-3">
            {(artist.sector || artist.domain) && (
              <Badge 
                variant="secondary" 
                className="text-[10px] uppercase tracking-widest bg-[#98261c]/85 backdrop-blur-sm border-0 text-white px-2 py-0.5 max-w-full truncate"
              >
                {translateSector(artist.sector || artist.domain, sectors, language)}
              </Badge>
            )}
            {artist.professional_type ? (
              <Badge 
                variant="outline" 
                className="text-[10px] uppercase tracking-widest bg-[#b66624]/30 backdrop-blur-sm border-[#f7ad3e]/50 text-white px-2 py-0.5 font-semibold"
              >
                {translateStructureType(artist.professional_type, language)}
              </Badge>
            ) : artist.profile_tag && (
              <Badge 
                variant="outline" 
                className="text-[10px] uppercase tracking-widest bg-white/10 backdrop-blur-sm border-white/25 text-white px-2 py-0.5"
              >
                {getTagLabel(artist.profile_tag)}
              </Badge>
            )}
          </div>
          <h3 className="text-xl font-bold text-white mb-1 tracking-tight">
            {fullName}
          </h3>
          <p className="text-sm text-white/90 mb-2 font-medium line-clamp-1">
            {rawProfession ? (
              <span>
                {artist.domain && artist.domain !== artist.sector && (
                  <span className="opacity-75">
                    {translateDomain(artist.domain, domains, artist.sector, language)} •{' '}
                  </span>
                )}
                <span className="text-[#f7ad3e] font-semibold">
                  {translatedProfession}
                </span>
              </span>
            ) : (
              translateSector(artist.domain || artist.sector, sectors, language)
            )}
          </p>
          
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3 text-xs text-white/80">
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#f7ad3e] shrink-0" />
                <span>
                  {artist.city ? `${artist.city}, ` : ''}
                  {artist.country === 'Diaspora' && artist.diaspora_country ? `${countryLabel(artist.country, language)} (${artist.diaspora_country})` : countryLabel(artist.country, language)}
                </span>
              </span>
              {artist.visitor_views_count !== undefined && (
                <span className="flex items-center gap-1" title={t.statistics.visitorViews}>
                  <Eye className="w-3 h-3" />
                  {artist.visitor_views_count}
                </span>
              )}
            </div>

            {/* Feature 1 — Collaboration Counter */}
            <div className={`flex items-center gap-1.5 text-xs ${collabCount === 0 ? 'text-white/50 italic' : 'text-white font-medium'}`}>
              <Users className={`w-3.5 h-3.5 ${collabCount === 0 ? 'opacity-50' : 'text-[#f7ad3e]'}`} />
              <span>{collabLabel}</span>
            </div>
          </div>
        </div>

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-[#98261c]/20 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
      </Link>
    </motion.div>
  );
}

export function ArtistCardCompact({ artist, onClick }) {
  const { language } = useLanguageStore();
  const { sectors } = useReferenceStore();
  const fullName = artist.organization_name
    ? artist.organization_name
    : `${artist.first_name || ''} ${artist.last_name || ''}`.trim() || 'Membre';
  const initials = artist.organization_name
    ? artist.organization_name.substring(0, 2).toUpperCase()
    : `${artist.first_name?.[0] || ''}${artist.last_name?.[0] || ''}`.toUpperCase() || 'ACA';
  const avatarUrl = getMediaUrl(artist.avatar);

  const displayCountry = artist.country === 'Diaspora' && artist.diaspora_country
    ? `${countryLabel(artist.country, language)} (${artist.diaspora_country})`
    : artist.country;

  const rawProfession = artist.profession || artist.metier;
  const jobLabel = rawProfession
    ? translateProfession(rawProfession, language)
    : translateSector(artist.sector || artist.domain, sectors, language);

  return (
    <button
      onClick={onClick}
      className="flex items-center gap-4 p-4 rounded-xl hover:bg-secondary/50 transition-colors w-full text-left"
      data-testid={`artist-compact-${artist.id}`}
    >
      <Avatar className="h-12 w-12">
        <AvatarImage src={avatarUrl} alt={fullName} />
        <AvatarFallback>{initials}</AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <h4 className="font-medium truncate">{fullName}</h4>
        <p className="text-sm text-muted-foreground truncate">
          {jobLabel} • {artist.city ? `${artist.city}, ` : ''}{displayCountry}
        </p>
      </div>
    </button>
  );
}
