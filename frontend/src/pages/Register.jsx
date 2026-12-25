import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import { useAuthStore, useLanguageStore, useReferenceStore } from '@/store';
import { countWords, MAX_WORDS_LIMIT, sanitizeSafeExternalUrl, translateSector, translateProfession, translateCatalogCategory, translateStructureType } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Palette, Building2, Users, CheckCircle, Mail } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';

import {
  INCOME_BRACKETS,
  TURNOVER_BRACKETS,
  AGE_BRACKETS,
  SUPPORTED_CURRENCIES,
  getCurrencyMeta,
  getDefaultCurrencyForCountry,
  formatBracketLabel
} from '@/lib/financialBrackets';

const MEDIA_PROFESSIONS = [
  "Journaliste",
  "Animateur / Présentateur",
  "Chroniqueur",
  "Rédacteur / Rédactrice",
  "Réalisateur TV / Radio",
  "Technicien média",
  "Photographe de presse",
  "Critique culturel"
];

function PersonnePhysiqueForm({ onSuccess }) {
  const { language, t } = useLanguageStore();
  const { countries, sectors, domains, metiers, genders, incomeBrackets, ageBrackets, currencies, fetchReferenceData } = useReferenceStore();
  const { register, isLoading, error } = useAuthStore();
  const isFrench = language === 'fr' || t.common?.isFrench;
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [formData, setFormData] = useState({
    email: '', password: '', password_confirm: '', first_name: '', last_name: '',
    country: '', country_origin: '', diaspora_country: '', custom_diaspora_country: '', city: '', subregion: '', gender: '', 
    domain: '', profession: '', domains: [], professions: [],
    bio: '', additional_info: '', role: 'personne_physique',
    profile_tag: 'artist', age_bracket: '', declared_currency: 'USD', income_bracket: '', reference_person_name: '', reference_person_email: '',
    phone: '', address: '', website: '', referral_partner_code: ''
  });

  const wordLimit = MAX_WORDS_LIMIT;

  useEffect(() => { fetchReferenceData(); }, [fetchReferenceData]);

  const domainOptions = sectors && sectors.length > 0
    ? sectors
    : (Array.isArray(domains) ? domains.map((d) => ({ name: d, name_fr: d, categories: [], metiers: metiers[d] || [] })) : []);
  const selectedDomainObj = domainOptions.find(
    (s) => s.name_fr === formData.domain || s.name === formData.domain
  );
  const availableMetiers = selectedDomainObj?.metiers?.length
    ? selectedDomainObj.metiers
    : (formData.domain ? (metiers[formData.domain] || []) : []);

  const handleChange = (e) => {
    const value = (e.target.name === 'email' || e.target.name === 'reference_person_email') 
      ? e.target.value.toLowerCase() 
      : e.target.value;
    setFormData({ ...formData, [e.target.name]: value });
  };

  const handleCountryChange = (value) => {
    const country = countries.find(c => c.name === value);
    setFormData((prev) => ({
      ...prev,
      country: value,
      subregion: country?.subregion || '',
      declared_currency: currencyTouched ? prev.declared_currency : getDefaultCurrencyForCountry(value)
    }));
  };

  const handleDomainChange = (value) =>
    setFormData({ ...formData, domain: value, profession: '' });

  const handleProfileTagChange = (value) => {
    setFormData({ ...formData, profile_tag: value, domain: '', profession: '', domains: [], professions: [] });
  };

  const toggleDomain = (domainName) => {
    const current = formData.domains || [];
    if (current.includes(domainName)) {
      setFormData({ ...formData, domains: current.filter(d => d !== domainName), professions: [] });
    } else {
      setFormData({ ...formData, domains: [...current, domainName] });
    }
  };

  const toggleProfessionalProfession = (profName) => {
    const current = formData.professions || [];
    if (current.includes(profName)) {
      setFormData({ ...formData, professions: current.filter(p => p !== profName) });
    } else {
      if (current.length >= 3) {
        toast.error(isFrench ? 'Vous pouvez sélectionner au maximum 3 métiers de prédilection.' : 'You can select a maximum of 3 preferred professions.');
        return;
      }
      setFormData({ ...formData, professions: [...current, profName] });
    }
  };

  const toggleMediaProfession = (profName) => {
    const current = formData.professions || [];
    if (current.includes(profName)) {
      setFormData({ ...formData, professions: current.filter(p => p !== profName) });
    } else {
      setFormData({ ...formData, professions: [...current, profName] });
    }
  };

  const selectedDomainObjs = domainOptions.filter(s => (formData.domains || []).includes(s.name_fr || s.name));
  const aggregatedProfessionalMetiers = [];
  if (selectedDomainObjs.length > 0) {
    selectedDomainObjs.forEach(dom => {
      if (dom.categories?.length > 0) {
        dom.categories.forEach(cat => {
          cat.metiers?.forEach(m => {
            if (!aggregatedProfessionalMetiers.includes(m)) aggregatedProfessionalMetiers.push(m);
          });
        });
      } else if (metiers[dom.name] || metiers[dom.name_fr]) {
        (metiers[dom.name] || metiers[dom.name_fr]).forEach(m => {
          if (!aggregatedProfessionalMetiers.includes(m)) aggregatedProfessionalMetiers.push(m);
        });
      }
    });
  } else {
    Object.values(metiers).forEach(list => {
      if (Array.isArray(list)) {
        list.forEach(m => {
          if (!aggregatedProfessionalMetiers.includes(m)) aggregatedProfessionalMetiers.push(m);
        });
      }
    });
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.phone?.trim() || !formData.address?.trim()) {
      return;
    }
    if (!formData.age_bracket) {
      toast.error(isFrench ? 'Veuillez sélectionner une tranche d’âge.' : 'Please select an age bracket.');
      return;
    }
    if (!formData.income_bracket) {
      toast.error(isFrench ? 'Veuillez sélectionner une tranche de revenu annuel.' : 'Please select an annual income bracket.');
      return;
    }
    if (formData.password !== formData.password_confirm) {
      toast.error(t.common?.isFrench ? 'Les mots de passe ne correspondent pas.' : 'Passwords do not match.');
      return;
    }
    if (!formData.password || formData.password.length < 8) {
      toast.error(isFrench ? 'Le mot de passe doit contenir au moins 8 caractères.' : 'Password must be at least 8 characters.');
      return;
    }
    if (countWords(formData.bio) > wordLimit) {
      return;
    }

    let finalDomains = formData.profile_tag === 'artist' ? [formData.domain].filter(Boolean) : (formData.domains || []);
    let finalProfessions = formData.profile_tag === 'artist' ? [formData.profession].filter(Boolean) : (formData.professions || []);

    if (formData.profile_tag === 'artist') {
      if (!formData.domain || !formData.profession) {
        toast.error(isFrench ? 'Veuillez sélectionner un domaine et un métier.' : 'Please select a domain and profession.');
        return;
      }
    } else if (formData.profile_tag === 'professional') {
      if (finalDomains.length === 0) {
        toast.error(isFrench ? 'Veuillez sélectionner au moins un domaine.' : 'Please select at least one domain.');
        return;
      }
      if (finalProfessions.length === 0 || finalProfessions.length > 3) {
        toast.error(isFrench ? 'Veuillez choisir entre 1 et 3 métiers de prédilection.' : 'Please choose between 1 and 3 preferred professions.');
        return;
      }
    } else if (formData.profile_tag === 'media') {
      if (finalDomains.length === 0) {
        toast.error(isFrench ? 'Veuillez sélectionner au moins un domaine.' : 'Please select at least one domain.');
        return;
      }
      if (finalProfessions.length === 0) {
        toast.error(isFrench ? 'Veuillez sélectionner au moins un métier média.' : 'Please select at least one media profession.');
        return;
      }
    }

    let safeWebsite = '';
    if (formData.website?.trim()) {
      const validated = sanitizeSafeExternalUrl(formData.website.trim());
      if (!validated) {
        toast.error(isFrench ? 'URL du site web invalide (http:// ou https:// uniquement).' : 'Invalid website URL (http:// or https:// only).');
        return;
      }
      safeWebsite = validated;
    }
    const finalDiasporaCountry = formData.country === 'Diaspora' 
      ? (formData.diaspora_country === 'Autre' ? formData.custom_diaspora_country : formData.diaspora_country)
      : '';
    const cleanedData = { 
      ...formData,
      website: safeWebsite,
      sector: finalDomains.join(', '),
      domain: finalDomains[0] || '',
      domains: finalDomains,
      profession: finalProfessions[0] || '',
      professions: finalProfessions,
      metier: finalProfessions.join(', '),
      diaspora_country: finalDiasporaCountry
    };
    const result = await register(cleanedData);
    if (result.success) onSuccess('personne_physique');
    else toast.error(result.error || "L'inscription n'a pas pu être finalisée.");
  };

  const currentWordCount = countWords(formData.bio);

  return (
    <form onSubmit={handleSubmit} className="space-y-5 bg-card p-8 rounded-2xl border border-border/50">
      {error && <div className="p-4 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.firstName} *</Label>
          <Input name="first_name" value={formData.first_name} onChange={handleChange} required />
        </div>
        <div className="space-y-2">
          <Label>{t.auth.lastName} *</Label>
          <Input name="last_name" value={formData.last_name} onChange={handleChange} required />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.email} *</Label>
          <Input name="email" type="email" value={formData.email} onChange={handleChange} required />
        </div>
        <div className="space-y-2">
          <Label>{t.auth.password} *</Label>
          <PasswordInput name="password" value={formData.password} onChange={handleChange} required minLength={8} />
        </div>
        <div className="space-y-2">
          <Label>{t.common?.isFrench ? 'Confirmer le mot de passe' : 'Confirm password'} *</Label>
          <PasswordInput name="password_confirm" value={formData.password_confirm || ''} onChange={handleChange} required minLength={8} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.countryResidence || 'Pays de résidence'} *</Label>
          <Select value={formData.country || undefined} onValueChange={handleCountryChange}>
            <SelectTrigger><SelectValue placeholder={t.auth.selectCountry} /></SelectTrigger>
            <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
              {countries.map((c) => (
                <SelectItem key={c.name} value={c.name}>{t.common.isFrench ? (c.name_fr || c.name) : c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>{t.auth.countryOrigin || "Pays d'origine"} *</Label>
          <Select value={formData.country_origin || undefined} onValueChange={(value) => setFormData({ ...formData, country_origin: value })}>
            <SelectTrigger><SelectValue placeholder={t.auth.selectCountryOrigin || "Sélectionnez le pays d'origine"} /></SelectTrigger>
            <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
              {countries.filter(c => c.name !== 'Diaspora').map((c) => (
                <SelectItem key={c.name} value={c.name}>{t.common.isFrench ? (c.name_fr || c.name) : c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {formData.country === 'Diaspora' && (
        <div className="p-4 bg-secondary/30 border border-border/50 rounded-xl space-y-4">
          <div className="space-y-2">
            <Label>{t.auth.diasporaCountry || 'Pays étranger de résidence'} *</Label>
            <Select value={formData.diaspora_country || undefined} onValueChange={(v) => setFormData({ ...formData, diaspora_country: v })}>
              <SelectTrigger><SelectValue placeholder={t.common.isFrench ? "Sélectionnez le pays étranger" : "Select foreign country"} /></SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
                {["France", "Belgique", "Canada", "États-Unis", "Royaume-Uni", "Allemagne", "Suisse", "Italie", "Espagne", "Autre"].map(c => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {formData.diaspora_country === 'Autre' && (
            <div className="space-y-2">
              <Label>{t.common.isFrench ? "Saisissez le nom du pays" : "Enter country name"} *</Label>
              <Input 
                name="custom_diaspora_country" 
                value={formData.custom_diaspora_country || ''} 
                onChange={(e) => setFormData({ ...formData, custom_diaspora_country: e.target.value })} 
                placeholder="Ex: Luxembourg"
                required
              />
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.gender} *</Label>
          <Select value={formData.gender || undefined} onValueChange={(v) => setFormData({ ...formData, gender: v })}>
            <SelectTrigger><SelectValue placeholder={t.auth.selectGender} /></SelectTrigger>
            <SelectContent position="popper" sideOffset={4} className="z-[100]">
              {(genders && genders.length > 0 ? genders : ['Male', 'Female', 'Other']).map((g) => {
                const gValue = typeof g === 'string' ? g : g.name;
                const lowerG = String(gValue || '').toLowerCase();
                const gLabel = lowerG === 'female' || lowerG === 'women'
                  ? (t.discover?.women || t.statistics?.women || 'Female')
                  : (lowerG === 'male' || lowerG === 'men'
                    ? (t.discover?.men || t.statistics?.men || 'Male')
                    : (lowerG === 'other'
                      ? (t.discover?.other || 'Other')
                      : (isFrench ? (g.name_fr || g.name) : g.name)));
                return (
                  <SelectItem key={gValue} value={gValue}>{gLabel}</SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>{t.auth.city} *</Label>
          <Input name="city" value={formData.city} onChange={handleChange} placeholder={t.auth.city} required />
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t.auth.ageBracket || (isFrench ? 'Tranche d’âge' : 'Age Bracket')} *</Label>
        <Select
          value={formData.age_bracket || undefined}
          onValueChange={(value) => setFormData({ ...formData, age_bracket: value })}
          required
        >
          <SelectTrigger data-testid="register-age-bracket">
            <SelectValue placeholder={t.auth.selectAgeBracket || (isFrench ? 'Sélectionnez une tranche d’âge' : 'Select an age bracket')} />
          </SelectTrigger>
          <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
            {(ageBrackets && ageBrackets.length > 0 ? ageBrackets : AGE_BRACKETS).map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {isFrench ? b.label_fr : b.label_en}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {t.auth.agePrivacyNote || (isFrench
            ? 'Confidentiel : donnée par tranche uniquement pour les statistiques démographiques — jamais affichée sur votre profil.'
            : 'Confidential: collected by age bracket only for demographic statistics — never shown on your profile.')}
        </p>
      </div>

      {formData.subregion && (
        <div className="p-3 bg-secondary/50 rounded-lg text-sm">
          <span className="text-muted-foreground">{t.auth.subregion}: </span>
          <span className="font-medium">
            {subregionLabel(formData.subregion, t.common?.isFrench ? 'fr' : 'en')}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.domain || (isFrench ? 'Domaine' : 'Artistic Domain')} *</Label>
          <Select value={formData.domain || undefined} onValueChange={handleDomainChange}>
            <SelectTrigger><SelectValue placeholder={t.auth.selectDomain || (isFrench ? 'Sélectionnez un domaine' : 'Select a domain')} /></SelectTrigger>
            <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-72">
              {domainOptions.map((s) => (
                <SelectItem key={s.name_fr || s.name} value={s.name_fr || s.name}>
                  {translateSector(s.name_fr || s.name, domainOptions, language)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>{t.auth.profession || (isFrench ? 'Métier' : 'Profession / Trade')} *</Label>
          <Select
            value={formData.profession || undefined}
            onValueChange={(v) => setFormData({ ...formData, profession: v })}
            disabled={!formData.domain}
          >
            <SelectTrigger><SelectValue placeholder={t.auth.selectProfession || (isFrench ? 'Sélectionnez un métier' : 'Select a profession')} /></SelectTrigger>
            <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-72">
              {selectedDomainObj?.categories?.length > 0 ? (
                selectedDomainObj.categories.map((cat) => (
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
                availableMetiers.map((m) => (
                  <SelectItem key={m} value={m}>{translateProfession(m, language)}</SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
      </div>
      
      <div className="space-y-2">
        <Label>{t.auth.profileTag} *</Label>
        <Select 
          value={formData.profile_tag} 
          onValueChange={handleProfileTagChange}
          required
        >
          <SelectTrigger><SelectValue placeholder={t.auth.profileTag} /></SelectTrigger>
          <SelectContent position="popper" sideOffset={4} className="z-[100]">
            <SelectItem value="artist">{t.auth.artistTag}</SelectItem>
            <SelectItem value="professional">{t.auth.professionalTag}</SelectItem>
            <SelectItem value="media">{t.auth.mediaTag}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {formData.profile_tag === 'artist' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>{t.auth.domain || (isFrench ? 'Domaine' : 'Artistic Domain')} *</Label>
            <Select value={formData.domain || undefined} onValueChange={handleDomainChange}>
              <SelectTrigger><SelectValue placeholder={t.auth.selectDomain || (isFrench ? 'Sélectionnez un domaine' : 'Select a domain')} /></SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-72">
                {domainOptions.map((s) => (
                  <SelectItem key={s.name_fr || s.name} value={s.name_fr || s.name}>
                    {translateSector(s.name_fr || s.name, domainOptions, language)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>{t.auth.profession || (isFrench ? 'Métier' : 'Profession / Trade')} *</Label>
            <Select
              value={formData.profession || undefined}
              onValueChange={(v) => setFormData({ ...formData, profession: v })}
              disabled={!formData.domain}
            >
              <SelectTrigger><SelectValue placeholder={t.auth.selectProfession || (isFrench ? 'Sélectionnez un métier' : 'Select a profession')} /></SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-72">
                {selectedDomainObj?.categories?.length > 0 ? (
                  selectedDomainObj.categories.map((cat) => (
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
                  availableMetiers.map((m) => (
                    <SelectItem key={m} value={m}>{translateProfession(m, language)}</SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {formData.profile_tag === 'professional' && (
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <Label>{isFrench ? 'Domaines d’activité (plusieurs possibles)' : 'Domains (multiple allowed)'} *</Label>
              <span className="text-xs text-muted-foreground">
                {(formData.domains || []).length} {isFrench ? 'sélectionné(s)' : 'selected'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-3 border border-border/60 rounded-xl bg-secondary/10">
              {domainOptions.map((s) => {
                const name = s.name_fr || s.name;
                const isSelected = (formData.domains || []).includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleDomain(name)}
                    className={`text-left px-3 py-2 rounded-lg text-xs font-medium transition-all border ${
                      isSelected
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-card text-card-foreground border-border/50 hover:bg-muted/50'
                    }`}
                  >
                    {translateSector(name, domainOptions, language)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <Label>{isFrench ? 'Métiers de prédilection (3 maximum)' : 'Preferred Professions (maximum 3)'} *</Label>
              <span className="text-xs font-medium text-primary">
                {(formData.professions || []).length} / 3
              </span>
            </div>
            <div className="flex flex-wrap gap-2 max-h-56 overflow-y-auto p-3 border border-border/60 rounded-xl bg-secondary/10">
              {aggregatedProfessionalMetiers.length === 0 ? (
                <p className="text-xs text-muted-foreground p-2">
                  {isFrench ? 'Sélectionnez au moins un domaine ci-dessus pour afficher les métiers correspondants.' : 'Select at least one domain above to view corresponding professions.'}
                </p>
              ) : (
                aggregatedProfessionalMetiers.map((m) => {
                  const isSelected = (formData.professions || []).includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleProfessionalProfession(m)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
                        isSelected
                          ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                          : 'bg-card text-card-foreground border-border/50 hover:bg-muted/50'
                      }`}
                    >
                      {translateProfession(m, language)}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {formData.profile_tag === 'media' && (
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <Label>{isFrench ? 'Domaines couverts (plusieurs possibles)' : 'Covered Domains (multiple allowed)'} *</Label>
              <span className="text-xs text-muted-foreground">
                {(formData.domains || []).length} {isFrench ? 'sélectionné(s)' : 'selected'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-3 border border-border/60 rounded-xl bg-secondary/10">
              {domainOptions.map((s) => {
                const name = s.name_fr || s.name;
                const isSelected = (formData.domains || []).includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleDomain(name)}
                    className={`text-left px-3 py-2 rounded-lg text-xs font-medium transition-all border ${
                      isSelected
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-card text-card-foreground border-border/50 hover:bg-muted/50'
                    }`}
                  >
                    {translateSector(name, domainOptions, language)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <Label>{isFrench ? 'Métiers Média (Animateur, Journaliste, Chroniqueur...)' : 'Media Professions'} *</Label>
              <span className="text-xs text-muted-foreground">
                {(formData.professions || []).length} {isFrench ? 'sélectionné(s)' : 'selected'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 p-3 border border-border/60 rounded-xl bg-secondary/10">
              {MEDIA_PROFESSIONS.map((mp) => {
                const isSelected = (formData.professions || []).includes(mp);
                return (
                  <button
                    key={mp}
                    type="button"
                    onClick={() => toggleMediaProfession(mp)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
                      isSelected
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-card text-card-foreground border-border/50 hover:bg-muted/50'
                    }`}
                  >
                    {mp}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )/* media tag end */}

      <div className="p-4 rounded-xl border border-border/60 bg-secondary/20 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>{t.auth.estimationCurrency || (isFrench ? 'Devise d’estimation' : 'Estimation Currency')}</Label>
            <Select
              value={formData.declared_currency}
              onValueChange={(value) => {
                setCurrencyTouched(true);
                setFormData((prev) => ({ ...prev, declared_currency: value }));
              }}
            >
              <SelectTrigger data-testid="register-income-currency">
                <SelectValue placeholder={t.auth.selectEstimationCurrency || (isFrench ? 'Choisissez votre devise' : 'Choose your currency')} />
              </SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
                {(currencies && currencies.length > 0 ? currencies : SUPPORTED_CURRENCIES).map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {isFrench ? c.name_fr : c.name_en}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>{t.auth.incomeBracket || (isFrench ? 'Tranche de revenu annuel estimé' : 'Estimated Annual Income Bracket')} *</Label>
            <Select
              value={formData.income_bracket || undefined}
              onValueChange={(value) => setFormData({ ...formData, income_bracket: value })}
              required
            >
              <SelectTrigger data-testid="register-income-bracket">
                <SelectValue placeholder={t.auth.selectIncomeBracket || (isFrench ? 'Sélectionnez une tranche de revenu' : 'Select an income bracket')} />
              </SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
                {(incomeBrackets && incomeBrackets.length > 0 ? incomeBrackets : INCOME_BRACKETS).map((b) => {
                  const convertedLabel = formatBracketLabel(b, 'income', formData.declared_currency, isFrench, false);
                  const usdHint = formData.declared_currency !== 'USD'
                    ? ` (${isFrench ? b.short_fr : b.short_en})`
                    : '';
                  return (
                    <SelectItem key={b.id} value={b.id}>
                      {convertedLabel}{usdHint}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>
        {(() => {
          const curMeta = getCurrencyMeta(formData.declared_currency);
          return (
            <p className="text-xs text-muted-foreground leading-relaxed">
              {formData.declared_currency !== 'USD' && (
                <span className="font-medium text-foreground mr-1.5">
                  {isFrench
                    ? `Estimation indicative en ${curMeta.code} (1 $ ≈ ${curMeta.rate.toLocaleString('fr-FR')} ${curMeta.symbol}).`
                    : `Indicative estimate in ${curMeta.code} (1 USD ≈ ${curMeta.rate.toLocaleString('en-US')} ${curMeta.symbol}).`}
                </span>
              )}
              {t.auth.financialPrivacyNote || (isFrench
                ? 'Confidentiel : donnée par tranche uniquement (sans chiffre exact), utilisée pour les statistiques sectorielles et jamais affichée sur votre profil.'
                : 'Confidential: collected by bracket only (no exact figure) for sectoral statistics — never shown on your profile.')}
            </p>
          );
        })()}
      </div>

      <div className="space-y-2">
        <div className="flex justify-between items-center">
          <Label>{formData.profile_tag === 'artist' ? t.auth.biographyArtist : t.auth.presentationIndividual}</Label>
          <span className={`text-xs font-medium ${currentWordCount > wordLimit ? 'text-destructive' : 'text-muted-foreground'}`}>
            {currentWordCount} / {wordLimit} {t.auth.words || 'mots'}
          </span>
        </div>
        <Textarea 
          name="bio" 
          value={formData.bio} 
          onChange={handleChange} 
          rows={5}
          placeholder={formData.profile_tag === 'artist' ? t.auth.bioPlaceholder : (t.auth.presentationIndividual + '...')} 
        />
        {currentWordCount > wordLimit && (
          <p className="text-xs text-destructive mt-1 font-medium">La présentation ne peut pas dépasser {wordLimit} mots.</p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.phone} *</Label>
          <Input name="phone" type="tel" value={formData.phone} onChange={handleChange}
            placeholder="+1 (555) 000-0000" required />
        </div>
        <div className="space-y-2">
          <Label>{t.auth.website}</Label>
          <Input name="website" type="url" value={formData.website} onChange={handleChange}
            placeholder="https://..." />
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t.auth.address} *</Label>
        <Textarea name="address" value={formData.address} onChange={handleChange} rows={2}
          placeholder={t.auth.addressPlaceholder} required />
      </div>

      <div className="p-4 bg-secondary/50 border border-secondary/30 rounded-xl text-sm space-y-4">
        <p className="text-muted-foreground font-medium">{t.auth.contactPersonInfo}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>{t.auth.contactPersonName}</Label>
            <Input name="reference_person_name" value={formData.reference_person_name} onChange={handleChange} 
              placeholder="Ex: Jean Dupont" />
          </div>
          <div className="space-y-2">
            <Label>{t.auth.contactPersonEmail}</Label>
            <Input name="reference_person_email" type="email" value={formData.reference_person_email} onChange={handleChange}
              placeholder="contact@example.com" />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <Label>{isFrench ? 'Code partenaire / campagne (optionnel)' : 'Partner / Campaign Code (optional)'}</Label>
        <Input
          name="referral_partner_code"
          value={formData.referral_partner_code}
          onChange={(e) => setFormData({ ...formData, referral_partner_code: e.target.value.toUpperCase() })}
          placeholder="Ex: INST-A1B2C3D4"
          className="font-mono"
        />
      </div>

      <Button type="submit" className="w-full rounded-full" disabled={isLoading}>
        {isLoading
          ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{t.auth.creating}</>
          : t.auth.register}
      </Button>
    </form>
  );
}

function PersonneMoraleForm({ onSuccess }) {
  const { language, t } = useLanguageStore();
  const { countries, sectors, domains, metiers, turnoverBrackets, currencies, fetchReferenceData } = useReferenceStore();
  const { register, isLoading, error } = useAuthStore();
  const isFrench = language === 'fr' || t.common?.isFrench;
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [formData, setFormData] = useState({
    email: '', password: '', password_confirm: '',
    organization_name: '', country: '', country_origin: '', diaspora_country: '', custom_diaspora_country: '', city: '', subregion: '',
    gender: 'Male', sector: '', domain: '', profession: '',
    bio: '', role: 'personne_morale',
    profile_tag: 'professional',
    professional_type: 'Entreprise',
    employees_count: '',
    declared_currency: 'USD',
    turnover_bracket: '',
    phone: '', address: '', website: '', referral_partner_code: ''
  });

  const wordLimit = MAX_WORDS_LIMIT;

  useEffect(() => { fetchReferenceData(); }, [fetchReferenceData]);

  const orgDomainOptions = sectors && sectors.length > 0
    ? sectors
    : (Array.isArray(domains) ? domains.map((d) => ({ name: d, name_fr: d, categories: [], metiers: metiers[d] || [] })) : []);
  const orgSelectedDomainObj = orgDomainOptions.find(
    (s) => s.name_fr === formData.domain || s.name === formData.domain
  );
  const orgAvailableMetiers = orgSelectedDomainObj?.metiers?.length
    ? orgSelectedDomainObj.metiers
    : (formData.domain ? (metiers[formData.domain] || []) : []);

  const handleChange = (e) => {
    const value = e.target.name === 'email'
      ? e.target.value.toLowerCase() 
      : e.target.value;
    setFormData({ ...formData, [e.target.name]: value });
  };

  const handleCountryChange = (value) => {
    const country = countries.find(c => c.name === value);
    setFormData((prev) => ({
      ...prev,
      country: value,
      subregion: country?.subregion || '',
      declared_currency: currencyTouched ? prev.declared_currency : getDefaultCurrencyForCountry(value)
    }));
  };

  const getWordCount = (text) => {
    return text.trim().split(/\s+/).filter(word => word.length > 0).length;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.phone?.trim() || !formData.address?.trim() || !formData.bio?.trim()) {
      return;
    }
    if (!formData.turnover_bracket) {
      toast.error(isFrench ? 'Veuillez sélectionner une tranche de chiffre d’affaires annuel.' : 'Please select an annual turnover bracket.');
      return;
    }
    if (formData.password !== formData.password_confirm) {
      toast.error(t.common?.isFrench ? 'Les mots de passe ne correspondent pas.' : 'Passwords do not match.');
      return;
    }
    if (!formData.password || formData.password.length < 8) {
      toast.error(isFrench ? 'Le mot de passe doit contenir au moins 8 caractères.' : 'Password must be at least 8 characters.');
      return;
    }
    if (getWordCount(formData.bio) > wordLimit) {
      return; // Should be blocked by UI but just in case
    }
    let safeWebsite = '';
    if (formData.website?.trim()) {
      const validated = sanitizeSafeExternalUrl(formData.website.trim());
      if (!validated) {
        toast.error(isFrench ? 'URL du site web invalide (http:// ou https:// uniquement).' : 'Invalid website URL (http:// or https:// only).');
        return;
      }
      safeWebsite = validated;
    }
    const finalDiasporaCountry = formData.country === 'Diaspora' 
      ? (formData.diaspora_country === 'Autre' ? formData.custom_diaspora_country : formData.diaspora_country)
      : '';
    const resolvedDomain = formData.domain || 'Métiers transversaux du secteur artistique';
    const cleanedData = { 
      ...formData,
      website: safeWebsite,
      sector: resolvedDomain,
      domain: resolvedDomain,
      profession: formData.profession || '',
      metier: formData.profession || '',
      country_origin: null,
      professional_type: formData.profile_tag === 'professional' ? (formData.professional_type || 'Entreprise') : null,
      diaspora_country: finalDiasporaCountry,
      reference_person_email: null,
      reference_person_name: null,
      employees_count: formData.employees_count ? parseInt(formData.employees_count, 10) : null
    };
    const result = await register(cleanedData);
    if (result.success) onSuccess('personne_morale');
    else toast.error(result.error || "L'inscription n'a pas pu être finalisée.");
  };

  const currentWordCount = getWordCount(formData.bio);

  return (
    <form onSubmit={handleSubmit} className="space-y-5 bg-card p-8 rounded-2xl border border-border/50">
      {error && <div className="p-4 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>}

      <div className="space-y-2">
        <Label>{t.auth.organizationName} *</Label>
        <Input name="organization_name" value={formData.organization_name} onChange={handleChange}
          placeholder={t.auth.orgNamePlaceholder} required />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.email} *</Label>
          <Input name="email" type="email" value={formData.email} onChange={handleChange} required
            placeholder={t.auth.emailPlaceholder} />
        </div>
        <div className="space-y-2">
          <Label>{t.auth.password} *</Label>
          <PasswordInput name="password" value={formData.password} onChange={handleChange} required minLength={8} />
        </div>
        <div className="space-y-2">
          <Label>{t.common?.isFrench ? 'Confirmer le mot de passe' : 'Confirm password'} *</Label>
          <PasswordInput name="password_confirm" value={formData.password_confirm || ''} onChange={handleChange} required minLength={8} />
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t.auth.employeeCount}</Label>
        <Input name="employees_count" type="number" value={formData.employees_count} onChange={handleChange}
          placeholder="e.g., 50" min="1" />
      </div>

      <div className="space-y-2">
        <Label>{t.auth.profileTag} *</Label>
        <Select 
          value={formData.profile_tag} 
          onValueChange={(value) => setFormData({ ...formData, profile_tag: value })}
          required
        >
          <SelectTrigger><SelectValue placeholder={t.auth.profileTag} /></SelectTrigger>
          <SelectContent position="popper" sideOffset={4} className="z-[100]">
            <SelectItem value="professional">{t.auth.professionalTag}</SelectItem>
            <SelectItem value="media">{t.auth.mediaTag}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {formData.profile_tag === 'professional' && (
        <div className="space-y-2">
          <Label>{t.auth.structureType || t.auth.professionalType || 'Type de structure'} *</Label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            {[
              { id: 'Entreprise', label: t.auth.company || translateStructureType('Entreprise', language) },
              { id: 'Association', label: t.auth.association || translateStructureType('Association', language) },
              { id: 'ONG', label: t.auth.ngo || translateStructureType('ONG', language) },
              { id: 'Media', label: translateStructureType('Media', language) }
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFormData({ ...formData, professional_type: item.id })}
                className={`py-2.5 px-3 rounded-xl border text-sm font-semibold transition-all ${
                  formData.professional_type === item.id
                    ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/20 shadow-sm'
                    : 'border-border/60 bg-card hover:bg-muted/40 text-muted-foreground'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="p-4 rounded-xl border border-border/60 bg-secondary/20 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>{t.auth.estimationCurrency || (isFrench ? 'Devise d’estimation' : 'Estimation Currency')}</Label>
            <Select
              value={formData.declared_currency}
              onValueChange={(value) => {
                setCurrencyTouched(true);
                setFormData((prev) => ({ ...prev, declared_currency: value }));
              }}
            >
              <SelectTrigger data-testid="register-turnover-currency">
                <SelectValue placeholder={t.auth.selectEstimationCurrency || (isFrench ? 'Choisissez votre devise' : 'Choose your currency')} />
              </SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
                {(currencies && currencies.length > 0 ? currencies : SUPPORTED_CURRENCIES).map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {isFrench ? c.name_fr : c.name_en}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>{t.auth.turnoverBracket || (isFrench ? 'Tranche de chiffre d’affaires annuel estimé' : 'Estimated Annual Turnover Bracket')} *</Label>
            <Select
              value={formData.turnover_bracket || undefined}
              onValueChange={(value) => setFormData({ ...formData, turnover_bracket: value })}
              required
            >
              <SelectTrigger data-testid="register-turnover-bracket">
                <SelectValue placeholder={t.auth.selectTurnoverBracket || (isFrench ? 'Sélectionnez une tranche de chiffre d’affaires' : 'Select a turnover bracket')} />
              </SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
                {(turnoverBrackets && turnoverBrackets.length > 0 ? turnoverBrackets : TURNOVER_BRACKETS).map((b) => {
                  const convertedLabel = formatBracketLabel(b, 'turnover', formData.declared_currency, isFrench, false);
                  const usdHint = formData.declared_currency !== 'USD'
                    ? ` (${isFrench ? b.short_fr : b.short_en})`
                    : '';
                  return (
                    <SelectItem key={b.id} value={b.id}>
                      {convertedLabel}{usdHint}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>
        {(() => {
          const curMeta = getCurrencyMeta(formData.declared_currency);
          return (
            <p className="text-xs text-muted-foreground leading-relaxed">
              {formData.declared_currency !== 'USD' && (
                <span className="font-medium text-foreground mr-1.5">
                  {isFrench
                    ? `Estimation indicative en ${curMeta.code} (1 $ ≈ ${curMeta.rate.toLocaleString('fr-FR')} ${curMeta.symbol}).`
                    : `Indicative estimate in ${curMeta.code} (1 USD ≈ ${curMeta.rate.toLocaleString('en-US')} ${curMeta.symbol}).`}
                </span>
              )}
              {t.auth.financialPrivacyNote || (isFrench
                ? 'Confidentiel : donnée par tranche uniquement (sans chiffre exact), utilisée pour les statistiques sectorielles et jamais affichée sur votre profil.'
                : 'Confidential: collected by bracket only (no exact figure) for sectoral statistics — never shown on your profile.')}
            </p>
          );
        })()}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.domain || (isFrench ? 'Domaine artistique' : 'Artistic Domain')}</Label>
          <Select
            value={formData.domain || undefined}
            onValueChange={(value) => setFormData({ ...formData, domain: value, sector: value, profession: '' })}
          >
            <SelectTrigger><SelectValue placeholder={t.auth.selectDomain || (isFrench ? 'Sélectionnez un domaine' : 'Select a domain')} /></SelectTrigger>
            <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-72">
              {orgDomainOptions.map((s) => (
                <SelectItem key={s.name_fr || s.name} value={s.name_fr || s.name}>
                  {translateSector(s.name_fr || s.name, orgDomainOptions, language)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>{t.auth.profession || (isFrench ? 'Métier / Spécialité' : 'Profession / Specialty')}</Label>
          <Select
            value={formData.profession || undefined}
            onValueChange={(v) => setFormData({ ...formData, profession: v })}
            disabled={!formData.domain}
          >
            <SelectTrigger><SelectValue placeholder={t.auth.selectProfession || (isFrench ? 'Sélectionnez un métier' : 'Select a profession')} /></SelectTrigger>
            <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-72">
              {orgSelectedDomainObj?.categories?.length > 0 ? (
                orgSelectedDomainObj.categories.map((cat) => (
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
                orgAvailableMetiers.map((m) => (
                  <SelectItem key={m} value={m}>{translateProfession(m, language)}</SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t.auth.country || 'Pays'} *</Label>
        <Select value={formData.country || undefined} onValueChange={handleCountryChange} required>
          <SelectTrigger><SelectValue placeholder={t.auth.selectCountry || 'Sélectionnez un pays'} /></SelectTrigger>
          <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
            {countries.map((c) => (
              <SelectItem key={c.name} value={c.name}>{t.common.isFrench ? (c.name_fr || c.name) : c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {formData.country === 'Diaspora' && (
        <div className="p-4 bg-secondary/30 border border-border/50 rounded-xl space-y-4">
          <div className="space-y-2">
            <Label>{t.auth.diasporaCountry || 'Pays étranger de résidence'} *</Label>
            <Select value={formData.diaspora_country || undefined} onValueChange={(v) => setFormData({ ...formData, diaspora_country: v })}>
              <SelectTrigger><SelectValue placeholder={t.common.isFrench ? "Sélectionnez le pays étranger" : "Select foreign country"} /></SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
                {["France", "Belgique", "Canada", "États-Unis", "Royaume-Uni", "Allemagne", "Suisse", "Italie", "Espagne", "Autre"].map(c => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {formData.diaspora_country === 'Autre' && (
            <div className="space-y-2">
              <Label>{t.common.isFrench ? "Saisissez le nom du pays" : "Enter country name"} *</Label>
              <Input 
                name="custom_diaspora_country" 
                value={formData.custom_diaspora_country || ''} 
                onChange={(e) => setFormData({ ...formData, custom_diaspora_country: e.target.value })} 
                placeholder="Ex: Luxembourg"
                required
              />
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <Label>{t.auth.city} *</Label>
        <Input name="city" value={formData.city} onChange={handleChange} placeholder={t.auth.city} required />
      </div>

      {formData.subregion && (
        <div className="p-3 bg-secondary/50 rounded-lg text-sm">
          <span className="text-muted-foreground">{t.auth.subregion}: </span>
          <span className="font-medium">
            {subregionLabel(formData.subregion, t.common?.isFrench ? 'fr' : 'en')}
          </span>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex justify-between items-center">
          <Label>{t.auth.presentationOrg} *</Label>
          <span className={`text-xs font-medium ${currentWordCount > wordLimit ? 'text-destructive' : 'text-muted-foreground'}`}>
            {currentWordCount} / {wordLimit} {t.auth.words || 'mots'}
          </span>
        </div>
        <Textarea name="bio" value={formData.bio} onChange={handleChange} rows={4}
          placeholder={t.auth.missionPlaceholder} required />
        {currentWordCount > wordLimit && (
          <p className="text-xs text-destructive">La présentation ne peut pas dépasser {wordLimit} mots.</p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.phone} *</Label>
          <Input name="phone" type="tel" value={formData.phone} onChange={handleChange}
            placeholder="+1 (555) 000-0000" required />
        </div>
        <div className="space-y-2">
          <Label>{t.auth.website}</Label>
          <Input name="website" type="url" value={formData.website} onChange={handleChange}
            placeholder="https://..." />
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t.auth.address} *</Label>
        <Textarea name="address" value={formData.address} onChange={handleChange} rows={2}
          placeholder={t.auth.addressPlaceholder} required />
      </div>

      <div className="space-y-2">
        <Label>{isFrench ? 'Code partenaire / campagne (optionnel)' : 'Partner / Campaign Code (optional)'}</Label>
        <Input
          name="referral_partner_code"
          value={formData.referral_partner_code}
          onChange={(e) => setFormData({ ...formData, referral_partner_code: e.target.value.toUpperCase() })}
          placeholder="Ex: INST-A1B2C3D4"
          className="font-mono"
        />
      </div>

      <Button type="submit" className="w-full rounded-full" disabled={isLoading || !formData.bio?.trim() || currentWordCount > wordLimit}>
        {isLoading
          ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{t.auth.creating}</>
          : t.auth.createInstitution}
      </Button>
    </form>
  );
}

function VisitorForm({ onSuccess }) {
  const { t } = useLanguageStore();
  const { countries, fetchReferenceData } = useReferenceStore();
  const { register, isLoading, error } = useAuthStore();
  const [formData, setFormData] = useState({
    email: '', password: '', password_confirm: '', first_name: '', last_name: '',
    country: '', diaspora_country: '', custom_diaspora_country: '', city: '', subregion: '',
    gender: null, sector: null, domain: null,
    visitor_type: 'individual',
    organization_name: '',
    role: 'visitor',
    bio: '',
    phone: '', address: '', website: ''
  });

  const wordLimit = MAX_WORDS_LIMIT;

  useEffect(() => { fetchReferenceData(); }, [fetchReferenceData]);

  const getWordCount = (text) => {
    return text.trim().split(/\s+/).filter(word => word.length > 0).length;
  };

  const handleChange = (e) => {
    const value = e.target.name === 'email' 
      ? e.target.value.toLowerCase() 
      : e.target.value;
    setFormData({ ...formData, [e.target.name]: value });
  };

  const handleCountryChange = (value) => {
    const country = countries.find(c => c.name === value);
    setFormData({ ...formData, country: value, subregion: country?.subregion || '' });
  };

  const handleVisitorTypeChange = (value) => {
    setFormData({ ...formData, visitor_type: value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.phone?.trim() || !formData.address?.trim()) {
      return;
    }
    if (formData.password !== formData.password_confirm) {
      toast.error(t.common?.isFrench ? 'Les mots de passe ne correspondent pas.' : 'Passwords do not match.');
      return;
    }
    if (!formData.password || formData.password.length < 8) {
      toast.error(t.common?.isFrench ? 'Le mot de passe doit contenir au moins 8 caractères.' : 'Password must be at least 8 characters.');
      return;
    }
    if (formData.visitor_type === 'organisation' && (!formData.bio?.trim() || getWordCount(formData.bio) > wordLimit)) {
      return;
    }
    let safeWebsite = '';
    if (formData.website?.trim()) {
      const validated = sanitizeSafeExternalUrl(formData.website.trim());
      if (!validated) {
        toast.error(t.common?.isFrench ? 'URL du site web invalide (http:// ou https:// uniquement).' : 'Invalid website URL (http:// or https:// only).');
        return;
      }
      safeWebsite = validated;
    }
    const finalDiasporaCountry = formData.country === 'Diaspora' 
      ? (formData.diaspora_country === 'Autre' ? formData.custom_diaspora_country : formData.diaspora_country)
      : '';
    const cleanedData = { 
      ...formData,
      website: safeWebsite,
      diaspora_country: finalDiasporaCountry,
      reference_person_email: null,
      reference_person_name: null
    };
    const result = await register(cleanedData);
    if (result.success) onSuccess('visitor');
    else toast.error(result.error || "L'inscription n'a pas pu être finalisée.");
  };

  const currentWordCount = getWordCount(formData.bio);

  return (
    <form onSubmit={handleSubmit} className="space-y-5 bg-card p-8 rounded-2xl border border-border/50">
      {error && <div className="p-4 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>}

      <div className="space-y-2">
        <Label>{t.auth.visitorType} *</Label>
        <div className="grid grid-cols-2 gap-3">
          {[
            { value: 'individual', label: t.auth.individual },
            { value: 'organisation', label: t.auth.organisation },
          ].map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => handleVisitorTypeChange(value)}
              className={`p-3 rounded-lg border-2 transition-all text-sm font-medium ${
                formData.visitor_type === value ? 'border-primary bg-primary/10 text-primary' : 'border-border/50 bg-card text-muted-foreground hover:border-border'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {formData.visitor_type === 'individual' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>{t.auth.firstName} *</Label>
            <Input name="first_name" value={formData.first_name} onChange={handleChange} required />
          </div>
          <div className="space-y-2">
            <Label>{t.auth.lastName} *</Label>
            <Input name="last_name" value={formData.last_name} onChange={handleChange} required />
          </div>
        </div>
      )}

      {formData.visitor_type === 'organisation' && (
        <>
          <div className="space-y-2">
            <Label>{t.auth.organisationName} *</Label>
            <Input name="organization_name" value={formData.organization_name} onChange={handleChange} required />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <Label>{t.auth.presentationOrg} *</Label>
              <span className={`text-xs font-medium ${currentWordCount > wordLimit ? 'text-destructive' : 'text-muted-foreground'}`}>
                {currentWordCount} / {wordLimit} {t.auth.words || 'mots'}
              </span>
            </div>
            <Textarea name="bio" value={formData.bio} onChange={handleChange} rows={4}
              placeholder={t.auth.missionPlaceholder} required />
            {currentWordCount > wordLimit && (
              <p className="text-xs text-destructive">La présentation ne peut pas dépasser {wordLimit} mots.</p>
            )}
          </div>
        </>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.email} *</Label>
          <Input name="email" type="email" value={formData.email} onChange={handleChange} required />
        </div>
        <div className="space-y-2">
          <Label>{t.auth.password} *</Label>
          <PasswordInput name="password" value={formData.password} onChange={handleChange} required minLength={8} />
        </div>
        <div className="space-y-2">
          <Label>{t.common?.isFrench ? 'Confirmer le mot de passe' : 'Confirm password'} *</Label>
          <PasswordInput name="password_confirm" value={formData.password_confirm || ''} onChange={handleChange} required minLength={8} />
        </div>
      </div>

      <div className="space-y-2">
        <Label>{formData.visitor_type === 'organisation' ? (t.auth.country || 'Pays') : (t.auth.countryResidence || t.auth.country)} *</Label>
        <Select value={formData.country || undefined} onValueChange={handleCountryChange}>
          <SelectTrigger><SelectValue placeholder={t.auth.selectCountry} /></SelectTrigger>
          <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
            {countries.map((c) => (
              <SelectItem key={c.name} value={c.name}>{t.common.isFrench ? (c.name_fr || c.name) : c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {formData.country === 'Diaspora' && (
        <div className="p-4 bg-secondary/30 border border-border/50 rounded-xl space-y-4">
          <div className="space-y-2">
            <Label>{t.auth.diasporaCountry || 'Pays étranger de résidence'} *</Label>
            <Select value={formData.diaspora_country || undefined} onValueChange={(v) => setFormData({ ...formData, diaspora_country: v })}>
              <SelectTrigger><SelectValue placeholder={t.common.isFrench ? "Sélectionnez le pays étranger" : "Select foreign country"} /></SelectTrigger>
              <SelectContent position="popper" sideOffset={4} className="z-[100] max-h-60">
                {["France", "Belgique", "Canada", "États-Unis", "Royaume-Uni", "Allemagne", "Suisse", "Italie", "Espagne", "Autre"].map(c => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {formData.diaspora_country === 'Autre' && (
            <div className="space-y-2">
              <Label>{t.common.isFrench ? "Saisissez le nom du pays" : "Enter country name"} *</Label>
              <Input 
                name="custom_diaspora_country" 
                value={formData.custom_diaspora_country || ''} 
                onChange={(e) => setFormData({ ...formData, custom_diaspora_country: e.target.value })} 
                placeholder="Ex: Luxembourg"
                required
              />
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <Label>{t.auth.city} *</Label>
        <Input name="city" value={formData.city} onChange={handleChange} placeholder={t.auth.city} required />
      </div>

      {formData.subregion && (
        <div className="p-3 bg-secondary/50 rounded-lg text-sm">
          <span className="text-muted-foreground">{t.auth.subregion}: </span>
          <span className="font-medium">
            {subregionLabel(formData.subregion, t.common?.isFrench ? 'fr' : 'en')}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{t.auth.phone} *</Label>
          <Input name="phone" type="tel" value={formData.phone} onChange={handleChange}
            placeholder="+1 (555) 000-0000" required />
        </div>
        <div className="space-y-2">
          <Label>{t.auth.website}</Label>
          <Input name="website" type="url" value={formData.website} onChange={handleChange}
            placeholder="https://..." />
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t.auth.address} *</Label>
        <Textarea name="address" value={formData.address} onChange={handleChange} rows={2}
          placeholder={t.auth.addressPlaceholder} required />
      </div>

      <Button type="submit" className="w-full rounded-full" disabled={isLoading || (formData.visitor_type === 'organisation' && (!formData.bio?.trim() || currentWordCount > wordLimit))}>
        {isLoading
          ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{t.auth.creating}</>
          : t.auth.register}
      </Button>
    </form>
  );
}

export default function Register() {
  const { language, t } = useLanguageStore();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryParam = searchParams.get('category') || searchParams.get('type');
  const tabParam = searchParams.get('tab') || searchParams.get('role');

  const [mainCategory, setMainCategory] = useState(() => {
    if (categoryParam === 'visitor' || tabParam === 'visitor') return 'visitor';
    return 'member';
  });

  const [memberSubtype, setMemberSubtype] = useState(() => {
    if (tabParam === 'personne_morale') return 'personne_morale';
    return 'personne_physique';
  });

  const [showPendingApproval, setShowPendingApproval] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);

  useEffect(() => {
    const cat = searchParams.get('category') || searchParams.get('type');
    const tab = searchParams.get('tab') || searchParams.get('role');
    if (cat === 'visitor' || tab === 'visitor') {
      setMainCategory('visitor');
    } else if (cat === 'member') {
      setMainCategory('member');
      if (tab === 'personne_morale') setMemberSubtype('personne_morale');
      else if (tab === 'personne_physique') setMemberSubtype('personne_physique');
    }
  }, [searchParams]);

  const handleSelectCategory = (category) => {
    setMainCategory(category);
    if (category === 'member') {
      setSearchParams({ category: 'member', tab: memberSubtype });
    } else {
      setSearchParams({ category: 'visitor' });
    }
  };

  const handleSelectMemberSubtype = (subtype) => {
    setMemberSubtype(subtype);
    setSearchParams({ category: 'member', tab: subtype });
  };

  const handleSuccess = (role) => {
    // Show pending approval modal instead of redirecting immediately
    setPendingUser({ role });
    setShowPendingApproval(true);
  };

  const handleContinueToLogin = () => {
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-28">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-2xl"
      >
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-2">
            {t.auth.joinACA}
          </h1>
          <p className="text-muted-foreground text-sm md:text-base">
            {t.auth.chooseAccountType}
          </p>
        </div>

        {/* 2 GRANDES CATÉGORIES BIEN SÉPARÉES : MEMBRE & VISITEUR */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          {/* CATÉGORIE 1 : MEMBRE */}
          <button
            type="button"
            onClick={() => handleSelectCategory('member')}
            className={`p-4 sm:p-5 rounded-2xl border-2 text-center transition-all flex flex-col items-center justify-center gap-2 ${
              mainCategory === 'member'
                ? 'border-primary bg-primary/10 text-primary shadow-md shadow-primary/10 ring-2 ring-primary/20'
                : 'border-border/60 bg-card hover:border-border hover:bg-accent/40 text-muted-foreground'
            }`}
          >
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
              mainCategory === 'member' ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground'
            }`}>
              <Palette className="w-6 h-6" />
            </div>
            <h2 className="font-bold text-lg text-foreground">
              {t.auth.memberCategory || 'Membre'}
            </h2>
          </button>

          {/* CATÉGORIE 2 : VISITEUR (À PART) */}
          <button
            type="button"
            onClick={() => handleSelectCategory('visitor')}
            className={`p-4 sm:p-5 rounded-2xl border-2 text-center transition-all flex flex-col items-center justify-center gap-2 ${
              mainCategory === 'visitor'
                ? 'border-primary bg-primary/10 text-primary shadow-md shadow-primary/10 ring-2 ring-primary/20'
                : 'border-border/60 bg-card hover:border-border hover:bg-accent/40 text-muted-foreground'
            }`}
          >
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
              mainCategory === 'visitor' ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground'
            }`}>
              <Users className="w-6 h-6" />
            </div>
            <h2 className="font-bold text-lg text-foreground">
              {t.auth.visitorCategory || 'Visiteur'}
            </h2>
          </button>
        </div>

        {/* SOUS-CHOIX POUR MEMBRE (Personne physique ou Personne morale) */}
        {mainCategory === 'member' && !showPendingApproval && (
          <div className="mb-6 p-4 bg-card/80 border border-border/80 rounded-2xl shadow-sm">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleSelectMemberSubtype('personne_physique')}
                className={`flex items-center justify-center gap-2.5 p-3 rounded-xl border transition-all text-center ${
                  memberSubtype === 'personne_physique'
                    ? 'border-primary bg-primary/10 text-primary font-bold shadow-sm ring-1 ring-primary/20'
                    : 'border-border/60 bg-card hover:bg-muted/40 text-muted-foreground font-medium'
                }`}
              >
                <Palette className="w-4 h-4" />
                <span>{t.auth.personnePhysique}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectMemberSubtype('personne_morale')}
                className={`flex items-center justify-center gap-2.5 p-3 rounded-xl border transition-all text-center ${
                  memberSubtype === 'personne_morale'
                    ? 'border-primary bg-primary/10 text-primary font-bold shadow-sm ring-1 ring-primary/20'
                    : 'border-border/60 bg-card hover:bg-muted/40 text-muted-foreground font-medium'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>{t.auth.personneMorale}</span>
              </button>
            </div>
          </div>
        )}

        <AnimatePresence mode="wait">
          {!showPendingApproval ? (
            <>
              {mainCategory === 'member' && memberSubtype === 'personne_physique' && (
                <motion.div key="personne_physique" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
                  <PersonnePhysiqueForm onSuccess={handleSuccess} />
                </motion.div>
              )}
              {mainCategory === 'member' && memberSubtype === 'personne_morale' && (
                <motion.div key="personne_morale" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}>
                  <PersonneMoraleForm onSuccess={handleSuccess} />
                </motion.div>
              )}
              {mainCategory === 'visitor' && (
                <motion.div key="visitor" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}>
                  <VisitorForm onSuccess={handleSuccess} />
                </motion.div>
              )}
            </>
          ) : (
            <motion.div
              key="pending"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-card border border-border rounded-2xl p-8 text-center space-y-6"
            >
              <div className="flex justify-center">
                <div className="relative">
                  <motion.div
                    animate={{ scale: [1, 1.2, 1] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    className="absolute inset-0 bg-[#f7ad3e]/25 rounded-full"
                  />
                  <CheckCircle className="w-16 h-16 text-[#98261c] dark:text-[#f7ad3e] relative z-10" />
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="text-2xl font-bold">{t.auth.registrationSubmitted || 'Registration Submitted'}</h2>
                <p className="text-muted-foreground">
                  {t.auth.thankYouForRegistering || 'Thank you for registering on ArtConnect Africa'}
                </p>
              </div>

              <div className="bg-[#f7ad3e]/15 border border-[#b66624]/35 rounded-lg p-4 space-y-2">
                <div className="flex gap-3">
                  <Mail className="w-5 h-5 text-[#98261c] dark:text-[#f7ad3e] flex-shrink-0 mt-0.5" />
                  <div className="text-left">
                    <p className="font-semibold text-[#8f1b15] dark:text-[#f7ad3e] text-sm">
                      {t.auth.awaitingApproval || 'Awaiting Approval'}
                    </p>
                    <p className="text-xs text-foreground/80 mt-1">
                      {t.auth.pendingApprovalMessage || 
                        'Your profile is being reviewed by our admin team. You will receive an email once your account has been approved. Please check your inbox and spam folder.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-sm text-muted-foreground space-y-1">
                  <p>✓ {t.auth.profileUnderReview || 'Your profile is under review'}</p>
                  <p>✓ {t.auth.checkEmailSoon || 'Check your email soon'}</p>
                  <p>✓ {t.auth.accessCodeWillBeSent || 'An access code will be sent once approved'}</p>
                </div>
              </div>

              <Button onClick={handleContinueToLogin} className="w-full rounded-full">
                {t.auth.continueToLogin || 'Continue to Login'}
              </Button>

              <p className="text-xs text-muted-foreground">
                {t.auth.havingIssues || 'Having issues?'}{' '}
                <Link to="/" className="text-primary hover:underline">
                  {t.auth.contactSupport || 'Contact support'}
                </Link>
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {!showPendingApproval && (
          <p className="text-center mt-6 text-sm text-muted-foreground">
            {t.auth.alreadyAccount}{' '}
            <Link to="/login" className="text-primary hover:underline">{t.auth.signInHere}</Link>
          </p>
        )}
      </motion.div>
    </div>
  );
}
