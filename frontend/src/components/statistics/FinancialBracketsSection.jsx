import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ShieldCheck, Users, Building2, Wallet, TrendingUp, Coins } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { useLanguageStore, useStatisticsStore } from '@/store';
import {
  SUPPORTED_CURRENCIES,
  getCurrencyMeta,
  getDefaultCurrencyForCountry,
  formatBracketLabel
} from '@/lib/financialBrackets';

/**
 * Displays identified bracket-based financial statistics:
 * 1) Personnes Physiques (Artistes, Professionnels, Médias) -> Tranches de revenus annuels
 * 2) Personnes Morales (Entreprises, Associations, ONG, Médias) -> Tranches de chiffre d'affaires annuel
 *
 * Includes a currency selector so viewers from any country can immediately read
 * indicative bracket estimations in their chosen currency.
 * Strictly aggregated by bracket — exact values and personal profiles are never displayed.
 */
export default function FinancialBracketsSection({
  byIncomeBracket = [],
  byTurnoverBracket = [],
  financialSummary = null,
  compact = false,
  countryHint = null
}) {
  const { language, t } = useLanguageStore();
  const { selectedCurrency, setSelectedCurrency } = useStatisticsStore();
  const isFrench = language === 'fr' || t.common?.isFrench;

  const activeCurrency = selectedCurrency || 'USD';
  const currencyMeta = getCurrencyMeta(activeCurrency);
  const suggestedLocalCurrency = countryHint && countryHint !== 'all'
    ? getDefaultCurrencyForCountry(countryHint)
    : null;

  const ppSummary = financialSummary?.personnes_physiques || {};
  const pmSummary = financialSummary?.personnes_morales || {};

  const incomeChartData = (byIncomeBracket || []).map((b) => ({
    name: formatBracketLabel(b, 'income', activeCurrency, isFrench, true),
    fullLabel: formatBracketLabel(b, 'income', activeCurrency, isFrench, false),
    artists: b.artists_count || 0,
    professionals: b.professionals_count || 0,
    media: b.media_count || 0,
    total: b.total_count || 0,
    percentage: b.percentage || 0
  }));

  const turnoverChartData = (byTurnoverBracket || []).map((b) => ({
    name: formatBracketLabel(b, 'turnover', activeCurrency, isFrench, true),
    fullLabel: formatBracketLabel(b, 'turnover', activeCurrency, isFrench, false),
    entreprise: b.entreprise_count || 0,
    association: b.association_count || 0,
    ong: b.ong_count || 0,
    media: b.media_count || 0,
    total: b.total_count || 0,
    percentage: b.percentage || 0
  }));

  const ppDominant = ppSummary.dominant_bracket
    ? formatBracketLabel(ppSummary.dominant_bracket, 'income', activeCurrency, isFrench, false)
    : (isFrench ? 'Aucune donnée' : 'No data');

  const pmDominant = pmSummary.dominant_bracket
    ? formatBracketLabel(pmSummary.dominant_bracket, 'turnover', activeCurrency, isFrench, false)
    : (isFrench ? 'Aucune donnée' : 'No data');

  return (
    <div className="space-y-6">
      {/* Privacy & Currency Visualization Banner */}
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm space-y-1">
            <p className="font-semibold text-foreground">
              {isFrench
                ? 'Visualisation économique par tranches (Personnes physiques & Personnes morales)'
                : 'Bracket-Based Economic Visualization (Individuals & Legal Entities)'}
            </p>
            <p className="text-muted-foreground">
              {isFrench
                ? 'Les données de revenus (artistes, professionnels, médias) et de chiffre d’affaires (entreprises, associations, ONG) sont collectées uniquement par tranches prédéfinies et converties à titre indicatif dans la devise de votre choix — jamais affichées sur les profils.'
                : 'Income (artists, professionals, media) and turnover (companies, associations, NGOs) are collected strictly as predefined brackets and indicatively converted into your chosen currency — never displayed on profiles.'}
            </p>
            <p className="text-xs font-medium text-primary">
              {activeCurrency === 'USD'
                ? (isFrench
                    ? 'Devise affichée : Dollar américain ($ USD) — référence de base'
                    : 'Displayed currency: US Dollar ($ USD) — base reference')
                : (isFrench
                    ? `Estimation indicative en ${currencyMeta.name_fr} (1 $ ≈ ${currencyMeta.rate.toLocaleString('fr-FR')} ${currencyMeta.symbol})`
                    : `Indicative estimate in ${currencyMeta.name_en} (1 USD ≈ ${currencyMeta.rate.toLocaleString('en-US')} ${currencyMeta.symbol})`)}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          {suggestedLocalCurrency && suggestedLocalCurrency !== activeCurrency && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedCurrency(suggestedLocalCurrency)}
              className="text-xs whitespace-nowrap"
            >
              {isFrench
                ? `Devise locale (${suggestedLocalCurrency})`
                : `Local currency (${suggestedLocalCurrency})`}
            </Button>
          )}
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-primary shrink-0 hidden sm:block" />
            <Select value={activeCurrency} onValueChange={setSelectedCurrency}>
              <SelectTrigger className="w-full sm:w-60 bg-background" data-testid="stats-currency-selector">
                <SelectValue placeholder={isFrench ? 'Choisir une devise' : 'Select currency'} />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {SUPPORTED_CURRENCIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {isFrench ? c.name_fr : c.name_en}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Identified KPI Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-border/70">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e]" />
                {isFrench ? 'Personnes physiques — Revenus' : 'Individuals — Annual Income'}
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                {isFrench ? 'Artistes, Professionnels & Médias individuels' : 'Individual Artists, Professionals & Media'}
              </CardDescription>
            </div>
            <Badge variant="secondary">{ppSummary.total_respondents ?? 0} {isFrench ? 'profils' : 'profiles'}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="outline" className="border-[#98261c]/40 text-[#98261c] dark:border-[#f7ad3e]/40 dark:text-[#f7ad3e]">
                {isFrench ? 'Artistes' : 'Artists'} : {ppSummary.artists_count ?? 0}
              </Badge>
              <Badge variant="outline" className="border-[#b66624]/40 text-[#b66624] dark:border-[#b66624]/60 dark:text-[#f7ad3e]">
                {isFrench ? 'Professionnels' : 'Professionals'} : {ppSummary.professionals_count ?? 0}
              </Badge>
              <Badge variant="outline" className="border-[#8f1b15]/40 text-[#8f1b15] dark:border-[#f7ad3e]/30 dark:text-[#f7ad3e]/90">
                {isFrench ? 'Médias' : 'Media'} : {ppSummary.media_count ?? 0}
              </Badge>
            </div>
            <div className="flex items-center gap-2 text-xs bg-muted/40 rounded-lg px-3 py-2">
              <Wallet className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e] shrink-0" />
              <span className="text-muted-foreground">{isFrench ? 'Tranche dominante :' : 'Dominant bracket:'}</span>
              <span className="font-semibold text-foreground">{ppDominant}</span>
              {ppSummary.dominant_bracket?.percentage ? (
                <Badge variant="secondary" className="ml-auto">{ppSummary.dominant_bracket.percentage}%</Badge>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#b66624] dark:text-[#f7ad3e]" />
                {isFrench ? 'Personnes morales — Chiffre d’affaires' : 'Legal Entities — Annual Turnover'}
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                {isFrench ? 'Entreprises, Associations, ONG & Médias' : 'Companies, Associations, NGOs & Media'}
              </CardDescription>
            </div>
            <Badge variant="secondary">{pmSummary.total_respondents ?? 0} {isFrench ? 'structures' : 'entities'}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="outline" className="border-[#b66624]/40 text-[#b66624] dark:text-[#f7ad3e]">
                {isFrench ? 'Entreprises' : 'Companies'} : {pmSummary.entreprise_count ?? 0}
              </Badge>
              <Badge variant="outline" className="border-[#98261c]/40 text-[#98261c] dark:text-[#f7ad3e]">
                {isFrench ? 'Associations' : 'Associations'} : {pmSummary.association_count ?? 0}
              </Badge>
              <Badge variant="outline" className="border-[#8f1b15]/40 text-[#8f1b15] dark:text-[#f7ad3e]/90">
                {isFrench ? 'ONG' : 'NGOs'} : {pmSummary.ong_count ?? 0}
              </Badge>
              <Badge variant="outline" className="border-[#1d1d1b]/30 text-[#1d1d1b] dark:border-[#f7ad3e]/30 dark:text-[#f7ad3e]/80">
                {isFrench ? 'Médias' : 'Media'} : {pmSummary.media_count ?? 0}
              </Badge>
            </div>
            <div className="flex items-center gap-2 text-xs bg-muted/40 rounded-lg px-3 py-2">
              <TrendingUp className="w-4 h-4 text-[#b66624] dark:text-[#f7ad3e] shrink-0" />
              <span className="text-muted-foreground">{isFrench ? 'Tranche dominante :' : 'Dominant bracket:'}</span>
              <span className="font-semibold text-foreground">{pmDominant}</span>
              {pmSummary.dominant_bracket?.percentage ? (
                <Badge variant="secondary" className="ml-auto">{pmSummary.dominant_bracket.percentage}%</Badge>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts: Dual Identified Views */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Personnes physiques: Revenus */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">
                {isFrench
                  ? 'Tranches de revenus — Personnes physiques'
                  : 'Annual Income Brackets — Individuals'}
              </CardTitle>
              <Badge variant="outline" className="text-xs font-mono">{activeCurrency}</Badge>
            </div>
            <CardDescription className="text-xs">
              {isFrench
                ? 'Répartition identifiée entre Artistes, Professionnels et Médias'
                : 'Identified breakdown across Artists, Professionals, and Media'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ResponsiveContainer width="100%" height={compact ? 240 : 290}>
              <BarChart data={incomeChartData} margin={{ top: 8, right: 12, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip
                  formatter={(value, name) => [value, name]}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.fullLabel || label}
                />
                <Legend />
                <Bar dataKey="artists" stackId="pp" name={isFrench ? 'Artistes' : 'Artists'} fill="#98261c" radius={[0, 0, 0, 0]} />
                <Bar dataKey="professionals" stackId="pp" name={isFrench ? 'Professionnels' : 'Professionals'} fill="#b66624" radius={[0, 0, 0, 0]} />
                <Bar dataKey="media" stackId="pp" name={isFrench ? 'Médias' : 'Media'} fill="#f7ad3e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>

            {!compact && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{isFrench ? `Tranche de revenu (${activeCurrency})` : `Income Bracket (${activeCurrency})`}</TableHead>
                      <TableHead className="text-right">{isFrench ? 'Artistes' : 'Artists'}</TableHead>
                      <TableHead className="text-right">{isFrench ? 'Pros' : 'Pros'}</TableHead>
                      <TableHead className="text-right">{isFrench ? 'Médias' : 'Media'}</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {byIncomeBracket.map((row) => (
                      <TableRow key={row.bracket_id}>
                        <TableCell className="font-medium text-xs sm:text-sm">
                          {formatBracketLabel(row, 'income', activeCurrency, isFrench, false)}
                        </TableCell>
                        <TableCell className="text-right">{row.artists_count}</TableCell>
                        <TableCell className="text-right">{row.professionals_count}</TableCell>
                        <TableCell className="text-right">{row.media_count}</TableCell>
                        <TableCell className="text-right font-semibold">
                          {row.total_count} <span className="text-xs text-muted-foreground">({row.percentage}%)</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Personnes morales: Chiffre d'affaires */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">
                {isFrench
                  ? 'Tranches de chiffre d’affaires — Personnes morales'
                  : 'Annual Turnover Brackets — Legal Entities'}
              </CardTitle>
              <Badge variant="outline" className="text-xs font-mono">{activeCurrency}</Badge>
            </div>
            <CardDescription className="text-xs">
              {isFrench
                ? 'Répartition identifiée entre Entreprises, Associations, ONG et Médias'
                : 'Identified breakdown across Companies, Associations, NGOs, and Media'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ResponsiveContainer width="100%" height={compact ? 240 : 290}>
              <BarChart data={turnoverChartData} margin={{ top: 8, right: 12, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip
                  formatter={(value, name) => [value, name]}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.fullLabel || label}
                />
                <Legend />
                <Bar dataKey="entreprise" stackId="pm" name={isFrench ? 'Entreprises' : 'Companies'} fill="#b66624" />
                <Bar dataKey="association" stackId="pm" name={isFrench ? 'Associations' : 'Associations'} fill="#98261c" />
                <Bar dataKey="ong" stackId="pm" name={isFrench ? 'ONG' : 'NGOs'} fill="#8f1b15" />
                <Bar dataKey="media" stackId="pm" name={isFrench ? 'Médias' : 'Media'} fill="#f7ad3e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>

            {!compact && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{isFrench ? `Tranche de CA (${activeCurrency})` : `Turnover Bracket (${activeCurrency})`}</TableHead>
                      <TableHead className="text-right">{isFrench ? 'Entr.' : 'Co.'}</TableHead>
                      <TableHead className="text-right">{isFrench ? 'Assoc.' : 'Assoc.'}</TableHead>
                      <TableHead className="text-right">ONG</TableHead>
                      <TableHead className="text-right">{isFrench ? 'Médias' : 'Media'}</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {byTurnoverBracket.map((row) => (
                      <TableRow key={row.bracket_id}>
                        <TableCell className="font-medium text-xs sm:text-sm">
                          {formatBracketLabel(row, 'turnover', activeCurrency, isFrench, false)}
                        </TableCell>
                        <TableCell className="text-right">{row.entreprise_count}</TableCell>
                        <TableCell className="text-right">{row.association_count}</TableCell>
                        <TableCell className="text-right">{row.ong_count}</TableCell>
                        <TableCell className="text-right">{row.media_count}</TableCell>
                        <TableCell className="text-right font-semibold">
                          {row.total_count} <span className="text-xs text-muted-foreground">({row.percentage}%)</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
