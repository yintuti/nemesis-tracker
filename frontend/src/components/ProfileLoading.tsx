import Link from 'next/link';
import { EntryScene } from './EntryScene';
import { type Language, type SummonerErrorKey, translations } from '@/i18n';
import styles from './ProfileLoading.module.css';

export function ProfileLoading({ gameName, tagLine, step, errorKey, language, onToggle }: {
  gameName: string;
  tagLine: string;
  step: number;
  errorKey: SummonerErrorKey | null;
  language: Language;
  onToggle: () => void;
}) {
  const t = translations[language];
  const steps = [
    t.summoner.loadingSteps.syncingMatches,
    t.summoner.loadingSteps.calculatingNemeses,
    t.summoner.loadingSteps.preparingDashboard,
  ];
  return (
    <EntryScene language={language} languageLabel={t.common.switchLanguage} onToggle={onToggle}>
      <div className={styles.brand}>NEMESIS</div>
      <div className={styles.identity}>
        <div className={styles.avatar} aria-hidden="true">{gameName.slice(0, 2).toUpperCase()}</div>
        <div className={styles.player}><h1>{gameName}</h1><span>#{tagLine}</span></div>
        <span className={styles.queue}>SOLO / DUO</span>
      </div>
      {errorKey ? (
        <div className={styles.error} role="alert">{t.summoner.errors[errorKey]}</div>
      ) : (
        <div role="status" aria-live="polite">
          <p className={styles.status}>{steps[step]}</p>
          <div className={styles.progress} aria-hidden="true">
            {steps.map((_, index) => <span key={index} className={index < step ? styles.complete : index === step ? styles.current : ''} />)}
          </div>
          <ol className={styles.steps}>
            {steps.map((label, index) => (
              <li key={label} className={index === step ? styles.active : index < step ? styles.done : ''} aria-current={index === step ? 'step' : undefined}>
                <span className={styles.number} aria-hidden="true">{index < step ? '✓' : String(index + 1).padStart(2, '0')}</span>
                <span>{label}</span>
                {index === step && <span className={styles.spinner} aria-hidden="true" />}
              </li>
            ))}
          </ol>
        </div>
      )}
      <Link className={styles.back} href="/"><span aria-hidden="true">&larr;</span> {t.common.back}</Link>
    </EntryScene>
  );
}
