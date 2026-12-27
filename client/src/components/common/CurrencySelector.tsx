import { useTranslation } from 'react-i18next';
import { useState, useRef, useEffect, useId } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useCurrency, type CurrencyCode } from '@/context/CurrencyContext';

interface CurrencyOption {
  code: CurrencyCode;
  symbol: string;
}

const currencies: CurrencyOption[] = [
  { code: 'CAD', symbol: '$' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
  { code: 'CHF', symbol: 'CHF' },
];

export function CurrencySelector({ placement = 'below' }: { placement?: 'above' | 'below' }) {
  const { t } = useTranslation();
  const { currency, setCurrency } = useCurrency();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionsId = useId();

  const current = currencies.find((c) => c.code === currency) ?? currencies[0];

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
        className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 text-[13px] font-medium tracking-wider text-neutral-600 transition-colors hover:text-neutral-900"
        aria-label={current.code + ' · ' + t('currency.select')}
      >
        <span>{current.code}</span>
        <ChevronDown
          className={`h-3 w-3 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            id={optionsId}
            className={`absolute right-0 z-50 ${placement === 'above' ? 'bottom-full mb-2' : 'top-full mt-2'} max-h-[calc(100dvh-6rem)] w-28 overflow-y-auto overscroll-contain border border-neutral-100 bg-white shadow-lg`}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
          >
            {currencies.map((opt) => (
              <button
                key={opt.code}
                onClick={() => {
                  setCurrency(opt.code);
                  triggerRef.current?.focus();
                  setIsOpen(false);
                }}
                className={`flex min-h-[44px] w-full items-center justify-between px-3 py-2 text-xs font-medium tracking-wider transition-colors ${
                  currency === opt.code
                    ? 'bg-neutral-50 text-neutral-900'
                    : 'text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900'
                }`}
              >
                <span>{opt.code}</span>
                <span className="text-neutral-500">{opt.symbol}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
