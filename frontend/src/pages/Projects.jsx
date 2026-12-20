import { useEffect, useState, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import { useProjectsStore, useAuthStore, useLanguageStore, useReferenceStore } from '@/store';
import { SubscriptionStatusBanner } from '@/components/StorageQuotaPanel';
import { SeoHead } from '@/components/SeoHead';
import { BRAND_NAME, getBaseUrl } from '@/lib/seo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Plus, Loader2, Users, Briefcase, MapPin, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { countWords, MAX_WORDS_LIMIT, translateSector, translateProfession, translateCatalogCategory, getMediaUrl } from '@/lib/utils';

export default function Projects() {
  const { pathname } = useLocation();
  const { projects, fetchProjects, createProject, applyToProject, isLoading } = useProjectsStore();
  const { sectors, domains, metiers, fetchReferenceData } = useReferenceStore();
  const { user } = useAuthStore();
  const { language, t } = useLanguageStore();
  const isEn = pathname.startsWith('/en') || language === 'en';
  const isFrench = !isEn && (language === 'fr' || t.common?.isFrench);
  const canParticipateInProjects = Boolean(
    user &&
    (user.approval_status === 'approved' || user.role === 'admin') &&
    user.role !== 'visitor' &&
    user.role !== 'partenaire' &&
    (!user.subscription || user.subscription.can_upload)
  );
  
  const [createOpen, setCreateOpen] = useState(false);
  const [applyOpen, setApplyOpen] = useState(null);
  const [applyMessage, setApplyMessage] = useState('');
  const [newProject, setNewProject] = useState({
    title: '', description: '', sector: '', looking_for: [],
    collaboration_type: 'west_africa', start_date: '', end_date: '', location: ''
  });

  useEffect(() => {
    fetchReferenceData();
    fetchProjects();
  }, [fetchReferenceData, fetchProjects]);

  const handleCreateProject = async () => {
    if (!newProject.title || !newProject.description || !newProject.sector || !newProject.start_date) {
      toast.error(t.projects.fillRequiredFields);
      return;
    }

    if (countWords(newProject.description) > MAX_WORDS_LIMIT) {
      toast.error(t.common?.isFrench ? "La description ne peut pas dépasser 2000 mots." : "Description cannot exceed 2000 words.");
      return;
    }

    const result = await createProject(newProject);
    if (result.success) {
      toast.success(t.projects.projectCreated);
      setCreateOpen(false);
      setNewProject({ title: '', description: '', sector: '', looking_for: [], collaboration_type: 'west_africa', start_date: '', end_date: '', location: '' });
    } else {
      toast.error(result.error);
    }
  };

  const handleApply = async (projectId) => {
    const result = await applyToProject(projectId, applyMessage);
    if (result.success) {
      toast.success(t.projects.applicationSent);
      setApplyOpen(null);
      setApplyMessage('');
    } else {
      toast.error(result.error);
    }
  };

  const domainOptions = sectors && sectors.length > 0
    ? sectors
    : (Array.isArray(domains) ? domains.map((d) => ({ name: d, name_fr: d, categories: [], metiers: metiers[d] || [] })) : []);
  const matchedSector = domainOptions.find(
    (s) => s.name_fr === newProject.sector || s.name === newProject.sector
  );
  const currentMetiers = matchedSector?.metiers?.length
    ? matchedSector.metiers
    : (newProject.sector ? (metiers[newProject.sector] || []) : []);

  const toggleLookingFor = (domain) => {
    setNewProject(prev => ({
      ...prev,
      looking_for: prev.looking_for.includes(domain)
        ? prev.looking_for.filter(d => d !== domain)
        : [...prev.looking_for, domain]
    }));
  };

  const upcomingProjects = (projects || []).filter(p => p.status === 'upcoming');
  const ongoingProjects = (projects || []).filter(p => p.status === 'ongoing');
  const pastProjects = (projects || []).filter(p => p.status === 'past');

  const renderProjectCard = (project, index) => {
    const creator = project.creator;
    const creatorName = creator ? `${creator.first_name} ${creator.last_name}` : 'Unknown';
    const creatorInitials = creator ? `${creator.first_name?.[0] || ''}${creator.last_name?.[0] || ''}`.toUpperCase() : '?';
    const isOwn = user?.id === project.creator_id;
    
    // Type visual logic
    let typeEmoji = "🏛️";
    let typeLabel = t.projects.northIntra || "North Africa (Intra-Regional)";
    if (project.collaboration_type === "north_intra") { typeEmoji = "🏛️"; typeLabel = t.projects.northIntra; }
    else if (project.collaboration_type === "subsaharan_intra") { typeEmoji = "🌍"; typeLabel = t.projects.subsaharanIntra; }
    else if (project.collaboration_type === "subsaharan_inter") { typeEmoji = "🔄"; typeLabel = t.projects.subsaharanInter; }
    else if (project.collaboration_type === "west_africa") { typeEmoji = "🌊"; typeLabel = t.projects.westAfrica; }
    else if (project.collaboration_type === "central_africa") { typeEmoji = "🌳"; typeLabel = t.projects.centralAfrica; }
    else if (project.collaboration_type === "east_africa") { typeEmoji = "🏔️"; typeLabel = t.projects.eastAfrica; }
    else if (project.collaboration_type === "southern_africa") { typeEmoji = "☀️"; typeLabel = t.projects.southernAfrica; }
    else if (project.collaboration_type === "north_south") { typeEmoji = "🤝"; typeLabel = t.projects.northSouth; }
    else if (project.collaboration_type === "global") { typeEmoji = "🌐"; typeLabel = t.projects.global; }

    const eventDetailUrl = `${isEn ? '/en/events' : '/fr/evenements'}/${encodeURIComponent(project.slug || project.id)}`;
    const creatorProfileUrl = creator
      ? `${isEn ? '/en/artists' : '/fr/artistes'}/${encodeURIComponent(creator.slug || creator.id)}`
      : '/discover';

    return (
      <motion.div
        key={project.id}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: index * 0.05 }}
        className={`bg-card rounded-2xl border border-border/50 p-6 card-hover ${project.status === 'past' ? 'opacity-80' : ''}`}
        data-testid={`project-${project.id}`}
      >
        <div className="flex flex-col gap-2 mb-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              {project.status === 'ongoing' && (
                <div className="w-2.5 h-2.5 rounded-full bg-[#f7ad3e] animate-pulse" title="Ongoing" />
              )}
              <Link to={eventDetailUrl} className="hover:text-primary transition-colors">
                <h3 className="text-xl font-bold">{isEn ? project.title_en || project.title : project.title}</h3>
              </Link>
            </div>
            {project.status !== 'past' && (
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                {project.applications_count ?? project.applications?.length ?? 0} {t.projects.applications}
              </span>
            )}
          </div>
          
          <div className="flex flex-wrap gap-2 items-center">
            <Badge className="bg-primary/10 text-primary border-0">
              {translateSector(project.sector, sectors, language)}
            </Badge>
            <Badge variant="outline" className="text-xs">{typeEmoji} {typeLabel}</Badge>
            {project.location && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <MapPin className="w-3 h-3" /> {project.location}
              </span>
            )}
          </div>
        </div>

        <p className="text-muted-foreground text-sm mb-4 line-clamp-3">{project.description}</p>
        
        {/* Dates */}
        <div className="text-xs text-muted-foreground mb-4 space-y-1">
          {project.start_date && (
            <p><strong>{t.projects.starts}:</strong> {(() => {
              try {
                const d = new Date(project.start_date);
                return isNaN(d.getTime()) ? project.start_date : d.toLocaleDateString(t.common.langCode === 'fr' ? 'fr-FR' : 'en-US');
              } catch (e) {
                return project.start_date;
              }
            })()}</p>
          )}
          {project.end_date && (
            <p><strong>{t.projects.ends}:</strong> {(() => {
              try {
                const d = new Date(project.end_date);
                return isNaN(d.getTime()) ? project.end_date : d.toLocaleDateString(t.common.langCode === 'fr' ? 'fr-FR' : 'en-US');
              } catch (e) {
                return project.end_date;
              }
            })()}</p>
          )}
        </div>

        {project.looking_for?.length > 0 && (
          <div className="mb-4">
            <p className="text-xs text-muted-foreground mb-2">{t.projects.lookingFor}:</p>
            <div className="flex flex-wrap gap-1">
              {(project.looking_for || []).map((domain) => (
                <Badge key={domain} variant="outline" className="text-xs">
                  {translateProfession(domain, language)}
                </Badge>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-4 border-t border-border/50">
          {creator && (
            <Link to={creatorProfileUrl} className="flex items-center gap-2 hover:opacity-80">
              <Avatar className="w-8 h-8">
                <AvatarImage src={getMediaUrl(creator.avatar)} alt={creatorName} />
                <AvatarFallback className="text-xs">{creatorInitials}</AvatarFallback>
              </Avatar>
              <div className="truncate max-w-[120px]">
                <p className="text-sm font-medium truncate">{creatorName}</p>
                <p className="text-xs text-muted-foreground truncate">{countryLabel(creator.country, language)}</p>
              </div>
            </Link>
          )}

          <div className="shrink-0 flex items-center gap-2">
            <Link to={eventDetailUrl}>
              <Button size="sm" variant="ghost" className="rounded-full text-xs gap-1">
                {isEn ? 'Details' : 'Détails'}
                <ArrowRight className="w-3 h-3" />
              </Button>
            </Link>
            {canParticipateInProjects && !isOwn && project.status !== 'past' && (
              <Dialog open={applyOpen === project.id} onOpenChange={(open) => setApplyOpen(open ? project.id : null)}>
                <DialogTrigger asChild>
                  <Button size="sm" className="rounded-full">
                    {t.projects.apply}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t.projects.apply} - {project.title}</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 pt-4">
                    <div className="space-y-2">
                      <Label>{t.profile.message} ({t.common.optional || 'optional'})</Label>
                      <Textarea
                        value={applyMessage}
                        onChange={(e) => setApplyMessage(e.target.value)}
                        rows={3}
                        placeholder={t.profile.writeMessagePlaceholder}
                      />
                    </div>
                    <Button onClick={() => handleApply(project.id)} className="w-full">
                      {t.projects.sendApplication}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            )}
            {!user && project.status !== 'past' && (
              <Link to="/login">
                <Button size="sm" variant="outline" className="rounded-full">
                  {t.nav.signIn}
                </Button>
              </Link>
            )}
          </div>
        </div>
      </motion.div>
    );
  };

  const baseUrl = getBaseUrl();
  const projectsSeoJsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: isEn
        ? `Cultural Events, Residencies & Artistic Collaborations | ${BRAND_NAME}`
        : `Événements culturels, résidences et collaborations | ${BRAND_NAME}`,
      url: `${baseUrl}${isEn ? '/en/events' : '/projects'}`,
    }),
    [baseUrl, isEn]
  );

  return (
    <div className="min-h-screen pt-24 pb-16 px-4 md:px-8">
      <SeoHead
        title={
          isEn
            ? `African Cultural Events, Residencies & Collaborations | ${BRAND_NAME}`
            : `Événements, Expositions & Collaborations Artistiques en Afrique | ${BRAND_NAME}`
        }
        description={
          isEn
            ? `Browse upcoming and ongoing exhibitions, film festivals, music residencies, and artist calls across Africa on ${BRAND_NAME}.`
            : `Découvrez les expositions, résidences artistiques, festivals et appels à collaboration en Afrique sur ${BRAND_NAME}.`
        }
        canonicalPath={pathname}
        frPath="/projects"
        enPath="/en/events"
        lang={isEn ? 'en' : 'fr'}
        jsonLd={projectsSeoJsonLd}
      />
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8"
        >
          <div>
            <span className="text-xs uppercase tracking-[0.3em] text-primary font-semibold">
              Collaboration
            </span>
            <h1 className="text-4xl md:text-5xl font-bold tracking-tight mt-2">
              {t.projects.title}
            </h1>
            <p className="text-muted-foreground mt-2">
              {t.projects.findCollaborators}
            </p>
          </div>

          {canParticipateInProjects && (
            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
              <DialogTrigger asChild>
                <Button className="rounded-full gap-2" data-testid="create-project-btn">
                  <Plus className="w-4 h-4" />
                  {t.projects.createProject}
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{t.projects.createProject}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-4">
                  <div className="space-y-2">
                    <Label>{t.projects.projectTitle}</Label>
                    <Input
                      value={newProject.title}
                      onChange={(e) => setNewProject({...newProject, title: e.target.value})}
                      placeholder="Ex: Collective Exhibition 2026"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <Label>{t.dashboard.description}</Label>
                      <span className={`text-xs font-medium ${countWords(newProject.description) > MAX_WORDS_LIMIT ? 'text-destructive' : 'text-muted-foreground'}`}>
                        {countWords(newProject.description)} / {MAX_WORDS_LIMIT} {t.auth?.words || 'mots'}
                      </span>
                    </div>
                    <Textarea
                      value={newProject.description}
                      onChange={(e) => setNewProject({...newProject, description: e.target.value})}
                      rows={3}
                      placeholder={t.profile.writeMessagePlaceholder}
                    />
                    {countWords(newProject.description) > MAX_WORDS_LIMIT && (
                      <p className="text-xs text-destructive font-medium mt-1">
                        {t.common?.isFrench ? "La description ne peut pas dépasser 2000 mots." : "Description cannot exceed 2000 words."}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>{t.auth.domain || 'Domaine'} *</Label>
                    <Select 
                      value={newProject.sector || undefined} 
                      onValueChange={(v) => setNewProject({...newProject, sector: v, looking_for: []})}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t.auth.selectDomain || 'Sélectionnez votre domaine'} />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {domainOptions.map((s) => (
                          <SelectItem key={s.name_fr || s.name} value={s.name_fr || s.name}>
                            {translateSector(s.name_fr || s.name, domainOptions, language)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  
                  <div className="space-y-2">
                    <Label>{t.projects.type}</Label>
                    <Select 
                      value={newProject.collaboration_type} 
                      onValueChange={(v) => setNewProject({...newProject, collaboration_type: v})}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t.projects.northIntra} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="north_intra">{t.projects.northIntra}</SelectItem>
                        <SelectItem value="subsaharan_intra">{t.projects.subsaharanIntra}</SelectItem>
                        <SelectItem value="subsaharan_inter">{t.projects.subsaharanInter}</SelectItem>
                        <SelectItem value="west_africa">{t.projects.westAfrica}</SelectItem>
                        <SelectItem value="central_africa">{t.projects.centralAfrica}</SelectItem>
                        <SelectItem value="east_africa">{t.projects.eastAfrica}</SelectItem>
                        <SelectItem value="southern_africa">{t.projects.southernAfrica}</SelectItem>
                        <SelectItem value="north_south">{t.projects.northSouth}</SelectItem>
                        <SelectItem value="global">{t.projects.global}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>{t.projects.startDate} *</Label>
                      <Input
                        type="date"
                        value={newProject.start_date}
                        onChange={(e) => setNewProject({...newProject, start_date: e.target.value})}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>{t.projects.endDate}</Label>
                      <Input
                        type="date"
                        value={newProject.end_date}
                        onChange={(e) => setNewProject({...newProject, end_date: e.target.value})}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>{t.projects.location}</Label>
                    <Input
                      value={newProject.location}
                      onChange={(e) => setNewProject({...newProject, location: e.target.value})}
                      placeholder="City, Country..."
                    />
                  </div>

                  {newProject.sector && (
                    <div className="space-y-2">
                      <Label>{t.projects.lookingFor}</Label>
                      <div className="max-h-56 overflow-y-auto pr-2 space-y-3 border border-border/50 rounded-xl p-3">
                        {matchedSector?.categories?.length > 0 ? (
                          matchedSector.categories.map((cat) => (
                            <div key={cat.name} className="space-y-1.5">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                                {translateCatalogCategory(cat.name_fr || cat.name, language)}
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {cat.metiers.map((m) => (
                                  <Badge
                                    key={`${cat.name}-${m}`}
                                    variant={newProject.looking_for.includes(m) ? 'default' : 'outline'}
                                    className="cursor-pointer text-xs"
                                    onClick={() => toggleLookingFor(m)}
                                  >
                                    {translateProfession(m, language)}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {currentMetiers.map((m) => (
                              <Badge
                                key={m}
                                variant={newProject.looking_for.includes(m) ? 'default' : 'outline'}
                                className="cursor-pointer text-xs"
                                onClick={() => toggleLookingFor(m)}
                              >
                                {translateProfession(m, language)}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <Button onClick={handleCreateProject} className="w-full">
                    {t.projects.createProjectBtn}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </motion.div>

        {user?.subscription && !user.subscription.can_upload && (
          <div className="mb-6">
            <SubscriptionStatusBanner subscription={user.subscription} showManageLink />
          </div>
        )}

        {/* Projects List with Tabs */}
        {isLoading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : projects.length === 0 ? (
          <div className="text-center py-24 bg-card rounded-2xl border border-border/50">
            <Briefcase className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
            <p className="text-muted-foreground mb-4">
              {t.projects.noProjects}
            </p>
            {canParticipateInProjects && (
              <Button onClick={() => setCreateOpen(true)} className="rounded-full">
                {t.projects.createProject}
              </Button>
            )}
          </div>
        ) : (
          <Tabs defaultValue="ongoing" className="w-full">
            <TabsList className="mb-8 p-1 bg-card border border-border/50 rounded-xl">
              <TabsTrigger value="upcoming" className="rounded-lg">{t.projects.upcoming} ({upcomingProjects.length})</TabsTrigger>
              <TabsTrigger value="ongoing" className="rounded-lg">{t.projects.ongoing} ({ongoingProjects.length})</TabsTrigger>
              <TabsTrigger value="past" className="rounded-lg">{t.projects.past} ({pastProjects.length})</TabsTrigger>
            </TabsList>
            
            <TabsContent value="upcoming">
              {upcomingProjects.length === 0 ? (
                <p className="text-muted-foreground p-8 text-center">{t.projects.noUpcoming}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="upcoming-projects-grid">
                  {upcomingProjects.map(renderProjectCard)}
                </div>
              )}
            </TabsContent>
            
            <TabsContent value="ongoing">
              {ongoingProjects.length === 0 ? (
                <p className="text-muted-foreground p-8 text-center">{t.projects.noOngoing}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="ongoing-projects-grid">
                  {ongoingProjects.map(renderProjectCard)}
                </div>
              )}
            </TabsContent>

            <TabsContent value="past">
              {pastProjects.length === 0 ? (
                <p className="text-muted-foreground p-8 text-center">{t.projects.noPast}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="past-projects-grid">
                  {pastProjects.map(renderProjectCard)}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
