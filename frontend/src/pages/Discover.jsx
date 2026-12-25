import { useEffect, useState, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import { useArtistsStore, useLanguageStore, useReferenceStore } from '@/store';
import { ArtistCard } from '@/components/ArtistCard';
import { SeoHead } from '@/components/SeoHead';
import { BRAND_NAME, getBaseUrl } from '@/lib/seo';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { 
  Search, Loader2, X, MapPin, Briefcase, RotateCcw, 
  Filter, Users, Sparkles, Radio, ArrowUpDown 
} from 'lucide-react';
import { motion } from 'framer-motion';
import {
  translateSector,
  translateProfession,
  translateCatalogCategory,
  translateStructureType,
  translateProfileTag,
} from '@/lib/utils';

const POPULAR_METIERS = [
  'Peintre', 'Musicien', 'Sculpteur', 'Danseur', 'Cinéma', 
  'Photographe', 'Théâtre', 'Styliste', 'Griot', 'Graphiste'
];

const POPULAR_STRUCTURES = [
  'Entreprise', 'Association', 'ONG', 'Media'
];

const POPULAR_CITIES = [
  'Dakar', 'Casablanca', 'Abidjan', 'Douala', 'Yaoundé', 'Lagos', 'Nairobi', 'Tunis', 'Alger', 'Kinshasa', 'Bamako', 'Accra'
];

export default function Discover() {
  const { pathname } = useLocation();
  const { artists, total, fetchArtists, isLoading, filters, setFilters, resetFilters } = useArtistsStore();
  const { countries, subregions, sectors, metiers, genders, fetchReferenceData } = useReferenceStore();
  const { t, language } = useLanguageStore();
  
  const [localSearch, setLocalSearch] = useState(filters.search || '');
  const [localCity, setLocalCity] = useState(filters.city || '');
  const isEn = pathname.startsWith('/en') || language === 'en';
  const isFrench = !isEn && (language === 'fr' || t.common?.isFrench);

  useEffect(() => {
    fetchReferenceData();
  }, [fetchReferenceData]);

  // Sync local inputs when filters are reset
  useEffect(() => {
    setLocalSearch(filters.search || '');
  }, [filters.search]);

  useEffect(() => {
    setLocalCity(filters.city || '');
  }, [filters.city]);

  // Debounced search for smooth live searching
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearch !== filters.search) {
        setFilters({ search: localSearch });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [localSearch, filters.search, setFilters]);

  // Debounced city search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localCity !== filters.city) {
        setFilters({ city: localCity });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [localCity, filters.city, setFilters]);

  // Trigger search on filter changes
  useEffect(() => {
    fetchArtists();
  }, [filters, fetchArtists]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setFilters({ search: localSearch, city: localCity });
    fetchArtists();
  };

  const handleReset = () => {
    setLocalSearch('');
    setLocalCity('');
    resetFilters();
  };

  const clearFilter = (key) => {
    if (key === 'search') setLocalSearch('');
    if (key === 'city') setLocalCity('');
    setFilters({ [key]: '' });
  };

  // Quick suggestion click (toggle)
  const handleQuickTagClick = (tag) => {
    const isAlreadyActive = (filters.search || '').trim().toLowerCase() === tag.trim().toLowerCase();
    const nextVal = isAlreadyActive ? '' : tag;
    setLocalSearch(nextVal);
    setFilters({ search: nextVal });
  };

  // Quick city click (toggle)
  const handleQuickCityClick = (cityName) => {
    const isAlreadyActive = (filters.city || '').trim().toLowerCase() === cityName.trim().toLowerCase();
    const nextCity = isAlreadyActive ? '' : cityName;
    setLocalCity(nextCity);
    setFilters({ city: nextCity });
  };

  // Domains & Sectors list (all 20 global domains fallback)
  const availableDomains = useMemo(() => (
    sectors && sectors.length > 0 ? sectors : [
      { id: "01", code: "01", name: "Drawing, Illustration & Comics", name_fr: "Dessin, illustration et bande dessinée" },
      { id: "02", code: "02", name: "Painting, Graphic Arts & Public Art", name_fr: "Peinture, arts graphiques et art public" },
      { id: "03", code: "03", name: "Sculpture & Material Arts", name_fr: "Sculpture et arts de la matière" },
      { id: "04", code: "04", name: "Photography & Still Image", name_fr: "Photographie et image fixe" },
      { id: "05", code: "05", name: "Fine Crafts: Wood, Fibers & Leather", name_fr: "Artisanat d'art : bois, fibres et cuir" },
      { id: "06", code: "06", name: "Fine Crafts: Metal, Glass, Ceramics & Jewelry", name_fr: "Artisanat d'art : métal, verre, céramique et bijoux" },
      { id: "07", code: "07", name: "Music, Singing & Sound Creation", name_fr: "Musique, chant et création sonore" },
      { id: "08", code: "08", name: "Theater, Dramaturgy & Performing Arts", name_fr: "Théâtre, dramaturgie et spectacle vivant" },
      { id: "09", code: "09", name: "Dance, Circus & Movement Arts", name_fr: "Danse, cirque et arts du mouvement" },
      { id: "10", code: "10", name: "Literature, Orality & Publishing", name_fr: "Littérature, oralité et édition" },
      { id: "11", code: "11", name: "Cinema & Audiovisual Production", name_fr: "Cinéma et réalisation audiovisuelle" },
      { id: "12", code: "12", name: "Animation, Visual Effects & Motion Design", name_fr: "Animation, effets visuels et motion design" },
      { id: "13", code: "13", name: "Radio, Podcast & Audio Creation", name_fr: "Radio, podcast et création audio" },
      { id: "14", code: "14", name: "Video Games, Virtual Worlds & Interactive Media", name_fr: "Jeu vidéo, mondes virtuels et médias interactifs" },
      { id: "15", code: "15", name: "Graphic Design, Communication & Creative Advertising", name_fr: "Design graphique, communication et publicité créative" },
      { id: "16", code: "16", name: "Object Design, Fashion & Apparel Arts", name_fr: "Design d'objet, mode et arts du vêtement" },
      { id: "17", code: "17", name: "Architecture, Landscape & Scenography", name_fr: "Architecture, paysage et scénographie" },
      { id: "18", code: "18", name: "Heritage, Traditions & Festivals", name_fr: "Patrimoine, traditions et fêtes" },
      { id: "19", code: "19", name: "Gastronomy, Floral Art & Ephemeral Arts", name_fr: "Gastronomie, art floral et arts éphémères" },
      { id: "20", code: "20", name: "Cross-disciplinary Artistic Professions", name_fr: "Métiers transversaux du secteur artistique" }
    ]
  ), [sectors]);

  const selectedDomainObj = useMemo(() => {
    if (!filters.domain) return null;
    return availableDomains.find(
      d => d.name === filters.domain || d.name_fr === filters.domain
    ) || null;
  }, [filters.domain, availableDomains]);

  // Métiers list based on selected domain
  const currentMetiers = useMemo(() => {
    if (selectedDomainObj?.metiers && selectedDomainObj.metiers.length > 0) {
      return selectedDomainObj.metiers;
    }
    if (filters.domain && metiers) {
      const direct = metiers[filters.domain];
      if (direct && direct.length > 0) return direct;
      if (selectedDomainObj) {
        return metiers[selectedDomainObj.name_fr] || metiers[selectedDomainObj.name] || [];
      }
      return [];
    }
    if (sectors && sectors.length > 0) {
      return Array.from(new Set(sectors.flatMap(s => s.metiers || []))).sort((a, b) => a.localeCompare(b, 'fr'));
    }
    if (!metiers || Object.keys(metiers).length === 0) return [];
    const all = Object.values(metiers).flat();
    return Array.from(new Set(all)).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [filters.domain, selectedDomainObj, sectors, metiers]);

  // Countries filtered by subregion if subregion chosen
  const filteredCountries = useMemo(() => {
    if (!filters.subregion) return countries;
    return countries.filter(c => {
      const sub = c.subregion || c.subregion_fr;
      return sub === filters.subregion || c.subregion === filters.subregion;
    });
  }, [countries, filters.subregion]);

  const memberTypes = [
    { id: '', label: t.discover?.allMembers || 'Tous les membres', icon: Users },
    { id: 'artist', label: t.discover?.artistsTab || t.statistics?.artists || 'Artistes', icon: Sparkles },
    { id: 'professional', label: t.discover?.professionalsTab || t.statistics?.professionals || 'Professionnels', icon: Briefcase },
    { id: 'media', label: t.discover?.mediaTab || t.statistics?.media || 'Médias', icon: Radio },
  ];

  const hasActiveFilters = Boolean(
    filters.search || 
    filters.country || 
    filters.subregion || 
    filters.domain || 
    filters.profession || 
    filters.city || 
    filters.gender ||
    filters.profile_tag
  );

  const getProfileTagLabel = (tag) => translateProfileTag(tag, language);

  const baseUrl = getBaseUrl();
  const discoverJsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: isEn
        ? `Discover African Artists & Cultural Actors | ${BRAND_NAME}`
        : `Découvrir les artistes et acteurs culturels d’Afrique | ${BRAND_NAME}`,
      url: `${baseUrl}${isEn ? '/en/artists' : '/discover'}`,
    }),
    [baseUrl, isEn]
  );

  return (
    <div className="min-h-screen pt-24 pb-16 px-4 md:px-8">
      <SeoHead
        title={
          isEn
            ? `Discover African Artists, Painters & Sculptors | ${BRAND_NAME}`
            : `Découvrir les artistes, peintres, sculpteurs et musiciens d’Afrique | ${BRAND_NAME}`
        }
        description={
          isEn
            ? `Search verified African artists, sculptors, painters, photographers, and cultural spaces across 20 domains and 54 countries on ${BRAND_NAME}.`
            : `Recherchez par discipline, métier, pays et ville parmi nos artistes et professionnels culturels d’Afrique et de la diaspora sur ${BRAND_NAME}.`
        }
        canonicalPath={pathname}
        frPath="/discover"
        enPath="/en/artists"
        lang={isEn ? 'en' : 'fr'}
        jsonLd={discoverJsonLd}
      />

      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-8"
        >
          <span className="text-xs uppercase tracking-[0.3em] text-primary font-semibold">
            {t.common.explore} • {BRAND_NAME} · {t.discover?.ecosystem || "Écosystème Panafricain"}
          </span>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight mt-2 mb-3">
            {t.discover?.title || "Découvrir les membres"}
          </h1>
          <p className="text-muted-foreground max-w-2xl text-base mb-4">
            {hasActiveFilters ? (
              <span>
                <span className="font-semibold text-foreground">{artists.length}</span>{' '}
                {artists.length > 1
                  ? (t.discover?.membersFoundPlural || 'membres trouvés pour votre recherche')
                  : (t.discover?.membersFoundSingular || 'membre trouvé pour votre recherche')}
                <span className="opacity-75 text-sm ml-2">
                  ({(t.discover?.outOfTotal || 'sur {total} membres inscrits').replace('{total}', total || artists.length)})
                </span>
              </span>
            ) : (
              <span>
                {(t.discover?.exploreNetwork || "Explorez le réseau de {total} artistes, professionnels et médias à travers l'Afrique.").replace('{total}', total || artists.length)}
              </span>
            )}
          </p>
        </motion.div>

        {/* Member Category Tabs (Tous, Artistes, Professionnels, Médias) */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {memberTypes.map((tab) => {
            const Icon = tab.icon;
            const isSelected = (filters.profile_tag || '') === tab.id;
            return (
              <button
                key={tab.id || 'all'}
                type="button"
                onClick={() => setFilters({ profile_tag: tab.id })}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-medium transition-all ${
                  isSelected
                    ? 'bg-primary text-primary-foreground shadow-sm scale-[1.02]'
                    : 'bg-card hover:bg-secondary border border-border/50 text-foreground/80 hover:text-foreground'
                }`}
                data-testid={`member-tab-${tab.id || 'all'}`}
              >
                <Icon className={`w-4 h-4 ${isSelected ? 'text-primary-foreground' : 'text-primary'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Filters Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="bg-card p-6 md:p-8 rounded-3xl border border-border/50 shadow-sm mb-8 space-y-5"
        >
          {/* Main Search Bar */}
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder={
                  t.discover?.searchPlaceholderFull ||
                  "Rechercher par nom, ville, pays, métier, structure (entreprise, association, ONG), mot-clé..."
                }
                className="pl-10 pr-10 h-12 text-base rounded-xl"
                data-testid="search-input"
              />
              {localSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalSearch('');
                    setFilters({ search: '' });
                  }}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground rounded-full hover:bg-secondary transition-colors"
                  aria-label={t.discover?.clearAllFilters || "Effacer la recherche"}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <Button type="submit" size="lg" className="h-12 px-6 rounded-xl gap-2 font-medium" data-testid="search-button">
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{t.common.search}</span>
            </Button>
          </form>

          {/* Quick Search Suggestions */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-muted-foreground font-medium mr-1">
              {t.discover?.popularTrades || "Métiers populaires :"}
            </span>
            {POPULAR_METIERS.map((job) => (
              <button
                key={job}
                type="button"
                onClick={() => handleQuickTagClick(job)}
                className={`px-2.5 py-1 rounded-full border transition-all text-xs ${
                  (filters.search || '').toLowerCase() === job.toLowerCase()
                    ? 'bg-primary text-primary-foreground border-primary font-semibold'
                    : 'bg-secondary/40 hover:bg-secondary border-border/50 text-foreground/80'
                }`}
              >
                {translateProfession(job, language)}
              </button>
            ))}
          </div>

          {/* Structures Suggestions */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground font-medium mr-1">
              {t.discover?.structuresLabel || "Types de structure :"}
            </span>
            {POPULAR_STRUCTURES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => handleQuickTagClick(st)}
                className={`px-2.5 py-1 rounded-full border transition-all text-xs ${
                  (filters.search || '').toLowerCase() === st.toLowerCase()
                    ? 'bg-primary text-primary-foreground border-primary font-semibold'
                    : 'bg-secondary/40 hover:bg-secondary border-border/50 text-foreground/80'
                }`}
              >
                {translateStructureType(st, language)}
              </button>
            ))}
          </div>

          {/* Cities Suggestions */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground font-medium mr-1">
              {t.discover?.popularCities || "Villes populaires :"}
            </span>
            {POPULAR_CITIES.map((cName) => (
              <button
                key={cName}
                type="button"
                onClick={() => handleQuickCityClick(cName)}
                className={`px-2.5 py-1 rounded-full border transition-all text-xs flex items-center gap-1 ${
                  (filters.city || '').toLowerCase() === cName.toLowerCase()
                    ? 'bg-primary text-primary-foreground border-primary font-semibold'
                    : 'bg-secondary/40 hover:bg-secondary border-border/50 text-foreground/80'
                }`}
              >
                <MapPin className="w-3 h-3 opacity-70" />
                <span>{cName}</span>
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-border/40" />

          {/* Detailed Filters Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
            {/* 1. Domaine / Secteur */}
            <Select 
              value={filters.domain || 'all'} 
              onValueChange={(v) => setFilters({ domain: v === 'all' ? '' : v, profession: '' })}
            >
              <SelectTrigger data-testid="filter-domain" className="h-11 rounded-xl">
                <SelectValue placeholder={t.discover?.domainPlaceholder || "Domaine"} />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="all">{t.discover?.allDomains || "Tous les domaines"}</SelectItem>
                {availableDomains.map((d) => (
                  <SelectItem key={d.name_fr || d.name} value={d.name_fr || d.name}>
                    {translateSector(d.name_fr || d.name, availableDomains, language)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* 2. Métier */}
            <Select 
              value={filters.profession || 'all'} 
              onValueChange={(v) => setFilters({ profession: v === 'all' ? '' : v })}
            >
              <SelectTrigger data-testid="filter-profession" className="h-11 rounded-xl">
                <SelectValue placeholder={t.discover?.tradePlaceholder || "Métier"} />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="all">{t.discover?.allTrades || "Tous les métiers"}</SelectItem>
                {selectedDomainObj?.categories?.length > 0 ? (
                  selectedDomainObj.categories.map((cat) => (
                    <SelectGroup key={cat.name}>
                      <SelectLabel className="text-primary text-xs uppercase tracking-wider">
                        {translateCatalogCategory(cat.name_fr || cat.name, language)}
                      </SelectLabel>
                      {cat.metiers.map((m) => (
                        <SelectItem key={`${cat.name}-${m}`} value={m}>
                          {translateProfession(m, language)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))
                ) : (
                  currentMetiers.map((m) => (
                    <SelectItem key={m} value={m}>
                      {translateProfession(m, language)}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>

            {/* 3. Sous-région */}
            <Select 
              value={filters.subregion || 'all'} 
              onValueChange={(v) => setFilters({ subregion: v === 'all' ? '' : v, country: '' })}
            >
              <SelectTrigger data-testid="filter-subregion" className="h-11 rounded-xl">
                <SelectValue placeholder={t.auth.subregion || "Sous-région"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.discover?.allRegions || "Toutes les régions"}</SelectItem>
                {subregions.map((s) => {
                  const sName = typeof s === 'string' ? s : s.name;
                  const sLabel = isFrench ? (s.name_fr || s.name || s) : (s.name || s);
                  return (
                    <SelectItem key={sName} value={sName}>
                      {sLabel}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>

            {/* 4. Pays */}
            <Select 
              value={filters.country || 'all'} 
              onValueChange={(v) => setFilters({ country: v === 'all' ? '' : v })}
            >
              <SelectTrigger data-testid="filter-country" className="h-11 rounded-xl">
                <SelectValue placeholder={t.auth.country || "Pays"} />
              </SelectTrigger>
              <SelectContent className="max-h-64">
                <SelectItem value="all">{t.discover?.allCountries || "Tous les pays"}</SelectItem>
                {filteredCountries.map((c) => (
                  <SelectItem key={c.name} value={c.name}>
                    {isFrench ? (c.name_fr || c.name) : c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* 5. Ville */}
            <div className="relative">
              <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Input
                type="text"
                value={localCity}
                onChange={(e) => setLocalCity(e.target.value)}
                placeholder={t.discover?.cityInputPlaceholder || "Ville..."}
                className="pl-9 pr-8 h-11 rounded-xl text-sm"
                data-testid="filter-city-input"
              />
              {localCity && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalCity('');
                    setFilters({ city: '' });
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 6. Genre */}
            <Select 
              value={filters.gender || 'all'} 
              onValueChange={(v) => setFilters({ gender: v === 'all' ? '' : v })}
            >
              <SelectTrigger data-testid="filter-gender" className="h-11 rounded-xl">
                <SelectValue placeholder={t.auth.gender || "Genre"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.discover?.allGenders || "Tous genres"}</SelectItem>
                {genders && genders.length > 0 ? (
                  genders.map((g) => {
                    const gName = typeof g === 'string' ? g : g.name;
                    const lowerG = String(gName || '').toLowerCase();
                    const gLabel = lowerG === 'women' || lowerG === 'female'
                      ? (t.discover?.women || 'Women')
                      : (lowerG === 'men' || lowerG === 'male'
                        ? (t.discover?.men || 'Men')
                        : (lowerG === 'other'
                          ? (t.discover?.other || 'Other')
                          : (isFrench ? (g.name_fr || g.name || g) : (g.name || g))));
                    return (
                      <SelectItem key={gName} value={gName}>
                        {gLabel}
                      </SelectItem>
                    );
                  })
                ) : (
                  <>
                    <SelectItem value="women">{t.discover?.women || "Femmes"}</SelectItem>
                    <SelectItem value="men">{t.discover?.men || "Hommes"}</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>

            {/* 7. Tri / Sort */}
            <Select 
              value={filters.sortBy || 'recent'} 
              onValueChange={(v) => setFilters({ sortBy: v })}
            >
              <SelectTrigger data-testid="filter-sort" className="h-11 rounded-xl">
                <div className="flex items-center gap-1.5 truncate">
                  <ArrowUpDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
                  <SelectValue placeholder={t.discover?.sortBy || "Trier par"} />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">{t.discover?.sortRecent || "Plus récents"}</SelectItem>
                <SelectItem value="name">{t.discover?.sortName || "Nom (A - Z)"}</SelectItem>
                <SelectItem value="collabs">{t.discover?.sortCollabs || "Plus collaboratifs"}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Active filter badges bar */}
          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="text-xs text-muted-foreground font-medium mr-1 flex items-center gap-1">
                <Filter className="w-3 h-3" />
                {t.discover?.activeFilters || "Filtres actifs :"}
              </span>

              {filters.profile_tag && (
                <Badge variant="default" className="gap-1.5 px-3 py-1 rounded-full text-xs font-normal">
                  <span>{t.discover?.typeBadge || "Type :"} <strong>{getProfileTagLabel(filters.profile_tag)}</strong></span>
                  <button onClick={() => clearFilter('profile_tag')} className="hover:opacity-80">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}

              {filters.search && (
                <Badge variant="secondary" className="gap-1.5 px-3 py-1 rounded-full text-xs font-normal">
                  <span>{t.discover?.searchBadge || "Recherche :"} <strong>« {filters.search} »</strong></span>
                  <button onClick={() => clearFilter('search')} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}

              {filters.domain && (
                <Badge variant="secondary" className="gap-1.5 px-3 py-1 rounded-full text-xs font-normal">
                  <span>{t.discover?.domainBadge || "Domaine :"} <strong>{translateSector(filters.domain, availableDomains, language)}</strong></span>
                  <button onClick={() => clearFilter('domain')} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}

              {filters.profession && (
                <Badge variant="secondary" className="gap-1.5 px-3 py-1 rounded-full text-xs font-normal">
                  <span>{t.discover?.tradeBadge || "Métier :"} <strong>{translateProfession(filters.profession, language)}</strong></span>
                  <button onClick={() => clearFilter('profession')} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}

              {filters.subregion && (
                <Badge variant="secondary" className="gap-1.5 px-3 py-1 rounded-full text-xs font-normal">
                  <span>{t.discover?.regionBadge || "Région :"} <strong>{subregionLabel(filters.subregion, language)}</strong></span>
                  <button onClick={() => clearFilter('subregion')} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}

              {filters.country && (
                <Badge variant="secondary" className="gap-1.5 px-3 py-1 rounded-full text-xs font-normal">
                  <span>{t.discover?.countryBadge || "Pays :"} <strong>{countryLabel(filters.country, language)}</strong></span>
                  <button onClick={() => clearFilter('country')} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}

              {filters.city && (
                <Badge variant="secondary" className="gap-1.5 px-3 py-1 rounded-full text-xs font-normal">
                  <span>{t.discover?.cityBadge || "Ville :"} <strong>{filters.city}</strong></span>
                  <button onClick={() => clearFilter('city')} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}

              {filters.gender && (
                <Badge variant="secondary" className="gap-1.5 px-3 py-1 rounded-full text-xs font-normal">
                  <span>
                    {t.discover?.genderBadge || "Genre :"}{' '}
                    <strong>
                      {(filters.gender === 'women' || filters.gender === 'Female')
                        ? (t.discover?.women || 'Femmes')
                        : (filters.gender === 'Other' ? (t.discover?.other || 'Autre') : (t.discover?.men || 'Hommes'))}
                    </strong>
                  </span>
                  <button onClick={() => clearFilter('gender')} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}

              <Button 
                variant="ghost" 
                size="sm" 
                onClick={handleReset} 
                className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1.5 rounded-full"
              >
                <RotateCcw className="w-3 h-3" />
                {t.discover?.clearAllFilters || "Effacer tous les filtres"}
              </Button>
            </div>
          )}
        </motion.div>

        {/* Results Section */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 space-y-3">
            <Loader2 className="w-10 h-10 animate-spin text-primary" />
            <p className="text-muted-foreground text-sm font-medium">
              {t.discover?.searchingMembers || "Recherche des membres en cours..."}
            </p>
          </div>
        ) : artists.length === 0 ? (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-24 px-4 bg-card/50 rounded-3xl border border-border/50 max-w-xl mx-auto"
          >
            <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
              <Search className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold mb-2">
              {t.discover?.noMembersFound || "Aucun membre trouvé"}
            </h3>
            <p className="text-muted-foreground text-sm mb-6 max-w-md mx-auto">
              {t.discover?.noMembersFoundDesc || "Aucun membre ne correspond à vos critères de recherche. Essayez un autre nom, métier, ville ou réinitialisez les filtres."}
            </p>
            {hasActiveFilters && (
              <Button onClick={handleReset} variant="outline" className="gap-2 rounded-xl">
                <RotateCcw className="w-4 h-4" />
                {t.discover?.resetSearch || "Réinitialiser la recherche"}
              </Button>
            )}
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6" data-testid="artists-grid">
            {artists.map((artist, index) => (
              <motion.div
                key={artist.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: Math.min(index * 0.02, 0.3) }}
              >
                <ArtistCard artist={artist} />
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
