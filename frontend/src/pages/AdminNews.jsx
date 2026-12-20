import { useState, useEffect, useRef, useCallback } from 'react';
import { useLanguageStore, useAuthStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  Loader2, Trash2, Edit, Plus, ArrowLeft, Video, Image as ImageIcon, 
  Upload, X, Film, Link as LinkIcon, CheckCircle2, AlertCircle 
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import axios from 'axios';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  countWords,
  MAX_WORDS_LIMIT,
  getMediaUrl,
  getSafeEmbedUrl,
  sanitizeSafeExternalUrl,
  isVideoMedia,
  isDirectVideo,
  isEmbedVideo,
} from '@/lib/utils';

const apiUrlEnv = process.env.REACT_APP_API_URL;
const isLocalhostEnv = apiUrlEnv && (apiUrlEnv.includes('localhost') || apiUrlEnv.includes('127.0.0.1'));
const isBrowserOnLocalhost = typeof window !== 'undefined' && window.location && window.location.hostname === 'localhost';
const useApiUrl = apiUrlEnv && apiUrlEnv !== 'undefined' && (!isLocalhostEnv || isBrowserOnLocalhost);
const API_URL = useApiUrl ? apiUrlEnv : '';

export default function AdminNews() {
  const { t } = useLanguageStore();
  const { user, token } = useAuthStore();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [news, setNews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);

  // Form State
  const [formData, setFormData] = useState({
    title: '',
    content: '',
    media_url: '',
    media_type: null
  });

  // Media upload state
  const [mediaMode, setMediaMode] = useState('file'); // 'file' or 'url'
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [fileType, setFileType] = useState(null); // 'image' or 'video'
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);

  const fetchNews = useCallback(async () => {
    try {
      const response = await axios.get(`${API_URL}/api/news`);
      setNews(response.data || []);
    } catch (error) {
      toast.error(t.admin?.fetchFailed || 'Erreur lors du chargement des actualités');
    } finally {
      setLoading(false);
    }
  }, [t.admin?.fetchFailed]);

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    if (!user) return;
    if (user.role !== 'admin') {
      navigate('/');
      return;
    }
    fetchNews();
  }, [token, user, navigate, fetchNews]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Handle local file selection
  const handleFileChange = (file) => {
    if (!file) return;

    const lowerName = (file.name || '').toLowerCase();
    const mime = (file.type || '').toLowerCase().split(';')[0].trim();
    const allowedVideoExts = ['.mp4', '.mov', '.webm', '.mkv', '.ogg', '.ogv', '.m4v'];
    const allowedVideoMimes = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska', 'video/ogg', 'application/ogg', 'video/x-m4v'];
    const allowedImageExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    const allowedImageMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];

    const isVideo = allowedVideoExts.some(ext => lowerName.endsWith(ext)) && (!mime || allowedVideoMimes.includes(mime));
    const isImage = allowedImageExts.some(ext => lowerName.endsWith(ext)) && (!mime || allowedImageMimes.includes(mime));

    if (!isVideo && !isImage) {
      toast.error(t.news.mediaInvalidFormat);
      return;
    }

    const maxBytes = isVideo ? 100 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      toast.error(isVideo ? t.news.videoTooBig : t.news.photoTooBig);
      return;
    }

    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(file);
    setFileType(isVideo ? 'video' : 'image');

    // Create local object URL for instant preview
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
  };

  const clearSelectedFile = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setFileType(null);
    setFormData(prev => ({ ...prev, media_url: '', media_type: null }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (countWords(formData.content) > MAX_WORDS_LIMIT) {
      toast.error(t.news.maxWordsError);
      return;
    }

    setSaving(true);
    try {
      const config = { headers: { Authorization: `Bearer ${token}` } };
      let finalMediaUrl = formData.media_url;
      let finalMediaType = formData.media_type;

      // 1. If a local file is selected from computer, upload it first
      if (selectedFile) {
        const uploadData = new FormData();
        uploadData.append('file', selectedFile);

        const uploadRes = await axios.post(`${API_URL}/api/admin/news/upload`, uploadData, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'multipart/form-data'
          },
          onUploadProgress: (progressEvent) => {
            if (progressEvent.total) {
              const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
              setUploadProgress(percent);
            }
          }
        });

        finalMediaUrl = uploadRes.data.media_url;
        finalMediaType = uploadRes.data.media_type || fileType;
      } else if (mediaMode === 'url' && formData.media_url.trim()) {
        const safeUrl = sanitizeSafeExternalUrl(formData.media_url.trim());
        if (!safeUrl) {
          toast.error(t.news.unrecognizedUrl);
          setSaving(false);
          return;
        }
        finalMediaUrl = safeUrl;
        finalMediaType = isVideoMedia(finalMediaUrl) ? 'video' : 'image';
      }

      // 2. Submit news payload
      const payload = {
        title: formData.title,
        content: formData.content,
        media_url: finalMediaUrl || null,
        media_type: finalMediaType || null
      };

      if (editingId) {
        await axios.put(`${API_URL}/api/admin/news/${encodeURIComponent(editingId)}`, payload, config);
        toast.success(t.news.updated);
      } else {
        await axios.post(`${API_URL}/api/admin/news`, payload, config);
        toast.success(t.news.created);
      }

      // Reset form
      clearSelectedFile();
      setFormData({ title: '', content: '', media_url: '', media_type: null });
      setEditingId(null);
      setUploadProgress(0);
      fetchNews();
    } catch (error) {
      console.error('Save news error:', error);
      toast.error(t.admin?.operationFailed || "Échec de l'enregistrement de l'actualité");
    } finally {
      setSaving(false);
    }
  };

  const executeDelete = async (id) => {
    if (!id) return;
    setDeleteTargetId(null);
    try {
      await axios.delete(`${API_URL}/api/admin/news/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success(t.news?.deleted || 'Actualité supprimée !');
      fetchNews();
    } catch (error) {
      toast.error(t.admin?.deleteFailed || 'Échec de la suppression');
    }
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setFormData({
      title: item.title,
      content: item.content,
      media_url: item.media_url || '',
      media_type: item.media_type || (isVideoMedia(item.media_url) ? 'video' : 'image')
    });

    if (item.media_url) {
      setPreviewUrl(getMediaUrl(item.media_url));
      setFileType(item.media_type || (isVideoMedia(item.media_url) ? 'video' : 'image'));
      // If it starts with /uploads, it's a file
      if (item.media_url.startsWith('/uploads') || item.media_url.startsWith('/api/uploads')) {
        setMediaMode('file');
      } else {
        setMediaMode('url');
      }
    } else {
      clearSelectedFile();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} Ko`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  };

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" asChild className="rounded-full">
            <Link to="/actualites">
              <ArrowLeft className="w-4 h-4 mr-2" />
              {t.news.backToNews}
            </Link>
          </Button>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
            {editingId ? t.news.editNews : t.news.addNews}
          </h1>
        </div>
        <Badge variant="outline" className="px-3 py-1 text-xs border-primary/30 text-primary font-semibold">
          {t.news.adminSpace}
        </Badge>
      </div>

      <Card className="mb-12 border-primary/20 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="text-xl flex items-center gap-2">
            {editingId ? <Edit className="w-5 h-5 text-primary" /> : <Plus className="w-5 h-5 text-primary" />}
            {editingId ? t.news.editNews : t.news.newNews}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Title */}
            <div className="space-y-2">
              <Label htmlFor="news-title" className="font-semibold text-sm">
                {t.news.newsTitle} <span className="text-destructive">*</span>
              </Label>
              <Input 
                id="news-title"
                value={formData.title} 
                onChange={(e) => setFormData({...formData, title: e.target.value})}
                placeholder={t.news.newsTitlePlaceholder}
                required 
                className="h-11"
              />
            </div>

            {/* Content */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <Label htmlFor="news-content" className="font-semibold text-sm">
                  {t.news.newsContent} <span className="text-destructive">*</span>
                </Label>
                <span className={`text-xs font-medium ${countWords(formData.content) > MAX_WORDS_LIMIT ? 'text-destructive font-bold' : 'text-muted-foreground'}`}>
                  {countWords(formData.content)} / {MAX_WORDS_LIMIT} {t.auth.words}
                </span>
              </div>
              <Textarea 
                id="news-content"
                value={formData.content} 
                onChange={(e) => setFormData({...formData, content: e.target.value})}
                required 
                rows={6}
                placeholder={t.news.newsContentPlaceholder}
                className="leading-relaxed"
              />
              {countWords(formData.content) > MAX_WORDS_LIMIT && (
                <p className="text-xs text-destructive font-medium mt-1">
                  {t.news.maxWordsError}
                </p>
              )}
            </div>

            {/* Media Upload / URL Selection Section */}
            <div className="space-y-3 p-4 rounded-xl border border-border/80 bg-muted/20">
              <div className="flex items-center justify-between">
                <Label className="font-semibold text-sm flex items-center gap-2">
                  <Film className="w-4 h-4 text-primary" />
                  {t.news.mediaLabel}
                </Label>
                {/* Media mode switcher pills */}
                <div className="flex rounded-lg bg-background p-1 border">
                  <button
                    type="button"
                    onClick={() => setMediaMode('file')}
                    className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-all ${
                      mediaMode === 'file' 
                        ? 'bg-primary text-primary-foreground shadow-sm' 
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {t.news.fromComputer}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaMode('url')}
                    className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-all ${
                      mediaMode === 'url' 
                        ? 'bg-primary text-primary-foreground shadow-sm' 
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <LinkIcon className="w-3.5 h-3.5" />
                    {t.news.webLinkYoutube}
                  </button>
                </div>
              </div>

              {/* Mode 1: Upload from computer (Photos & Videos) */}
              {mediaMode === 'file' && (
                <div className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.gif,.webp,.mp4,.mov,.webm,.mkv,.ogg,.ogv,.m4v,image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime,video/webm,video/ogg"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleFileChange(e.target.files[0]);
                      }
                    }}
                    className="hidden"
                    id="news-media-file-input"
                  />

                  {/* Drop zone / Upload button */}
                  {!previewUrl ? (
                    <div
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                        isDragging 
                          ? 'border-primary bg-primary/10 scale-[1.01]' 
                          : 'border-border hover:border-primary/50 hover:bg-muted/40'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
                        <Upload className="w-6 h-6" />
                      </div>
                      <p className="font-semibold text-sm mb-1 text-foreground">
                        {t.news.dragDropMedia}
                      </p>
                      <p className="text-xs text-muted-foreground max-w-md mx-auto">
                        {t.news.supportedFormats}
                      </p>
                      <Button type="button" variant="outline" size="sm" className="mt-4 rounded-full pointer-events-none">
                        {t.news.browseFiles}
                      </Button>
                    </div>
                  ) : (
                    /* Media Preview (Photo or Video) */
                    <div className="border rounded-xl p-4 bg-background relative overflow-hidden">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="gap-1">
                            {fileType === 'video' ? <Video className="w-3 h-3 text-[#b66624] dark:text-[#f7ad3e]" /> : <ImageIcon className="w-3 h-3 text-[#98261c] dark:text-[#f7ad3e]" />}
                            {fileType === 'video' ? t.news.video : t.news.photo}
                          </Badge>
                          {selectedFile && (
                            <span className="text-xs text-muted-foreground font-mono truncate max-w-xs">
                              {selectedFile.name} ({formatFileSize(selectedFile.size)})
                            </span>
                          )}
                          {!selectedFile && formData.media_url && (
                            <span className="text-xs text-muted-foreground truncate max-w-xs">
                              {t.news.currentFile}
                            </span>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={clearSelectedFile}
                          className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10 rounded-full"
                          title={t.news.removeMedia}
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>

                      {/* Display player or image thumbnail */}
                      <div className="rounded-lg overflow-hidden bg-black/5 border max-h-80 flex items-center justify-center">
                        {fileType === 'video' ? (
                          <video 
                            src={previewUrl} 
                            controls 
                            playsInline 
                            className="max-h-72 w-full rounded-lg object-contain bg-black"
                          />
                        ) : (
                          <img 
                            src={previewUrl} 
                            alt="Aperçu" 
                            className="max-h-72 w-auto max-w-full rounded-lg object-contain"
                          />
                        )}
                      </div>

                      <div className="mt-3 flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs rounded-full"
                        >
                          {t.news.changeFile}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Mode 2: External Web URL or YouTube/Vimeo embed */}
              {mediaMode === 'url' && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <Input 
                      value={formData.media_url} 
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({...formData, media_url: val});
                        if (val) {
                          setPreviewUrl(val);
                          setFileType(isVideoMedia(val) ? 'video' : 'image');
                        } else {
                          setPreviewUrl(null);
                        }
                      }}
                      placeholder={t.news.urlPlaceholder}
                      className="h-10"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {t.news.urlHelp}
                  </p>

                  {/* URL preview if entered */}
                  {formData.media_url && (
                    <div className="border rounded-lg p-3 bg-background">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-medium text-muted-foreground">{t.news.externalPreview}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {isVideoMedia(formData.media_url) ? t.news.video : t.news.photo}
                        </Badge>
                      </div>
                      <div className="aspect-video max-h-48 rounded overflow-hidden bg-black flex items-center justify-center">
                        {(() => {
                          const safeEmbedUrl = isEmbedVideo(formData.media_url) ? getSafeEmbedUrl(formData.media_url) : null;
                          const safeDirectUrl = sanitizeSafeExternalUrl(formData.media_url);
                          const safeImageUrl = safeDirectUrl ? getMediaUrl(safeDirectUrl) : null;
                          if (safeEmbedUrl) {
                            return (
                              <iframe
                                src={safeEmbedUrl}
                                className="w-full h-full"
                                title={t.news.externalPreview}
                                allowFullScreen
                              />
                            );
                          }
                          if (safeDirectUrl && isDirectVideo(safeDirectUrl)) {
                            return <video src={safeDirectUrl} controls className="w-full h-full object-contain" />;
                          }
                          if (safeImageUrl) {
                            return <img src={safeImageUrl} alt={t.news.externalPreview} className="w-full h-full object-contain" />;
                          }
                          return (
                            <span className="text-xs text-muted-foreground px-4 text-center">
                              {t.news.unrecognizedUrl}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Submit & Cancel Buttons */}
            <div className="flex gap-3 pt-2">
              <Button type="submit" disabled={saving} className="rounded-full px-8 shadow-sm">
                {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {t.news.save}
              </Button>
              {editingId && (
                <Button 
                  type="button" 
                  variant="outline" 
                  className="rounded-full"
                  onClick={() => {
                    setEditingId(null);
                    clearSelectedFile();
                    setFormData({ title: '', content: '', media_url: '', media_type: null });
                  }}
                >
                  {t.common?.cancel || t.auth?.cancel}
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Existing News List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">{t.news.publishedNews}</h2>
          <span className="text-xs text-muted-foreground font-medium">{news.length} {t.news.newsCountSuffix}</span>
        </div>

        {loading ? (
          <div className="p-8 text-center">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
          </div>
        ) : news.length === 0 ? (
          <div className="text-center py-12 border border-dashed rounded-2xl bg-muted/10">
            <p className="text-muted-foreground">{t.news?.noNews || 'Aucune actualité publiée'}</p>
          </div>
        ) : (
          news.map((item) => {
            const hasMedia = Boolean(item.media_url);
            const isVideo = item.media_type === 'video' || isVideoMedia(item.media_url);
            const isEmbed = isEmbedVideo(item.media_url);

            return (
              <Card key={item.id} className="overflow-hidden hover:border-primary/30 transition-all shadow-sm">
                <div className="flex flex-col sm:flex-row">
                  {hasMedia && (
                    <div className="w-full sm:w-52 h-40 bg-black/90 relative shrink-0 flex items-center justify-center overflow-hidden">
                      {isEmbed ? (
                        <div className="w-full h-full flex items-center justify-center bg-secondary/30">
                          <Video className="w-10 h-10 text-primary animate-pulse" />
                        </div>
                      ) : isVideo ? (
                        <video 
                          src={getMediaUrl(item.media_url)} 
                          controls 
                          playsInline 
                          preload="metadata"
                          className="w-full h-full object-cover" 
                        />
                      ) : (
                        <img 
                          src={getMediaUrl(item.media_url)} 
                          alt={item.title} 
                          className="w-full h-full object-cover" 
                        />
                      )}
                      <Badge 
                        variant="secondary" 
                        className="absolute bottom-2 left-2 text-[10px] bg-black/70 text-white backdrop-blur-sm border-0"
                      >
                        {isVideo ? t.news.video : t.news.photo}
                      </Badge>
                    </div>
                  )}
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <h3 className="font-bold text-lg leading-tight line-clamp-1">{item.title}</h3>
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          {(() => {
                            try {
                              const d = item.created_at ? new Date(item.created_at) : new Date();
                              return isNaN(d.getTime()) ? '' : d.toLocaleDateString();
                            } catch (e) {
                              return '';
                            }
                          })()}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-3 leading-relaxed">{item.content}</p>
                    </div>
                    <div className="flex items-center justify-between pt-3 mt-2 border-t border-border/50">
                      <span className="text-xs text-muted-foreground">
                        {item.media_url ? (isVideo ? t.news.videoIncluded : t.news.photoIncluded) : t.news.textOnly}
                      </span>
                      <div className="flex gap-1">
                        <Button 
                          size="sm" 
                          variant="ghost" 
                          onClick={() => startEdit(item)}
                          className="h-8 px-2 text-xs gap-1"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          {t.news.edit}
                        </Button>
                        <Button 
                          size="sm" 
                          variant="ghost" 
                          className="h-8 px-2 text-xs gap-1 text-destructive hover:bg-destructive/10" 
                          onClick={() => setDeleteTargetId(item.id)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {t.news.delete}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>

      <AlertDialog open={Boolean(deleteTargetId)} onOpenChange={(open) => { if (!open) setDeleteTargetId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.common?.delete || t.news.delete}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.news.deleteConfirm}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common?.cancel || 'Annuler'}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => executeDelete(deleteTargetId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t.common?.delete || 'Supprimer'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
