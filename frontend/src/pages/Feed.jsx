import { useEffect, useState, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useFeedStore, useCommentsStore, useAuthStore, useLanguageStore, useReferenceStore, useSubscriptionStore } from '@/store';
import { SubscriptionStatusBanner, PreUploadCheckBanner } from '@/components/StorageQuotaPanel';
import { PostCard } from '@/components/PostCard';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { 
  Heart, MessageCircle, Share2, MoreHorizontal, Send, 
  Image, Video, FileText, Loader2, Plus, Trash2, X, Camera, Smile, BarChart2, Briefcase
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { formatDistanceToNow } from 'date-fns';
import { fr, enUS } from 'date-fns/locale';
import { getMediaUrl, translateSector, formatCompressionSummary, formatBytes } from '@/lib/utils';
import axios from 'axios';

const API = import.meta.env.VITE_API_URL || '/api';
const EMOJI_LIST = ['😀', '😂', '❤️', '🔥', '👏', '🎨', '🎵', '🎬', '✨', '🌍', '🚀', '👍', '😎', '💡', '🙌', '❤️‍🔥'];
const GIF_LIST = [
  { id: 'g1', name: 'Art Creation', url: 'https://media.giphy.com/media/3o7TKSjRrfIPjeiSkM/giphy.gif' },
  { id: 'g2', name: 'Dancing Beats', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { id: 'g3', name: 'Applause', url: 'https://media.giphy.com/media/3oKIPnAiaMCws8nOsE/giphy.gif' },
  { id: 'g4', name: 'African Cinema', url: 'https://media.giphy.com/media/xT5LMPj8P2CHQUOqys/giphy.gif' }
];

function CreatePostDialog({ onClose }) {
  const { t, language } = useLanguageStore();
  const { user, token } = useAuthStore();
  const { storage, fetchMySubscription } = useSubscriptionStore();
  const { uploadPost, createPost } = useFeedStore();
  const isFrench = language === 'fr' || t?.common?.isFrench;
  const activeStorage = storage || user?.storage_usage;

  const [postMode, setPostMode] = useState('text'); // text, media, project, poll
  const [contentType, setContentType] = useState('text');
  const [textContent, setTextContent] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [reusedMediaUrl, setReusedMediaUrl] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Project linking state (Point 6)
  const [myProjects, setMyProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');

  // Poll state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);

  // Emojis & GIFs
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);

  const fileInputRef = useRef(null);
  const streamRef = useRef(null);
  const videoRef = useRef(null);

  useEffect(() => {
    if (user && token) {
      fetchMySubscription();
      axios.get(`${API}/projects`, { headers: { Authorization: `Bearer ${token}` } })
        .then(res => {
          const userProjects = (res.data || []).filter(p => p.author_id === user.id || p.organizer_id === user.id);
          setMyProjects(userProjects.length > 0 ? userProjects : res.data.slice(0, 5));
        })
        .catch(() => {});
    }
  }, [user, token, fetchMySubscription]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    try {
      stopCamera();
      setFile(null);
      setPreview(null);
      const mediaStream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } 
      });
      streamRef.current = mediaStream;
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
    } catch (err) {
      toast.error(isFrench ? "Impossible d'accéder à la caméra" : "Unable to access camera");
      setContentType('image');
    }
  }, [stopCamera, isFrench]);

  const capturePhoto = () => {
    if (videoRef.current) {
      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) {
          const capturedFile = new File([blob], `camera_${Date.now()}.jpg`, { type: 'image/jpeg' });
          setFile(capturedFile);
          setPreview(URL.createObjectURL(capturedFile));
          stopCamera();
        }
      }, 'image/jpeg', 0.95);
    }
  };

  useEffect(() => {
    if (contentType === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => { stopCamera(); };
  }, [contentType, startCamera, stopCamera]);

  useEffect(() => {
    return () => {
      if (preview && preview.startsWith('blob:')) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  const limits = activeStorage?.limits || {};
  const maxImageBytes = limits.max_image_upload_bytes || 10 * 1024 * 1024;
  const maxVideoBytes = limits.max_video_upload_bytes || 20 * 1024 * 1024;

  const handleFileChange = (e) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    if (preview && preview.startsWith('blob:')) {
      URL.revokeObjectURL(preview);
    }
    setFile(selectedFile);
    setPreview(URL.createObjectURL(selectedFile));
  };

  const handleClearPreview = () => {
    if (preview && preview.startsWith('blob:')) {
      URL.revokeObjectURL(preview);
    }
    setFile(null);
    setReusedMediaUrl(null);
    setPreview(null);
    if (contentType === 'camera') startCamera();
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    let result;

    if (postMode === 'poll') {
      if (!pollQuestion.trim() || pollOptions.filter(o => o.trim()).length < 2) {
        toast.error(isFrench ? 'Veuillez saisir une question et au moins 2 options.' : 'Please enter a question and at least 2 options.');
        setIsSubmitting(false);
        return;
      }
      result = await createPost({
        content_type: 'text',
        text_content: textContent,
        poll_data: {
          question: pollQuestion.trim(),
          options: pollOptions.filter(o => o.trim())
        }
      });
    } else if (postMode === 'project' && selectedProjectId) {
      result = await createPost({
        content_type: 'text',
        text_content: textContent,
        linked_project_id: selectedProjectId
      });
    } else if (file) {
      const uploadType = contentType === 'camera' ? 'image' : contentType;
      result = await uploadPost(file, uploadType, textContent);
    } else if (reusedMediaUrl) {
      result = await createPost({
        content_type: contentType === 'video' ? 'video' : 'image',
        media_url: reusedMediaUrl,
        text_content: textContent
      });
    } else {
      result = await createPost({ content_type: 'text', text_content: textContent });
    }

    setIsSubmitting(false);

    if (result.success) {
      toast.success(t.feed.postPublished);
      onClose();
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="space-y-4">
      {/* Facebook-style Post Mode Selector */}
      <div className="grid grid-cols-4 gap-2 bg-secondary/50 p-1.5 rounded-xl">
        <button
          type="button"
          onClick={() => { setPostMode('text'); setContentType('text'); }}
          className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            postMode === 'text' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <FileText className="w-4 h-4" /> {isFrench ? 'Texte' : 'Text'}
        </button>
        <button
          type="button"
          onClick={() => { setPostMode('media'); setContentType('image'); }}
          className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            postMode === 'media' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Image className="w-4 h-4" /> {isFrench ? 'Média' : 'Media'}
        </button>
        <button
          type="button"
          onClick={() => setPostMode('project')}
          className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            postMode === 'project' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Briefcase className="w-4 h-4" /> {isFrench ? 'Projet' : 'Project'}
        </button>
        <button
          type="button"
          onClick={() => setPostMode('poll')}
          className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            postMode === 'poll' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <BarChart2 className="w-4 h-4" /> {isFrench ? 'Sondage' : 'Poll'}
        </button>
      </div>

      {/* Main Text Content Input with Emoji & GIF */}
      <div className="relative">
        <Textarea
          value={textContent}
          onChange={(e) => setTextContent(e.target.value)}
          placeholder={isFrench ? "Qu'aimeriez-vous partager avec la communauté artistique ?" : "What would you like to share with the artistic community?"}
          className="min-h-[120px] resize-none pr-12"
          disabled={isSubmitting}
        />
        <div className="absolute right-3 bottom-3 flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => { setShowEmojiPicker(!showEmojiPicker); setShowGifPicker(false); }}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            <Smile className="w-4 h-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => { setShowGifPicker(!showGifPicker); setShowEmojiPicker(false); }}
            className="h-8 w-8 text-xs font-bold text-muted-foreground hover:text-foreground"
          >
            GIF
          </Button>
        </div>

        {/* Emoji Popover */}
        {showEmojiPicker && (
          <div className="absolute right-3 bottom-14 z-30 bg-card border border-border rounded-xl shadow-lg p-3 grid grid-cols-8 gap-2 w-72">
            {EMOJI_LIST.map((emoji, i) => (
              <button
                key={i}
                type="button"
                onClick={() => { setTextContent(prev => prev + emoji); setShowEmojiPicker(false); }}
                className="text-xl hover:scale-125 transition-transform p-1 text-center"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* GIF Popover */}
        {showGifPicker && (
          <div className="absolute right-3 bottom-14 z-30 bg-card border border-border rounded-xl shadow-lg p-3 grid grid-cols-2 gap-2 w-72">
            {GIF_LIST.map((gif) => (
              <button
                key={gif.id}
                type="button"
                onClick={() => {
                  setTextContent(prev => prev + ` [GIF: ${gif.url}]`);
                  setShowGifPicker(false);
                }}
                className="rounded-lg overflow-hidden border border-border hover:ring-2 ring-primary transition-all text-left group"
              >
                <img src={gif.url} alt={gif.name} className="w-full h-16 object-cover" />
                <span className="text-[10px] font-medium p-1 block truncate bg-secondary/80">{gif.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Media Mode Options */}
      {postMode === 'media' && (
        <div className="space-y-3 p-3 rounded-xl bg-secondary/30 border border-border/60">
          <div className="flex gap-2">
            <Button
              type="button"
              variant={contentType === 'image' ? 'default' : 'outline'}
              size="sm"
              onClick={() => { setContentType('image'); handleClearPreview(); }}
            >
              <Image className="w-4 h-4 mr-1" /> Image
            </Button>
            <Button
              type="button"
              variant={contentType === 'video' ? 'default' : 'outline'}
              size="sm"
              onClick={() => { setContentType('video'); handleClearPreview(); }}
            >
              <Video className="w-4 h-4 mr-1" /> Vidéo
            </Button>
            <Button
              type="button"
              variant={contentType === 'camera' ? 'default' : 'outline'}
              size="sm"
              onClick={() => { setContentType('camera'); handleClearPreview(); }}
            >
              <Camera className="w-4 h-4 mr-1" /> Caméra
            </Button>
          </div>

          {contentType === 'camera' ? (
            <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              <Button type="button" onClick={capturePhoto} className="absolute bottom-4 rounded-full shadow-lg">
                <Camera className="w-4 h-4 mr-2" /> {isFrench ? 'Capturer' : 'Capture'}
              </Button>
            </div>
          ) : (
            <div>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept={contentType === 'video' ? 'video/*' : 'image/*'}
                className="hidden"
              />
              {!preview ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-border hover:border-primary rounded-xl p-6 text-center text-muted-foreground hover:text-foreground transition-all"
                >
                  <Plus className="w-8 h-8 mx-auto mb-2 opacity-60" />
                  <p className="text-sm font-medium">{isFrench ? 'Cliquez pour importer un fichier média' : 'Click to upload media file'}</p>
                </button>
              ) : (
                <div className="relative rounded-xl overflow-hidden border border-border">
                  {contentType === 'video' ? (
                    <video src={preview} controls className="w-full max-h-64 object-cover" />
                  ) : (
                    <img src={preview} alt="Upload preview" className="w-full max-h-64 object-cover" />
                  )}
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    onClick={handleClearPreview}
                    className="absolute top-2 right-2 rounded-full h-8 w-8"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Project Link Mode (Point 6) */}
      {postMode === 'project' && (
        <div className="space-y-3 p-3 rounded-xl bg-secondary/30 border border-border/60">
          <label className="text-xs font-semibold block">{isFrench ? 'Sélectionner un projet ou un événement à lier :' : 'Select a project or event to link:'}</label>
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="w-full bg-background border border-border rounded-xl p-2.5 text-sm"
          >
            <option value="">{isFrench ? '-- Choisir un projet --' : '-- Choose a project --'}</option>
            {myProjects.map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.type === 'event' ? '📅 [Événement] ' : '🤝 [Projet] '} {proj.title} ({proj.location})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Poll Mode */}
      {postMode === 'poll' && (
        <div className="space-y-3 p-3 rounded-xl bg-secondary/30 border border-border/60">
          <label className="text-xs font-semibold block">{isFrench ? 'Question du sondage :' : 'Poll question:'}</label>
          <Input
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            placeholder={isFrench ? 'Ex: Quel est votre médium artistique préféré ?' : 'E.g., What is your favorite artistic medium?'}
          />
          <label className="text-xs font-semibold block mt-2">{isFrench ? 'Options de réponse :' : 'Answer options:'}</label>
          <div className="space-y-2">
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex gap-2">
                <Input
                  value={opt}
                  onChange={(e) => {
                    const updated = [...pollOptions];
                    updated[idx] = e.target.value;
                    setPollOptions(updated);
                  }}
                  placeholder={`${isFrench ? 'Option' : 'Option'} ${idx + 1}`}
                />
                {pollOptions.length > 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>
            ))}
            {pollOptions.length < 5 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPollOptions([...pollOptions, ''])}
                className="w-full text-xs"
              >
                + {isFrench ? 'Ajouter une option' : 'Add option'}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Submit */}
      <Button
        onClick={handleSubmit}
        disabled={isSubmitting || (!textContent.trim() && !file && !selectedProjectId && !pollQuestion.trim())}
        className="w-full rounded-full"
      >
        {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
        {t.feed.publish}
      </Button>
    </div>
  );
}

export default function Feed() {
  const { t, language } = useLanguageStore();
  const { posts, fetchPosts, isLoading, toggleLike, deletePost, resetPosts } = useFeedStore();
  const { user } = useAuthStore();
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  useEffect(() => {
    resetPosts();
    fetchPosts(true);
  }, [fetchPosts, resetPosts]);

  const canPost = user && (user.approval_status === 'approved' || user.role === 'admin') && user.role !== 'visitor' && user.role !== 'partenaire';

  return (
    <div className="min-h-screen py-28 px-4 max-w-2xl mx-auto space-y-6">
      <PreUploadCheckBanner />
      <SubscriptionStatusBanner />

      {/* Header / Create Post Trigger */}
      <div className="bg-card p-4 rounded-2xl border border-border/50 shadow-sm flex items-center justify-between gap-4">
        <Link to={`/artist/${encodeURIComponent(user?.id || '')}`}>
          <Avatar className="w-12 h-12 ring-2 ring-primary/20">
            <AvatarImage src={getMediaUrl(user?.avatar)} alt={user?.first_name} />
            <AvatarFallback>{user?.first_name?.[0] || 'U'}</AvatarFallback>
          </Avatar>
        </Link>
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button
              variant="outline"
              disabled={!canPost}
              className="flex-1 justify-start rounded-full text-muted-foreground bg-secondary/30 hover:bg-secondary/50 h-12 px-6 text-sm"
            >
              {canPost ? t.feed.shareSomething : (isFrench ? "Comptes visiteurs/partenaires en lecture seule" : "Visitor/partner accounts are read-only")}
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t.feed.createPost}</DialogTitle>
            </DialogHeader>
            <CreatePostDialog onClose={() => setIsCreateOpen(false)} />
          </DialogContent>
        </Dialog>
      </div>

      {/* Posts Feed */}
      <div className="space-y-6">
        {isLoading && posts.length === 0 ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : posts.length === 0 ? (
          <div className="text-center py-16 bg-card rounded-2xl border border-border/50 p-8">
            <p className="text-muted-foreground">{t.feed.noPosts}</p>
          </div>
        ) : (
          posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onLike={toggleLike}
              onDelete={deletePost}
              currentUser={user}
            />
          ))
        )}
      </div>
    </div>
  );
}
