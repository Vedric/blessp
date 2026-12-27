import { useDialogFocus } from '@/hooks/useDialogFocus';
import { useState, useEffect, useRef, useCallback, useId } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Menu,
  X,
  Search,
  User,
  ShoppingBag,
  LogOut,
  Package,
  UserCircle,
  Shield,
  Heart,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useWishlist } from '@/context/WishlistContext';
import { SearchOverlay } from '@/components/common/SearchOverlay';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { CurrencySelector } from '@/components/common/CurrencySelector';
import { cn } from '@/lib/utils';

export function Header() {
  const { t } = useTranslation();
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const { itemCount, openCart } = useCart();
  const { wishlistCount } = useWishlist();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileRef = useRef<HTMLElement>(null);
  useDialogFocus(mobileMenuOpen, mobileRef, () => setMobileMenuOpen(false));
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);
  const accountButton = useRef<HTMLButtonElement>(null);
  const accountMenuId = useId();
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Show/hide header on scroll direction
  const handleScroll = useCallback(() => {
    const currentY = window.scrollY;
    if (currentY < 10) {
      setVisible(true);
    } else if (currentY > lastScrollY.current && currentY > 80) {
      setVisible(false);
      setUserDropdownOpen(false);
    } else {
      setVisible(true);
    }
    lastScrollY.current = currentY;
  }, []);

  useEffect(() => {
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [handleScroll]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleLogout = () => {
    void logout();
    setUserDropdownOpen(false);
    navigate('/signin', { replace: true });
  };

  return (
    <>
      <header onFocusCapture={() => setVisible(true)}
        className={cn(
          'store-header fixed top-0 left-0 right-0 z-40 bg-[#fcfbf8]/95 backdrop-blur-md border-b border-neutral-200 transition-transform duration-300 ease-out-expo',
          visible ? 'translate-y-0' : '-translate-y-full',
        )}
      >
        <div className="store-navigation mx-auto flex h-16 max-w-7xl items-center justify-between md:h-18">
          {/* Left: hamburger (mobile) */}
          <div className="store-links flex items-center">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="store-action text-neutral-700 transition-colors hover:text-neutral-900"
              aria-label={t('nav.openMenu')}
            >
              <Menu size={22} />
            </button>
            <nav className="items-center gap-6">
              <Link
                to="/shop"
                className="flex min-h-[44px] min-w-[44px] items-center text-xs font-medium uppercase tracking-widest text-neutral-600 transition-colors hover:text-neutral-900"
              >
                {t('common.shop')}
              </Link>
              <Link
                to="/contact"
                className="flex min-h-[44px] min-w-[44px] items-center text-xs font-medium uppercase tracking-widest text-neutral-600 transition-colors hover:text-neutral-900"
              >
                {t('common.contact')}
              </Link>
            </nav>
          </div>

          {/* Center: brand */}
          <Link
            to="/"
            className="store-brand flex min-h-[44px] items-center whitespace-nowrap font-display font-semibold tracking-[0.2em] text-neutral-900"
          >
            BLE$$ P
          </Link>

          {/* Right: icons */}
          <div className="store-tools relative flex shrink-0 items-center justify-end">
            {/* Language & Currency (desktop) */}
            <div className="store-preferences items-center">
              <LanguageSwitcher />
              <CurrencySelector />
            </div>

            <button
              onClick={() => setSearchOpen(true)}
              className="store-action text-neutral-600 transition-colors hover:text-neutral-900"
              aria-label={t('common.search')}
            >
              <Search size={20} />
            </button>

            {/* User icon */}
            <div
              className="sm:relative"
              ref={dropdownRef}
              onBlur={event => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setUserDropdownOpen(false);
              }}
              onKeyDown={event => {
                if (event.key === 'Escape' && userDropdownOpen) {
                  event.preventDefault();
                  setUserDropdownOpen(false);
                  accountButton.current?.focus();
                }
              }}
            >
              <button
                onClick={event => {
                  if (!isAuthenticated) return navigate('/signin');
                  event.currentTarget.focus({ preventScroll: true });
                  setUserDropdownOpen(!userDropdownOpen);
                }}
                className="store-action text-neutral-600 transition-colors hover:text-neutral-900"
                ref={accountButton}
                aria-expanded={isAuthenticated ? userDropdownOpen : undefined}
                aria-controls={userDropdownOpen && isAuthenticated ? accountMenuId : undefined}
                aria-label={t('common.account')}
              >
                <User size={20} />
              </button>

              <AnimatePresence>
                {userDropdownOpen && isAuthenticated && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.15 }}
                    id={accountMenuId}
                    className="absolute right-0 top-full mt-2 max-h-[calc(100dvh-2.75rem-32px)] w-52 max-w-[calc(100vw-32px)] overflow-y-auto overscroll-contain border border-neutral-100 bg-white py-2 shadow-lg [overflow-wrap:anywhere]"
                  >
                    <div className="border-b border-neutral-100 px-4 pb-2 mb-1">
                      <p className="text-xs text-neutral-500 truncate">
                        {user?.email}
                      </p>
                    </div>

                    <DropdownLink
                      to="/profile"
                      icon={<UserCircle size={16} />}
                      label={t('nav.myProfile')}
                      onClick={() => setUserDropdownOpen(false)}
                    />
                    <DropdownLink
                      to="/profile/orders"
                      icon={<Package size={16} />}
                      label={t('nav.myOrders')}
                      onClick={() => setUserDropdownOpen(false)}
                    />
                    <DropdownLink
                      to="/wishlist"
                      icon={<Heart size={16} />}
                      label={t('nav.myWishlist')}
                      onClick={() => setUserDropdownOpen(false)}
                    />

                    {isAdmin && (
                      <DropdownLink
                        to="/admin"
                        icon={<Shield size={16} />}
                        label={t('nav.admin')}
                        onClick={() => setUserDropdownOpen(false)}
                      />
                    )}

                    <div className="mt-1 border-t border-neutral-100 pt-1">
                      <button
                        onClick={handleLogout}
                        className="flex min-h-[44px] w-full items-center gap-3 px-4 py-2 text-left text-sm text-neutral-600 transition-colors hover:bg-neutral-50 hover:text-neutral-900"
                      >
                        <LogOut size={16} />
                        {t('common.signOut')}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Wishlist */}
            <Link
              to={isAuthenticated ? '/wishlist' : '/signin'}
              className="store-action relative text-neutral-600 transition-colors hover:text-neutral-900"
              aria-label={t('common.wishlist')}
            >
              <Heart size={20} />
              {wishlistCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-[16px] min-w-[16px] px-[2px] items-center justify-center rounded-full bg-neutral-900 text-[10px] font-medium text-white">
                  {wishlistCount > 9 ? '9+' : wishlistCount}
                </span>
              )}
            </Link>

            {/* Cart */}
            <button
              onClick={openCart}
              className="store-action relative text-neutral-600 transition-colors hover:text-neutral-900"
              aria-label={t('common.cart')}
            >
              <ShoppingBag size={20} />
              {itemCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-[16px] min-w-[16px] px-[2px] items-center justify-center rounded-full bg-neutral-900 text-[10px] font-medium text-white">
                  {itemCount > 9 ? '9+' : itemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-50 bg-black/30"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.nav
              ref={mobileRef} role="dialog" aria-modal="true" aria-label={t('nav.menu', { defaultValue: 'Menu' })} tabIndex={-1}
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.35, ease: [0.19, 1, 0.22, 1] }}
              className="fixed left-0 top-0 z-50 flex h-full w-72 max-w-full flex-col overflow-y-auto overscroll-contain bg-white px-[min(2rem,7vw)] py-6 [overflow-wrap:anywhere]"
            >
              <div className="mb-4 flex shrink-0 items-center justify-between">
                <span className="font-display text-lg font-semibold tracking-[0.15em]">
                  BLE$$ P
                </span>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label={t('nav.closeMenu')}
                  className="store-action text-neutral-500 hover:text-neutral-900"
                >
                  <X size={22} />
                </button>
              </div>

              {/* Search button in mobile menu */}
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  // Small delay so menu close animation completes
                  setTimeout(() => setSearchOpen(true), 200);
                }}
                className="mb-4 flex w-full shrink-0 items-center gap-3 rounded border border-neutral-200 px-4 py-3 text-sm text-neutral-500 transition-colors hover:border-neutral-300 hover:text-neutral-700"
              >
                <Search size={16} />
                {t('nav.searchProducts')}
              </button>

              <div className="flex shrink-0 flex-col gap-1">
                <MobileLink
                  to="/shop"
                  label={t('common.shop')}
                  onClick={() => setMobileMenuOpen(false)}
                  delay={0.05}
                />
                <MobileLink
                  to="/contact"
                  label={t('common.contact')}
                  onClick={() => setMobileMenuOpen(false)}
                  delay={0.1}
                />
                {/* Divider */}
                <div className="h-px bg-neutral-100" />

                {isAuthenticated ? (
                  <>
                    <MobileLink
                      to="/profile"
                      label={t('nav.profile')}
                      onClick={() => setMobileMenuOpen(false)}
                      delay={0.15}
                    />
                    <MobileLink
                      to="/profile/orders"
                      label={t('nav.orders')}
                      onClick={() => setMobileMenuOpen(false)}
                      delay={0.2}
                    />
                    <MobileLink
                      to="/wishlist"
                      label={t('common.wishlist')}
                      onClick={() => setMobileMenuOpen(false)}
                      delay={0.25}
                      badge={wishlistCount > 0 ? wishlistCount : undefined}
                    />
                    {isAdmin && (
                      <MobileLink
                        to="/admin"
                        label={t('nav.admin')}
                        onClick={() => setMobileMenuOpen(false)}
                        delay={0.3}
                      />
                    )}
                    <div className="h-px bg-neutral-100" />
                    <motion.button
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.35 }}
                      onClick={() => {
                        handleLogout();
                        setMobileMenuOpen(false);
                      }}
                      className="min-h-[44px] text-left text-sm font-medium uppercase tracking-widest text-neutral-500 transition-colors hover:text-neutral-900"
                    >
                      {t('common.signOut')}
                    </motion.button>
                  </>
                ) : (
                  <>
                    <MobileLink
                      to="/signin"
                      label={t('common.signIn')}
                      onClick={() => setMobileMenuOpen(false)}
                      delay={0.15}
                    />
                    <MobileLink
                      to="/signup"
                      label={t('common.signUp')}
                      onClick={() => setMobileMenuOpen(false)}
                      delay={0.2}
                    />
                  </>
                )}
              </div>

              {/* Language & Currency (mobile) */}
              <div className="mt-auto flex shrink-0 items-center gap-4 border-t border-neutral-100 pt-6">
                <LanguageSwitcher placement="above" />
                <span className="text-neutral-200">|</span>
                <CurrencySelector placement="above" />
              </div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>

      <SearchOverlay isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

function DropdownLink({
  to,
  icon,
  label,
  onClick,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className="flex min-h-[44px] items-center gap-3 px-4 py-2 text-sm text-neutral-600 transition-colors hover:bg-neutral-50 hover:text-neutral-900"
    >
      {icon}
      {label}
    </Link>
  );
}

function MobileLink({
  to,
  label,
  onClick,
  delay = 0,
  badge,
}: {
  to: string;
  label: string;
  onClick: () => void;
  delay?: number;
  badge?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.2 }}
    >
      <Link
        to={to}
        onClick={onClick}
        className="flex min-h-[44px] items-center justify-between text-sm font-medium uppercase tracking-widest text-neutral-600 transition-colors hover:text-neutral-900"
      >
        {label}
        {badge !== undefined && (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900 text-[10px] font-medium text-white">
            {badge > 9 ? '9+' : badge}
          </span>
        )}
      </Link>
    </motion.div>
  );
}
