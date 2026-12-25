import { useEffect, useState, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import { useAuthStore, useMessagesStore, useLanguageStore, usePortfolioStore, useReferenceStore, useSubscriptionStore, useNotificationStore } from '@/store';
import { SubscriptionStatusBanner, StorageQuotaPanel, PreUploadCheckBanner } from '@/components/StorageQuotaPanel';
import { GamificationRoadmapCard } from '@/components/GamificationGate';
import { isSectionLockedForUser } from '@/lib/gamification';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MessageCircle, Users, Settings, ArrowRight, Loader2, Upload, Plus, FileText, Image, Video, Trash2, MapPin, Globe, Lock, Camera, Check, CheckCircle2, FileEdit } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { getMediaUrl, translateSector, translateDomain, translateProfession, countWords, MAX_WORDS_LIMIT, formatCompressionSummary, formatBytes } from '@/lib/utils';

export default function Dashboard() {
  const { user, token, fetchUser, updateProfile, uploadAvatar } = useAuthStore();
  const { conversations, fetchConversations, isLoading } = useMessagesStore();
  const { uploadFile, deleteItem, isUploading } = usePortfolioStore();
  const { subscription, storage, fetchMySubscription } = useSubscriptionStore();
  const { t, language } = useLanguageStore();
  const { sectors, domains } = useReferenceStore();
  const navigate = useNavigate();
  const location = useLocation();


  const { fetchNotifications } = useNotificationStore();
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [uploadType, setUploadType] = useState('image');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDesc, setUploadDesc] = useState('');
  const [uploadTechnique, setUploadTechnique] = useState('');
  const [uploadMaterials, setUploadMaterials] = useState('');
  const [uploadDimensions, setUploadDimensions] = useState('');
  const [uploadYear, setUploadYear] = useState(String(new Date().getFullYear()));
  const [uploadPrivate, setUploadPrivate] = useState(false);
  const [pendingFile, setPendingFile] = useState(null);
  const fileInputRef = useRef(null);
  const avatarInputRef = useRef(null);
  const presentationRef = useRef(null);
  const galleryRef = useRef(null);
  const bioTextareaRef = useRef(null);
  const [bioDraft, setBioDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    if (!user) return;
    setBioDraft(user.bio || '');
    fetchConversations();
    fetchMySubscription();
    fetchNotifications();
  }, [token, user, navigate, fetchConversations, fetchMySubscription, fetchNotifications]);

  useEffect(() => {
    if (!user) return;
    const hash = location.hash;
    if (hash === '#presentation' && presentationRef.current) {
      presentationRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => bioTextareaRef.current?.focus(), 350);
    } else if (hash === '#gallery' && galleryRef.current) {
      galleryRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (hash === '#avatar') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [location.hash, user]);

  if (!user) return null;

  const isFrench = language === 'fr' || t.common?.isFrench;
  const fullName = user.organization_name || `${user.first_name || ''} ${user.last_name || ''}`.trim();
  const initials = user.organization_name
    ? user.organization_name.substring(0, 2).toUpperCase()
    : `${user.first_name?.[0] || ''}${user.last_name?.[0] || ''}`.toUpperCase();
  const unreadCount = (conversations || []).reduce((acc, conv) => acc + (conv.unread_count || 0), 0);
  const portfolio = {
    documents: user?.portfolio?.documents || [],
    images: user?.portfolio?.images || [],
    videos: user?.portfolio?.videos || []
  };
  const avatarUrl = getMediaUrl(user.avatar);

  const activeSubscription = subscription || user.subscription;
  const activeStorage = storage || user.storage_usage;
  const limits = activeStorage?.limits || {};
  const maxImageBytes = limits.max_image_upload_bytes || 10 * 1024 * 1024;
  const maxVideoBytes = limits.max_video_upload_bytes || 20 * 1024 * 1024;
  const maxDocBytes = limits.max_document_upload_bytes || 20 * 1024 * 1024;

  const isIndividual = user.role === 'personne_physique' || user.role === 'artist';
  const isQuotaFull = Boolean(activeStorage?.warnings?.at_100);
  const canUploadMedia = (!isIndividual || !activeSubscription || activeSubscription.can_upload) && !isQuotaFull;

  const handleSelectPendingFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = (file.name || '').toLowerCase();
    const mime = (file.type || '').toLowerCase().split(';')[0].trim();

    if (uploadType === 'image') {
      const allowedExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif'];
      const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];
      if (!allowedExts.some(ext => lowerName.endsWith(ext)) || (mime && mime !== 'application/octet-stream' && !allowedMimes.includes(mime))) {
        toast.error(t.settings?.invalidFileType || 'Format image invalide (JPG, PNG, GIF, WebP, AVIF uniquement).');
        e.target.value = '';
        return;
      }
    } else if (uploadType === 'video') {
      const allowedExts = ['.mp4', '.mov', '.webm', '.mkv', '.ogg', '.ogv', '.m4v'];
      const allowedMimes = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska', 'video/ogg', 'application/ogg', 'video/x-m4v'];
      if (!allowedExts.some(ext => lowerName.endsWith(ext)) || (mime && mime !== 'application/octet-stream' && !allowedMimes.includes(mime))) {
        toast.error(isFrench ? 'Format vidéo non supporté (MP4, MOV, WEBM, MKV, OGG).' : 'Unsupported video format (MP4, MOV, WEBM, MKV, OGG).');
        e.target.value = '';
        return;
      }
    } else {
      const allowedExts = ['.pdf', '.doc', '.docx'];
      const allowedMimes = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
      if (!allowedExts.some(ext => lowerName.endsWith(ext)) || (mime && mime !== 'application/octet-stream' && !allowedMimes.includes(mime))) {
        toast.error(isFrench ? 'Format document non supporté (PDF, DOC, DOCX uniquement).' : 'Unsupported document format (PDF, DOC, DOCX only).');
        e.target.value = '';
        return;
      }
    }

    setPendingFile(file);
    e.target.value = '';
  };

  const handleConfirmUpload = async () => {
    if (!pendingFile) return;

    const currentLimit = uploadType === 'image' ? maxImageBytes : uploadType === 'video' ? maxVideoBytes : maxDocBytes;
    if (pendingFile.size > currentLimit) {
      toast.error(
        uploadType === 'video'
          ? (isFrench
              ? `Vidéo trop volumineuse (${formatBytes(pendingFile.size, true)}). La limite est de ${formatBytes(currentLimit, true)}. Compressez-la ou réduisez sa durée.`
              : `Video too large (${formatBytes(pendingFile.size, false)}). Limit is ${formatBytes(currentLimit, false)}.`)
          : (isFrench
              ? `Fichier trop volumineux (${formatBytes(pendingFile.size, true)} > ${formatBytes(currentLimit, true)}).`
              : `File too large (${formatBytes(pendingFile.size, false)} > ${formatBytes(currentLimit, false)}).`)
      );
      return;
    }

    if (countWords(uploadDesc) > MAX_WORDS_LIMIT) {
      toast.error(isFrench ? "La description ne peut pas dépasser 200 mots." : "Description cannot exceed 200 words.");
      return;
    }

    const metadata = uploadType === 'image' ? {
      technique: uploadTechnique.trim(),
      materials: uploadMaterials.trim(),
      dimensions: uploadDimensions.trim(),
      year: uploadYear.trim(),
      is_private: uploadPrivate
    } : { is_private: uploadPrivate };

    const result = await uploadFile(pendingFile, uploadType, uploadTitle, uploadDesc, metadata);
    if (result.success) {
      const compText = formatCompressionSummary(result.item?.compression, isFrench);
      if (result.item?.deduplicated) {
        toast.success(isFrench ? 'Fichier ajouté (copie existante réutilisée sans double consommation de quota) !' : 'File added (existing copy deduplicated)!');
      } else if (compText) {
        toast.success(compText, { duration: 6000 });
      } else {
        toast.success(uploadType === 'video' ? t.dashboard.videoAdded : t.dashboard.fileUploaded);
      }
      setUploadDialogOpen(false);
      setPendingFile(null);
      setUploadTitle('');
      setUploadDesc('');
      setUploadTechnique('');
      setUploadMaterials('');
      setUploadDimensions('');
      setUploadYear(String(new Date().getFullYear()));
      setUploadPrivate(false);
      fetchUser();
      fetchMySubscription();
    } else {
      toast.error(result.error);
    }
  };

  const handleDelete = async (type, id) => {
    const result = await deleteItem(type, id);
    if (result.success) {
      toast.success(t.dashboard.deleted);
      fetchUser();
      fetchMySubscription();
    } else {
      toast.error(result.error);
    }
  };

  const handleSaveBio = async (e) => {
    e.preventDefault();
    const cleaned = bioDraft.trim();
    if (cleaned.length < 15) {
      toast.error(
        isFrench
          ? 'Votre présentation doit contenir au moins 15 caractères pour être validée.'
          : 'Your presentation must contain at least 15 characters.'
      );
      return;
    }
    if (countWords(cleaned) > MAX_WORDS_LIMIT) {
      toast.error(
        isFrench
          ? `La présentation ne peut pas dépasser ${MAX_WORDS_LIMIT} mots.`
          : `Presentation cannot exceed ${MAX_WORDS_LIMIT} words.`
      );
      return;
    }
    setSavingBio(true);
    const result = await updateProfile({ bio: cleaned });
    setSavingBio(false);
    if (result.success) {
      toast.success(isFrench ? 'Présentation enregistrée !' : 'Presentation saved!');
      fetchUser();
    } else {
      toast.error(result.error || (isFrench ? 'Erreur lors de la sauvegarde.' : 'Failed to save presentation.'));
    }
  };

  const handleQuickAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];
    const validExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif'];
    const lowerName = (file.name || '').toLowerCase();
    const mime = (file.type || '').toLowerCase().split(';')[0].trim();

    if (!validExts.some(ext => lowerName.endsWith(ext)) || (mime && mime !== 'application/octet-stream' && !validTypes.includes(mime))) {
      toast.error(t.settings?.invalidFileType || 'Format image invalide.');
      e.target.value = '';
      return;
    }
    if (file.size > maxImageBytes) {
      toast.error(
        isFrench
          ? `Image trop volumineuse (${formatBytes(file.size, true)}). Limite : ${formatBytes(maxImageBytes, true)}.`
          : `Image too large (${formatBytes(file.size, false)}). Limit: ${formatBytes(maxImageBytes, false)}.`
      );
      e.target.value = '';
      return;
    }

    setUploadingAvatar(true);
    const result = await uploadAvatar(file);
    setUploadingAvatar(false);
    e.target.value = '';

    if (result.success) {
      toast.success(t.settings?.photoUpdated || (isFrench ? 'Photo de profil mise à jour !' : 'Profile photo updated!'));
      fetchUser();
    } else {
      toast.error(result.error || t.settings?.uploadFailed || 'Upload failed');
    }
  };

  const handleFocusGamificationAction = (actionId) => {
    if (actionId === 'write_bio' && presentationRef.current) {
      presentationRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => bioTextareaRef.current?.focus(), 350);
    } else if (actionId === 'upload_avatar') {
      avatarInputRef.current?.click();
    } else if (actionId === 'add_portfolio_item') {
      if (galleryRef.current) {
        galleryRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (canUploadMedia) {
        setTimeout(() => setUploadDialogOpen(true), 250);
      }
    }
  };

  const bioWordCount = countWords(bioDraft);
  const isBioValidForMission = (user.bio || '').trim().length >= 15;
  const messagesLocked = isSectionLockedForUser(user, 'messages');

  return (
    <div className="min-h-screen pt-24 pb-16 px-4 md:px-8">
      <div className="max-w-6xl mx-auto">
        {/* Welcome Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-8"
        >
          <span className="text-xs uppercase tracking-[0.3em] text-primary font-semibold">
            {t.nav.dashboard}
          </span>
          <h1 className="text-4xl font-bold tracking-tight mt-2">
            {t.dashboard.welcome}, {user.first_name || user.organization_name}
          </h1>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Profile Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="lg:col-span-1"
          >
            <div id="avatar" className="bg-card rounded-2xl border border-border/50 p-6" data-testid="profile-card">
              <div className="text-center mb-6">
                <div className="relative inline-block mb-4">
                  <Avatar className="w-24 h-24 mx-auto">
                    <AvatarImage src={avatarUrl} alt={fullName} />
                    <AvatarFallback className="text-2xl">{initials}</AvatarFallback>
                  </Avatar>
                  <input
                    type="file"
                    ref={avatarInputRef}
                    onChange={handleQuickAvatarUpload}
                    accept="image/jpeg,image/jpg,image/png,image/gif,image/webp,image/avif,.jpg,.jpeg,.png,.gif,.webp,.avif"
                    className="hidden"
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    title={isFrench ? 'Changer la photo de profil' : 'Change profile photo'}
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full shadow-md border border-border"
                    data-testid="dashboard-avatar-upload"
                  >
                    {uploadingAvatar ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                  </Button>
                </div>
                <h2 className="font-bold text-xl">{fullName}</h2>
                <div className="flex flex-wrap justify-center gap-2 mt-2">
                  {(user.sector || user.domain) && (
                    <Badge className="bg-primary/10 text-primary border-0">
                      {translateSector(user.sector || user.domain, sectors, language)}
                    </Badge>
                  )}
                </div>
                {(user.profession || user.metier || (user.domain && user.domain !== user.sector)) && (
                  <p className="text-sm text-muted-foreground mt-2 font-medium">
                    {(user.profession || user.metier)
                      ? translateProfession(user.profession || user.metier, language)
                      : translateDomain(user.domain, domains, user.sector, language)}
                  </p>
                )}
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span>
                    {user.city ? `${user.city}, ` : ''}
                    {user.country === 'Diaspora' && user.diaspora_country ? `${countryLabel(user.country, language)} (${user.diaspora_country})` : countryLabel(user.country, language)}
                  </span>
                </div>

                {user.country_origin && user.role !== 'personne_morale' && user.role !== 'partenaire' && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Globe className="w-4 h-4 shrink-0" />
                    <span>
                      {t.auth.countryOrigin || "Pays d'origine"}: {countryLabel(user.country_origin, language)}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-6 space-y-2">
                <Link to={`/artist/${encodeURIComponent(user.slug || user.id)}`}>
                  <Button variant="outline" className="w-full rounded-full justify-between" data-testid="view-profile-button">
                    {t.common.viewProfile}
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
                <Link to="/settings">
                  <Button variant="ghost" className="w-full rounded-full justify-between" data-testid="edit-settings-button">
                    <span className="flex items-center gap-2">
                      <Settings className="w-4 h-4" />
                      {t.profile.editProfile}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              </div>
            </div>
          </motion.div>

          {/* Main Content */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="lg:col-span-2 space-y-6"
          >
            {/* Gamification Progress & Next Actions */}
            <GamificationRoadmapCard onFocusAction={handleFocusGamificationAction} />

            {/* Ma Présentation (moved from registration into user's individual space) */}
            <div
              id="presentation"
              ref={presentationRef}
              className="bg-card rounded-2xl border border-border/50 p-6"
              data-testid="dashboard-presentation-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2.5">
                  <FileEdit className="w-5 h-5 text-primary" />
                  <div>
                    <h3 className="font-bold text-lg">
                      {user.role === 'personne_morale' || user.role === 'partenaire'
                        ? (t.auth.presentationOrg || 'Présentation de votre structure')
                        : (user.profile_tag === 'artist' ? (t.auth.biographyArtist || 'Votre biographie / Présentation') : (t.auth.presentationIndividual || 'Votre présentation'))}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {isFrench
                        ? 'Rédigez votre présentation visible sur votre profil public (200 mots maximum).'
                        : 'Write your presentation shown on your public profile (200 words maximum).'}
                    </p>
                  </div>
                </div>
                <Badge
                  variant={isBioValidForMission ? 'secondary' : 'outline'}
                  className={isBioValidForMission
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-0 gap-1'
                    : 'border-amber-500/40 text-amber-600 dark:text-amber-400'}
                >
                  {isBioValidForMission && <CheckCircle2 className="w-3.5 h-3.5" />}
                  {isBioValidForMission
                    ? (isFrench ? 'Complétée' : 'Completed')
                    : (isFrench ? 'Requise' : 'Required')}
                </Badge>
              </div>

              <form onSubmit={handleSaveBio} className="space-y-3">
                <div className="flex justify-end">
                  <span className={`text-xs font-medium ${bioWordCount > MAX_WORDS_LIMIT ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {bioWordCount} / {MAX_WORDS_LIMIT} {t.auth.words || 'mots'}
                  </span>
                </div>
                <Textarea
                  ref={bioTextareaRef}
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  rows={4}
                  placeholder={
                    user.role === 'personne_morale' || user.role === 'partenaire'
                      ? (t.auth.missionPlaceholder || 'Présentez votre structure, ses missions et ses activités...')
                      : (t.auth.bioPlaceholder || 'Présentez votre parcours, votre univers artistique et vos réalisations...')
                  }
                  data-testid="dashboard-presentation-input"
                />
                {bioWordCount > MAX_WORDS_LIMIT && (
                  <p className="text-xs text-destructive font-medium">
                    {isFrench
                      ? `La présentation ne peut pas dépasser ${MAX_WORDS_LIMIT} mots.`
                      : `Presentation cannot exceed ${MAX_WORDS_LIMIT} words.`}
                  </p>
                )}
                <div className="flex items-center justify-end gap-3">
                  <Button
                    type="submit"
                    size="sm"
                    className="rounded-full px-6 gap-1.5"
                    disabled={savingBio || bioWordCount > MAX_WORDS_LIMIT || bioDraft.trim() === (user.bio || '').trim()}
                    data-testid="dashboard-presentation-save"
                  >
                    {savingBio ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    {isFrench ? 'Enregistrer la présentation' : 'Save presentation'}
                  </Button>
                </div>
              </form>
            </div>

            {/* Individual Subscription Status */}
            {isIndividual && activeSubscription && (
              <SubscriptionStatusBanner subscription={activeSubscription} showManageLink />
            )}

            {/* Stats */}
            <div className="grid grid-cols-2 gap-4">
              <Link to="/messages" className="block">
                <div className="stat-card bg-card rounded-2xl border border-border/50 p-6 hover:border-primary/50 transition-colors" data-testid="messages-stat-card">
                  <div className="flex items-center justify-between mb-4">
                    <MessageCircle className="w-8 h-8 text-primary" />
                    {messagesLocked ? (
                      <Badge variant="outline" className="border-amber-500/40 text-amber-600 dark:text-amber-400 gap-1 text-[10px]">
                        <Lock className="w-3 h-3" />
                        {isFrench ? 'Verrouillé' : 'Locked'}
                      </Badge>
                    ) : unreadCount > 0 ? (
                      <Badge className="bg-primary text-primary-foreground">
                        {unreadCount} {t.dashboard.new}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-3xl font-bold">{conversations.length}</p>
                  <p className="text-sm text-muted-foreground">{t.dashboard.conversations}</p>
                </div>
              </Link>

              <Link to="/discover" className="block">
                <div className="stat-card bg-card rounded-2xl border border-border/50 p-6 hover:border-primary/50 transition-colors" data-testid="discover-stat-card">
                  <div className="flex items-center justify-between mb-4">
                    <Users className="w-8 h-8 text-accent" />
                  </div>
                  <p className="text-3xl font-bold">{t.common.explore}</p>
                  <p className="text-sm text-muted-foreground">{t.dashboard.findArtists}</p>
                </div>
              </Link>
            </div>

            {/* Unified Storage Breakdown & File Recovery */}
            {activeStorage && (
              <StorageQuotaPanel storage={activeStorage} showFileLibrary />
            )}

            {/* Gallery / Portfolio Management */}
            <div id="gallery" ref={galleryRef} className="bg-card rounded-2xl border border-border/50 p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="font-bold text-lg">{t.profile.galleryManagement || t.profile.gallery || 'Galerie & Créations'}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">{t.profile.galleryDesc || 'Photos et vidéos de vos créations et réalisations'}</p>
                </div>
                <Dialog
                  open={uploadDialogOpen}
                  onOpenChange={(open) => {
                    setUploadDialogOpen(open);
                    if (!open) setPendingFile(null);
                  }}
                >
                  <DialogTrigger asChild>
                    <Button size="sm" className="rounded-full gap-2" disabled={!canUploadMedia}>
                      <Plus className="w-4 h-4" />
                      {t.profile.uploadToGallery || t.dashboard.add || 'Ajouter à la galerie'}
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>
                        {uploadType === 'image' ? t.profile.uploadImage : uploadType === 'document' ? t.profile.uploadDocument : t.profile.uploadVideo}
                      </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 pt-4">
                      <div className="flex gap-2">
                        <Button variant={uploadType === 'image' ? 'default' : 'outline'} size="sm" onClick={() => { setUploadType('image'); setPendingFile(null); }}><Image className="w-4 h-4 mr-1" /> {t.dashboard.image}</Button>
                        <Button variant={uploadType === 'document' ? 'default' : 'outline'} size="sm" onClick={() => { setUploadType('document'); setPendingFile(null); }}><FileText className="w-4 h-4 mr-1" /> {t.dashboard.document}</Button>
                        <Button variant={uploadType === 'video' ? 'default' : 'outline'} size="sm" onClick={() => { setUploadType('video'); setPendingFile(null); }}><Video className="w-4 h-4 mr-1" /> {t.dashboard.video}</Button>
                      </div>

                      <div className="space-y-2">
                        <Label>{t.dashboard.title}</Label>
                        <Input value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} placeholder={t.dashboard.title} />
                      </div>

                      <div className="space-y-2">
                        <div className="flex justify-between items-center">
                          <Label>{t.dashboard.description}</Label>
                          <span className={`text-xs font-medium ${countWords(uploadDesc) > MAX_WORDS_LIMIT ? 'text-destructive' : 'text-muted-foreground'}`}>
                            {countWords(uploadDesc)} / {MAX_WORDS_LIMIT} mots
                          </span>
                        </div>
                        <Textarea value={uploadDesc} onChange={(e) => setUploadDesc(e.target.value)} placeholder={t.dashboard.description} rows={2} />
                        {countWords(uploadDesc) > MAX_WORDS_LIMIT && (
                          <p className="text-xs text-destructive font-medium mt-1">
                            {t.common?.isFrench ? "La description ne peut pas dépasser 200 mots." : "Description cannot exceed 200 words."}
                          </p>
                        )}
                      </div>

                      {uploadType === 'image' && (
                        <div className="grid grid-cols-2 gap-3 pt-1">
                          <div className="space-y-1.5">
                            <Label className="text-xs">{language === 'fr' ? 'Technique' : 'Technique'}</Label>
                            <Input
                              value={uploadTechnique}
                              onChange={(e) => setUploadTechnique(e.target.value)}
                              placeholder={language === 'fr' ? 'Ex: Sculpture sur bois, Acrylique' : 'E.g. Oil on canvas, Carving'}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">{language === 'fr' ? 'Matériaux' : 'Materials'}</Label>
                            <Input
                              value={uploadMaterials}
                              onChange={(e) => setUploadMaterials(e.target.value)}
                              placeholder={language === 'fr' ? 'Ex: Bois d’ébène, Toile de lin' : 'E.g. Ebony wood, Linen'}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">{language === 'fr' ? 'Dimensions' : 'Dimensions'}</Label>
                            <Input
                              value={uploadDimensions}
                              onChange={(e) => setUploadDimensions(e.target.value)}
                              placeholder="Ex: 80 × 60 cm"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">{language === 'fr' ? 'Année' : 'Year'}</Label>
                            <Input
                              type="number"
                              value={uploadYear}
                              onChange={(e) => setUploadYear(e.target.value)}
                              placeholder="2026"
                            />
                          </div>
                        </div>
                      )}
                      <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={uploadPrivate}
                          onChange={(e) => setUploadPrivate(e.target.checked)}
                          className="rounded border-border"
                        />
                        <Lock className="w-3.5 h-3.5 text-[#b66624] dark:text-[#f7ad3e]" />
                        <span>
                          {language === 'fr'
                            ? 'Fichier privé (visible uniquement par vous dans votre espace)'
                            : 'Private file (visible only to you)'}
                        </span>
                      </label>

                      <div className="space-y-3">
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleSelectPendingFile}
                          accept={
                            uploadType === 'image'
                              ? 'image/jpeg,image/jpg,image/png,image/gif,image/webp,image/avif,.jpg,.jpeg,.png,.gif,.webp,.avif'
                              : uploadType === 'video'
                                ? 'video/mp4,video/quicktime,video/webm,video/ogg,.mp4,.mov,.webm,.mkv,.ogg,.ogv,.m4v'
                                : '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                          }
                          className="hidden"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isUploading}
                          className="w-full gap-2"
                        >
                          <Upload className="w-4 h-4" />
                          {pendingFile ? pendingFile.name : t.dashboard.chooseFile}
                        </Button>

                        {pendingFile && (
                          <PreUploadCheckBanner
                            file={pendingFile}
                            fileType={uploadType}
                            storage={activeStorage}
                          />
                        )}

                        <Button
                          type="button"
                          onClick={handleConfirmUpload}
                          disabled={
                            !pendingFile ||
                            isUploading ||
                            isQuotaFull ||
                            pendingFile.size > (uploadType === 'image' ? maxImageBytes : uploadType === 'video' ? maxVideoBytes : maxDocBytes)
                          }
                          className="w-full gap-2"
                        >
                          {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                          {t.dashboard.upload || 'Téléverser'}
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>

              <Tabs defaultValue="images" className="w-full">
                <TabsList className="w-full justify-start bg-secondary/50 rounded-xl p-1 mb-4">
                  <TabsTrigger value="images" className="rounded-lg text-sm">
                    {t.profile.images} ({portfolio.images?.length || 0})
                  </TabsTrigger>
                  <TabsTrigger value="documents" className="rounded-lg text-sm">
                    {t.profile.documents} ({portfolio.documents?.length || 0})
                  </TabsTrigger>
                  <TabsTrigger value="videos" className="rounded-lg text-sm">
                    {t.profile.videos} ({portfolio.videos?.length || 0})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="images">
                  {portfolio.images?.length > 0 ? (
                    <div className="grid grid-cols-3 gap-3">
                      {portfolio.images.map((img) => {
                        const imgUrl = getMediaUrl(img.url);
                        return (
                          <div key={img.id} className="relative group aspect-square rounded-lg overflow-hidden border border-border/50">
                            <img
                              src={imgUrl}
                              alt={img.title}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.target.style.display = 'none';
                                e.target.parentElement.classList.add('bg-muted', 'flex', 'items-center', 'justify-center');
                                const placeholder = document.createElement('span');
                                placeholder.className = 'text-muted-foreground text-xs';
                                placeholder.textContent = 'Image not found';
                                e.target.parentElement.appendChild(placeholder);
                              }}
                            />
                            {img.is_private && (
                              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#1d1d1b]/85 text-[#f7ad3e] text-[10px] font-semibold flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5" /> Privé
                              </span>
                            )}
                            <button
                              onClick={() => handleDelete('images', img.id)}
                              className="absolute top-2 right-2 p-1.5 bg-destructive text-destructive-foreground rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm text-center py-8">
                      {t.dashboard.noImages}
                    </p>
                  )}
                </TabsContent>

                <TabsContent value="documents">
                  {portfolio.documents?.length > 0 ? (
                    <div className="space-y-2">
                      {portfolio.documents.map((doc) => (
                        <div key={doc.id} className="flex items-center justify-between p-3 bg-secondary/30 rounded-lg">
                          <div className="flex items-center gap-3">
                            <FileText className="w-5 h-5 text-primary" />
                            <div>
                              <p className="font-medium text-sm">{doc.title}</p>
                              <p className="text-xs text-muted-foreground">{doc.filename}</p>
                            </div>
                          </div>
                          <button
                            onClick={() => handleDelete('documents', doc.id)}
                            className="p-1.5 hover:bg-destructive/10 rounded-full transition-colors"
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm text-center py-8">
                      {t.dashboard.noDocuments}
                    </p>
                  )}
                </TabsContent>

                <TabsContent value="videos">
                  {portfolio.videos?.length > 0 ? (
                    <div className="space-y-2">
                      {portfolio.videos.map((vid) => (
                        <div key={vid.id} className="flex items-center justify-between p-3 bg-secondary/30 rounded-lg">
                          <div className="flex items-center gap-3">
                            <Video className="w-5 h-5 text-primary" />
                            <div>
                              <p className="font-medium text-sm">{vid.title || 'Video'}</p>
                              <p className="text-xs text-muted-foreground truncate max-w-xs">{vid.filename || 'Video File'}</p>
                            </div>
                          </div>
                          <button
                            onClick={() => handleDelete('videos', vid.id)}
                            className="p-1.5 hover:bg-destructive/10 rounded-full transition-colors"
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm text-center py-8">
                      {t.dashboard.noVideos}
                    </p>
                  )}
                </TabsContent>
              </Tabs>
            </div>

            {/* Recent Messages */}
            <div className="bg-card rounded-2xl border border-border/50 p-6" data-testid="recent-messages">
              <div className="flex items-center justify-between mb-6">
                <h3 className="font-bold text-lg">{t.dashboard.recentMessages}</h3>
                <Link to="/messages">
                  <Button variant="ghost" size="sm" className="gap-2">
                    {t.home.viewAll} <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-primary" />
                </div>
              ) : conversations.length === 0 ? (
                <div className="text-center py-8">
                  <MessageCircle className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
                  <p className="text-muted-foreground mb-4">{t.messages.noConversations}</p>
                  <Link to="/discover">
                    <Button variant="outline" className="rounded-full">
                      {t.messages.findArtists}
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {conversations.slice(0, 3).map((conv) => {
                    const convName = conv.user.organization_name || `${conv.user.first_name || ''} ${conv.user.last_name || ''}`.trim();
                    const convInitials = conv.user.organization_name
                      ? conv.user.organization_name.substring(0, 2).toUpperCase()
                      : `${conv.user.first_name?.[0] || ''}${conv.user.last_name?.[0] || ''}`.toUpperCase();
                    const convAvatarUrl = getMediaUrl(conv.user.avatar);
                    return (
                      <Link
                        key={conv.user.id}
                        to={`/messages/${encodeURIComponent(conv.user.id)}`}
                        className="flex items-center gap-4 p-3 rounded-xl hover:bg-secondary/50 transition-colors"
                      >
                        <Avatar className="w-12 h-12">
                          <AvatarImage src={convAvatarUrl} alt={convName} />
                          <AvatarFallback>{convInitials}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <h4 className="font-medium truncate">{convName}</h4>
                            {conv.unread_count > 0 && (
                              <Badge className="bg-primary text-primary-foreground text-xs">
                                {conv.unread_count}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground truncate">
                            {conv.last_message?.content || 'No messages'}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
