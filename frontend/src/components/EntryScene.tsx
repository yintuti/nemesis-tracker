import Link from 'next/link';
import { LanguageToggle } from '@/components/LanguageToggle';
import { type Language } from '@/i18n';
import styles from './EntryScene.module.css';

export function EntryScene({ children, language, languageLabel, onToggle }: {
  children: React.ReactNode;
  language: Language;
  languageLabel: string;
  onToggle: () => void;
}) {
  return (
    <main className={styles.scene}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>NEMESIS <span>TRACKER</span></Link>
        <span className={styles.game}>LEAGUE OF LEGENDS</span>
      </header>
      <LanguageToggle language={language} label={languageLabel} onToggle={onToggle} />
      <div className={styles.content}>{children}</div>
      <footer className={styles.footer}><span>SUMMONER’S RIFT</span><span>RANKED · SOLO / DUO</span></footer>
    </main>
  );
}
