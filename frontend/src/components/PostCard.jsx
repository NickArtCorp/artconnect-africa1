import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useCommentsStore, useLanguageStore, useReferenceStore, useAuthStore } from '@/store';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Heart, MessageCircle, Share2, Trash2, Send, Loader2, Smile, Image as ImageIcon, CornerDownRight, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { formatDistanceToNow } from 'date-fns';
import { fr, enUS } from 'date-fns/locale';
import { getMediaUrl, translateSector } from '@/lib/utils';
import axios from 'axios';
const API = import.meta.env.VITE_API_URL || '/api';

const EMOJI_LIST = ['😀', '😂', '❤️', '🔥', '👏', '🎨', '🎵', '🎬', '✨', '🌍', '🚀', '👍', '😎', '💡', '🙌', '❤️‍🔥'];
const GIF_LIST = [
  { id: 'g1', name: 'Art Creation', url: 'https://media.giphy.com/media/3o7TKSjRrfIPjeiSkM/giphy.gif' },
  { id: 'g2', name: 'Dancing Beats', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { id: 'g3', name: 'Applause', url: 'https://media.giphy.com/media/3oKIPnAiaMCws8nOsE/giphy.gif' },
  { id: 'g4', name: 'African Cinema', url: 'https://media.giphy.com/media/xT5LMPj8P2CHQUOqys/giphy.gif' }
];

export function PostCard({ post, onLike, onDelete, currentUser }) {
  const { t, language } = useLanguageStore();
  const { sectors } = useReferenceStore();
  const { token } = useAuthStore();
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyingToId, setReplyingToId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [isCommenting, setIsCommenting] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [pollVotes, setPollVotes] = useState(post.poll_data?.votes || {});
  const [isVoting, setIsVoting] = useState(false);

  const { comments, fetchComments, addComment } = useCommentsStore();
  const postComments = comments[post.id] || [];

  const author = post.author || {};
  const fullName = `${author.first_name || ''} ${author.last_name || ''}`.trim();
  const initials = `${author.first_name?.[0] || ''}${author.last_name?.[0] || ''}`.toUpperCase();
  const isOwner = currentUser?.id === post.author_id;
  const canInteract =
    currentUser &&
    (currentUser.approval_status === 'approved' || currentUser.role === 'admin') &&
    currentUser.role !== 'partenaire' &&
    currentUser.role !== 'visitor';
  const avatarUrl = getMediaUrl(author.avatar);
  const mediaUrl = getMediaUrl(post.media_url);
  const linkedProj = post.linked_project;

  const handleToggleComments = async () => {
    if (!showComments && postComments.length === 0) {
      await fetchComments(post.id);
    }
    setShowComments(!showComments);
  };

  const handleSubmitComment = async (e, parentId = null) => {
    e?.preventDefault();
    const text = parentId ? replyText : commentText;
    if (!text.trim() || !canInteract) return;

    setIsCommenting(true);
    const result = await addComment(post.id, text.trim(), parentId);
    setIsCommenting(false);

    if (result.success) {
      if (parentId) {
        setReplyText('');
        setReplyingToId(null);
      } else {
        setCommentText('');
      }
      setShowEmojiPicker(false);
      setShowGifPicker(false);
    } else {
      toast.error(result.error);
    }
  };

  const handleVotePoll = async (optionIndex) => {
    if (!token || isVoting || !post.poll_data) return;
    setIsVoting(true);
    try {
      const res = await axios.post(`${API}/posts/${post.id}/vote`, { option_index: optionIndex }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPollVotes(res.data.votes || {});
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Vote failed');
    } finally {
      setIsVoting(false);
    }
  };

  let timeAgo = '';
  try {
    const d = post.created_at ? new Date(post.created_at) : new Date();
    const validDate = isNaN(d.getTime()) ? new Date() : d;
    timeAgo = formatDistanceToNow(validDate, {
      addSuffix: true,
      locale: t.common.langCode === 'fr' ? fr : enUS
    });
  } catch (err) {
    timeAgo = '';
  }

  // Organize comments into parent & replies
  const rootComments = postComments.filter(c => !c.parent_id);
  const getReplies = (parentId) => postComments.filter(c => c.parent_id === parentId);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="bg-card rounded-2xl border border-border/50 overflow-hidden shadow-sm hover:shadow-md transition-shadow"
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4">
        <Link to={`/artist/${encodeURIComponent(post.author_id || '')}`} className="flex items-center gap-3 hover:opacity-80">
          <Avatar className="w-10 h-10 ring-2 ring-primary/20">
            <AvatarImage src={avatarUrl} alt={fullName} />
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          <div>
            <p className="font-semibold text-sm">{fullName}</p>
            <p className="text-xs text-muted-foreground">{translateSector(author.sector, sectors, language)} • {timeAgo}</p>
          </div>
        </Link>
        
        {isOwner && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onDelete(post.id)}
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* Content */}
      {post.text_content && (
        <div className="px-4 pb-3">
          <p className="text-sm whitespace-pre-line leading-relaxed">{post.text_content}</p>
        </div>
      )}

      {/* Media */}
      {post.media_url && mediaUrl && (
        <div className="relative bg-secondary/20">
          {post.content_type === 'video' ? (
            <video src={mediaUrl} controls className="w-full max-h-[500px] object-cover" />
          ) : (
            <img
              src={mediaUrl}
              alt="Post media"
              className="w-full max-h-[500px] object-cover"
              onError={(e) => { e.target.style.display = 'none'; }}
            />
          )}
        </div>
      )}

      {/* Linked Project Card (Point 6) */}
      {linkedProj && (
        <div className="mx-4 mb-3 p-3 rounded-xl bg-secondary/40 border border-border/60 flex items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <span className="text-xs font-semibold text-primary uppercase tracking-wider">{linkedProj.type === 'event' ? '📅 Événement Culturel' : '🤝 Projet / Collaboration'}</span>
            <h4 className="font-bold text-sm truncate mt-0.5">{linkedProj.title}</h4>
            <p className="text-xs text-muted-foreground truncate">{linkedProj.location} • {linkedProj.domain}</p>
          </div>
          <Button asChild size="sm" variant="outline" className="rounded-full shrink-0">
            <Link to="/projects">{language === 'fr' ? 'Voir' : 'View'}</Link>
          </Button>
        </div>
      )}

      {/* Poll */}
      {post.poll_data && (
        <div className="mx-4 mb-3 p-4 rounded-xl bg-secondary/30 border border-border/60 space-y-3">
          <h4 className="font-semibold text-sm">📊 {post.poll_data.question}</h4>
          <div className="space-y-2">
            {post.poll_data.options.map((opt, idx) => {
              const votesMap = pollVotes || {};
              const totalVotes = Object.values(votesMap).reduce((acc, list) => acc + (Array.isArray(list) ? list.length : 0), 0);
              const optionVoters = votesMap[idx] || [];
              const count = optionVoters.length;
              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              const hasVoted = currentUser && optionVoters.includes(currentUser.id);

              return (
                <button
                  key={idx}
                  onClick={() => handleVotePoll(idx)}
                  disabled={isVoting || !canInteract}
                  className={`w-full text-left p-2.5 rounded-lg border text-sm relative overflow-hidden transition-all ${
                    hasVoted ? 'border-primary bg-primary/10 font-medium' : 'border-border/60 bg-card hover:bg-secondary/50'
                  }`}
                >
                  <div className="absolute inset-y-0 left-0 bg-primary/20 transition-all" style={{ width: `${pct}%` }} />
                  <div className="relative flex items-center justify-between z-10">
                    <span className="flex items-center gap-2">
                      {hasVoted && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
                      {opt}
                    </span>
                    <span className="text-xs text-muted-foreground">{count} ({pct}%)</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="p-4 border-t border-border/50">
        <div className="flex items-center gap-6">
          <button
            onClick={() => canInteract && onLike && onLike(post.id)}
            disabled={!canInteract}
            className={`flex items-center gap-2 text-sm transition-colors ${
              post.is_liked ? 'text-[#98261c] dark:text-[#f7ad3e]' : 'text-muted-foreground hover:text-[#98261c] dark:hover:text-[#f7ad3e]'
            } ${!canInteract ? 'cursor-not-allowed opacity-50' : ''}`}
          >
            <Heart className={`w-5 h-5 ${post.is_liked ? 'fill-current' : ''}`} />
            <span>{post.likes_count || 0}</span>
          </button>

          <button
            onClick={handleToggleComments}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
          >
            <MessageCircle className="w-5 h-5" />
            <span>{post.comments_count || 0}</span>
          </button>

          <button
            onClick={() => {
              navigator.clipboard?.writeText(window.location.origin + `/discover`);
              toast.success(language === 'fr' ? 'Lien copié dans le presse-papier !' : 'Link copied to clipboard!');
            }}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors ml-auto"
          >
            <Share2 className="w-5 h-5" />
          </button>
        </div>

        {/* Facebook-style Comments Section */}
        <AnimatePresence>
          {showComments && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="mt-4 pt-4 border-t border-border/50 space-y-4"
            >
              {/* Root Comments */}
              <div className="space-y-4 max-h-96 overflow-y-auto pr-1">
                {rootComments.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    {language === 'fr' ? 'Aucun commentaire pour le moment. Soyez le premier à réagir !' : 'No comments yet. Be the first to comment!'}
                  </p>
                ) : (
                  rootComments.map((comment) => {
                    const cAuthor = comment.author || {};
                    const cName = `${cAuthor.first_name || ''} ${cAuthor.last_name || ''}`.trim();
                    const cInitials = `${cAuthor.first_name?.[0] || ''}${cAuthor.last_name?.[0] || ''}`.toUpperCase();
                    const cAvatar = getMediaUrl(cAuthor.avatar);
                    const replies = getReplies(comment.id);

                    return (
                      <div key={comment.id} className="space-y-2">
                        {/* Main Comment */}
                        <div className="flex gap-3">
                          <Avatar className="w-8 h-8 shrink-0">
                            <AvatarImage src={cAvatar} alt={cName} />
                            <AvatarFallback className="text-xs">{cInitials}</AvatarFallback>
                          </Avatar>
                          <div className="flex-1">
                            <div className="bg-secondary/60 rounded-2xl px-3.5 py-2.5 inline-block max-w-full">
                              <p className="text-xs font-semibold">{cName}</p>
                              <p className="text-sm text-foreground whitespace-pre-line mt-0.5">{comment.content}</p>
                            </div>
                            <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground pl-3">
                              <button
                                onClick={() => setReplyingToId(replyingToId === comment.id ? null : comment.id)}
                                className="hover:underline font-medium"
                              >
                                {language === 'fr' ? 'Répondre' : 'Reply'}
                              </button>
                              <span>•</span>
                              <span>{formatDistanceToNow(new Date(comment.created_at || Date.now()), { addSuffix: true, locale: language === 'fr' ? fr : enUS })}</span>
                            </div>
                          </div>
                        </div>

                        {/* Replies Thread */}
                        {replies.length > 0 && (
                          <div className="pl-11 space-y-2 border-l-2 border-border/40 ml-4">
                            {replies.map(reply => {
                              const rAuthor = reply.author || {};
                              const rName = `${rAuthor.first_name || ''} ${rAuthor.last_name || ''}`.trim();
                              const rInitials = `${rAuthor.first_name?.[0] || ''}${rAuthor.last_name?.[0] || ''}`.toUpperCase();
                              const rAvatar = getMediaUrl(rAuthor.avatar);

                              return (
                                <div key={reply.id} className="flex gap-2.5">
                                  <Avatar className="w-7 h-7 shrink-0">
                                    <AvatarImage src={rAvatar} alt={rName} />
                                    <AvatarFallback className="text-[10px]">{rInitials}</AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <div className="bg-secondary/40 rounded-2xl px-3 py-2 inline-block">
                                      <p className="text-xs font-semibold">{rName}</p>
                                      <p className="text-xs text-foreground mt-0.5">{reply.content}</p>
                                    </div>
                                    <p className="text-[10px] text-muted-foreground pl-2 mt-0.5">
                                      {formatDistanceToNow(new Date(reply.created_at || Date.now()), { addSuffix: true, locale: language === 'fr' ? fr : enUS })}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Reply Input Box */}
                        {replyingToId === comment.id && canInteract && (
                          <form onSubmit={(e) => handleSubmitComment(e, comment.id)} className="flex gap-2 pl-11 mt-2">
                            <Input
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder={language === 'fr' ? `Répondre à ${cName}...` : `Reply to ${cName}...`}
                              className="h-9 text-xs"
                            />
                            <Button type="submit" size="sm" className="h-9 rounded-full px-3">
                              <Send className="w-3.5 h-3.5" />
                            </Button>
                          </form>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Add Main Comment with Emoji & GIF Pickers */}
              {canInteract && (
                <div className="relative space-y-2 pt-2">
                  <form onSubmit={(e) => handleSubmitComment(e, null)} className="flex items-center gap-2">
                    <Input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder={language === 'fr' ? 'Écrire un commentaire...' : 'Write a comment...'}
                      className="flex-1"
                      disabled={isCommenting}
                    />

                    {/* Emoji Trigger */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => { setShowEmojiPicker(!showEmojiPicker); setShowGifPicker(false); }}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                    >
                      <Smile className="w-5 h-5" />
                    </Button>

                    {/* GIF Trigger */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => { setShowGifPicker(!showGifPicker); setShowEmojiPicker(false); }}
                      className="text-muted-foreground hover:text-foreground shrink-0 text-xs font-bold"
                    >
                      GIF
                    </Button>

                    <Button type="submit" size="icon" disabled={isCommenting || !commentText.trim()} className="shrink-0 rounded-full">
                      {isCommenting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    </Button>
                  </form>

                  {/* Emoji Popover */}
                  {showEmojiPicker && (
                    <div className="absolute right-12 bottom-14 z-20 bg-card border border-border rounded-xl shadow-lg p-3 grid grid-cols-8 gap-2 w-72">
                      {EMOJI_LIST.map((emoji, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => { setCommentText(prev => prev + emoji); setShowEmojiPicker(false); }}
                          className="text-xl hover:scale-125 transition-transform p-1 text-center"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* GIF Popover */}
                  {showGifPicker && (
                    <div className="absolute right-12 bottom-14 z-20 bg-card border border-border rounded-xl shadow-lg p-3 grid grid-cols-2 gap-2 w-72">
                      {GIF_LIST.map((gif) => (
                        <button
                          key={gif.id}
                          type="button"
                          onClick={() => {
                            setCommentText(prev => prev + ` [GIF: ${gif.url}]`);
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
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
