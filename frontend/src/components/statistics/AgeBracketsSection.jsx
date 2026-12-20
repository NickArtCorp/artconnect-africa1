import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ShieldCheck, Users, Calendar } from 'lucide-react';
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
import { useLanguageStore } from '@/store';
import { getAgeBracketLabel } from '@/lib/financialBrackets';

/**
 * Displays identified age-bracket statistics for Personnes Physiques
 * (Artistes, Professionnels, Médias individuels).
 * Strictly aggregated by predefined age bracket — never exposed on public profiles.
 */
export default function AgeBracketsSection({
  byAgeBracket = [],
  ageSummary = null,
  compact = false
}) {
  const { language, t } = useLanguageStore();
  const isFrench = language === 'fr' || t.common?.isFrench;

  const summary = ageSummary || {};

  const ageChartData = (byAgeBracket || []).map((b) => ({
    name: getAgeBracketLabel(b, isFrench, true),
    fullLabel: getAgeBracketLabel(b, isFrench, false),
    artists: b.artists_count || 0,
    professionals: b.professionals_count || 0,
    media: b.media_count || 0,
    total: b.total_count || 0,
    percentage: b.percentage || 0
  }));

  const dominantLabel = summary.dominant_bracket
    ? getAgeBracketLabel(summary.dominant_bracket, isFrench, false)
    : (isFrench ? 'Aucune donnée' : 'No data');

  return (
    <div className="space-y-6">
      {!compact && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm space-y-1">
            <p className="font-semibold text-foreground">
              {isFrench
                ? 'Répartition démographique par tranches d’âge — Personnes physiques'
                : 'Age Bracket Demographics — Individuals'}
            </p>
            <p className="text-muted-foreground">
              {isFrench
                ? 'Les tranches d’âge des artistes, professionnels et médias individuels sont collectées uniquement par tranches prédéfinies à des fins statistiques et ne sont jamais affichées sur les profils.'
                : 'Age brackets for individual artists, professionals, and media are collected strictly by predefined range for statistical analysis and are never displayed on member profiles.'}
            </p>
          </div>
        </div>
      )}

      <Card className="border-border/70">
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e]" />
              {isFrench
                ? 'Tranches d’âge — Personnes physiques'
                : 'Age Brackets — Individuals'}
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              {isFrench
                ? 'Répartition identifiée entre Artistes, Professionnels et Médias individuels'
                : 'Identified breakdown across Individual Artists, Professionals, and Media'}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="border-[#98261c]/40 text-[#98261c] dark:border-[#f7ad3e]/40 dark:text-[#f7ad3e]">
              {isFrench ? 'Artistes' : 'Artists'} : {summary.artists_count ?? 0}
            </Badge>
            <Badge variant="outline" className="border-[#b66624]/40 text-[#b66624] dark:border-[#b66624]/60 dark:text-[#f7ad3e]">
              {isFrench ? 'Professionnels' : 'Professionals'} : {summary.professionals_count ?? 0}
            </Badge>
            <Badge variant="outline" className="border-[#8f1b15]/40 text-[#8f1b15] dark:border-[#f7ad3e]/30 dark:text-[#f7ad3e]/90">
              {isFrench ? 'Médias' : 'Media'} : {summary.media_count ?? 0}
            </Badge>
            <Badge variant="secondary">
              {summary.total_respondents ?? 0} {isFrench ? 'profils' : 'profiles'}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 text-xs bg-muted/40 rounded-lg px-3 py-2">
            <Calendar className="w-4 h-4 text-[#b66624] dark:text-[#f7ad3e] shrink-0" />
            <span className="text-muted-foreground">
              {isFrench ? 'Tranche d’âge dominante :' : 'Dominant age bracket:'}
            </span>
            <span className="font-semibold text-foreground">{dominantLabel}</span>
            {summary.dominant_bracket?.percentage ? (
              <Badge variant="secondary" className="ml-auto">{summary.dominant_bracket.percentage}%</Badge>
            ) : null}
          </div>

          <ResponsiveContainer width="100%" height={compact ? 230 : 290}>
            <BarChart data={ageChartData} margin={{ top: 8, right: 12, left: 0, bottom: 10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" fontSize={11} />
              <YAxis allowDecimals={false} fontSize={11} />
              <Tooltip
                formatter={(value, name) => [value, name]}
                labelFormatter={(label, payload) => payload?.[0]?.payload?.fullLabel || label}
              />
              <Legend />
              <Bar dataKey="artists" stackId="age" name={isFrench ? 'Artistes' : 'Artists'} fill="#98261c" />
              <Bar dataKey="professionals" stackId="age" name={isFrench ? 'Professionnels' : 'Professionals'} fill="#b66624" />
              <Bar dataKey="media" stackId="age" name={isFrench ? 'Médias' : 'Media'} fill="#f7ad3e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>

          {!compact && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{isFrench ? 'Tranche d’âge' : 'Age Bracket'}</TableHead>
                    <TableHead className="text-right">{isFrench ? 'Artistes' : 'Artists'}</TableHead>
                    <TableHead className="text-right">{isFrench ? 'Professionnels' : 'Professionals'}</TableHead>
                    <TableHead className="text-right">{isFrench ? 'Médias' : 'Media'}</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(byAgeBracket || []).map((row) => (
                    <TableRow key={row.bracket_id}>
                      <TableCell className="font-medium text-xs sm:text-sm">
                        {getAgeBracketLabel(row, isFrench, false)}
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
    </div>
  );
}
