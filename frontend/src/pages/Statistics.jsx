import { useEffect, useState } from 'react';
import { useStatisticsStore, useLanguageStore, useAuthStore, useReferenceStore, useInstitutionStore } from '@/store';
import { translateSector, translateProfession, translateCountry as utilsTranslateCountry } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  BarChart3, Users, Globe, TrendingUp, MessageCircle,
  PieChart as PieChartIcon, Activity, Eye, ChevronRight,
  Menu, X, KeyRound, Download, Lock, ShieldCheck, Wallet
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, LineChart, Line, Area, AreaChart,
  Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from 'recharts';
import StatisticsMultiLevel from '@/components/statistics/StatisticsMultiLevel';
import CollaborationAnalysis from '@/components/statistics/CollaborationAnalysis';
import VisitorPeriodAnalytics from '@/components/statistics/VisitorPeriodAnalytics';
import FinancialBracketsSection from '@/components/statistics/FinancialBracketsSection';
import AgeBracketsSection from '@/components/statistics/AgeBracketsSection';

const COLORS = {
  primary: '#98261c',   // Rouge Terre
  accent: '#b66624',    // Bronze Doré
  burgundy: '#8f1b15',  // Bordeaux Profond
  gold: '#f7ad3e',      // Or Solaire
  ink: '#1d1d1b',       // Noir Profond
  pink: '#98261c',
  blue: '#b66624',
  purple: '#8f1b15',
  green: '#b66624',
  orange: '#f7ad3e',
  amber: '#b66624'
};

const GENDER_COLORS = {
  women: COLORS.primary,
  men: COLORS.accent,
};

const STATUS_COLORS = {
  ongoing: COLORS.gold,
  upcoming: COLORS.accent,
  past: COLORS.burgundy
};

export default function Statistics() {
  const {
    overview, detailed, collaborations, campaignsData, isLoadingCampaigns,
    fetchOverview, fetchDetailed, fetchCollaborationStats, fetchCampaignStats, exportAggregatedStats, isLoading
  } = useStatisticsStore();
  const { organizationAccount, fetchOrgMe } = useInstitutionStore();
  const { user } = useAuthStore();
  const { t, language } = useLanguageStore();
  const { sectors, fetchReferenceData } = useReferenceStore();
  const { region, country: urlCountry } = useParams();
  const [activeSection, setActiveSection] = useState('overview');
  const [campaignPeriod, setCampaignPeriod] = useState('month');
  const [exportingFormat, setExportingFormat] = useState(null);

  useEffect(() => {
    fetchReferenceData();
  }, [fetchReferenceData]);

  useEffect(() => {
    if (region) {
      setActiveSection('geographic');
    }
  }, [region]);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [genderFilter, setGenderFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [domainFilter, setDomainFilter] = useState('all');
  const [sectorFilter, setSectorFilter] = useState('all');
  const [profileTagFilter, setProfileTagFilter] = useState('all');

  const isAdmin = user?.role === 'admin';
  const orgAccount = organizationAccount || user?.organization_account || null;
  const allowedSections = isAdmin
    ? ['overview', 'registrations', 'trends', 'advanced', 'export']
    : (orgAccount?.allowed_sections || ['overview']);
  const canRegistrations = isAdmin || allowedSections.includes('registrations');
  const canTrends = isAdmin || allowedSections.includes('trends');
  const canAdvanced = isAdmin || allowedSections.includes('advanced');
  const canExport = isAdmin || (Boolean(orgAccount?.can_export) && allowedSections.includes('export'));

  const translateDomain = (name) => {
    if (!name) return 'N/A';
    const translated = translateSector(name, sectors, language);
    if (translated && translated !== name) return translated;
    const mapping = {
      'Visual Arts': t.statistics.visualArts,
      'Arts Visuels': t.statistics.visualArts,
      'Music': t.statistics.music,
      'Musique': t.statistics.music,
      'Cinema': t.statistics.cinema,
      'Cinéma': t.statistics.cinema,
      'Literature': t.statistics.literature,
      'Littérature': t.statistics.literature,
      'Performance': t.statistics.performance,
      'Arts du Spectacle': t.statistics.performance,
      'Fashion': t.statistics.fashion,
      'Mode': t.statistics.fashion,
      'Dance': t.common.langCode === 'fr' ? 'Danse' : 'Dance',
      'Danse': t.common.langCode === 'fr' ? 'Danse' : 'Dance',
      'Digital Art': t.common.langCode === 'fr' ? 'Art Numérique' : 'Digital Art',
      'Art Numérique': t.common.langCode === 'fr' ? 'Art Numérique' : 'Digital Art'
    };
    return mapping[name] || translated || name;
  };

  const translateCountry = (name) => utilsTranslateCountry(name, language);

  useEffect(() => {
    fetchOverview();
    if (user && !isAdmin) {
      fetchOrgMe();
    }
  }, [fetchOverview, fetchOrgMe, user, isAdmin]);

  useEffect(() => {
    if (canRegistrations) {
      fetchCampaignStats(campaignPeriod);
    }
  }, [canRegistrations, campaignPeriod, fetchCampaignStats]);

  useEffect(() => {
    if (canTrends) {
      fetchDetailed(sectorFilter === 'all' ? null : sectorFilter, profileTagFilter === 'all' ? null : profileTagFilter);
    }
    if (canAdvanced) {
      fetchCollaborationStats();
    }
  }, [canTrends, canAdvanced, fetchDetailed, fetchCollaborationStats, sectorFilter, profileTagFilter]);

  const handleExport = async (format) => {
    setExportingFormat(format);
    const res = await exportAggregatedStats(format, countryFilter);
    setExportingFormat(null);
    if (res.success) {
      toast.success(`Export ${format.toUpperCase()} anonymisé téléchargé.`);
      if (!isAdmin) fetchOrgMe();
    } else {
      toast.error(res.error || 'Export impossible.');
    }
  };

  // Sidebar sections
  const sections = [
    { id: 'overview', label: t.statistics.overview, icon: BarChart3, unlocked: true },
    { id: 'financial', label: (language === 'fr' || t.common?.isFrench) ? 'Revenus & Chiffre d’affaires' : 'Income & Turnover', icon: Wallet, unlocked: canTrends, requiredTier: 'Standard+' },
    { id: 'demographics', label: (language === 'fr' || t.common?.isFrench) ? 'Tranches d’âge (PP)' : 'Age Brackets (Individuals)', icon: Users, unlocked: canTrends, requiredTier: 'Standard+' },
    { id: 'campaigns', label: 'Campagnes & Inscriptions', icon: KeyRound, unlocked: canRegistrations, requiredTier: 'Basic+' },
    { id: 'geographic', label: t.statistics.geographic, icon: Globe, unlocked: canTrends, requiredTier: 'Standard+' },
    { id: 'genderDomain', label: t.statistics.genderDomain, icon: PieChartIcon, unlocked: canTrends, requiredTier: 'Standard+' },
    { id: 'visitors', label: t.statistics.visitors, icon: Eye, unlocked: canTrends, requiredTier: 'Standard+' },
    { id: 'collaborations', label: t.statistics.collaborations, icon: Users, unlocked: canAdvanced, requiredTier: 'Premium / Ajustable' }
  ];

  // Filter visitor data
  const filteredVisitorData = detailed?.by_country_gender_domain?.filter(item => {
    const matchesGender = genderFilter === 'all' || item.gender === genderFilter;
    const matchesCountry = countryFilter === 'all' || item.country === countryFilter;
    const matchesDomain = domainFilter === 'all' || item.domain === domainFilter;
    const matchesSector = sectorFilter === 'all' || item.sector === sectorFilter;
    const matchesProfile = profileTagFilter === 'all' ||
      (profileTagFilter === 'artist' && (item.artist_count || 0) > 0) ||
      (profileTagFilter === 'professional' && (item.professional_count || 0) > 0) ||
      (profileTagFilter === 'media' && (item.media_count || 0) > 0);

    return matchesGender && matchesCountry && matchesDomain && matchesSector && matchesProfile;
  }) || [];

  const filteredTotalArtists = filteredVisitorData.reduce((acc, curr) => acc + (curr.artist_count || 0), 0);
  const filteredTotalPros = filteredVisitorData.reduce((acc, curr) => acc + (curr.professional_count || 0), 0);
  const filteredTotalMedia = filteredVisitorData.reduce((acc, curr) => acc + (curr.media_count || 0), 0);
  const filteredTotalViews = filteredVisitorData.reduce((acc, curr) => acc + (curr.visitor_views_count || 0), 0);
  const filteredTotalMsgs = filteredVisitorData.reduce((acc, curr) => acc + (curr.visitor_messages_count || 0), 0);
  const filteredTotalMembers = filteredTotalArtists + filteredTotalPros + filteredTotalMedia;

  // Prepare chart data
  const genderPieData = Object.entries(detailed?.by_gender || {})
    .filter(([gender]) => ['women', 'men'].includes(gender))
    .map(([gender, count]) => ({
      name: gender === 'women' ? t.statistics.women : t.statistics.men,
      value: count,
      color: GENDER_COLORS[gender] || COLORS.blue
    }));

  const statusData = [
    { name: t.projects.ongoing, value: collaborations?.by_status?.ongoing || 0, color: STATUS_COLORS.ongoing },
    { name: t.projects.upcoming, value: collaborations?.by_status?.upcoming || 0, color: STATUS_COLORS.upcoming },
    { name: t.projects.past, value: collaborations?.by_status?.past || 0, color: STATUS_COLORS.past }
  ];

  const monthlyData = collaborations?.by_month?.map(month => ({
    month: month.month,
    local: month.local || 0,
    intra_african: month.intra_african || 0
  })) || [];

  const genderCollaborationData = collaborations?.by_gender ? [
    {
      type: t.statistics.local,
      women: collaborations.by_gender.local?.women || 0,
      men: collaborations.by_gender.local?.men || 0
    },
    {
      type: t.statistics.intraAfrican,
      women: collaborations.by_gender.intra_african?.women || 0,
      men: collaborations.by_gender.intra_african?.men || 0
    }
  ] : [];

  const topCountryPairs = (collaborations?.by_country_pair || []).slice(0, 3).map(pair => ({
    pair: `${pair.country_a} ↔ ${pair.country_b}`,
    total: pair.total,
    women: pair.women,
    men: pair.men
  }));

  const sectorDistributionData = (detailed?.by_sector || [
    { subject: 'Visual Arts', A: 120, fullMark: 150 },
    { subject: 'Music', A: 98, fullMark: 150 },
    { subject: 'Literature', A: 86, fullMark: 150 },
  ]).slice(0, 3).map(item => ({
    ...item,
    subject: translateDomain(item.subject)
  }));

  const visitorViewsData = filteredVisitorData
    .sort((a, b) => (b.visitor_views_count || 0) - (a.visitor_views_count || 0))
    .slice(0, 3)
    .map(item => ({
      name: `${translateCountry(item.country)} - ${item.gender === 'women' ? t.statistics.women : t.statistics.men} - ${translateDomain(item.domain)}`,
      views: item.visitor_views_count || 0,
      messages: item.visitor_messages_count || 0
    }));

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">{t.statistics.loading}</p>
        </div>
      </div>
    );
  }


  const renderUpgradeCard = (title, requiredLabel) => (
    <Card className="border-[#b66624]/35 bg-[#f7ad3e]/10">
      <CardContent className="p-8 text-center space-y-4">
        <Lock className="w-10 h-10 text-[#b66624] dark:text-[#f7ad3e] mx-auto" />
        <h3 className="text-xl font-bold">{title}</h3>
        <p className="text-sm text-muted-foreground max-w-lg mx-auto">
          Votre niveau d’accès actuel ({orgAccount?.tier_name_fr || orgAccount?.tier || 'Partenaire'}) n’inclut pas cette section. Passez au niveau <strong>{requiredLabel}</strong> ou demandez une configuration sur mesure à l’administration.
        </p>
        <Link to="/checkout">
          <Button className="rounded-full">Mettre à niveau la licence organisation</Button>
        </Link>
      </CardContent>
    </Card>
  );

  const renderSection = () => {
    switch (activeSection) {
      case 'overview':
        return (
          <div className="space-y-6">
            <div className="rounded-2xl border border-[#98261c]/25 bg-[#98261c]/5 dark:border-[#f7ad3e]/30 dark:bg-[#f7ad3e]/5 p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#98261c] dark:text-[#f7ad3e] shrink-0 mt-0.5" />
              <div className="text-xs md:text-sm">
                <p className="font-semibold">Statistiques strictement agrégées & anonymisées</p>
                <p className="text-muted-foreground">
                  Par défaut, aucune coordonnée, revenu individuel, âge précis ou donnée personnelle de membre n’est exposé aux organisations sans consentement explicite.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{t.auth.artistTag}</CardTitle>
                  <Users className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{overview?.total_artists || 0}</div>
                  <p className="text-xs text-muted-foreground">{t.statistics.totalArtists}</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{t.auth.professionalTag}</CardTitle>
                  <Users className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{overview?.total_professionals || 0}</div>
                  <p className="text-xs text-muted-foreground">{t.auth.professionalTag}</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{t.auth.mediaTag}</CardTitle>
                  <Users className="h-4 w-4 text-accent" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{overview?.total_media || 0}</div>
                  <p className="text-xs text-muted-foreground">{t.auth.mediaTag}</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{t.statistics.collaborations}</CardTitle>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{overview?.total_collaborations || 0}</div>
                  <p className="text-xs text-muted-foreground">{t.statistics.totalCollaborations}</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{t.statistics.postsActivity}</CardTitle>
                  <MessageCircle className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{overview?.total_posts || 0}</div>
                  <p className="text-xs text-muted-foreground">{t.feed.title}</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Pays & Organisations</CardTitle>
                  <Globe className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{overview?.active_countries || 15} pays</div>
                  <p className="text-xs text-muted-foreground">
                    {overview?.total_organizations || 0} organisation(s) partenaire(s)
                  </p>
                </CardContent>
              </Card>
            </div>

            <FinancialBracketsSection
              byIncomeBracket={overview?.by_income_bracket || []}
              byTurnoverBracket={overview?.by_turnover_bracket || []}
              financialSummary={overview?.financial_summary || null}
              compact
            />

            <AgeBracketsSection
              byAgeBracket={overview?.by_age_bracket || []}
              ageSummary={overview?.age_summary || null}
              compact
            />
          </div>
        );

      case 'financial': {
        if (!canTrends) {
          return renderUpgradeCard('Revenus (Personnes physiques) & Chiffre d’affaires (Personnes morales)', 'Standard Organisation');
        }
        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">
                  {(language === 'fr' || t.common?.isFrench)
                    ? 'Revenus & Chiffres d’affaires par tranches'
                    : 'Income & Turnover Brackets'}
                </h2>
                <p className="text-xs text-muted-foreground mt-1">
                  {(language === 'fr' || t.common?.isFrench)
                    ? 'Données économiques identifiées séparément pour les personnes physiques et les personnes morales.'
                    : 'Economic bracket statistics identified separately for individuals and legal entities.'}
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Select value={profileTagFilter} onValueChange={setProfileTagFilter}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder={t.statistics?.accountType || 'Profil'} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t.statistics?.allMembers || t.common.all}</SelectItem>
                    <SelectItem value="artist">{t.auth.artistTag}</SelectItem>
                    <SelectItem value="professional">{t.auth.professionalTag}</SelectItem>
                    <SelectItem value="media">{t.auth.mediaTag}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <FinancialBracketsSection
              byIncomeBracket={detailed?.by_income_bracket || overview?.by_income_bracket || []}
              byTurnoverBracket={detailed?.by_turnover_bracket || overview?.by_turnover_bracket || []}
              financialSummary={detailed?.financial_summary || overview?.financial_summary || null}
            />
          </div>
        );
      }

      case 'demographics': {
        if (!canTrends) {
          return renderUpgradeCard('Tranches d’âge — Personnes physiques', 'Standard Organisation');
        }
        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">
                  {(language === 'fr' || t.common?.isFrench)
                    ? 'Tranches d’âge — Personnes physiques'
                    : 'Age Brackets — Individuals'}
                </h2>
                <p className="text-xs text-muted-foreground mt-1">
                  {(language === 'fr' || t.common?.isFrench)
                    ? 'Répartition démographique agrégée des artistes, professionnels et médias individuels.'
                    : 'Aggregated age bracket breakdown across individual artists, professionals, and media.'}
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Select value={profileTagFilter} onValueChange={setProfileTagFilter}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder={t.statistics?.accountType || 'Profil'} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t.statistics?.allMembers || t.common.all}</SelectItem>
                    <SelectItem value="artist">{t.auth.artistTag}</SelectItem>
                    <SelectItem value="professional">{t.auth.professionalTag}</SelectItem>
                    <SelectItem value="media">{t.auth.mediaTag}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <AgeBracketsSection
              byAgeBracket={detailed?.by_age_bracket || overview?.by_age_bracket || []}
              ageSummary={detailed?.age_summary || overview?.age_summary || null}
            />
          </div>
        );
      }

      case 'campaigns': {
        if (!canRegistrations) {
          return renderUpgradeCard('Suivi des campagnes & inscriptions', 'Basic Organisation');
        }
        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Inscriptions & Profils complétés par campagne</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  {campaignsData?.privacy_notice || 'Comptages agrégés sans coordonnées personnelles.'}
                </p>
              </div>
              <Select value={campaignPeriod} onValueChange={setCampaignPeriod}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Période" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="month">Par mois</SelectItem>
                  <SelectItem value="quarter">Par trimestre</SelectItem>
                  <SelectItem value="semester">Par semestre</SelectItem>
                  <SelectItem value="year">Par an</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {isLoadingCampaigns ? (
              <div className="flex justify-center py-12">
                <div className="w-6 h-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-xs text-muted-foreground">Codes actifs</p>
                      <p className="text-2xl font-bold">{campaignsData?.totals?.active_codes || 0} / {campaignsData?.totals?.total_codes || 0}</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-xs text-muted-foreground">Inscriptions attribuées</p>
                      <p className="text-2xl font-bold">{campaignsData?.totals?.signups_count || 0}</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-xs text-muted-foreground">Profils complétés</p>
                      <p className="text-2xl font-bold">{campaignsData?.totals?.completed_profiles_count || 0}</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-xs text-muted-foreground">Taux de complétion</p>
                      <p className="text-2xl font-bold">{campaignsData?.totals?.completion_rate || 0}%</p>
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Codes partenaires & campagnes</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {(campaignsData?.campaigns || []).length === 0 ? (
                      <p className="text-sm text-muted-foreground py-4">Aucun code partenaire enregistré.</p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Code</TableHead>
                            <TableHead>Campagne / Libellé</TableHead>
                            <TableHead>Statut</TableHead>
                            <TableHead className="text-right">Inscriptions</TableHead>
                            <TableHead className="text-right">Profils complétés</TableHead>
                            <TableHead className="text-right">Complétion</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {campaignsData.campaigns.map((c) => (
                            <TableRow key={c.id}>
                              <TableCell className="font-mono font-bold text-primary">{c.code}</TableCell>
                              <TableCell>
                                <span className="font-medium block text-sm">{c.campaign_name}</span>
                                <span className="text-xs text-muted-foreground">{c.label}</span>
                              </TableCell>
                              <TableCell>
                                <Badge variant={c.status === 'active' ? 'default' : 'destructive'}>
                                  {c.status}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right font-semibold">{c.signups_count}</TableCell>
                              <TableCell className="text-right font-semibold">{c.completed_profiles_count}</TableCell>
                              <TableCell className="text-right">{c.completion_rate}%</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>

                {(campaignsData?.by_period || []).length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Évolution par période ({campaignPeriod})</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={campaignsData.by_period}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="period" />
                          <YAxis allowDecimals={false} />
                          <Tooltip />
                          <Legend />
                          <Bar dataKey="signups" name="Inscriptions" fill={COLORS.primary} radius={[4, 4, 0, 0]} />
                          <Bar dataKey="completed_profiles" name="Profils complétés" fill={COLORS.accent} radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </div>
        );
      }

      case 'geographic': {
        if (!canTrends) {
          return renderUpgradeCard('Tendances géographiques & sectorielles', 'Standard Organisation');
        }
        const isOrgOrPartner = user && (user.role === 'partenaire' || user.role === 'personne_morale' || user.account_type === 'partner');
        const effectiveInitialCountry = urlCountry || (isOrgOrPartner && user?.country ? user.country : undefined);
        return (
          <div className="space-y-6">
            <StatisticsMultiLevel initialRegion={region} initialCountry={effectiveInitialCountry} />
          </div>
        );
      }

      case 'collaborations':
        if (!canAdvanced) {
          return renderUpgradeCard('Tableaux de bord avancés & collaborations', 'Premium Organisation');
        }
        return (
          <div className="space-y-12">
            <div className="space-y-8">
              <div className="mb-4">
                <h3 className="text-xl font-semibold mb-2">{t.statistics.hierarchicalEcosystem}</h3>
                <p className="text-muted-foreground">{t.statistics.hierarchicalEcosystemDesc}</p>
              </div>

              {/* Tiered Visualization */}
              <div className="grid grid-cols-1 gap-6">
                {collaborations?.tiers?.map((tier, index) => (
                  <motion.div
                    key={tier.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.1 }}
                  >
                    <Card className="overflow-hidden border-l-4" style={{ borderLeftColor: COLORS.primary }}>
                      <div className="flex flex-col md:flex-row items-center p-6 gap-6">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <h4 className="text-lg font-bold">{t.common.langCode === 'fr' ? tier.label_fr : tier.label}</h4>
                            <Badge variant="outline" className="text-xs">{tier.percentage}%</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">{t.common.langCode === 'fr' ? tier.description_fr : tier.description}</p>
                        </div>
                        <div className="flex items-center gap-8 min-w-[200px] justify-end">
                          <div className="text-right">
                            <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">{t.statistics.collaborations}</div>
                            <div className="text-3xl font-black">{tier.count}</div>
                          </div>
                          <div className="w-16 h-16 rounded-full border-4 border-primary/20 flex items-center justify-center">
                            <div className="text-sm font-bold text-primary">{tier.percentage}%</div>
                          </div>
                        </div>
                      </div>
                      {/* Progress bar at bottom */}
                      <div className="h-1 w-full bg-muted">
                        <motion.div 
                          className="h-full bg-primary" 
                          initial={{ width: 0 }}
                          animate={{ width: `${tier.percentage}%` }}
                          transition={{ duration: 1, delay: 0.5 + (index * 0.1) }}
                        />
                      </div>
                    </Card>
                    
                    {index < (collaborations?.tiers?.length || 0) - 1 && (
                      <div className="flex justify-center my-2">
                        <div className="w-0.5 h-4 bg-muted-foreground/30" />
                      </div>
                    )}
                  </motion.div>
                ))}
              </div>

              {/* Summary Chart */}
              <Card className="mt-8">
                <CardHeader>
                  <CardTitle>{t.statistics.collaborationVolumeByTier}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={350}>
                    <BarChart data={collaborations?.tiers || []} layout="vertical" margin={{ left: 100 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" />
                      <YAxis 
                        dataKey={t.common.langCode === 'fr' ? 'label_fr' : 'label'} 
                        type="category" 
                        width={120}
                        fontSize={12}
                      />
                      <Tooltip />
                      <Bar 
                        dataKey="count" 
                        fill={COLORS.primary} 
                        radius={[0, 4, 4, 0]}
                        barSize={40}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              {/* Legend for Africa Regions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
                <Card className="bg-primary/5 border-none">
                  <CardHeader>
                    <CardTitle className="text-sm">{t.statistics.strategicFocus}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    {t.statistics.strategicFocusDesc}
                  </CardContent>
                </Card>
                <Card className="bg-accent/5 border-none">
                  <CardHeader>
                    <CardTitle className="text-sm">{t.statistics.regionalResilience}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    {t.statistics.regionalResilienceDesc}
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* Matrix Section */}
            <div className="pt-8 border-t border-border/50">
              <CollaborationAnalysis />
            </div>
          </div>
        );

      case 'genderDomain':
        if (!canTrends) {
          return renderUpgradeCard('Répartition par genre & discipline', 'Standard Organisation');
        }
        return (
          <div className="space-y-6">
            {/* Profile Tag Filter */}
            <div className="flex gap-2">
              <Select value={profileTagFilter} onValueChange={setProfileTagFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder={t.auth.profileTag} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t.common.all}</SelectItem>
                  <SelectItem value="artist">{t.auth.artistTag}</SelectItem>
                  <SelectItem value="professional">{t.auth.professionalTag}</SelectItem>
                  <SelectItem value="media">{t.auth.mediaTag}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Gender Distribution */}
            <Card>
              <CardHeader>
                <CardTitle>{t.statistics.genderSplit}</CardTitle>
              </CardHeader>
              <CardContent className="w-full min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={genderPieData}
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      dataKey="value"
                      label={({ name, value, percent }) => `${name} : ${value} (${(percent * 100).toFixed(0)}%)`}
                    >
                      {genderPieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Gender by Domain */}
            <Card>
              <CardHeader>
                <CardTitle>{t.statistics.genderByDomain}</CardTitle>
              </CardHeader>
              <CardContent className="w-full min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height={480}>
                    <BarChart
                      data={(detailed?.by_gender_domain || []).map(d => ({ ...d, domain: translateDomain(d.domain) }))}
                      margin={{ top: 10, right: 16, left: 8, bottom: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="domain" angle={-45} textAnchor="end" height={135} interval={0} fontSize={10} />
                      <YAxis />
                      <Tooltip contentStyle={{ backgroundColor: '#1d1d1b', border: '1px solid #3a3a35', borderRadius: '8px', color: '#fff' }} />
                      <Legend />
                      <Bar dataKey="women" fill={GENDER_COLORS.women} name={t.statistics.women} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="men" fill={GENDER_COLORS.men} name={t.statistics.men} radius={[4, 4, 0, 0]} />
                    </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        );

      case 'visitors':
        if (!canTrends) {
          return renderUpgradeCard('Tendances d’activité & visiteurs', 'Standard Organisation');
        }
        return (
          <div className="space-y-6">
            {/* Module de Fréquentation & Visiteurs par Mois, Trimestre, Semestre, An */}
            <VisitorPeriodAnalytics initialCountry={countryFilter !== 'all' ? countryFilter : 'all'} />

            {/* Filterable Table "Aperçu Détaillé" */}
            <Card>
              <CardHeader className="flex flex-col gap-4">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div>
                    <CardTitle>{t.statistics.detailedData || "Aperçu Détaillé"}</CardTitle>
                    <p className="text-xs text-muted-foreground mt-1">Analyse détaillée par Pays, Ville, Domaine, Métier, Profil et Genre</p>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Select value={profileTagFilter} onValueChange={setProfileTagFilter}>
                      <SelectTrigger className="w-36">
                        <SelectValue placeholder={t.statistics?.accountType || 'Profil'} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t.statistics?.allMembers || t.common.all}</SelectItem>
                        <SelectItem value="artist">{t.statistics?.artists || t.auth.artistTag}</SelectItem>
                        <SelectItem value="professional">{t.statistics?.professionals || t.auth.professionalTag}</SelectItem>
                        <SelectItem value="media">{t.statistics?.media || t.auth.mediaTag}</SelectItem>
                      </SelectContent>
                    </Select>

                    <Select value={genderFilter} onValueChange={setGenderFilter}>
                      <SelectTrigger className="w-32">
                        <SelectValue placeholder={t.statistics.gender} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t.common.all}</SelectItem>
                        <SelectItem value="women">{t.statistics.women}</SelectItem>
                        <SelectItem value="men">{t.statistics.men}</SelectItem>
                      </SelectContent>
                    </Select>

                    <Select value={countryFilter} onValueChange={setCountryFilter}>
                      <SelectTrigger className="w-32">
                        <SelectValue placeholder={t.statistics.country} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t.common.all}</SelectItem>
                        {[...new Set((detailed?.by_country_gender_domain || []).map(d => d.country))].filter(Boolean).map(country => (
                          <SelectItem key={country} value={country}>{translateCountry(country)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select value={domainFilter} onValueChange={setDomainFilter}>
                      <SelectTrigger className="w-44">
                        <SelectValue placeholder={t.statistics.domain} />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        <SelectItem value="all">{t.common.all}</SelectItem>
                        {[...new Set((detailed?.by_country_gender_domain || []).map(d => d.domain))].filter(Boolean).map(domain => (
                          <SelectItem key={domain} value={domain}>{translateDomain(domain)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Filter Summary Banner */}
                <div className="bg-muted/40 p-3 rounded-lg flex flex-wrap gap-3 items-center text-xs font-medium border">
                  <span className="text-foreground font-semibold">
                    {genderFilter === 'women' ? 'Aperçu Filtre (Femmes uniquement) :' : genderFilter === 'men' ? 'Aperçu Filtre (Hommes uniquement) :' : 'Aperçu Filtre Global :'}
                  </span>
                  <Badge variant="secondary" className="font-bold">{filteredTotalMembers} Membres</Badge>
                  <Badge variant="outline" className="text-[#98261c] border-[#98261c]/35 dark:text-[#f7ad3e] dark:border-[#f7ad3e]/35">{filteredTotalArtists} Artistes</Badge>
                  <Badge variant="outline" className="text-[#b66624] border-[#b66624]/35 dark:text-[#f7ad3e] dark:border-[#b66624]/50">{filteredTotalPros} Professionnels</Badge>
                  <Badge variant="outline" className="text-[#8f1b15] border-[#8f1b15]/35 dark:text-[#f7ad3e]/90 dark:border-[#8f1b15]/50">{filteredTotalMedia} Médias</Badge>
                  <span className="text-muted-foreground ml-auto">
                    👁️ {filteredTotalViews} Vues • 💬 {filteredTotalMsgs} Messages
                  </span>
                </div>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[450px]">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead>{t.statistics.country}</TableHead>
                        <TableHead>{t.statistics?.city || 'Ville'}</TableHead>
                        <TableHead>{t.statistics.domain}</TableHead>
                        <TableHead>{t.statistics?.professionSector || 'Métier (Secteur)'}</TableHead>
                        <TableHead>{t.statistics.artists}</TableHead>
                        <TableHead>{t.statistics?.professionals || t.auth.professionalTag}</TableHead>
                        <TableHead>{t.statistics?.media || t.auth.mediaTag}</TableHead>
                        <TableHead className="text-right">Engagement</TableHead>
                        <TableHead className="text-right">Vues</TableHead>
                        <TableHead className="text-right">Messages</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredVisitorData.map((item, index) => (
                        <TableRow key={index} className="hover:bg-muted/30">
                          <TableCell className="font-medium">{translateCountry(item.country)}</TableCell>
                          <TableCell>{item.city || 'N/A'}</TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="text-xs">
                              {translateDomain(item.domain)}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">
                              {item.sector ? translateProfession(item.sector, language) : 'N/A'}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-semibold text-[#98261c] dark:text-[#f7ad3e]">{item.artist_count || 0}</TableCell>
                          <TableCell className="font-semibold text-[#b66624] dark:text-[#f7ad3e]">{item.professional_count || 0}</TableCell>
                          <TableCell className="font-semibold text-[#8f1b15] dark:text-[#f7ad3e]/90">{item.media_count || 0}</TableCell>
                          <TableCell className="text-right font-bold text-[#b66624] dark:text-[#f7ad3e]">
                            {item.engagement_score || ((item.visitor_views_count || 0) + (item.visitor_messages_count || 0) * 3)}
                          </TableCell>
                          <TableCell className="text-right">👁️ {item.visitor_views_count || 0}</TableCell>
                          <TableCell className="text-right">💬 {item.visitor_messages_count || 0}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </CardContent>
            </Card>
          </div>
        );

      case 'postsActivity':
        return (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>{t.statistics.postsActivity}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center py-8">
                  <MessageCircle className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">
                    {t.statistics.featureInDev}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="flex relative">
        {/* Mobile Backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-40 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-card border-r flex flex-col transform ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} transition-transform duration-200 ease-in-out lg:sticky lg:top-16 lg:left-auto lg:bottom-auto lg:h-[calc(100vh-4rem)] lg:shrink-0 lg:z-30 lg:translate-x-0`}>
          <div className="flex items-center justify-between p-4 border-b shrink-0 bg-card">
            <h2 className="text-lg font-semibold">{t.nav.statistics}</h2>
            <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(false)} className="lg:hidden">
              <X className="h-4 w-4" />
            </Button>
          </div>
          <ScrollArea className="flex-1 p-4">
            <nav className="space-y-2">
              {sections.map((section) => {
                const Icon = section.icon;
                return (
                  <Button
                    key={section.id}
                    variant={activeSection === section.id ? 'secondary' : 'ghost'}
                    className="w-full justify-start gap-3"
                    onClick={() => {
                      setActiveSection(section.id);
                      setSidebarOpen(false);
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{section.label}</span>
                    {!section.unlocked ? (
                      <Lock className="h-3.5 w-3.5 ml-auto shrink-0 text-[#b66624] dark:text-[#f7ad3e]" />
                    ) : activeSection === section.id ? (
                      <ChevronRight className="h-4 w-4 ml-auto shrink-0" />
                    ) : null}
                  </Button>
                );
              })}
            </nav>
          </ScrollArea>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 overflow-x-hidden">
          <div className="p-4 sm:p-6 min-w-0 space-y-4">
            {/* Top organization license & export bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline">
                  Niveau : {isAdmin ? 'Administrateur' : (orgAccount?.tier_name_fr || orgAccount?.tier || 'Partenaire')}
                </Badge>
                {orgAccount && !isAdmin && (
                  <span className="text-muted-foreground">
                    Codes : {orgAccount.codes_count || 0}/{orgAccount.max_codes} • Utilisateurs : {orgAccount.authorized_users_count}/{orgAccount.max_users}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canExport ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={Boolean(exportingFormat)}
                      onClick={() => handleExport('csv')}
                      className="rounded-full gap-1.5 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV anonymisé
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={Boolean(exportingFormat)}
                      onClick={() => handleExport('json')}
                      className="rounded-full gap-1.5 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export JSON
                    </Button>
                    {orgAccount && !isAdmin && (
                      <span className="text-[11px] text-muted-foreground">
                        ({orgAccount.exports_used_this_month}/{orgAccount.exports_limit_monthly} ce mois)
                      </span>
                    )}
                  </>
                ) : (
                  <Link to="/checkout">
                    <Button size="sm" variant="ghost" className="text-xs text-muted-foreground gap-1">
                      <Lock className="w-3 h-3" />
                      Exports agrégés (Premium / Ajustable)
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            {/* Mobile menu button */}
            <div className="lg:hidden">
              <Button variant="outline" onClick={() => setSidebarOpen(true)} className="gap-2">
                <Menu className="h-4 w-4" />
                {t.common.all}
              </Button>
            </div>

            {/* Section Content */}
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="min-w-0 space-y-6"
            >
              {renderSection()}
            </motion.div>
          </div>
        </main>
      </div>
    </div>
  );
}
