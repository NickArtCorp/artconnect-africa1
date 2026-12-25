export function getUserGamification(user) {
  if (!user) return null;

  const role = user.role || 'personne_physique';
  const isAdmin = role === 'admin';
  const isVisitor = role === 'visitor';
  const isPartner = role === 'partenaire';
  const isOrgVisitor = isVisitor && user.visitor_type === 'organisation';
  const isIndividualVisitor = isVisitor && !isOrgVisitor;

  const bioText = typeof user.bio === 'string' ? user.bio.trim() : '';
  const hasBio = bioText.length >= 15;
  const hasAvatar = Boolean(user.avatar && !String(user.avatar).includes('api.dicebear.com'));
  const portfolio = user.portfolio || {};
  const portfolioCount =
    (Array.isArray(portfolio.images) ? portfolio.images.length : 0) +
    (Array.isArray(portfolio.videos) ? portfolio.videos.length : 0) +
    (Array.isArray(portfolio.documents) ? portfolio.documents.length : 0);
  const hasPortfolio = portfolioCount > 0;
  const hasWebsiteOrInfo = Boolean(
    (typeof user.website === 'string' && user.website.trim()) ||
    (typeof user.additional_info === 'string' && user.additional_info.trim())
  );

  // Use server gamification as base if present, and keep local live checks synchronized
  const serverActions = Array.isArray(user.gamification?.actions) ? user.gamification.actions : null;
  const serverActionMap = new Map((serverActions || []).map((a) => [a.id, a]));

  const needsBio = !isAdmin && !isIndividualVisitor;
  const needsPortfolio = !isAdmin && !isVisitor && !isPartner;

  const actions = [];

  if (needsBio) {
    actions.push({
      id: 'write_bio',
      title_fr: 'Rédiger votre présentation',
      title_en: 'Write your presentation',
      description_fr: 'Présentez votre parcours, vos œuvres ou votre structure (200 mots max) dans votre espace individuel.',
      description_en: 'Introduce your background, works, or organization (up to 200 words) in your personal space.',
      xp: 100,
      completed: hasBio,
      required_to_unlock: true,
      action_url: '/dashboard#presentation',
      cta_fr: 'Rédiger ma présentation',
      cta_en: 'Write presentation',
      category: 'core'
    });
  }

  actions.push({
    id: 'upload_avatar',
    title_fr: 'Ajouter votre photo de profil',
    title_en: 'Add your profile photo',
    description_fr: 'Importez une photo de profil ou un logo officiel pour personnaliser votre identité.',
    description_en: 'Upload a profile photo or official logo to personalize your identity.',
    xp: 75,
    completed: hasAvatar,
    required_to_unlock: !isAdmin,
    action_url: '/dashboard#avatar',
    cta_fr: 'Ajouter une photo',
    cta_en: 'Upload photo',
    category: 'core'
  });

  if (needsPortfolio) {
    actions.push({
      id: 'add_portfolio_item',
      title_fr: 'Publier votre première création / média',
      title_en: 'Publish your first creation / media',
      description_fr: 'Ajoutez au moins une image, vidéo ou document dans votre galerie pour enrichir votre vitrine.',
      description_en: 'Add at least one image, video, or document to your gallery to showcase your work.',
      xp: 125,
      completed: hasPortfolio,
      required_to_unlock: true,
      action_url: '/dashboard#gallery',
      cta_fr: 'Ajouter à la galerie',
      cta_en: 'Add to gallery',
      category: 'core'
    });
  }

  actions.push({
    id: 'add_website_or_info',
    title_fr: 'Compléter vos liens et infos complémentaires',
    title_en: 'Add website or additional info',
    description_fr: 'Ajoutez un site web ou des précisions complémentaires dans vos paramètres.',
    description_en: 'Add a website or additional details in your profile settings.',
    xp: 50,
    completed: hasWebsiteOrInfo,
    required_to_unlock: false,
    action_url: '/settings',
    cta_fr: 'Compléter mes infos',
    cta_en: 'Complete info',
    category: 'growth'
  });

  if (!isVisitor && !isPartner) {
    actions.push({
      id: 'publish_post',
      title_fr: 'Publier dans le Fil Communauté',
      title_en: 'Publish in Community Feed',
      description_fr: 'Partagez une actualité, une réflexion ou une œuvre avec les membres du réseau.',
      description_en: 'Share news, thoughts, or a creation with network members.',
      xp: 100,
      completed: Boolean(serverActionMap.get('publish_post')?.completed),
      required_to_unlock: false,
      action_url: '/feed',
      cta_fr: 'Aller au Fil',
      cta_en: 'Go to Feed',
      category: 'growth'
    });

    actions.push({
      id: 'join_or_create_project',
      title_fr: 'Lancer ou rejoindre un projet',
      title_en: 'Create or join a project',
      description_fr: 'Proposez une collaboration ou postulez à un projet culturel.',
      description_en: 'Launch a collaboration or apply to a cultural project.',
      xp: 100,
      completed: Boolean(serverActionMap.get('join_or_create_project')?.completed),
      required_to_unlock: false,
      action_url: '/projects',
      cta_fr: 'Explorer les projets',
      cta_en: 'Explore projects',
      category: 'growth'
    });
  }

  actions.push({
    id: 'send_message',
    title_fr: 'Démarrer une conversation',
    title_en: 'Start a conversation',
    description_fr: 'Envoyez un premier message à un membre ou un partenaire via la messagerie.',
    description_en: 'Send a first message to a member or partner via messaging.',
    xp: 50,
    completed: Boolean(serverActionMap.get('send_message')?.completed),
    required_to_unlock: false,
    action_url: '/messages',
    cta_fr: 'Ouvrir la messagerie',
    cta_en: 'Open messages',
    category: 'growth'
  });

  const requiredActions = actions.filter((a) => a.required_to_unlock);
  const requiredCompleted = requiredActions.filter((a) => a.completed).length;
  const isUnlocked = isAdmin || requiredActions.every((a) => a.completed);

  const xp = actions.reduce((sum, a) => sum + (a.completed ? a.xp : 0), 0);
  const maxXp = actions.reduce((sum, a) => sum + a.xp, 0) || 100;
  const completionPercent = Math.round((actions.filter((a) => a.completed).length / Math.max(actions.length, 1)) * 100);

  let level = 1;
  let level_name_fr = 'Nouveau Membre';
  let level_name_en = 'New Member';
  if (xp >= 500) {
    level = 5;
    level_name_fr = 'Pionnier ArtConnect';
    level_name_en = 'ArtConnect Pioneer';
  } else if (xp >= 350) {
    level = 4;
    level_name_fr = 'Ambassadeur Culturel';
    level_name_en = 'Cultural Ambassador';
  } else if (isUnlocked && xp >= 200) {
    level = 3;
    level_name_fr = 'Membre Confirmé';
    level_name_en = 'Verified Contributor';
  } else if (xp >= 75) {
    level = 2;
    level_name_fr = 'Profil en Progression';
    level_name_en = 'Rising Profile';
  }

  const nextAction =
    requiredActions.find((a) => !a.completed) ||
    actions.find((a) => !a.completed) ||
    null;

  return {
    xp,
    max_xp: maxXp,
    level,
    level_name_fr,
    level_name_en,
    completion_percent: completionPercent,
    required_completed_count: requiredCompleted,
    required_total_count: requiredActions.length,
    is_unlocked: isUnlocked,
    locked_sections: isUnlocked ? [] : ['feed', 'messages', 'projects', 'statistics'],
    next_action: nextAction,
    actions
  };
}

export function isSectionLockedForUser(user, sectionKey) {
  if (!user || user.role === 'admin') return false;
  if (user.approval_status !== 'approved') return false;
  const gamification = getUserGamification(user);
  if (!gamification || gamification.is_unlocked) return false;
  return gamification.locked_sections.includes(sectionKey);
}
