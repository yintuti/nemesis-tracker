'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { EntryScene } from '@/components/EntryScene';
import { type HomeErrorKey, useLanguage } from '@/i18n';
import styles from './home.module.css';

export default function Home() {
  const [input, setInput] = useState('');
  const [errorKey, setErrorKey] = useState<HomeErrorKey | null>(null);
  const router = useRouter();
  const { language, t, toggleLanguage } = useLanguage();
  const home = t.home;

  function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed.includes('#')) {
      setErrorKey('missingSeparator');
      return;
    }
    const [gameName, tagLine] = trimmed.split('#');
    if (!gameName || !tagLine) {
      setErrorKey('invalidRiotId');
      return;
    }
    setErrorKey(null);
    router.push(`/summoner/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`);
  }

  return (
    <EntryScene language={language} languageLabel={t.common.switchLanguage} onToggle={toggleLanguage}>
      <div className={styles.intro}>
        <span className={styles.eyebrow}>{home.eyebrow}</span>
        <h1 className={styles.title}>{home.title}</h1>
        <div className={styles.divider} aria-hidden="true"><span /></div>
        <p className={styles.subtitle}>{home.subtitleLine1}<br />{home.subtitleLine2}</p>
      </div>
      <form className={styles.form} onSubmit={handleSearch}>
        <label className={styles.label} htmlFor="riot-id">RIOT ID</label>
        <div className={`${styles.searchBox} ${errorKey ? styles.invalid : ''}`}>
          <input
            id="riot-id"
            className={styles.input}
            type="text"
            placeholder={home.placeholder}
            value={input}
            onChange={(event) => { setInput(event.target.value); setErrorKey(null); }}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(errorKey)}
            aria-describedby={errorKey ? 'search-error' : undefined}
          />
          <button className={styles.button} type="submit">{home.search}<span aria-hidden="true">&rarr;</span></button>
        </div>
        <div className={styles.feedback} aria-live="polite">
          {errorKey && <p id="search-error">{home.errors[errorKey]}</p>}
        </div>
      </form>
    </EntryScene>
  );
}
