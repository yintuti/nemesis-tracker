'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { LanguageToggle } from '@/components/LanguageToggle';
import {
  formatCompactRecord,
  formatRecord,
  getChampionClassLabel,
  type LoadingStepKey,
  type SummonerErrorKey,
  useLanguage,
} from '@/i18n';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
const FALLBACK_DDRAGON_VERSION = '15.24.1';
const ALL_FILTER_VALUE = 'all';

const LOADING_STEPS: LoadingStepKey[] = [
  'locatingSummoner',
  'analyzingMatches',
  'calculatingNemeses',
  'preparingDashboard',
];

const CHAMPION_IMAGE_OVERRIDES: Record<string, string> = {
  BelVeth: 'Belveth',
  "Bel'Veth": 'Belveth',
  ChoGath: 'Chogath',
  "Cho'Gath": 'Chogath',
  KaiSa: 'Kaisa',
  "Kai'Sa": 'Kaisa',
  KhaZix: 'Khazix',
  "Kha'Zix": 'Khazix',
  VelKoz: 'Velkoz',
  "Vel'Koz": 'Velkoz',
  MonkeyKing: 'MonkeyKing',
  Wukong: 'MonkeyKing',
  'Nunu & Willump': 'Nunu',
  'Renata Glasc': 'Renata',
};

type ResultFilter = 'all' | 'winning' | 'losing';
type SortMode = 'games' | 'worst' | 'best';

function getChampionAssetId(championName: string) {
  return CHAMPION_IMAGE_OVERRIDES[championName] ?? championName.replace(/[^A-Za-z0-9]/g, '');
}

function getChampionIcon(championName: string, version: string) {
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${getChampionAssetId(championName)}.png`;
}

type Summoner = {
  game_name: string;
  tag_line: string;
  puuid: string;
  profile_icon_id?: number;
};

type PipelineStats = {
  total_matches: number;
  winrate: number;
};

type PipelineData = {
  summoner: Summoner;
  stats: PipelineStats;
};

type MatchupStats = {
  opponent_champion: string;
  wins: number;
  losses: number;
  total: number;
  winrate: number;
  class: string;
};

type ClassStats = {
  class: string;
  wins: number;
  losses: number;
  total: number;
  winrate: number;
};

type NemesisData = {
  nemesis: {
    champion: string;
    wins: number;
    losses: number;
    winrate: number;
    class: string;
  } | null;
  class_stats: ClassStats[];
  champion_stats: MatchupStats[];
};

type ChampionStats = {
  champion: string;
  wins: number;
  losses: number;
  total: number;
  winrate: number;
};

function getMatchupTotal(matchup: Pick<MatchupStats, 'wins' | 'losses' | 'total'>) {
  return matchup.total ?? matchup.wins + matchup.losses;
}

function compareMatchups(a: MatchupStats, b: MatchupStats, sortMode: SortMode) {
  const totalDifference = getMatchupTotal(b) - getMatchupTotal(a);

  if (sortMode === 'games') {
    return totalDifference || a.winrate - b.winrate || a.opponent_champion.localeCompare(b.opponent_champion);
  }

  if (sortMode === 'best') {
    return b.winrate - a.winrate || totalDifference || a.opponent_champion.localeCompare(b.opponent_champion);
  }

  return a.winrate - b.winrate || totalDifference || a.opponent_champion.localeCompare(b.opponent_champion);
}

function filterAndSortMatchups(
  matchups: MatchupStats[],
  classFilter: string,
  resultFilter: ResultFilter,
  sortMode: SortMode,
) {
  return matchups
    .filter((matchup) => getMatchupTotal(matchup) > 0)
    .filter((matchup) => classFilter === ALL_FILTER_VALUE || matchup.class === classFilter)
    .filter((matchup) => {
      if (resultFilter === 'winning') return matchup.wins > matchup.losses;
      if (resultFilter === 'losing') return matchup.losses > matchup.wins;
      return true;
    })
    .sort((a, b) => compareMatchups(a, b, sortMode));
}

function getClassOptions(matchups: MatchupStats[]) {
  return Array.from(new Set(matchups.map((matchup) => matchup.class))).sort();
}

export default function SummonerPage() {
  const params = useParams();
  const gameName = decodeURIComponent(params.game_name as string);
  const tagLine = decodeURIComponent(params.tag_line as string);

  const [loading, setLoading] = useState(true);
  const [profileIconFailed, setProfileIconFailed] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [errorKey, setErrorKey] = useState<SummonerErrorKey | null>(null);
  const [dataDragonVersion, setDataDragonVersion] = useState(FALLBACK_DDRAGON_VERSION);
  const [pipeline, setPipeline] = useState<PipelineData | null>(null);
  const [nemesis, setNemesis] = useState<NemesisData | null>(null);
  const [champions, setChampions] = useState<ChampionStats[]>([]);
  const [selectedChampion, setSelectedChampion] = useState<ChampionStats | null>(null);
  const [selectedChampionMatchups, setSelectedChampionMatchups] = useState<MatchupStats[]>([]);
  const [matchupsLoading, setMatchupsLoading] = useState(false);
  const [matchupsError, setMatchupsError] = useState(false);
  const [listMode, setListMode] = useState<'worst' | 'best' | null>(null);
  const [rankingClassFilter, setRankingClassFilter] = useState(ALL_FILTER_VALUE);
  const [rankingSort, setRankingSort] = useState<SortMode>('games');
  const [matchupClassFilter, setMatchupClassFilter] = useState(ALL_FILTER_VALUE);
  const [matchupResultFilter, setMatchupResultFilter] = useState<ResultFilter>('all');
  const [matchupSort, setMatchupSort] = useState<SortMode>('games');
  const { language, t, toggleLanguage } = useLanguage();
  const dashboard = t.summoner;
  const spotlightRef = useRef<HTMLElement>(null);
  const worstCardRef = useRef<HTMLButtonElement>(null);
  const bestCardRef = useRef<HTMLButtonElement>(null);

  function toggleRanking(mode: 'worst' | 'best') {
    setRankingClassFilter(ALL_FILTER_VALUE);
    setRankingSort(mode);
    setListMode(listMode === mode ? null : mode);
  }

  function returnToSpotlight(close = false) {
    const card = listMode === 'best' ? bestCardRef.current : worstCardRef.current;
    if (close) setListMode(null);
    card?.focus({ preventScroll: true });
    spotlightRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    });
  }

  useEffect(() => {
    let step = 0;
    const stepInterval = setInterval(() => {
      step++;
      if (step < LOADING_STEPS.length) setLoadingStep(step);
    }, 800);

    let prog = 0;
    const progInterval = setInterval(() => {
      prog += 1;
      if (prog <= 90) setProgress(prog);
    }, 30);

    async function fetchAll() {
      try {
        const pipelineRes = await fetch(`${API}/player/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`, { signal: AbortSignal.timeout(250_000) });
        if (!pipelineRes.ok) throw new Error(pipelineRes.status === 404 ? 'summonerNotFound' : 'loadFailed');
        const pipelineData = await pipelineRes.json();
        setPipeline(pipelineData);

        const puuid = pipelineData.summoner.puuid;

        const [nemesisRes, championsRes] = await Promise.all([
          fetch(`${API}/nemesis/${puuid}`, { signal: AbortSignal.timeout(30_000) }),
          fetch(`${API}/player/champions/${puuid}`, { signal: AbortSignal.timeout(30_000) }),
        ]);
        if (!nemesisRes.ok || !championsRes.ok) throw new Error('loadFailed');

        const nemesisData = await nemesisRes.json();
        const championsData = await championsRes.json();

        setNemesis(nemesisData);
        setChampions(championsData);
        setProgress(100);

        setTimeout(() => setLoading(false), 400);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '';
        setErrorKey(message === 'summonerNotFound' ? 'summonerNotFound' : 'loadFailed');
        setLoading(false);
      }
    }

    fetchAll();
    return () => {
      clearInterval(stepInterval);
      clearInterval(progInterval);
    };
  }, [gameName, tagLine]);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchDataDragonVersion() {
      try {
        const response = await fetch('https://ddragon.leagueoflegends.com/api/versions.json', {
          signal: controller.signal,
        });
        if (!response.ok) return;

        const versions = await response.json() as string[];
        if (versions[0]) setDataDragonVersion(versions[0]);
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    fetchDataDragonVersion();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const puuid = pipeline?.summoner.puuid;

    if (!selectedChampion || !puuid) return;

    const controller = new AbortController();
    const championName = selectedChampion.champion;
    const summonerPuuid = puuid;

    async function fetchChampionMatchups() {
      setMatchupsLoading(true);
      setMatchupsError(false);

      try {
        const response = await fetch(
          `${API}/nemesis/${encodeURIComponent(summonerPuuid)}/champion/${encodeURIComponent(championName)}`,
          { signal: controller.signal },
        );

        if (!response.ok) throw new Error('matchupsFailed');

        const data = await response.json() as MatchupStats[];
        setSelectedChampionMatchups(data.filter((matchup) => getMatchupTotal(matchup) > 0));
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') return;

        setSelectedChampionMatchups([]);
        setMatchupsError(true);
      } finally {
        if (!controller.signal.aborted) setMatchupsLoading(false);
      }
    }

    fetchChampionMatchups();
    return () => controller.abort();
  }, [pipeline?.summoner.puuid, selectedChampion]);

  function handleChampionSelection(champion: ChampionStats) {
    const nextChampion = selectedChampion?.champion === champion.champion ? null : champion;

    setSelectedChampion(nextChampion);
    setSelectedChampionMatchups([]);
    setMatchupsLoading(Boolean(nextChampion));
    setMatchupsError(false);
    setMatchupClassFilter(ALL_FILTER_VALUE);
    setMatchupResultFilter('all');
    setMatchupSort('games');
  }

  if (loading || errorKey) {
    return (
      <div className="loading-root">
        <LanguageToggle
          language={language}
          label={t.common.switchLanguage}
          onToggle={toggleLanguage}
        />

        <div className="bg-overlay" />
        <div className="bg-grid" />
        {errorKey ? (
          <div className="loading-content">
            <p className="error-text">{dashboard.errors[errorKey]}</p>
            <Link href="/" className="back-link"><span aria-hidden="true">&larr;</span> {t.common.back}</Link>
          </div>
        ) : (
          <div className="loading-content">
            <p className="loading-name">{gameName}<span className="loading-tag">#{tagLine}</span></p>
            <div className="loading-title-wrap">
              <h1 className="loading-title">NEMESIS</h1>
              <div className="loading-pulse" />
            </div>
            <p className="loading-step">{dashboard.loadingSteps[LOADING_STEPS[loadingStep]]}</p>
            <div className="progress-track">
              <div className="progress-bar" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}
        <Style />
      </div>
    );
  }

  const summoner = pipeline?.summoner;
  const stats = pipeline?.stats;
  const totalMatches = stats?.total_matches ?? 0;
  const overallWinrate = stats?.winrate ?? 0;
  const topNemesis = nemesis?.nemesis;
  const classStats = nemesis?.class_stats || [];
  const globalMatchups = (nemesis?.champion_stats || []).filter((matchup) => getMatchupTotal(matchup) > 0);
  const bestChamp = [...globalMatchups].sort((a, b) => compareMatchups(a, b, 'best'))[0];
  const rankingMatchups = globalMatchups.filter((matchup) =>
    listMode === 'best' ? matchup.wins >= matchup.losses : matchup.wins <= matchup.losses,
  );
  const rankingClassOptions = getClassOptions(rankingMatchups);
  const matchupClassOptions = getClassOptions(selectedChampionMatchups);
  const filteredRankingMatchups = filterAndSortMatchups(
    rankingMatchups,
    rankingClassFilter,
    'all',
    rankingSort,
  );
  const filteredSelectedChampionMatchups = filterAndSortMatchups(
    selectedChampionMatchups,
    matchupClassFilter,
    matchupResultFilter,
    matchupSort,
  );
  const sortLabels: Record<SortMode, string> = {
    games: dashboard.filters.mostGames,
    worst: dashboard.filters.worstWinRate,
    best: dashboard.filters.bestWinRate,
  };
  const rankingTitle = listMode === 'best' ? dashboard.positiveRanking : dashboard.negativeRanking;
  const rankingSortLabels: Record<SortMode, string> = {
    games: dashboard.filters.mostGames,
    worst: dashboard.lowestFirst,
    best: dashboard.highestFirst,
  };

  return (
    <div className="dash-root">
      <LanguageToggle
        language={language}
        label={t.common.switchLanguage}
        onToggle={toggleLanguage}
      />

      <div className="bg-overlay" />
      <div className="bg-grid" />

      <div className="dash-content">
        <header className="dash-header">
          <div className="dashboard-nav">
          <Link href="/" className="back-link"><span aria-hidden="true">&larr;</span> {t.common.back}</Link>
          <h1 className="dashboard-title">Nemesis Tracker</h1>
          </div>
          <div className="summoner-info">
            <div className="profile-avatar">
              {summoner?.profile_icon_id != null && !profileIconFailed ? (
                <Image src={`https://ddragon.leagueoflegends.com/cdn/${dataDragonVersion}/img/profileicon/${summoner.profile_icon_id}.png`} alt={summoner.game_name} width={88} height={88} unoptimized onError={() => setProfileIconFailed(true)} />
              ) : <span>{summoner?.game_name?.slice(0, 2).toUpperCase()}</span>}
            </div>
            <div className="profile-identity">
            <h2 className="summoner-name">{summoner?.game_name}<span className="summoner-tag">#{summoner?.tag_line}</span></h2>
            </div>
            <div className="profile-stats">
              <div className="queue-summary"><span className="profile-queue">SOLO · DUO</span><strong>{totalMatches}</strong><span>{dashboard.matchesAnalyzed}</span></div>
              <div><strong className={overallWinrate >= 50 ? 'wr-positive' : 'wr-negative'}>{overallWinrate}%</strong><span>{dashboard.overallWinRate}</span><p className="summoner-meta">{formatCompactRecord(champions.reduce((sum, c) => sum + c.wins, 0), champions.reduce((sum, c) => sum + c.losses, 0), language)}</p></div>
            </div>
          </div>
        </header>

        <section className="spotlight-section" ref={spotlightRef}>
          <button
            type="button"
            ref={worstCardRef}
            className={`spotlight-card nemesis-card ${listMode === 'worst' ? 'selected' : ''}`}
            aria-expanded={listMode === 'worst'}
            aria-controls={listMode ? 'matchup-ranking' : undefined}
            onClick={() => toggleRanking('worst')}
          >
            <span className="card-eyebrow">{dashboard.mortalEnemy}</span>
            {topNemesis ? (
              <>
                <Image className="champ-icon" src={getChampionIcon(topNemesis.champion, dataDragonVersion)} alt={topNemesis.champion} width={80} height={80} unoptimized onError={(e) => (e.currentTarget.src = '/fallback.png')} />
                <p className="champ-name">{topNemesis.champion}</p>
                <p className="champ-class">{getChampionClassLabel(topNemesis.class, language)}</p>
                <p className="champ-wr wr-negative">{topNemesis.winrate}% {t.common.winRate}</p>
                <p className="champ-record">{formatCompactRecord(topNemesis.wins, topNemesis.losses, language)}</p>
              </>
            ) : <p className="no-data">{t.common.noData}</p>}
            <span className="card-hint">{listMode === 'worst' ? <><span aria-hidden="true">&#10003; </span>{dashboard.selectedRanking}</> : dashboard.clickRanking}</span>
          </button>

          <button
            type="button"
            ref={bestCardRef}
            className={`spotlight-card best-card ${listMode === 'best' ? 'selected' : ''}`}
            aria-expanded={listMode === 'best'}
            aria-controls={listMode ? 'matchup-ranking' : undefined}
            onClick={() => toggleRanking('best')}
          >
            <span className="card-eyebrow">{dashboard.bestWinRate}</span>
            {bestChamp ? (
              <>
                <Image className="champ-icon" src={getChampionIcon(bestChamp.opponent_champion, dataDragonVersion)} alt={bestChamp.opponent_champion} width={80} height={80} unoptimized onError={(e) => (e.currentTarget.src = '/fallback.png')} />
                <p className="champ-name">{bestChamp.opponent_champion}</p>
                <p className="champ-class">{getChampionClassLabel(bestChamp.class, language)}</p>
                <p className="champ-wr wr-positive">{bestChamp.winrate}% {t.common.winRate}</p>
                <p className="champ-record">{formatCompactRecord(bestChamp.wins, bestChamp.losses, language)}</p>
              </>
            ) : <p className="no-data">{t.common.noData}</p>}
            <span className="card-hint">{listMode === 'best' ? <><span aria-hidden="true">&#10003; </span>{dashboard.selectedRanking}</> : dashboard.clickRanking}</span>
          </button>
        </section>

        {listMode && (
          <section className={`list-section ranking-panel mode-${listMode}`} id="matchup-ranking" aria-labelledby="ranking-title">
            <div className="ranking-navigation">
              <div className="ranking-heading">
                <h3 id="ranking-title">{listMode === 'best' ? dashboard.bestWinRate : dashboard.mortalEnemy}</h3>
                <span className="ranking-scope">{rankingTitle}</span>
              </div>
              <div className="ranking-actions">
                <button type="button" className="ranking-action" title={dashboard.backToSpotlight} aria-label={dashboard.backToSpotlight} onClick={() => returnToSpotlight()}>
                  <span aria-hidden="true">&uarr;</span>
                  <span className="ranking-tooltip">{dashboard.backToSpotlight}</span>
                </button>
                <button type="button" className="ranking-action" title={dashboard.closeRanking} aria-label={dashboard.closeRanking} onClick={() => returnToSpotlight(true)}>
                  <span aria-hidden="true">&times;</span>
                  <span className="ranking-tooltip">{dashboard.closeRanking}</span>
                </button>
              </div>
            </div>
            <div className="filter-bar">
              <label className="filter-field">
                <span>{dashboard.filters.class}</span>
                <select className="filter-select" value={rankingClassFilter} onChange={(event) => setRankingClassFilter(event.target.value)}>
                  <option value={ALL_FILTER_VALUE}>{dashboard.filters.allClasses}</option>
                  {rankingClassOptions.map((championClass) => (
                    <option key={championClass} value={championClass}>
                      {getChampionClassLabel(championClass, language)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="filter-field filter-sort">
                <span>{dashboard.filters.sort}</span>
                <div className="segmented-control">
                  {(['games', 'worst', 'best'] as SortMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`segment-button ${rankingSort === mode ? 'active' : ''}`}
                      onClick={() => setRankingSort(mode)}
                    >
                      {rankingSortLabels[mode]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="champ-list">
              {filteredRankingMatchups.length > 0 ? (
                filteredRankingMatchups.map((c) => (
                  <div key={c.opponent_champion} className="list-row">
                    <Image className="list-icon" src={getChampionIcon(c.opponent_champion, dataDragonVersion)} alt={c.opponent_champion} width={36} height={36} unoptimized onError={(e) => (e.currentTarget.src = '/fallback.png')} />
                    <span className="list-name">{c.opponent_champion}</span>
                    <span className="list-class">{getChampionClassLabel(c.class, language)}</span>
                    <span className="list-record">{formatCompactRecord(c.wins, c.losses, language)}</span>
                    <span className={`list-wr ${c.winrate >= 50 ? 'wr-positive' : 'wr-negative'}`}>{c.winrate}%</span>
                    <div className="list-bar-track">
                      <div className="list-bar" style={{ width: `${c.winrate}%`, background: c.winrate >= 50 ? '#4A9B6F' : '#C84B4B' }} />
                    </div>
                  </div>
                ))
              ) : (
                <p className="empty-state">{dashboard.filters.noMatches}</p>
              )}
            </div>
          </section>
        )}

        <section className="class-section">
          <h3 className="section-title">{dashboard.classWinRate}</h3>
          <div className="class-grid">
            {classStats.map((c) => (
              <div key={c.class} className="class-card">
                <span className="class-name">{getChampionClassLabel(c.class, language)}</span>
                <span className={`class-wr ${c.winrate >= 50 ? 'wr-positive' : 'wr-negative'}`}>{c.winrate}%</span>
                <div className="class-bar-track">
                  <div className="class-bar" style={{ width: `${c.winrate}%`, background: c.winrate >= 50 ? '#4A9B6F' : '#C84B4B' }} />
                </div>
                <span className="class-record">{formatRecord(c.wins, c.losses, language)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="played-section">
          <h3 className="section-title">{dashboard.playedChampions}</h3>
          <div className="played-grid">
            {champions.map((c) => (
              <div key={c.champion} className={`played-card ${selectedChampion?.champion === c.champion ? 'active' : ''}`} onClick={() => handleChampionSelection(c)}>
                <Image className="played-icon" src={getChampionIcon(c.champion, dataDragonVersion)} alt={c.champion} width={56} height={56} unoptimized onError={(e) => (e.currentTarget.src = '/fallback.png')} />
                <p className="played-name">{c.champion}</p>
                <p className={`played-wr ${c.winrate >= 50 ? 'wr-positive' : 'wr-negative'}`}>{c.winrate}%</p>
                <p className="played-record">{formatCompactRecord(c.wins, c.losses, language)}</p>
              </div>
            ))}
          </div>
        </section>

        {selectedChampion && (
          <section className="matchup-section">
            <h3 className="section-title">{dashboard.matchupsPlaying} {selectedChampion.champion}</h3>
            <div className="filter-bar">
              <label className="filter-field">
                <span>{dashboard.filters.class}</span>
                <select className="filter-select" value={matchupClassFilter} onChange={(event) => setMatchupClassFilter(event.target.value)}>
                  <option value={ALL_FILTER_VALUE}>{dashboard.filters.allClasses}</option>
                  {matchupClassOptions.map((championClass) => (
                    <option key={championClass} value={championClass}>
                      {getChampionClassLabel(championClass, language)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="filter-field">
                <span>{dashboard.filters.result}</span>
                <select className="filter-select" value={matchupResultFilter} onChange={(event) => setMatchupResultFilter(event.target.value as ResultFilter)}>
                  <option value="all">{dashboard.filters.allResults}</option>
                  <option value="winning">{dashboard.filters.winning}</option>
                  <option value="losing">{dashboard.filters.losing}</option>
                </select>
              </label>

              <div className="filter-field filter-sort">
                <span>{dashboard.filters.sort}</span>
                <div className="segmented-control">
                  {(['games', 'worst', 'best'] as SortMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`segment-button ${matchupSort === mode ? 'active' : ''}`}
                      onClick={() => setMatchupSort(mode)}
                    >
                      {sortLabels[mode]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="champ-list">
              {matchupsLoading ? (
                <p className="empty-state">{dashboard.filters.loadingMatchups}</p>
              ) : matchupsError ? (
                <p className="empty-state error-text">{dashboard.filters.matchupsError}</p>
              ) : filteredSelectedChampionMatchups.length > 0 ? (
                filteredSelectedChampionMatchups.map((c) => (
                  <div key={c.opponent_champion} className="list-row">
                    <Image className="list-icon" src={getChampionIcon(c.opponent_champion, dataDragonVersion)} alt={c.opponent_champion} width={36} height={36} unoptimized onError={(e) => (e.currentTarget.src = '/fallback.png')} />
                    <span className="list-name">{c.opponent_champion}</span>
                    <span className="list-class">{getChampionClassLabel(c.class, language)}</span>
                    <span className="list-record">{formatCompactRecord(c.wins, c.losses, language)}</span>
                    <span className={`list-wr ${c.winrate >= 50 ? 'wr-positive' : 'wr-negative'}`}>{c.winrate}%</span>
                    <div className="list-bar-track">
                      <div className="list-bar" style={{ width: `${c.winrate}%`, background: c.winrate >= 50 ? '#4A9B6F' : '#C84B4B' }} />
                    </div>
                  </div>
                ))
              ) : (
                <p className="empty-state">{dashboard.filters.noMatches}</p>
              )}
            </div>
          </section>
        )}
      </div>

      <Style />
    </div>
  );
}

function Style() {
  return (
    <style jsx global>{`
      @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@700;900&family=Raleway:wght@300;400;600;700&display=swap');

      * { box-sizing: border-box; margin: 0; padding: 0; }

      .loading-root, .dash-root {
        font-variant-numeric: lining-nums tabular-nums;
        min-height: 100vh;
        background: #030A0F;
        position: relative;
        overflow-x: clip;
        font-family: 'Raleway', sans-serif;
        color: #F0E6D3;
      }

      .bg-overlay {
        position: fixed;
        inset: 0;
        background:
          radial-gradient(ellipse 80% 60% at 50% 0%, rgba(200,155,60,0.08) 0%, transparent 60%),
          radial-gradient(ellipse 60% 40% at 80% 80%, rgba(180,30,30,0.06) 0%, transparent 50%);
        pointer-events: none;
        z-index: 0;
      }

      .bg-grid {
        position: fixed;
        inset: 0;
        background-image:
          linear-gradient(rgba(200,155,60,0.03) 1px, transparent 1px),
          linear-gradient(90deg, rgba(200,155,60,0.03) 1px, transparent 1px);
        background-size: 60px 60px;
        pointer-events: none;
        z-index: 0;
      }

      .loading-content {
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        min-height: 100vh;
        gap: 1.5rem;
        padding: 2rem;
      }

      .loading-name {
        font-size: 0.85rem;
        letter-spacing: 0.2em;
        color: #5B5A56;
        text-transform: uppercase;
      }

      .loading-tag { color: #3A3935; }

      .loading-title-wrap {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .loading-title {
        font-family: 'Cinzel', serif;
        font-size: clamp(4rem, 12vw, 8rem);
        font-weight: 900;
        color: #C89B3C;
        text-shadow: 0 0 60px rgba(200,155,60,0.5);
        animation: pulse 2s ease-in-out infinite;
      }

      .loading-pulse {
        position: absolute;
        inset: -20px;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(200,155,60,0.15) 0%, transparent 70%);
        animation: pulse 2s ease-in-out infinite;
      }

      @keyframes pulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.6; transform: scale(0.97); }
      }

      .loading-step {
        font-size: 0.8rem;
        letter-spacing: 0.15em;
        color: #5B5A56;
        text-transform: uppercase;
      }

      .progress-track {
        width: 280px;
        height: 2px;
        background: rgba(200,155,60,0.1);
        border-radius: 2px;
        overflow: hidden;
      }

      .progress-bar {
        height: 100%;
        background: #C89B3C;
        transition: width 0.1s linear;
        box-shadow: 0 0 8px rgba(200,155,60,0.6);
      }

      .error-text { color: #C84B4B; font-size: 1rem; }

      .back-link {
        font-size: 0.75rem;
        letter-spacing: 0.1em;
        color: #5B5A56;
        text-decoration: none;
        text-transform: uppercase;
        transition: color 0.2s;
      }
      .back-link:hover { color: #C89B3C; }

      .dash-content {
        position: relative;
        z-index: 1;
        max-width: 1100px;
        margin: 0 auto;
        padding: 2rem 1.5rem 4rem;
        display: flex;
        flex-direction: column;
        gap: 3rem;
      }

      .dash-header {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }

      .summoner-name {
        font-family: 'Cinzel', serif;
        font-size: 1.75rem;
        font-weight: 700;
        color: #F0E6D3;
      }

      .summoner-tag { color: #5B5A56; font-size: 1rem; }

      .summoner-meta {
        font-size: 0.8rem;
        color: #5B5A56;
        letter-spacing: 0.05em;
      }

      .wr-positive { color: #4A9B6F; }
      .wr-negative { color: #C84B4B; }

      .spotlight-section {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 1.5rem;
      }

      .spotlight-card {
        font: inherit;
        color: inherit;
        text-align: center;
        min-width: 0;
        background: rgba(10,20,30,0.8);
        border: 1px solid rgba(200,155,60,0.15);
        border-radius: 2px;
        padding: 2rem;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.5rem;
        cursor: pointer;
        transition: border-color 0.2s, box-shadow 0.2s;
        position: relative;
      }

      .spotlight-card:hover {
        border-color: rgba(200,155,60,0.4);
        box-shadow: 0 0 30px rgba(200,155,60,0.05);
      }

      .spotlight-section { scroll-margin-top: 1rem; }
      .spotlight-card:focus-visible, .ranking-action:focus-visible {
        outline: 2px solid #c89b3c;
        outline-offset: 3px;
      }
      .ranking-navigation {
        position: sticky;
        top: 3.5rem;
        z-index: 10;
        display: flex;
        align-items: center;
        gap: .75rem;
        padding: .75rem 0;
        margin-bottom: .75rem;
        background: #101f2b;
        border-bottom: 1px solid #819cb33b;
      }
      .ranking-actions { display: flex; flex-shrink: 0; gap: .5rem; }
      .ranking-action {
        position: relative;
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        border: 1px solid #819cb34d;
        border-radius: 5px;
        background: #162635;
        color: #e0c58b;
        font-size: 1.5rem;
        cursor: pointer;
      }
      .ranking-action:hover { background: #253b4b; border-color: #c89b3c; }
      .ranking-tooltip {
        display: none;
        position: absolute;
        top: calc(100% + 6px);
        right: 0;
        padding: .5rem .65rem;
        border: 1px solid #819cb34d;
        border-radius: 4px;
        background: #08131d;
        color: #f0e6d3;
        font: 600 .75rem 'Raleway', sans-serif;
        white-space: nowrap;
      }
      .ranking-action:hover .ranking-tooltip,
      .ranking-action:focus-visible .ranking-tooltip { display: block; }

      .card-eyebrow {
        font-size: 0.7rem;
        letter-spacing: 0.15em;
        color: #5B5A56;
        text-transform: uppercase;
        margin-bottom: 0.5rem;
      }

      .card-hint {
        position: absolute;
        bottom: 0.75rem;
        font-size: 0.65rem;
        color: #3A3935;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .champ-icon, .list-icon, .played-icon {
        border-radius: 50%;
        border: 2px solid rgba(200,155,60,0.3);
        object-fit: cover;
      }

      .champ-icon { width: 80px; height: 80px; }
      .list-icon { width: 36px; height: 36px; flex-shrink: 0; }
      .played-icon { width: 56px; height: 56px; }

      .champ-name { font-family: 'Cinzel', serif; font-size: 1.1rem; font-weight: 700; }
      .champ-class { font-size: 0.7rem; color: #5B5A56; letter-spacing: 0.1em; text-transform: uppercase; }
      .champ-wr { font-size: 1.5rem; font-weight: 700; }
      .champ-record { font-size: 0.75rem; color: #5B5A56; }

      .section-title {
        font-family: 'Cinzel', serif;
        font-size: 0.85rem;
        font-weight: 700;
        letter-spacing: 0.2em;
        color: #C89B3C;
        text-transform: uppercase;
        margin-bottom: 1rem;
      }

      .filter-bar {
        display: flex;
        align-items: flex-end;
        flex-wrap: wrap;
        gap: 0.75rem;
        margin-bottom: 1rem;
        padding: 0.75rem;
        background: rgba(10,20,30,0.45);
        border: 1px solid rgba(200,155,60,0.08);
        border-radius: 2px;
      }

      .filter-field {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
        min-width: 150px;
      }

      .filter-field span {
        font-size: 0.65rem;
        letter-spacing: 0.12em;
        color: #5B5A56;
        text-transform: uppercase;
      }

      .filter-select {
        height: 2.2rem;
        border: 1px solid rgba(200,155,60,0.18);
        border-radius: 2px;
        background: rgba(3,10,15,0.9);
        color: #F0E6D3;
        font-family: 'Raleway', sans-serif;
        font-size: 0.75rem;
        padding: 0 0.65rem;
        outline: none;
      }

      .filter-select:focus {
        border-color: rgba(200,155,60,0.55);
      }

      .filter-sort {
        flex: 1;
        min-width: 280px;
      }

      .segmented-control {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        min-height: 2.2rem;
        border: 1px solid rgba(200,155,60,0.18);
        border-radius: 2px;
        overflow: hidden;
      }

      .segment-button {
        border: none;
        border-right: 1px solid rgba(200,155,60,0.12);
        background: rgba(3,10,15,0.72);
        color: #5B5A56;
        font-family: 'Raleway', sans-serif;
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        cursor: pointer;
        transition: background 0.2s, color 0.2s;
      }

      .segment-button:last-child {
        border-right: none;
      }

      .segment-button:hover,
      .segment-button.active {
        background: rgba(200,155,60,0.14);
        color: #C89B3C;
      }

      .champ-list {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }

      .list-row {
        display: grid;
        grid-template-columns: 36px 1fr 80px 70px 60px 1fr;
        align-items: center;
        gap: 1rem;
        padding: 0.6rem 1rem;
        background: rgba(10,20,30,0.6);
        border: 1px solid rgba(200,155,60,0.08);
        border-radius: 2px;
        transition: border-color 0.2s;
      }

      .list-row:hover { border-color: rgba(200,155,60,0.2); }

      .list-name { font-size: 0.85rem; font-weight: 600; }
      .list-class { font-size: 0.7rem; color: #5B5A56; }
      .list-record { font-size: 0.75rem; color: #5B5A56; text-align: center; }
      .list-wr { font-size: 0.85rem; font-weight: 700; text-align: right; }

      .list-bar-track {
        height: 3px;
        background: rgba(255,255,255,0.05);
        border-radius: 2px;
        overflow: hidden;
      }

      .list-bar { height: 100%; border-radius: 2px; transition: width 0.5s ease; }

      .class-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 1rem;
        max-width: 780px;
        margin: 0 auto;
      }

      .class-card {
        background: rgba(10,20,30,0.8);
        border: 1px solid rgba(200,155,60,0.1);
        border-radius: 2px;
        padding: 1.25rem;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
      }

      .class-name { font-size: 0.75rem; letter-spacing: 0.1em; color: #5B5A56; text-transform: uppercase; }
      .class-wr { font-size: 1.5rem; font-weight: 700; }
      .class-bar-track { height: 3px; background: rgba(255,255,255,0.05); border-radius: 2px; overflow: hidden; }
      .class-bar { height: 100%; border-radius: 2px; }
      .class-record { font-size: 0.7rem; color: #3A3935; }

      .played-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
        gap: 1rem;
      }

      .played-card {
        background: rgba(10,20,30,0.8);
        border: 1px solid rgba(200,155,60,0.1);
        border-radius: 2px;
        padding: 1rem 0.75rem;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.4rem;
        cursor: pointer;
        transition: border-color 0.2s;
      }

      .played-card:hover, .played-card.active {
        border-color: rgba(200,155,60,0.5);
        box-shadow: 0 0 20px rgba(200,155,60,0.05);
      }

      .played-name { font-size: 0.7rem; font-weight: 600; text-align: center; color: #F0E6D3; }
      .played-wr { font-size: 0.9rem; font-weight: 700; }
      .played-record { font-size: 0.65rem; color: #5B5A56; }

      .no-data { color: #3A3935; font-size: 0.8rem; }
      .empty-state { color: #5B5A56; font-size: 0.8rem; padding: 1rem; }

      .dash-content { max-width: 1200px; gap: 1.75rem; padding-top: 2.5rem; }
      .dash-header { gap: 1.25rem; }
      .dashboard-nav { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: .75rem; }
      .dashboard-title { grid-column: 2; font-family: 'Cinzel', serif; font-size: clamp(1rem, 2.4vw, 1.6rem); letter-spacing: .12em; color: #d9b66d; text-align: center; }
      .back-link { color: #a6b3bd; width: fit-content; }
      .summoner-info {
        display: flex; align-items: center; gap: 1.5rem; padding: 2rem;
        background: radial-gradient(ellipse at top right, #24435188, transparent 65%), linear-gradient(120deg, #152531, #0c151f);
        border: 1px solid #c89b3c45; border-top: 3px solid #c89b3c;
        border-radius: 10px; box-shadow: 0 14px 40px #0004;
      }
      .profile-avatar { width: 96px; height: 96px; flex-shrink: 0; padding: 3px; border: 1px solid #c89b3c; border-radius: 12px; background: #09131d; display: grid; place-items: center; color: #dfc38b; font-size: 1.75rem; }
      .profile-avatar :global(img) { border-radius: 8px; }
      .profile-identity { min-width: 0; }
      .profile-queue { flex-shrink: 0; color: #b5c6d2; font-size: .7rem; letter-spacing: .16em; padding: .6rem .9rem; border: 1px solid #819cb33b; border-radius: 5px; background: #0a162066; }
      .summoner-name { overflow-wrap: anywhere; }
      .summoner-tag { display: inline-block; margin-left: .4rem; color: #91a4b4; }
      .summoner-meta { margin-top: .6rem; color: #b8c5ce; }
      .profile-stats { margin-left: auto; display: flex; align-items: center; gap: 2rem; padding-left: 2rem; border-left: 1px solid #ffffff18; flex-shrink: 0; }
      .profile-stats div { display: flex; flex-direction: column; align-items: center; gap: .5rem; text-align: center; }
      .profile-stats .summoner-meta { margin-top: 0; }
      .profile-stats strong { font-size: 1.8rem; }
      .profile-stats span { font-size: .7rem; color: #a6b3bd; }
      .spotlight-card { border-radius: 10px; padding-bottom: 2.5rem; box-shadow: 0 8px 24px #0003; }
      .nemesis-card { background: radial-gradient(ellipse at top, #8b3d4528, transparent 75%), #0d1924; border-top: 2px solid #bc6268; }
      .best-card { background: radial-gradient(ellipse at top, #3d8b6b28, transparent 75%), #0d1924; border-top: 2px solid #69ae8b; }
      .card-eyebrow, .champ-class, .champ-record, .card-hint { color: #a8b7c2; }
      .wr-positive { color: #73c49c; }
      .wr-negative { color: #e58588; }
      .class-section, .played-section, .list-section, .matchup-section {
        padding: 1.5rem; border: 1px solid #819cb327; border-radius: 10px;
        background: linear-gradient(140deg, #11202deb, #0a141feb); box-shadow: 0 8px 24px #0002;
      }
      .section-title { display: flex; align-items: center; gap: 1rem; font-size: .9rem; letter-spacing: .1em; }
      .section-title::after { content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, #c89b3c55, transparent); }
      .class-grid { max-width: none; }
      .class-card, .played-card { border-radius: 7px; background: linear-gradient(145deg, #1b2d3d, #101d29); border-color: #819cb32e; }
      .class-name, .class-record, .played-record, .list-class, .list-record, .filter-field span, .empty-state, .no-data { color: #a8b7c2; }
      .class-bar-track, .list-bar-track { height: 6px; margin-top: .4rem; background: #ffffff12; }
      .played-grid { gap: .75rem; grid-template-columns: repeat(auto-fill, minmax(125px, 1fr)); }
      .played-card { padding: 1.2rem .75rem; transition: background .2s, border-color .2s, transform .2s; }
      .played-card:hover { transform: translateY(-3px); background: #203447; }
      .played-card.active { background: #293329; border-color: #d6b369; box-shadow: inset 0 -3px #c89b3c; }
      .played-name { font-size: .8rem; }
      .played-icon { border-radius: 10px; }
      .list-row { border-radius: 6px; background: #162635; }
      .list-row:nth-child(even) { background: #11202d; }
      .filter-bar { border-radius: 7px; background: #08131d88; }
      .segment-button { color: #a8b7c2; }
      .nemesis-card.selected { border-color: #e58588; box-shadow: inset 0 0 0 1px #e58588, 0 8px 24px #0003; }
      .best-card.selected { border-color: #73c49c; box-shadow: inset 0 0 0 1px #73c49c, 0 8px 24px #0003; }
      .nemesis-card.selected .card-hint { color: #e58588; font-weight: 700; }
      .best-card.selected .card-hint { color: #73c49c; font-weight: 700; }
      .ranking-panel.mode-worst { --ranking-accent: #e58588; }
      .ranking-panel.mode-best { --ranking-accent: #73c49c; }
      .ranking-panel { border-top: 3px solid var(--ranking-accent); }
      .ranking-heading { display: flex; flex-direction: column; gap: .35rem; flex: 1; min-width: 0; }
      .ranking-heading h3 { font: 700 .9rem 'Cinzel', serif; color: var(--ranking-accent); letter-spacing: 0; }
      .ranking-scope { font-size: .75rem; line-height: 1.5; color: #b8c5ce; }
      .ranking-panel .segment-button { padding: .5rem; letter-spacing: 0; line-height: 1.4; }
      .ranking-panel .segment-button.active { color: var(--ranking-accent); background: #ffffff0d; box-shadow: inset 0 -2px var(--ranking-accent); }
      @media (max-width: 900px) {
        .summoner-info { flex-wrap: wrap; }
        .profile-stats { width: 100%; margin-left: 0; padding: 1rem 0 0; border-left: 0; border-top: 1px solid #ffffff18; }
      }
      @media (max-width: 600px) {
        .dash-content { padding: 3.5rem 1rem 2rem; gap: 1.25rem; }
        .summoner-info { padding: 1.25rem; gap: 1rem; }
        .profile-avatar { width: 64px; height: 64px; }
        .profile-avatar :global(img) { width: 56px; height: 56px; }
        .profile-identity { flex: 1; }
        .profile-queue { margin-left: 0; }
        .dashboard-nav { grid-template-columns: 1fr auto 1fr; gap: .4rem; }
        .dashboard-nav .back-link { font-size: .6rem; letter-spacing: 0; }
        .summoner-name { font-size: 1.25rem; }
        .class-section, .played-section, .list-section, .matchup-section { padding: 1rem; }
        .list-row { padding: .6rem; gap: .5rem; }
        .spotlight-section { grid-template-columns: 1fr; }
        .filter-field, .filter-sort { width: 100%; min-width: 0; }
        .class-grid { grid-template-columns: 1fr; max-width: none; }
        .list-row { grid-template-columns: 36px 1fr 60px 50px; }
        .list-class, .list-bar-track { display: none; }
      }
    `}</style>
  );
}
