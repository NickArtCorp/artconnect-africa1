import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import { useAuthStore, useLanguageStore, useReferenceStore, useSubscriptionStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Loader2, Check, Camera, Upload, Palette } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { getMediaUrl, sanitizeSafeExternalUrl, countWords, MAX_WORDS_LIMIT, translateSector, translateProfession, translateCatalogCategory, translateStructureType, formatCompressionSummary, formatBytes } from '@/lib/utils';

export default function Settings() {
  const { user, token, updateProfile, uploadAvatar } = useAuthStore();
  const { storage } = useSubscriptionStore();
  const { countries, sectors, domains, metiers, fetchReferenceData } = useReferenceStore();
  const { language, t } = useLanguageStore();
  const isFrench = language === 'fr' || t.common?.isFrench;
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef(null);
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    country: '',
    city: '',
    subregion: '',
    sector: '',
    domain: '',
    profession: '',
    metier: '',
    bio: '',
    additional_info: '',
    website: '',
    reference_person_name: '',
    reference_person_email: '',
    phone: '',
    address: '',
    professional_type: ''
  });

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    if (!user) return;
    fetchReferenceData();
    const popularDiaspora = ["France", "Belgique", "Canada", "États-Unis", "Royaume-Uni", "Allemagne", "Suisse", "Italie", "Espagne"];
    const isPopular = popularDiaspora.includes(user.diaspora_country || '');
    setFormData({
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      country: user.country || '',
      country_origin: user.country_origin || '',
      diaspora_country: user.diaspora_country ? (isPopular ? user.diaspora_country : 'Autre') : '',
      custom_diaspora_country: user.diaspora_country ? (isPopular ? '' : user.diaspora_country) : '',
      city: user.city || '',
      subregion: user.subregion || '',
      sector: user.sector || user.domain || '',
      domain: user.domain || user.sector || '',
      profession: user.profession || user.metier || '',
      metier: user.metier || user.profession || '',
      bio: user.bio || '',
      additional_info: user.additional_info || '',
      website: user.website || '',
      reference_person_name: user.reference_person_name || '',
      reference_person_email: user.reference_person_email || '',
      phone: user.phone || '',
      address: user.address || '',
      professional_type: user.professional_type || ''
    });
  }, [token, user, navigate, fetchReferenceData]);

  const handleChange = (e) => {
    const value = (e.target.name === 'reference_person_email') 
      ? e.target.value.toLowerCase() 
      : e.target.value;
    setFormData({ ...formData, [e.target.name]: value });
  };

  const handleCountryChange = (value) => {
    const country = countries.find(c => c.name === value);
    setFormData({ 
      ...formData, 
      country: value,
      subregion: country?.subregion || ''
    });
  };

  const handleDomainChange = (value) => {
    setFormData({ ...formData, domain: value, sector: value, profession: '', metier: '' });
  };

  const handleProfessionChange = (value) => {
    setFormData({ ...formData, profession: value, metier: value });
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];
    const validExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif'];
    const lowerName = (file.name || '').toLowerCase();
    const mime = (file.type || '').toLowerCase().split(';')[0].trim();

    if (!validExts.some(ext => lowerName.endsWith(ext)) || (mime && mime !== 'application/octet-stream' && !validTypes.includes(mime))) {
      toast.error(t.settings.invalidFileType || "Invalid file type");
      e.target.value = '';
      return;
    }

    const maxImageBytes = storage?.limits?.max_image_upload_bytes || user?.storage_usage?.limits?.max_image_upload_bytes || 10 * 1024 * 1024;
    if (file.size > maxImageBytes) {
      toast.error(
        isFrench
          ? `Image trop volumineuse (${formatBytes(file.size, true)}). Limite avant compression : ${formatBytes(maxImageBytes, true)}.`
          : `Image too large (${formatBytes(file.size, false)}). Pre-compression limit: ${formatBytes(maxImageBytes, false)}.`
      );
      e.target.value = '';
      return;
    }

    setUploadingAvatar(true);
    const result = await uploadAvatar(file);
    setUploadingAvatar(false);
    e.target.value = '';

    if (result.success) {
      const compText = formatCompressionSummary(result.compression, isFrench);
      toast.success(compText ? `${t.settings.photoUpdated} (${compText})` : t.settings.photoUpdated, { duration: 6000 });
    } else {
      toast.error(result.error || t.settings.uploadFailed);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.phone?.trim()) {
      toast.error(t.common?.isFrench ? "Le numéro de téléphone est obligatoire." : "Phone number is required.");
      return;
    }
    if (!formData.address?.trim()) {
      toast.error(t.common?.isFrench ? "L'adresse est obligatoire." : "Address is required.");
      return;
    }
    const isOrg = user.role === 'partenaire' || user.role === 'personne_morale' || (user.role === 'visitor' && user.visitor_type === 'organisation');
    if (isOrg && !formData.bio?.trim()) {
      toast.error(t.common?.isFrench ? "La présentation de l'organisation est obligatoire." : "Organization presentation is required.");
      return;
    }
    if (countWords(formData.bio) > MAX_WORDS_LIMIT) {
      toast.error(t.common?.isFrench ? "La présentation ne peut pas dépasser 200 mots." : "Presentation cannot exceed 200 words.");
      return;
    }

    const rawWebsite = (formData.website || '').trim();
    const safeWebsite = rawWebsite ? sanitizeSafeExternalUrl(rawWebsite) : '';
    if (rawWebsite && !safeWebsite) {
      toast.error(t.common?.isFrench ? "URL du site web invalide (http:// ou https:// uniquement)." : "Invalid website URL (http:// or https:// only).");
      return;
    }

    setSaving(true);
    
    const finalDiasporaCountry = formData.country === 'Diaspora'
      ? (formData.diaspora_country === 'Autre' ? formData.custom_diaspora_country : formData.diaspora_country)
      : '';

    // Only send fields that have actually changed or are not empty
    const changedData = {};
    const fieldsToCompare = {
      ...formData,
      website: safeWebsite || '',
      diaspora_country: finalDiasporaCountry
    };
    if (user.role === 'personne_morale') {
      fieldsToCompare.country_origin = null;
    }
    delete fieldsToCompare.custom_diaspora_country;

    Object.keys(fieldsToCompare).forEach(key => {
      // If the value in fieldsToCompare is different from the value in the user object
      if (fieldsToCompare[key] !== (user[key] || '')) {
        // Special handling for reference person fields to allow nulls
        if (key === 'reference_person_email' || key === 'reference_person_name') {
          changedData[key] = fieldsToCompare[key] || null;
        } else {
          changedData[key] = fieldsToCompare[key];
        }
      }
    });

    // If no changes, don't bother the server
    if (Object.keys(changedData).length === 0) {
      setSaving(false);
      toast.info(t.common.noChanges || 'No changes to save');
      return;
    }

    const result = await updateProfile(changedData);
    setSaving(false);

    if (result.success) {
      toast.success(t.settings.profileUpdated);
    } else {
      toast.error(result.error || t.settings.updateFailed);
    }
  };

  if (!user) return null;

  const fullName = `${formData.first_name} ${formData.last_name}`;
  const initials = `${formData.first_name?.[0] || ''}${formData.last_name?.[0] || ''}`.toUpperCase();
  const domainOptions = sectors && sectors.length > 0
    ? sectors
    : (Array.isArray(domains) ? domains.map((d) => ({ name: d, name_fr: d, categories: [], metiers: metiers[d] || [] })) : []);
  const selectedDomainKey = formData.domain || formData.sector;
  const matchedDomainObj = domainOptions.find(
    (s) => s.name_fr === selectedDomainKey || s.name === selectedDomainKey
  );
  const currentMetiers = matchedDomainObj?.metiers?.length
    ? matchedDomainObj.metiers
    : (selectedDomainKey ? (metiers[selectedDomainKey] || []) : []);
  const avatarUrl = getMediaUrl(user.avatar);

  return (
    <div className="min-h-screen pt-24 pb-16 px-4 md:px-8">
      <div className="max-w-2xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <span className="text-xs uppercase tracking-[0.3em] text-primary font-semibold">
            {t.settings.title}
          </span>
          <h1 className="text-4xl font-bold tracking-tight mt-2 mb-8">
            {t.profile.editProfile}
          </h1>

          <form onSubmit={handleSubmit} className="space-y-6 bg-card p-8 rounded-2xl border border-border/50" data-testid="settings-form">
            {/* Avatar Upload */}
            <div className="flex flex-col items-center gap-4">
              <div className="relative group">
                <Avatar className="w-32 h-32 border-4 border-primary/20">
                  <AvatarImage src={avatarUrl} alt={fullName} />
                  <AvatarFallback className="text-3xl bg-primary/10">{initials}</AvatarFallback>
                </Avatar>
                
                {/* Upload overlay */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  data-testid="avatar-upload-button"
                >
                  {uploadingAvatar ? (
                    <Loader2 className="w-8 h-8 text-white animate-spin" />
                  ) : (
                    <Camera className="w-8 h-8 text-white" />
                  )}
                </button>
                
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleAvatarUpload}
                  accept="image/jpeg,image/jpg,image/png,image/gif,image/webp,image/avif,.jpg,.jpeg,.png,.gif,.webp,.avif"
                  className="hidden"
                />
              </div>
              
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="rounded-full gap-2"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                {t.settings.changePhoto}
              </Button>
              
              <p className="text-xs text-muted-foreground text-center">
                JPG, PNG, GIF, WebP ou AVIF • Compression WebP automatique à l’envoi
              </p>
            </div>

            {/* Name row */}
            {user.role !== 'partenaire' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="first_name">{t.auth.firstName}</Label>
                  <Input
                    id="first_name"
                    name="first_name"
                    value={formData.first_name}
                    onChange={handleChange}
                    data-testid="settings-firstname"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="last_name">{t.auth.lastName}</Label>
                  <Input
                    id="last_name"
                    name="last_name"
                    value={formData.last_name}
                    onChange={handleChange}
                    data-testid="settings-lastname"
                  />
                </div>
              </div>
            )}

            {/* Country / Residence and Origin */}
            <div className={user.role === 'personne_morale' ? "space-y-2" : "grid grid-cols-1 md:grid-cols-2 gap-4"}>
              {/* Country */}
              <div className="space-y-2">
                <Label>
                  {user.role === 'personne_morale' 
                    ? `${t.auth.country || 'Pays'} *`
                    : (t.auth.countryResidence || 'Pays de résidence actuel')}
                </Label>
                <Select value={formData.country || undefined} onValueChange={handleCountryChange}>
                  <SelectTrigger data-testid="settings-country">
                    <SelectValue placeholder={t.auth.selectCountry} />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {countries.map((c) => (
                      <SelectItem key={c.name} value={c.name}>
                        {t.common.isFrench ? (c.name_fr || c.name) : c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {formData.subregion && (
                  <p className="text-sm text-muted-foreground">
                    {t.auth.subregion}: {subregionLabel(formData.subregion, language)}
                  </p>
                )}
              </div>

              {/* Country of Origin - hidden for personne_morale */}
              {user.role !== 'personne_morale' && (
                <div className="space-y-2">
                  <Label>{t.auth.countryOrigin || "Pays d'origine"}</Label>
                  <Select value={formData.country_origin || undefined} onValueChange={(value) => setFormData({ ...formData, country_origin: value })}>
                    <SelectTrigger>
                      <SelectValue placeholder={t.auth.selectCountryOrigin || "Sélectionnez le pays d'origine"} />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {countries.filter(c => c.name !== 'Diaspora').map((c) => (
                        <SelectItem key={c.name} value={c.name}>
                          {t.common.isFrench ? (c.name_fr || c.name) : c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* Diaspora Country field */}
            {formData.country === 'Diaspora' && (
              <div className="p-4 bg-secondary/30 border border-border/50 rounded-xl space-y-4">
                <div className="space-y-2">
                  <Label>{t.auth.diasporaCountry || 'Pays étranger de résidence'}</Label>
                  <Select value={formData.diaspora_country || undefined} onValueChange={(v) => setFormData({ ...formData, diaspora_country: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder={t.common.isFrench ? "Sélectionnez le pays étranger" : "Select foreign country"} />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {["France", "Belgique", "Canada", "États-Unis", "Royaume-Uni", "Allemagne", "Suisse", "Italie", "Espagne", "Autre"].map(c => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {formData.diaspora_country === 'Autre' && (
                  <div className="space-y-2">
                    <Label>{t.common.isFrench ? "Saisissez le nom du pays" : "Enter country name"}</Label>
                    <Input 
                      name="custom_diaspora_country" 
                      value={formData.custom_diaspora_country || ''} 
                      onChange={(e) => setFormData({ ...formData, custom_diaspora_country: e.target.value })} 
                      placeholder="Ex: Luxembourg"
                    />
                  </div>
                )}
              </div>
            )}

            {/* City */}
            <div className="space-y-2">
              <Label htmlFor="city">{t.auth.city}</Label>
              <Input
                id="city"
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder={t.auth.city}
              />
            </div>

            {/* Sector & Domain */}
            {user.role === 'personne_morale' && (
              <div className="space-y-2">
                <Label>{t.auth.structureType || t.auth.professionalType || 'Type de structure'}</Label>
                <Select 
                  value={formData.professional_type || undefined} 
                  onValueChange={(v) => setFormData({...formData, professional_type: v})}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t.auth.structureType || t.auth.professionalType || 'Type de structure'} />
                  </SelectTrigger>
                  <SelectContent>
                    {['Entreprise', 'Association', 'ONG', 'Media'].map((pt) => (
                      <SelectItem key={pt} value={pt}>
                        {translateStructureType(pt, language)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t.auth.domain || (isFrench ? 'Domaine artistique' : 'Artistic Domain')}</Label>
                <Select
                  value={matchedDomainObj ? (matchedDomainObj.name_fr || matchedDomainObj.name) : (selectedDomainKey || undefined)}
                  onValueChange={handleDomainChange}
                >
                  <SelectTrigger data-testid="settings-sector">
                    <SelectValue placeholder={t.auth.selectDomain || (isFrench ? 'Sélectionnez un domaine' : 'Select a domain')} />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {!matchedDomainObj && selectedDomainKey && (
                      <SelectItem value={selectedDomainKey}>
                        {translateSector(selectedDomainKey, sectors, language)}
                      </SelectItem>
                    )}
                    {domainOptions.map((s) => (
                      <SelectItem key={s.name_fr || s.name} value={s.name_fr || s.name}>
                        {translateSector(s.name_fr || s.name, domainOptions, language)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t.auth.profession || (isFrench ? 'Métier' : 'Profession / Trade')}</Label>
                <Select 
                  value={formData.profession || formData.metier || undefined} 
                  onValueChange={handleProfessionChange}
                  disabled={!selectedDomainKey}
                >
                  <SelectTrigger data-testid="settings-domain">
                    <SelectValue placeholder={t.auth.selectProfession || (isFrench ? 'Sélectionnez un métier' : 'Select a profession')} />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {(formData.profession || formData.metier) && !currentMetiers.includes(formData.profession || formData.metier) && (
                      <SelectItem value={formData.profession || formData.metier}>
                        {translateProfession(formData.profession || formData.metier, language)}
                      </SelectItem>
                    )}
                    {matchedDomainObj?.categories?.length > 0 ? (
                      matchedDomainObj.categories.map((cat) => (
                        <SelectGroup key={cat.name}>
                          <SelectLabel className="text-primary text-xs uppercase tracking-wider">
                            {translateCatalogCategory(cat.name_fr || cat.name, language)}
                          </SelectLabel>
                          {cat.metiers.map((m) => (
                            <SelectItem key={`${cat.name}-${m}`} value={m}>{translateProfession(m, language)}</SelectItem>
                          ))}
                        </SelectGroup>
                      ))
                    ) : (
                      currentMetiers.map((m) => (
                        <SelectItem key={m} value={m}>{translateProfession(m, language)}</SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Bio / Presentation */}
            {!(user.role === 'visitor' && user.visitor_type === 'individual') && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <Label htmlFor="bio">
                    {user.role === 'partenaire' || user.role === 'personne_morale' || (user.role === 'visitor' && user.visitor_type === 'organisation')
                      ? `${t.auth.presentationOrg} *`
                      : (user.profile_tag === 'artist' ? t.auth.biographyArtist : t.auth.presentationIndividual)}
                  </Label>
                  <span className={`text-xs font-medium ${countWords(formData.bio) > MAX_WORDS_LIMIT ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {countWords(formData.bio)} / {MAX_WORDS_LIMIT} {t.auth.words || 'mots'}
                  </span>
                </div>
                <Textarea
                  id="bio"
                  name="bio"
                  value={formData.bio}
                  onChange={handleChange}
                  rows={6}
                  data-testid="settings-bio"
                  placeholder={user.profile_tag === 'artist' ? t.auth.bioPlaceholder : (t.auth.presentationIndividual + '...')}
                />
                {countWords(formData.bio) > MAX_WORDS_LIMIT && (
                  <p className="text-xs text-destructive font-medium mt-1">
                    {t.common?.isFrench ? "La présentation ne peut pas dépasser 200 mots." : "Presentation cannot exceed 200 words."}
                  </p>
                )}
              </div>
            )}

            {/* Additional Info */}
            <div className="space-y-2">
              <Label htmlFor="additional_info">{t.auth.additionalInfo}</Label>
              <Textarea
                id="additional_info"
                name="additional_info"
                value={formData.additional_info}
                onChange={handleChange}
                rows={2}
                data-testid="settings-additional"
              />
            </div>

            {/* Website */}
            <div className="space-y-2">
              <Label htmlFor="website">{t.auth.website}</Label>
              <Input
                id="website"
                name="website"
                value={formData.website}
                onChange={handleChange}
                placeholder="https://..."
                data-testid="settings-website"
              />
            </div>

            {/* Phone */}
            <div className="space-y-2">
              <Label htmlFor="phone">{t.auth.phone} *</Label>
              <Input
                id="phone"
                name="phone"
                type="tel"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+1 (555) 000-0000"
                required
              />
            </div>

            {/* Address */}
            <div className="space-y-2">
              <Label htmlFor="address">{t.auth.address} *</Label>
              <Textarea
                id="address"
                name="address"
                value={formData.address}
                onChange={handleChange}
                rows={2}
                placeholder={t.auth.addressPlaceholder}
                required
              />
            </div>

            {/* Contact Person */}
            {user.role === 'personne_physique' && (
              <div className="p-4 bg-secondary/50 border border-secondary/30 rounded-xl text-sm space-y-4">
                <p className="text-muted-foreground font-medium">{t.auth.contactPersonInfo}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="reference_person_name">{t.auth.contactPersonName}</Label>
                    <Input
                      id="reference_person_name"
                      name="reference_person_name"
                      value={formData.reference_person_name}
                      onChange={handleChange}
                      placeholder="Ex: Jean Dupont"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reference_person_email">{t.auth.contactPersonEmail}</Label>
                    <Input
                      id="reference_person_email"
                      name="reference_person_email"
                      type="email"
                      value={formData.reference_person_email}
                      onChange={handleChange}
                      placeholder="contact@example.com"
                    />
                  </div>
                </div>
              </div>
            )}

            {(user.role === 'partenaire' || user.role === 'personne_morale') && user.partner_code && (
              <div className="p-4 bg-primary/10 border border-primary/20 rounded-xl text-sm space-y-2">
                <p className="font-semibold text-primary flex items-center gap-2">
                  <Palette className="w-4 h-4" />
                  {t.auth.partnerCode || 'Code Partenaire'}
                </p>
                <p className="text-muted-foreground">
                  {t.auth.partnerCodeInfo || 'Utilisez ce code pour vous connecter via l\'accès institutionnel :'}
                </p>
                <code className="block p-2 bg-background rounded border border-primary/20 font-mono text-center text-lg tracking-wider text-primary">
                  {user.partner_code}
                </code>
              </div>
            )}

            <div className="flex gap-4">
              <Button
                type="submit"
                className="rounded-full px-8"
                disabled={saving}
                data-testid="settings-save"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {t.settings.saving}
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 mr-2" />
                    {t.common.save}
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="rounded-full"
                onClick={() => navigate('/dashboard')}
                data-testid="settings-cancel"
              >
                {t.common.cancel}
              </Button>
            </div>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
