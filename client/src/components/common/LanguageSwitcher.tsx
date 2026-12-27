import { useState, useRef, useEffect, useId } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';

interface LanguageOption {
  code: string;
  label: string;
}

const languages: LanguageOption[] = [
  { code: 'en', label: 'EN' },
  { code: 'fr', label: 'FR' },
];

export function LanguageSwitcher({ placement = 'below' }: { placement?: 'above' | 'below' }) {
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionsId = useId();

  const current = languages.find((l) => l.code === i18n.resolvedLanguage) ?? languages[0];
  const other = languages.find((l) => l.code !== current.code)!;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative" onKeyDown={(event) => {
      if (event.key === 'Escape' && isOpen) { event.preventDefault(); event.stopPropagation(); setIsOpen(false); triggerRef.current?.focus(); }
    }}>

      <button
        ref={triggerRef}
        aria-expanded={isOpen}
        aria-controls={isOpen ? optionsId : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className="flex min-h-[44px] min-w-[44px] items-center justify-center text-[13px] font-medium tracking-wider text-neutral-600 transition-colors hover:text-neutral-900"
        aria-label={current.label + ' · ' + t('language.select')}
      >
        {current.label}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            id={optionsId}
            className={`absolute z-50 ${placement === 'above' ? 'left-0 bottom-full mb-2' : 'right-0 top-full mt-2'} overflow-hidden border border-neutral-100 bg-white shadow-lg`}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
          >
            <button
              onClick={() => {
                i18n.changeLanguage(other.code);
                triggerRef.current?.focus();
                setIsOpen(false);
              }}
              className="flex min-h-[44px] w-full items-center px-4 py-2.5 text-xs font-medium tracking-wider text-neutral-600 transition-colors hover:bg-neutral-50 hover:text-neutral-900"
            >
              {other.label}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
