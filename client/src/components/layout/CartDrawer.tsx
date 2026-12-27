import { ProductImage } from '@/components/common/ProductImage';
import { useRef } from 'react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Minus, Plus, ShoppingBag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCart } from '@/context/CartContext';
import { useCurrency } from '@/context/CurrencyContext';
import { Button } from '@/components/ui/Button';

export function CartDrawer() {
  const { t } = useTranslation();
  const {
    items,
    total,
    isOpen,
    closeCart,
    updateQuantity,
    removeItem,
  } = useCart();
  const { formatPrice } = useCurrency();

  const dialogRef = useRef<HTMLElement>(null);
  useDialogFocus(isOpen, dialogRef, closeCart);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-black/30"
            onClick={closeCart}
          />

          {/* Drawer */}
          <motion.aside ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('cart.title')} tabIndex={-1}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.35, ease: [0.19, 1, 0.22, 1] }}
            className="fixed right-0 top-0 z-50 flex h-dvh w-full max-w-md flex-col overflow-y-auto overscroll-contain bg-white shadow-xl [overflow-wrap:anywhere]"
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-neutral-100 px-[min(1.5rem,5vw)] py-2">
              <h2 className="font-display text-lg font-medium">{t('cart.title')}</h2>
              <button
                onClick={closeCart}
                className="flex h-[44px] w-[44px] shrink-0 items-center justify-center text-neutral-500 transition-colors duration-200 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a07a52] focus-visible:ring-offset-2"
                aria-label={t('cart.close')}
              >
                <X size={20} />
              </button>
            </div>

            {/* Items */}
            {items.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 py-6">
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-neutral-50">
                  <ShoppingBag size={28} className="text-neutral-300" strokeWidth={1.5} />
                </div>
                <div className="text-center">
                  <p className="text-sm font-medium text-neutral-900">
                    {t('cart.empty')}
                  </p>
                  <p className="mt-1 text-xs text-neutral-500">
                    {t('cart.emptyDesc')}
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={closeCart}>
                  {t('common.exploreCollection')}
                </Button>
              </div>
            ) : (
              <>
                <div className="flex-1 px-[min(1.5rem,5vw)] py-2">
                  <ul className="divide-y divide-neutral-100">
                    {items.map((item) => (
                      <li key={item.id} className="flex gap-[min(1rem,4vw)] py-4">
                        {/* Image */}
                        <div className="aspect-[5/6] w-[min(5rem,24vw)] shrink-0 self-start overflow-hidden bg-neutral-100">
                        <ProductImage compact
                          src={item.product.picture}
                          alt={item.product.name}
                          className="h-full w-full object-cover"
                        />
                        </div>

                        {/* Details */}
                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div>
                            <h3 className="text-sm font-medium text-neutral-900">
                              {item.product.name}
                            </h3>
                            <p className="mt-0.5 text-xs text-neutral-500">
                              {item.size} / {item.color}
                            </p>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            {/* Quantity controls */}
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() =>
                                  item.quantity <= 1
                                    ? removeItem(item.id)
                                    : updateQuantity(item.id, item.quantity - 1)
                                }
                                className="flex h-[44px] w-[44px] items-center justify-center border border-neutral-200 text-neutral-600 transition-all duration-200 hover:border-neutral-400 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a07a52]"
                                aria-label={t('cart.decreaseQuantity')}
                              >
                                <Minus size={12} />
                              </button>
                              <span className="min-w-[30px] text-center text-xs font-medium">
                                {item.quantity}
                              </span>
                              <button
                                onClick={() =>
                                  updateQuantity(item.id, item.quantity + 1)
                                }
                                className="flex h-[44px] w-[44px] items-center justify-center border border-neutral-200 text-neutral-600 transition-all duration-200 hover:border-neutral-400 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a07a52]"
                                aria-label={t('cart.increaseQuantity')}
                              >
                                <Plus size={12} />
                              </button>
                            </div>

                            <p className="text-sm font-medium">
                              {formatPrice(
                                item.product.price * item.quantity,
                              )}
                            </p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Footer */}
                <div className="shrink-0 border-t border-neutral-100 px-[min(1.5rem,5vw)] py-4">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-neutral-600">{t('common.subtotal')}</span>
                    <span className="text-base font-medium">
                      {formatPrice(total)}
                    </span>
                  </div>
                  <Link
                    to="/checkout"
                    onClick={closeCart}
                    className="flex min-h-[44px] w-full items-center justify-center bg-neutral-900 px-4 py-4 text-center text-sm font-medium uppercase tracking-widest text-white transition-colors hover:bg-neutral-800"
                  >
                    {t('cart.checkout')}
                  </Link>
                  <button
                    onClick={closeCart}
                    className="mt-2 block min-h-[44px] w-full text-center text-xs text-neutral-500 underline-offset-4 transition-colors hover:text-neutral-900 hover:underline"
                  >
                    {t('common.continueShopping')}
                  </button>
                </div>
              </>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
