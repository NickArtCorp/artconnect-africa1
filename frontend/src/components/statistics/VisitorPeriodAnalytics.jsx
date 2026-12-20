import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import { 
  Eye, Users, MessageCircle, TrendingUp, Calendar, 
  BarChart3, Activity, ArrowUpRight, ArrowDownRight, Globe, Loader2 
} from 'lucide-react';
import { useLanguageStore, useStatisticsStore } from '@/store';

const COLORS = {
  visitors: '#98261c',     // Rouge Terre
  new_visitors: '#8f1b15', // Bordeaux Profond
  returning: '#b66624',    // Bronze Doré
  views: '#b66624',        // Bronze Doré
  messages: '#f7ad3e'      // Or Solaire
};

export default function VisitorPeriodAnalytics({ initialCountry = 'all' }) {
  const { t } = useLanguageStore();
  const { visitorTimelineData, isLoadingVisitorTimeline, fetchVisitorTimeline } = useStatisticsStore();

  const [period, setPeriod] = useState('month'); // 'month' | 'quarter' | 'semester' | 'year'
  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedCountry, setSelectedCountry] = useState(initialCountry);
  const [chartType, setChartType] = useState('area'); // 'area' | 'bar'

  useEffect(() => {
    fetchVisitorTimeline(selectedCountry, selectedYear, period);
  }, [selectedCountry, selectedYear, period, fetchVisitorTimeline]);

  const data = visitorTimelineData;
  const summary = data?.summary || {};

  // Get current dataset based on selected period
  const getDisplayData = () => {
    if (!data) return [];
    switch (period) {
      case 'quarter':
        return data.by_quarter || [];
      case 'semester':
        return data.by_semester || [];
      case 'year':
        return data.by_year || [];
      case 'month':
      default:
        return data.by_month || [];
    }
  };

  const displayData = getDisplayData();

  // African countries for filter
  const countries = [
    { value: 'all', label: 'Tous les pays (Afrique globale)' },
    { value: 'Maroc', label: 'Maroc' },
    { value: 'Sénégal', label: 'Sénégal' },
    { value: "Côte d'Ivoire", label: "Côte d'Ivoire" },
    { value: 'Nigéria', label: 'Nigéria' },
    { value: 'Cameroun', label: 'Cameroun' },
    { value: 'Algérie', label: 'Algérie' },
    { value: 'Tunisie', label: 'Tunisie' },
    { value: 'Égypte', label: 'Égypte' },
    { value: 'RDC', label: 'RDC' },
    { value: 'Kenya', label: 'Kenya' },
    { value: 'Afrique du Sud', label: 'Afrique du Sud' },
    { value: 'Mali', label: 'Mali' },
    { value: 'Ghana', label: 'Ghana' }
  ];

  return (
    <div className="space-y-6">
      {/* Header and Controls */}
      <Card className="border-border/60 shadow-sm overflow-hidden">
        <CardHeader className="pb-4 bg-muted/10 border-b">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Eye className="w-4 h-4" />
                </div>
                <CardTitle className="text-xl font-bold">
                  {t.statistics?.visitorEvolution || 'Fréquentation & Évolution des Visiteurs'}
                </CardTitle>
              </div>
              <CardDescription className="mt-1 text-xs sm:text-sm">
                {t.statistics?.visitorSubtitle || 'Analyse détaillée du flux des visiteurs par mois, trimestre, semestre et année'}
              </CardDescription>
            </div>

            {/* Filter toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Country selector */}
              <Select value={selectedCountry} onValueChange={setSelectedCountry}>
                <SelectTrigger className="w-44 h-9 text-xs">
                  <Globe className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
                  <SelectValue placeholder="Pays" />
                </SelectTrigger>
                <SelectContent>
                  {countries.map(c => (
                    <SelectItem key={c.value} value={c.value} className="text-xs">
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Year selector (only when not in 'year' view) */}
              <Select 
                value={selectedYear} 
                onValueChange={setSelectedYear}
                disabled={period === 'year'}
              >
                <SelectTrigger className="w-28 h-9 text-xs">
                  <Calendar className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
                  <SelectValue placeholder="Année" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2026">2026</SelectItem>
                  <SelectItem value="2025">2025</SelectItem>
                  <SelectItem value="2024">2024</SelectItem>
                  <SelectItem value="2023">2023</SelectItem>
                </SelectContent>
              </Select>

              {/* Chart type toggle */}
              <div className="flex border rounded-lg p-0.5 bg-background">
                <button
                  type="button"
                  onClick={() => setChartType('area')}
                  className={`px-2 py-1 text-xs rounded font-medium transition-all ${
                    chartType === 'area' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  }`}
                  title="Courbe continue"
                >
                  Courbe
                </button>
                <button
                  type="button"
                  onClick={() => setChartType('bar')}
                  className={`px-2 py-1 text-xs rounded font-medium transition-all ${
                    chartType === 'bar' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  }`}
                  title="Histogramme"
                >
                  Barres
                </button>
              </div>
            </div>
          </div>

          {/* Period selector tabs: Mois, Trimestre, Semestre, An */}
          <div className="pt-4 flex flex-wrap gap-2 items-center">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mr-2">
              Période :
            </span>
            <Button
              type="button"
              variant={period === 'month' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPeriod('month')}
              className="rounded-full text-xs h-8 px-3.5 gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5" />
              {t.statistics?.byMonth || 'Par Mois'} (12 mois)
            </Button>
            <Button
              type="button"
              variant={period === 'quarter' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPeriod('quarter')}
              className="rounded-full text-xs h-8 px-3.5 gap-1.5"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              {t.statistics?.byQuarter || 'Par Trimestre'} (T1 - T4)
            </Button>
            <Button
              type="button"
              variant={period === 'semester' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPeriod('semester')}
              className="rounded-full text-xs h-8 px-3.5 gap-1.5"
            >
              <Activity className="w-3.5 h-3.5" />
              {t.statistics?.bySemester || 'Par Semestre'} (S1 - S2)
            </Button>
            <Button
              type="button"
              variant={period === 'year' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPeriod('year')}
              className="rounded-full text-xs h-8 px-3.5 gap-1.5"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              {t.statistics?.byYear || 'Par An'} (2023 - 2026)
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-6 space-y-6">
          {/* 4 Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 rounded-xl border bg-gradient-to-br from-[#98261c]/5 to-transparent">
              <div className="flex items-center justify-between text-muted-foreground mb-1">
                <span className="text-xs font-medium">{t.statistics?.uniqueVisitors || 'Visiteurs Uniques'}</span>
                <Users className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e]" />
              </div>
              <div className="text-2xl font-black text-foreground">
                {(summary.total_visitors || 0).toLocaleString()}
              </div>
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#b66624] dark:text-[#f7ad3e] mt-1">
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>{summary.annual_growth || '+18.0%'} vs N-1</span>
              </div>
            </div>

            <div className="p-4 rounded-xl border bg-gradient-to-br from-[#b66624]/5 to-transparent">
              <div className="flex items-center justify-between text-muted-foreground mb-1">
                <span className="text-xs font-medium">{t.statistics?.profileViews || 'Vues de Profils'}</span>
                <Eye className="w-4 h-4 text-[#b66624] dark:text-[#f7ad3e]" />
              </div>
              <div className="text-2xl font-black text-foreground">
                {(summary.total_views || 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                Moy. {summary.views_per_visitor || '3.2'} vues / visiteur
              </div>
            </div>

            <div className="p-4 rounded-xl border bg-gradient-to-br from-[#f7ad3e]/10 to-transparent">
              <div className="flex items-center justify-between text-muted-foreground mb-1">
                <span className="text-xs font-medium">{t.statistics?.messagesSent || 'Prises de Contact'}</span>
                <MessageCircle className="w-4 h-4 text-[#f7ad3e]" />
              </div>
              <div className="text-2xl font-black text-foreground">
                {(summary.total_messages || 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                Messages envoyés aux artistes
              </div>
            </div>

            <div className="p-4 rounded-xl border bg-gradient-to-br from-[#8f1b15]/5 to-transparent">
              <div className="flex items-center justify-between text-muted-foreground mb-1">
                <span className="text-xs font-medium">
                  {period === 'quarter' ? 'Moy. Trimestrielle' : period === 'semester' ? 'Moy. Semestrielle' : 'Moy. Mensuelle'}
                </span>
                <TrendingUp className="w-4 h-4 text-[#8f1b15] dark:text-[#f7ad3e]" />
              </div>
              <div className="text-2xl font-black text-foreground">
                {period === 'quarter' 
                  ? (summary.quarterly_average || 0).toLocaleString() 
                  : period === 'semester'
                    ? (summary.semester_average || 0).toLocaleString()
                    : (summary.monthly_average || 0).toLocaleString()
                }
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                Pic : <strong className="text-foreground">{summary.peak_period || 'Octobre'}</strong>
              </div>
            </div>
          </div>

          {/* Interactive Chart */}
          <div className="border rounded-xl p-4 bg-card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  Graphique de Fréquentation — {
                    period === 'month' ? `Par Mois (${selectedYear})` :
                    period === 'quarter' ? `Par Trimestre (${selectedYear})` :
                    period === 'semester' ? `Par Semestre (${selectedYear})` :
                    'Par Année (2023 - 2026)'
                  }
                </h4>
                <p className="text-xs text-muted-foreground">
                  Comparaison des visiteurs uniques, vues de profils et interactions
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-xs bg-[#98261c]" />
                  <span className="text-muted-foreground">Visiteurs</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-xs bg-[#b66624]" />
                  <span className="text-muted-foreground">Vues</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-xs bg-[#f7ad3e]" />
                  <span className="text-muted-foreground">Messages</span>
                </div>
              </div>
            </div>

            {isLoadingVisitorTimeline ? (
              <div className="h-72 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                {chartType === 'area' ? (
                  <AreaChart data={displayData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="visitorGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={COLORS.visitors} stopOpacity={0.4} />
                        <stop offset="95%" stopColor={COLORS.visitors} stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="viewsGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={COLORS.views} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={COLORS.views} stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="short_label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#1d1d1b', borderColor: '#3a3a35', borderRadius: '8px', color: '#fff' }}
                      formatter={(val, name) => [
                        val.toLocaleString(), 
                        name === 'visitors' ? 'Visiteurs Uniques' : name === 'views' ? 'Vues Profils' : 'Messages'
                      ]}
                      labelFormatter={(l, payload) => payload?.[0]?.payload?.label || l}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="views" 
                      stroke={COLORS.views} 
                      strokeWidth={2}
                      fillOpacity={1} 
                      fill="url(#viewsGradient)" 
                      name="views"
                    />
                    <Area 
                      type="monotone" 
                      dataKey="visitors" 
                      stroke={COLORS.visitors} 
                      strokeWidth={2.5}
                      fillOpacity={1} 
                      fill="url(#visitorGradient)" 
                      name="visitors"
                    />
                  </AreaChart>
                ) : (
                  <BarChart data={displayData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="short_label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#1d1d1b', borderColor: '#3a3a35', borderRadius: '8px', color: '#fff' }}
                      formatter={(val, name) => [
                        val.toLocaleString(), 
                        name === 'visitors' ? 'Visiteurs' : name === 'views' ? 'Vues' : 'Messages'
                      ]}
                    />
                    <Bar dataKey="visitors" fill={COLORS.visitors} radius={[4, 4, 0, 0]} name="visitors" />
                    <Bar dataKey="views" fill={COLORS.views} radius={[4, 4, 0, 0]} name="views" />
                    <Bar dataKey="messages" fill={COLORS.messages} radius={[4, 4, 0, 0]} name="messages" />
                  </BarChart>
                )}
              </ResponsiveContainer>
            )}
          </div>

          {/* Detailed Period Breakdown Table */}
          <div className="border rounded-xl overflow-hidden">
            <div className="bg-muted/40 px-4 py-3 border-b flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  Tableau Récapitulatif : {
                    period === 'month' ? 'Par Mois' :
                    period === 'quarter' ? 'Par Trimestre' :
                    period === 'semester' ? 'Par Semestre' :
                    'Par Année'
                  }
                </h4>
                <p className="text-xs text-muted-foreground">
                  Détail exhaustif des visiteurs uniques, nouveaux, récurrents et volume de vues
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-xs">
                {displayData.length} périodes
              </Badge>
            </div>

            <Table>
              <TableHeader>
                <TableRow className="bg-muted/20">
                  <TableHead className="font-bold">Période</TableHead>
                  <TableHead className="text-right font-bold">Visiteurs Uniques</TableHead>
                  <TableHead className="text-right font-bold text-[#8f1b15] dark:text-[#f7ad3e]">Nouveaux</TableHead>
                  <TableHead className="text-right font-bold text-[#b66624] dark:text-[#f7ad3e]">Récurrents</TableHead>
                  <TableHead className="text-right font-bold text-[#98261c] dark:text-[#f7ad3e]">Vues de Profils</TableHead>
                  <TableHead className="text-right font-bold text-[#b66624] dark:text-[#f7ad3e]">Messages</TableHead>
                  <TableHead className="text-right font-bold">Tendance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayData.map((row) => (
                  <TableRow key={row.id} className="hover:bg-muted/30">
                    <TableCell className="font-semibold text-foreground">
                      {row.label}
                    </TableCell>
                    <TableCell className="text-right font-bold text-primary">
                      {row.visitors.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right font-medium text-[#8f1b15] dark:text-[#f7ad3e]">
                      {row.new_visitors.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right font-medium text-[#b66624] dark:text-[#f7ad3e]">
                      {row.returning_visitors.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right font-medium text-[#98261c] dark:text-[#f7ad3e]">
                      {row.views.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right font-medium text-[#b66624] dark:text-[#f7ad3e]">
                      {row.messages.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <span className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full ${
                        row.growth.startsWith('+') 
                          ? 'bg-[#f7ad3e]/20 text-[#1d1d1b] dark:text-[#f7ad3e]' 
                          : 'bg-[#8f1b15]/15 text-[#8f1b15] dark:text-[#f7ad3e]'
                      }`}>
                        {row.growth}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
