import React, { useEffect, useState } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import { useAuthStore, useLanguageStore, useReferenceStore, useFeedStore } from '@/store';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PostCard } from '@/components/PostCard';
import { SeoHead } from '@/components/SeoHead';
import { BRAND_NAME, getBaseUrl } from '@/lib/seo';
import { 
  MessageCircle, MapPin, Calendar, Globe, Users, 
  ArrowLeft, Loader2, Image as ImageIcon, FileText, Video,
  Info, ExternalLink, Award, Star, Phone, Mail, Home, Building2,
  Palette, Play, Maximize2, PlusCircle, Share2
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { getMediaUrl, sanitizeSafeExternalUrl, translateSector, translateDomain, translateProfession, translateStructureType } from '@/lib/utils';
import axios from 'axios';

export default function ArtistProfile() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const { user: currentUser, token } = useAuthStore();
  const { t, language } = useLanguageStore();
  const { sectors, domains } = useReferenceStore();
  const { toggleLike, deletePost } = useFeedStore();
  const isEn = pathname.startsWith('/en') || language === 'en';
  
  const [artist, setArtist] = useState(null);
  const [posts, setPosts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPostsLoading, setIsPostsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('gallery');
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [mediaFilter, setMediaFilter] = useState('all');
  const [deletePostTargetId, setDeletePostTargetId] = useState(null);

  useEffect(() => {
    const fetchArtistData = async () => {
      setIsLoading(true);
      setPosts([]);
      setArtist(null);
      try {
        const backendUrl = process.env.REACT_APP_BACKEND_URL;
        const isLocalhostEnv = backendUrl && (backendUrl.includes('localhost') || backendUrl.includes('127.0.0.1'));
        const isBrowserOnLocalhost = typeof window !== 'undefined' && window.location && window.location.hostname === 'localhost';
        const useBackendUrl = backendUrl && backendUrl !== 'undefined' && (!isLocalhostEnv || isBrowserOnLocalhost);
        const baseUrl = useBackendUrl ? backendUrl : '';
        const response = await axios.get(`${baseUrl}/api/artists/${encodeURIComponent(id || '')}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        setArtist(response.data);
      } catch (error) {
        console.error("Error fetching artist:", error);
        toast.error(t.common.error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchArtistData();
  }, [id, token, t.common.error]);

  useEffect(() => {
    if (activeTab === 'posts' && artist && posts.length === 0) {
      const fetchArtistPosts = async () => {
        setIsPostsLoading(true);
        try {
          const backendUrl = process.env.REACT_APP_BACKEND_URL;
          const isLocalhostEnv = backendUrl && (backendUrl.includes('localhost') || backendUrl.includes('127.0.0.1'));
          const isBrowserOnLocalhost = typeof window !== 'undefined' && window.location && window.location.hostname === 'localhost';
          const useBackendUrl = backendUrl && backendUrl !== 'undefined' && (!isLocalhostEnv || isBrowserOnLocalhost);
          const baseUrl = useBackendUrl ? backendUrl : '';
          const authorLookup = artist.id || id || '';
          const response = await axios.get(
            `${baseUrl}/api/posts?author_id=${encodeURIComponent(authorLookup)}`,
            {
              headers: token ? { Authorization: `Bearer ${token}` } : {}
            }
          );
          setPosts(response.data);
        } catch (error) {
          console.error("Error fetching posts:", error);
        } finally {
          setIsPostsLoading(false);
        }
      };
      fetchArtistPosts();
    }
  }, [activeTab, id, artist, token, posts.length]);

  const handleLike = async (postId) => {
    if (!currentUser) {
      toast.error(t.auth?.loginRequired || 'Connexion requise');
      return;
    }
    if (currentUser.role === 'partenaire' || currentUser.role === 'visitor') {
      toast.error(t.feed.partnerNoInteract);
      return;
    }
    const result = await toggleLike(postId);
    if (result.success) {
      setPosts(prev => prev.map(p => 
        p.id === postId ? { ...p, is_liked: result.liked, likes_count: result.likes_count } : p
      ));
    } else if (result.error) {
      toast.error(result.error);
    }
  };

  const executeDeletePost = async (postId) => {
    if (!postId) return;
    setDeletePostTargetId(null);
    const result = await deletePost(postId);
    if (result.success) {
      setPosts(prev => prev.filter(p => p.id !== postId));
      toast.success(t.feed.postDeleted);
    } else if (result.error) {
      toast.error(result.error);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!artist) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4">
        <h2 className="text-2xl font-bold mb-4">Artist not found</h2>
        <Link to="/discover">
          <Button variant="outline" className="gap-2">
            <ArrowLeft className="w-4 h-4" /> Back to Discover
          </Button>
        </Link>
      </div>
    );
  }

  const fullName = artist.organization_name || `${artist.first_name || ''} ${artist.last_name || ''}`.trim();
  const initials = artist.organization_name 
    ? artist.organization_name.substring(0, 2).toUpperCase()
    : `${artist.first_name?.[0] || ''}${artist.last_name?.[0] || ''}`.toUpperCase();
  const portfolio = artist.portfolio || { documents: [], images: [], videos: [] };
  const avatarUrl = getMediaUrl(artist.avatar);

  const rawProfession = artist.profession || artist.metier;
  const translatedProfession = rawProfession ? translateProfession(rawProfession, language) : '';
  const artistJob =
    translatedProfession ||
    translateSector(artist.sector || artist.domain, sectors, language) ||
    t.auth?.artistTag ||
    (isEn ? 'Artist' : 'Artiste');
  const artistLoc = [artist.city, artist.country].filter(Boolean).join(', ');
  const baseUrl = getBaseUrl();
  const artistSlug = encodeURIComponent(artist.slug || artist.id);
  const frArtistPath = `/fr/artistes/${artistSlug}`;
  const enArtistPath = `/en/artists/${artistSlug}`;
  const canonicalArtistFull = `${baseUrl}${isEn ? enArtistPath : frArtistPath}`;
  const safeWebsiteUrl = sanitizeSafeExternalUrl(artist.website);

  const seoJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': artist.organization_name ? 'Organization' : 'Person',
        name: fullName,
        jobTitle: artistJob,
        description: artist.bio || `${fullName} — ${artistJob}${artistLoc ? ` (${artistLoc})` : ''} on ${BRAND_NAME}`,
        url: canonicalArtistFull,
        image: avatarUrl?.startsWith('http') ? avatarUrl : `${baseUrl}${avatarUrl || '/og-image.png'}`,
        address: {
          '@type': 'PostalAddress',
          addressLocality: artist.city || '',
          addressCountry: artist.country || '',
        },
        sameAs: safeWebsiteUrl ? [safeWebsiteUrl] : undefined,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: isEn ? 'Home' : 'Accueil', item: `${baseUrl}${isEn ? '/en' : '/'}` },
          { '@type': 'ListItem', position: 2, name: isEn ? 'Discover' : 'Découvrir', item: `${baseUrl}${isEn ? '/en/artists' : '/discover'}` },
          { '@type': 'ListItem', position: 3, name: fullName, item: canonicalArtistFull },
        ],
      },
    ],
  };

  const handleCopyPublicShare = async () => {
    const text = `${fullName} (${artistJob}) sur ArtConnectAfrica : ${canonicalArtistFull}`;
    try {
      await navigator.clipboard.writeText(canonicalArtistFull);
      toast.success(isEn ? 'Public profile link copied!' : 'Lien public du profil copié !');
    } catch {
      toast.info(text);
    }
  };

  const aboutLabel = artist.role === 'partenaire' || artist.role === 'personne_morale' || (artist.role === 'visitor' && artist.visitor_type === 'organisation')
    ? t.auth.presentationOrg
    : (artist.profile_tag === 'artist' ? t.auth.biographyArtist : t.auth.presentationIndividual);

  const noBioMessage = artist.profile_tag === 'artist' 
    ? (t.common?.isFrench ? "Aucun portfolio fourni." : "No portfolio provided.") 
    : (t.common?.isFrench ? "Aucune présentation fournie." : "No presentation provided.");

  return (
    <div className="min-h-screen bg-background">
      <SeoHead
        title={`${fullName} — ${artistJob}${artistLoc ? (isEn ? ` in ${artistLoc}` : ` à ${artistLoc}`) : ''} | ${BRAND_NAME}`}
        description={(artist.bio || `${fullName}, ${artistJob}${artistLoc ? (isEn ? ` in ${artistLoc}` : ` à ${artistLoc}`) : ''} ${isEn ? 'on' : 'sur'} ${BRAND_NAME}.`).slice(0, 158)}
        canonicalPath={pathname}
        frPath={frArtistPath}
        enPath={enArtistPath}
        image={avatarUrl}
        lang={isEn ? 'en' : 'fr'}
        jsonLd={seoJsonLd}
      />

      {/* Hero Header */}
      <div className="relative h-64 md:h-80 w-full overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/20 to-accent/20" />
        <div className="absolute inset-0 backdrop-blur-[2px]" />
        <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent" />
        
        <div className="absolute top-24 left-4 md:left-8 flex items-center gap-3">
          <Link to={isEn ? '/en/artists' : '/discover'}>
            <Button variant="ghost" size="sm" className="bg-background/20 backdrop-blur-md text-white hover:bg-background/40 gap-2 rounded-full border border-white/10">
              <ArrowLeft className="w-4 h-4" /> {t.common.back}
            </Button>
          </Link>
        </div>
      </div>

      {/* Profile Info Card */}
      <div className="max-w-6xl mx-auto px-4 md:px-8 -mt-24 relative z-10 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Left Column: Profile Card */}
          <div className="lg:col-span-1">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-card rounded-3xl border border-border/50 p-8 shadow-xl shadow-primary/5"
            >
              <div className="text-center">
                <div className="relative inline-block mb-6">
                  <Avatar className="w-32 h-32 md:w-40 md:h-40 border-4 border-card shadow-2xl">
                    <AvatarImage src={avatarUrl} alt={fullName} />
                    <AvatarFallback className="text-4xl">{initials}</AvatarFallback>
                  </Avatar>
                  {artist.is_verified && (
                    <div className="absolute bottom-2 right-2 bg-primary text-white p-1.5 rounded-full border-2 border-card shadow-lg">
                      <Star className="w-5 h-5 fill-current" />
                    </div>
                  )}
                </div>

                <h1 className="text-2xl md:text-3xl font-bold tracking-tight mb-2">{fullName}</h1>
                
                <div className="flex flex-wrap justify-center gap-2 mb-6">
                  {artist.professional_type && (
                    <Badge variant="secondary" className="bg-primary/20 text-primary font-semibold border-0 px-3 py-1">
                      {translateStructureType(artist.professional_type, language)}
                    </Badge>
                  )}
                  {(artist.sector || artist.domain) && (
                    <Badge variant="secondary" className="bg-primary/10 text-primary border-0 px-3 py-1">
                      {translateSector(artist.sector || artist.domain, sectors, language)}
                    </Badge>
                  )}
                  {artist.domain && artist.domain !== artist.sector && (
                    <Badge variant="outline" className="text-muted-foreground border-border/50 px-3 py-1">
                      {translateDomain(artist.domain, domains, artist.sector, language)}
                    </Badge>
                  )}
                  {rawProfession && (
                    <Badge variant="outline" className="text-foreground border-primary/30 bg-primary/5 px-3 py-1">
                      {translatedProfession}
                    </Badge>
                  )}
                </div>

                <div className="flex justify-center mb-8">
                  <div className="bg-secondary/30 rounded-2xl p-4 min-w-[120px]">
                    <p className="text-2xl font-bold text-primary">{artist.collaborations_count || 0}</p>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                      {t.profile.collaborationsCount}
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  {currentUser?.id !== artist.id && (
                    <Link to={currentUser ? `/messages/${encodeURIComponent(artist.id)}` : '/login'} className="block">
                      <Button className="w-full rounded-full h-12 text-lg gap-2 shadow-lg shadow-primary/20">
                        <MessageCircle className="w-5 h-5" />
                        {currentUser ? t.profile.sendMessage : (isEn ? 'Sign in to Connect' : 'Connexion pour contacter')}
                      </Button>
                    </Link>
                  )}
                  
                  {safeWebsiteUrl && (
                    <a href={safeWebsiteUrl} target="_blank" rel="noopener noreferrer" className="block">
                      <Button variant="outline" className="w-full rounded-full h-12 gap-2 border-border/50">
                        <Globe className="w-4 h-4" />
                        {t.common.website || 'Website'}
                        <ExternalLink className="w-3 h-3 ml-auto opacity-50" />
                      </Button>
                    </a>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleCopyPublicShare}
                    className="w-full rounded-full h-10 gap-2 text-xs text-muted-foreground hover:text-primary"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {isEn ? 'Copy public profile link (ArtConnectAfrica)' : 'Copier le lien public ArtConnectAfrica'}
                  </Button>
                </div>

                <div className="mt-8 pt-8 border-t border-border/50 space-y-4 text-left">
                  {artist.professional_type && (
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <div className="w-8 h-8 rounded-full bg-secondary/50 flex items-center justify-center shrink-0">
                        <Building2 className="w-4 h-4 text-primary" />
                      </div>
                      <span className="text-sm font-medium">
                        {t.auth.structureType || t.auth.professionalType || 'Type de structure'}: <strong className="text-foreground">{translateStructureType(artist.professional_type, language)}</strong>
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-3 text-muted-foreground">
                    <div className="w-8 h-8 rounded-full bg-secondary/50 flex items-center justify-center">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium">
                      {artist.city}, {artist.country === 'Diaspora' && artist.diaspora_country ? `${countryLabel(artist.country, language)} (${artist.diaspora_country})` : countryLabel(artist.country, language)}
                    </span>
                  </div>

                  {artist.country_origin && artist.role !== 'personne_morale' && artist.role !== 'partenaire' && (
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <div className="w-8 h-8 rounded-full bg-secondary/50 flex items-center justify-center">
                        <Globe className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-medium">
                        {t.auth.countryOrigin || "Pays d'origine"}: {countryLabel(artist.country_origin, language)}
                      </span>
                    </div>
                  )}
                  
                  {artist.phone && (
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <div className="w-8 h-8 rounded-full bg-secondary/50 flex items-center justify-center">
                        <Phone className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-medium">{artist.phone}</span>
                    </div>
                  )}

                  {artist.email && (
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <div className="w-8 h-8 rounded-full bg-secondary/50 flex items-center justify-center">
                        <Mail className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-medium truncate max-w-[200px]" title={artist.email}>{artist.email}</span>
                    </div>
                  )}

                  {artist.address && (
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <div className="w-8 h-8 rounded-full bg-secondary/50 flex items-center justify-center shrink-0">
                        <Home className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-medium">{artist.address}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-3 text-muted-foreground">
                    <div className="w-8 h-8 rounded-full bg-secondary/50 flex items-center justify-center">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium">
                      {t.profile.memberSince} {(() => {
                        try {
                          const d = artist.created_at ? new Date(artist.created_at) : new Date();
                          return isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
                        } catch (e) {
                          return new Date().getFullYear();
                        }
                      })()}
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Right Column: Content */}
          <div className="lg:col-span-2">
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 }}
              className="space-y-8"
            >
              {/* Bio Section */}
              <div className="bg-card rounded-3xl border border-border/50 p-8 shadow-sm">
                <div className="flex items-center gap-2 mb-4">
                  <Info className="w-5 h-5 text-primary" />
                  <h2 className="text-xl font-bold tracking-tight">{aboutLabel}</h2>
                </div>
                <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
                  {artist.bio || noBioMessage}
                </p>
                {artist.additional_info && (
                  <div className="mt-6 pt-6 border-t border-border/50">
                    <div className="flex items-center gap-2 mb-3 text-sm font-bold uppercase tracking-wider text-primary">
                      <Award className="w-4 h-4" />
                      {t.common.additionalInfo || 'Additional Information'}
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                      {artist.additional_info}
                    </p>
                  </div>
                )}
              </div>

              {/* Tabs Section */}
              <Tabs defaultValue="gallery" className="w-full" onValueChange={setActiveTab}>
                <TabsList className="w-full justify-start bg-transparent border-b border-border/50 rounded-none h-auto p-0 mb-8 gap-8 overflow-x-auto no-scrollbar">
                  <TabsTrigger 
                    value="gallery" 
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-0 py-4 text-sm font-bold uppercase tracking-widest transition-all flex items-center gap-2"
                  >
                    <Palette className="w-4 h-4 text-primary" />
                    {t.profile.gallery || 'Galerie'}
                  </TabsTrigger>
                  <TabsTrigger 
                    value="posts" 
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-0 py-4 text-sm font-bold uppercase tracking-widest transition-all flex items-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    {t.common.posts || 'Publications'}
                  </TabsTrigger>
                  <TabsTrigger 
                    value="collaborations" 
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-0 py-4 text-sm font-bold uppercase tracking-widest transition-all flex items-center gap-2"
                  >
                    <Users className="w-4 h-4" />
                    {t.common.activities || 'Collaborations'}
                  </TabsTrigger>
                </TabsList>

                {/* GALLERY TAB */}
                <TabsContent value="gallery" className="mt-0">
                  <div className="space-y-6">
                    {/* Header with filters and action */}
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-2 border-b border-border/30">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant={mediaFilter === 'all' ? 'default' : 'outline'}
                          size="sm"
                          className="rounded-full text-xs h-8"
                          onClick={() => setMediaFilter('all')}
                        >
                          {t.common?.all || 'Tout'} ({portfolio.images?.length + portfolio.videos?.length + portfolio.documents?.length})
                        </Button>
                        {portfolio.images?.length > 0 && (
                          <Button
                            variant={mediaFilter === 'images' ? 'default' : 'outline'}
                            size="sm"
                            className="rounded-full text-xs h-8 gap-1.5"
                            onClick={() => setMediaFilter('images')}
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            {t.profile.images} ({portfolio.images.length})
                          </Button>
                        )}
                        {portfolio.videos?.length > 0 && (
                          <Button
                            variant={mediaFilter === 'videos' ? 'default' : 'outline'}
                            size="sm"
                            className="rounded-full text-xs h-8 gap-1.5"
                            onClick={() => setMediaFilter('videos')}
                          >
                            <Video className="w-3.5 h-3.5" />
                            {t.profile.videos} ({portfolio.videos.length})
                          </Button>
                        )}
                        {portfolio.documents?.length > 0 && (
                          <Button
                            variant={mediaFilter === 'documents' ? 'default' : 'outline'}
                            size="sm"
                            className="rounded-full text-xs h-8 gap-1.5"
                            onClick={() => setMediaFilter('documents')}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            {t.profile.documents} ({portfolio.documents.length})
                          </Button>
                        )}
                      </div>

                      {currentUser?.id === artist?.id && (
                        <Link to="/dashboard">
                          <Button size="sm" variant="outline" className="rounded-full text-xs h-8 gap-1.5 border-primary/40 text-primary hover:bg-primary/10">
                            <PlusCircle className="w-3.5 h-3.5" />
                            {t.profile.uploadToGallery || 'Ajouter à ma galerie'}
                          </Button>
                        </Link>
                      )}
                    </div>

                    {/* IMAGES / PHOTOS GALLERY */}
                    {(mediaFilter === 'all' || mediaFilter === 'images') && portfolio.images?.length > 0 && (
                      <div className="space-y-4">
                        <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                          <ImageIcon className="w-4 h-4 text-primary" />
                          <span>{t.profile.images} ({portfolio.images.length})</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                          {portfolio.images.map((img) => (
                            <motion.div
                              key={img.id}
                              whileHover={{ y: -4 }}
                              onClick={() => setSelectedMedia({ type: 'image', url: img.url, title: img.title, description: img.description })}
                              className="group relative aspect-[4/3] rounded-2xl overflow-hidden border border-border/60 bg-secondary/20 cursor-pointer shadow-sm hover:shadow-md transition-all"
                            >
                              <img 
                                src={getMediaUrl(img.url)} 
                                alt={`${img.title || 'Œuvre'} — ${fullName}${artistLoc ? `, ${artistLoc}` : ''} | ArtConnectAfrica`} 
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                loading="lazy"
                              />
                              {/* Overlay */}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-between p-4">
                                <div className="flex justify-end">
                                  <span className="p-2 rounded-full bg-black/40 text-white backdrop-blur-sm">
                                    <Maximize2 className="w-4 h-4" />
                                  </span>
                                </div>
                                <div>
                                  <p className="text-white font-bold text-sm line-clamp-1">{img.title || "Création"}</p>
                                  {img.description && (
                                    <p className="text-white/80 text-xs mt-1 line-clamp-2">{img.description}</p>
                                  )}
                                </div>
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* VIDEOS GALLERY */}
                    {(mediaFilter === 'all' || mediaFilter === 'videos') && portfolio.videos?.length > 0 && (
                      <div className="space-y-4 pt-2">
                        <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                          <Video className="w-4 h-4 text-primary" />
                          <span>{t.profile.videos} ({portfolio.videos.length})</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                          {portfolio.videos.map((vid) => {
                            const isDirectVideo = vid.url && (vid.url.includes('/videos/') || vid.filename?.match(/\.(mp4|webm|mov|ogv)$/i));
                            return (
                              <div 
                                key={vid.id} 
                                className="bg-card rounded-2xl border border-border/60 overflow-hidden shadow-sm hover:border-primary/40 transition-colors"
                              >
                                <div className="aspect-video bg-black flex items-center justify-center relative group">
                                  {isDirectVideo ? (
                                    <video 
                                      src={getMediaUrl(vid.url)} 
                                      controls 
                                      preload="metadata"
                                      className="w-full h-full object-contain" 
                                    />
                                  ) : (
                                    <div 
                                      onClick={() => setSelectedMedia({ type: 'video', url: vid.url, title: vid.title, description: vid.description })}
                                      className="w-full h-full flex flex-col items-center justify-center cursor-pointer bg-gradient-to-br from-neutral-900 to-black text-white p-4"
                                    >
                                      <div className="w-14 h-14 rounded-full bg-primary/90 text-primary-foreground flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform mb-2">
                                        <Play className="w-6 h-6 ml-0.5 fill-current" />
                                      </div>
                                      <span className="text-xs font-semibold text-white/80">{vid.title || 'Regarder la vidéo'}</span>
                                    </div>
                                  )}
                                </div>
                                <div className="p-4">
                                  <div className="flex items-start justify-between gap-2">
                                    <h4 className="font-bold text-sm truncate flex-1">{vid.title || 'Vidéo de création'}</h4>
                                    <Badge variant="outline" className="text-[10px] px-2 py-0 uppercase">Vidéo</Badge>
                                  </div>
                                  {vid.description && (
                                    <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2 whitespace-pre-line">
                                      {vid.description}
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* DOCUMENTS & DOSSIERS ARTISTIQUES */}
                    {(mediaFilter === 'all' || mediaFilter === 'documents') && portfolio.documents?.length > 0 && (
                      <div className="space-y-4 pt-2">
                        <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                          <FileText className="w-4 h-4 text-primary" />
                          <span>{t.profile.documents} ({portfolio.documents.length})</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {portfolio.documents.map((doc) => {
                            const safeDocUrl = getMediaUrl(doc.url);
                            if (!safeDocUrl) return null;
                            return (
                              <a 
                                key={doc.id}
                                href={safeDocUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-4 p-4 bg-secondary/30 rounded-2xl border border-border/50 hover:bg-secondary/60 hover:border-primary/30 transition-all group"
                              >
                                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-105 transition-transform">
                                  <FileText className="w-6 h-6" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="font-bold text-sm truncate group-hover:text-primary transition-colors">{doc.title || 'Document artistique'}</p>
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
                                    {doc.filename?.split('.').pop() || 'PDF'} • Ouvrir / Télécharger
                                  </p>
                                </div>
                                <ExternalLink className="w-4 h-4 text-muted-foreground opacity-50 group-hover:opacity-100 group-hover:text-primary transition-all" />
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* EMPTY GALLERY STATE */}
                    {(!portfolio.images?.length && !portfolio.videos?.length && !portfolio.documents?.length) && (
                      <div className="text-center py-20 px-4 bg-secondary/10 rounded-3xl border border-dashed border-border/60">
                        <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
                          <Palette className="w-8 h-8" />
                        </div>
                        <h4 className="font-bold text-base mb-1">{t.profile.emptyGallery || 'Aucune création dans la galerie pour le moment'}</h4>
                        <p className="text-muted-foreground text-sm max-w-md mx-auto">
                          {currentUser?.id === artist?.id 
                            ? "Mettez en valeur votre art en ajoutant vos photos, vidéos et présentations à votre galerie." 
                            : (() => {
                                const isFrench = !isEn;
                                const tag = artist?.profile_tag;
                                const role = artist?.role;
                                const type = artist?.account_type;
                                if (tag === 'professional' || role === 'personne_morale' || type === 'institution') {
                                  return isFrench ? "Le professionnel publiera prochainement des photos et vidéos de ses œuvres et créations." : "The professional will soon publish photos and videos of their works and creations.";
                                }
                                if (tag === 'media') {
                                  return isFrench ? "Le média publiera prochainement des photos et vidéos de ses œuvres et créations." : "The media outlet will soon publish photos and videos of their works and creations.";
                                }
                                if (tag === 'artist' || role === 'artist') {
                                  return isFrench ? "L'artiste publiera prochainement des photos et vidéos de ses œuvres et créations." : "The artist will soon publish photos and videos of their works and creations.";
                                }
                                return isFrench ? "Le membre publiera prochainement des photos et vidéos de ses œuvres et créations." : "The member will soon publish photos and videos of their works and creations.";
                              })()}
                        </p>
                        {currentUser?.id === artist?.id && (
                          <div className="mt-6">
                            <Link to="/dashboard">
                              <Button className="rounded-full gap-2">
                                <PlusCircle className="w-4 h-4" />
                                {t.profile.uploadToGallery || 'Ajouter des créations'}
                              </Button>
                            </Link>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* POSTS TAB */}
                <TabsContent value="posts" className="mt-0">
                  <div className="space-y-6 max-w-2xl mx-auto">
                    {isPostsLoading ? (
                      <div className="flex justify-center py-20">
                        <Loader2 className="w-8 h-8 animate-spin text-primary" />
                      </div>
                    ) : posts.length > 0 ? (
                      <AnimatePresence>
                        {posts.map((post) => (
                          <PostCard 
                            key={post.id} 
                            post={post} 
                            onLike={handleLike} 
                            onDelete={(postId) => setDeletePostTargetId(postId)}
                            currentUser={currentUser}
                          />
                        ))}
                      </AnimatePresence>
                    ) : (
                      <div className="text-center py-20 bg-secondary/10 rounded-3xl border border-dashed border-border/50">
                        <MessageCircle className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
                        <p className="text-muted-foreground font-medium">{t.feed.noPosts || 'No posts yet'}</p>
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* COLLABORATIONS TAB */}
                <TabsContent value="collaborations" className="mt-0">
                  <div className="space-y-6">
                    {artist.collaborations?.length > 0 ? (
                      <div className="space-y-4">
                        {artist.collaborations.map((collab) => (
                          <div key={collab.id} className="bg-card rounded-3xl border border-border/50 p-6 flex flex-col md:flex-row md:items-center gap-6 group hover:border-primary/30 transition-colors">
                            <div className="w-14 h-14 rounded-2xl bg-accent/10 flex items-center justify-center text-accent">
                              <Users className="w-7 h-7" />
                            </div>
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <Badge variant="outline" className="text-[10px] uppercase tracking-widest px-2 py-0">
                                  {collab.status}
                                </Badge>
                                <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                                  {collab.collaboration_type?.replace('_', ' ')}
                                </span>
                              </div>
                              <h3 className="text-lg font-bold group-hover:text-primary transition-colors">{collab.title}</h3>
                              <p className="text-sm text-muted-foreground">{translateSector(collab.sector, sectors, language)}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                                {(() => {
                                  if (!collab.start_date) return 'Ongoing';
                                  try {
                                    const d = new Date(collab.start_date);
                                    return isNaN(d.getTime()) ? collab.start_date : d.toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-US', { month: 'short', year: 'numeric' });
                                  } catch (e) {
                                    return collab.start_date;
                                  }
                                })()}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-20 bg-secondary/10 rounded-3xl border border-dashed border-border/50">
                        <Users className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
                        <p className="text-muted-foreground font-medium">{t.profile.noCollaborations}</p>
                      </div>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </motion.div>
          </div>
        </div>
      </div>

      {/* LIGHTBOX MEDIA DIALOG */}
      <Dialog open={!!selectedMedia} onOpenChange={(open) => { if (!open) setSelectedMedia(null); }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-0 border-border/60 bg-background/95 backdrop-blur-md">
          {selectedMedia && (
            <div className="flex flex-col">
              <div className="relative bg-black flex items-center justify-center max-h-[65vh] overflow-hidden">
                {selectedMedia.type === 'image' ? (
                  <img 
                    src={getMediaUrl(selectedMedia.url)} 
                    alt={selectedMedia.title || "Création"} 
                    className="max-h-[65vh] w-auto max-w-full object-contain mx-auto"
                  />
                ) : (
                  <video 
                    src={getMediaUrl(selectedMedia.url)} 
                    controls 
                    autoPlay
                    className="max-h-[65vh] w-full object-contain"
                  />
                )}
              </div>
              <div className="p-6">
                <div className="flex items-center justify-between gap-4 mb-2">
                  <h3 className="text-lg font-bold">{selectedMedia.title || "Création artistique"}</h3>
                  <Badge variant="outline" className="uppercase text-[10px]">
                    {selectedMedia.type === 'image' ? 'Photo' : 'Vidéo'}
                  </Badge>
                </div>
                {selectedMedia.description && (
                  <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                    {selectedMedia.description}
                  </p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deletePostTargetId)} onOpenChange={(open) => { if (!open) setDeletePostTargetId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.feed.deletePost || t.common.delete}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.feed.deleteConfirm || 'Êtes-vous sûr de vouloir supprimer cette publication ?'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => executeDeletePost(deletePostTargetId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t.common.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
