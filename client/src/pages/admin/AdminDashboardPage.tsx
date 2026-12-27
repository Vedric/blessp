import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  DollarSign,
  ShoppingBag,
  Users,
  TrendingUp,
  Package,
  Star,
  ChevronRight,
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatCad } from '@/context/CurrencyContext';
import { cn } from '@/lib/utils';

/* ── Types ── */

interface OverviewStats {
  totalRevenueCents: number;
  totalOrders: number;
  totalCustomers: number;
  averageOrderValueCents: number;
}

interface RevenueDataPoint {
  date: string;
  revenueCents: number;
  orderCount: number;
}

interface TopProduct {
  productId: string | null;
  productName: string;
  totalQuantity: number;
  totalRevenueCents: number;
}

interface RecentOrder {
  id: string;
  customerName: string;
  customerEmail: string;
  totalCents: number;
  discountCents: number;
  status: string;
  itemCount: number;
  createdAt: string;
}

interface AdminReview {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  rating: number;
  title: string | null;
  comment: string | null;
  user: { firstName: string; lastName: string };
  createdAt: string;
  updatedAt: string;
}

type RevenuePeriod = '7d' | '30d' | '90d';

/* ── Animations ── */

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5 } },
};

const stagger = {
  visible: { transition: { staggerChildren: 0.08 } },
};

/* ── Status config ── */

const statusStyles: Record<string, string> = {
  pending: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  confirmed: 'bg-blue-50 text-blue-700 border-blue-200',
  processing: 'bg-blue-50 text-blue-700 border-blue-200',
  shipped: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  delivered: 'bg-green-50 text-green-700 border-green-200',
  cancelled: 'bg-neutral-50 text-neutral-500 border-neutral-200',
};

/* ── Skeleton components ── */

function KpiSkeleton() {
  return (
    <div className="animate-pulse border border-neutral-100 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="h-9 w-9 rounded-full bg-neutral-100" />
        <div className="h-4 w-12 bg-neutral-100" />
      </div>
      <div className="mt-4 h-8 w-28 bg-neutral-100" />
      <div className="mt-2 h-4 w-20 bg-neutral-100" />
    </div>
  );
}

function ChartSkeleton() {
  return (
    <div className="animate-pulse py-2">
      <div className="h-5 w-32 max-w-full bg-neutral-100" />
      <div className="mt-6 flex items-end gap-1">
        {Array.from({ length: 14 }).map((_, i) => (
          <div
            key={i}
            className="flex-1 bg-neutral-100"
            style={{ height: `${30 + Math.random() * 100}px` }}
          />
        ))}
      </div>
    </div>
  );
}

function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="animate-pulse border border-neutral-100 p-6">
      <div className="h-5 w-40 max-w-full bg-neutral-100" />
      <div className="mt-6 space-y-4">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="h-4 w-32 bg-neutral-100" />
            <div className="h-4 flex-1 bg-neutral-100" />
            <div className="h-4 w-16 bg-neutral-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Revenue chart (pure CSS) ── */

function RevenueChart({ data }: { data: RevenueDataPoint[] }) {
  const { t, i18n } = useTranslation();
  const maxRevenue = Math.max(...data.map(point => point.revenueCents), 1);
  const totalRevenue = data.reduce((sum, point) => sum + point.revenueCents, 0);
  const totalOrders = data.reduce((sum, point) => sum + point.orderCount, 0);
  // These are UTC calendar days from the API, independent of the viewer's time zone.
  const day = new Intl.DateTimeFormat(i18n.resolvedLanguage, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const first = data[0];
  const last = data.at(-1);

  return (
    <>
      <p className="mt-1 text-2xl font-light text-neutral-900">{formatCad(totalRevenue)}</p>
      <p className="text-xs text-neutral-500">
        {t('admin.dashboard.ordersInPeriod', { count: totalOrders })}
      </p>
      <div className="mt-6 flex h-44 items-end gap-px border-b border-neutral-200" aria-hidden="true">
        {data.map(point => (
          <div
            key={point.date}
            data-revenue-day={point.date}
            title={day.format(new Date(point.date)) + ' · ' + formatCad(point.revenueCents)}
            className="min-w-0 flex-1 bg-[#80603c]"
            style={{ height: String(100 * point.revenueCents / maxRevenue) + '%', minHeight: point.revenueCents > 0 ? 1 : 0 }}
          />
        ))}
      </div>
      {first && last && (
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-neutral-600">
          <span>{day.format(new Date(first.date))}</span>
          <span>{day.format(new Date(last.date))}</span>
        </div>
      )}
      <details className="mt-2 text-sm">
        <summary className="min-h-[44px] cursor-pointer py-3 font-medium">
          {t('admin.dashboard.daily')}
        </summary>
        <table className="w-full table-fixed text-right text-xs" aria-label={t('admin.dashboard.daily')}>
          <thead>
            <tr>
              <th className="w-1/4 text-left" scope="col">{t('admin.dashboard.date')}</th>
              <th scope="col">{t('admin.dashboard.orders')}</th>
              <th scope="col">{t('admin.dashboard.revenue')}</th>
            </tr>
          </thead>
          <tbody>
            {data.map(point => (
              <tr key={point.date} className="border-t border-neutral-100">
                <th scope="row" className="py-2 text-left font-normal">
                  <time dateTime={point.date}>{day.format(new Date(point.date))}</time>
                </th>
                <td>{point.orderCount}</td>
                <td>{formatCad(point.revenueCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

// A failed request must never look like an empty store. Each section can
// recover independently, including when a slower period request finishes late.
function useDashboardData<T>(path: string, label: string) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; data?: T }>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setResult(undefined);
    api.get<T>(path, { signal }).then(
      data => { if (!signal.aborted) setResult({ path, data }); },
      () => { if (!signal.aborted) setResult({ path }); },
    );
    return () => controller.abort();
  }, [path, attempt]);

  const loading = result?.path !== path;
  const data = loading ? undefined : result.data;
  const error = !loading && data == null ? (
    <div role="alert" className="col-span-full space-y-3 p-4 text-sm">
      <p>{t('admin.dashboard.unavailable', { section: label })}</p>
      <button
        type="button"
        aria-label={t('common.retry') + ' · ' + label}
        className="min-h-[44px] border px-4"
        onClick={() => setAttempt(value => value + 1)}
      >
        {t('common.retry')}
      </button>
    </div>
  ) : null;
  return { data, loading, error };
}

/* ── Stars component ── */

function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn(
            'h-3.5 w-3.5',
            n <= rating ? 'fill-[#a07a52] text-[#80603c]' : 'text-neutral-200',
          )}
        />
      ))}
    </div>
  );
}

/* ── Main component ── */

export default function AdminDashboardPage() {
  const { t, i18n } = useTranslation();
  const [period, setPeriod] = useState<RevenuePeriod>('30d');
  const { data: overview, loading: overviewLoading, error: overviewError } =
    useDashboardData<OverviewStats>('/analytics/overview', t('admin.dashboard.title'));
  const revenue = useDashboardData<RevenueDataPoint[]>('/analytics/revenue?period=' + period, t('admin.dashboard.revenue'));
  const { data: topProducts = [], loading: topProductsLoading, error: productsError } =
    useDashboardData<TopProduct[]>('/analytics/top-products?limit=10', t('admin.dashboard.topProducts'));
  const { data: recentOrders = [], loading: recentOrdersLoading, error: ordersError } =
    useDashboardData<RecentOrder[]>('/analytics/recent-orders?limit=10', t('admin.dashboard.recentOrders'));
  const { data: reviews = [], loading: reviewsLoading, error: reviewsError } =
    useDashboardData<AdminReview[]>('/reviews/admin/all?page=1&perPage=20', t('admin.dashboard.recentReviews'));

  /* ── KPI cards data ── */
  const kpiCards: Array<{
    label: string;
    value: string | number;
    icon: typeof DollarSign;
    context: string;
  }> = overview
    ? [
        {
          label: t('admin.dashboard.totalRevenue'),
          value: formatCad(overview.totalRevenueCents),
          icon: DollarSign,
          context: t('admin.dashboard.allTime'),
        },
        {
          label: t('admin.dashboard.totalOrders'),
          value: overview.totalOrders.toLocaleString(),
          icon: ShoppingBag,
          context: t('admin.dashboard.allTime'),
        },
        {
          label: t('admin.dashboard.customers'),
          value: overview.totalCustomers.toLocaleString(),
          icon: Users,
          context: t('admin.dashboard.registered'),
        },
        {
          label: t('admin.dashboard.avgOrderValue'),
          value: formatCad(overview.averageOrderValueCents),
          icon: TrendingUp,
          context: t('admin.dashboard.perOrder'),
        },
      ]
    : [];

  return (
    <div className="min-h-screen [overflow-wrap:anywhere] px-4 pt-32 pb-24 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <h1 className="font-display text-3xl font-light tracking-tight text-neutral-900 md:text-4xl">
            {t('admin.dashboard.title')}
          </h1>
          <div className="mt-2 h-px w-12 bg-[#a07a52]" />

          {/* ── KPI Cards ── */}
          <motion.div
            className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            initial="hidden"
            animate="visible"
            variants={stagger}
          >
            {overviewLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <KpiSkeleton key={i} />
                ))
              : overviewError ?? kpiCards.map((card) => (
                  <motion.div
                    key={card.label}
                    variants={fadeUp}
                    className="border border-neutral-100 p-6 transition-colors hover:border-neutral-200"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#a07a52]/10">
                        <card.icon className="h-4 w-4 text-[#80603c]" />
                      </div>
                      <span className="flex items-center gap-1 text-xs text-neutral-500">
                        {card.context}
                      </span>
                    </div>
                    <p className="mt-4 text-2xl font-light text-neutral-900">
                      {card.value}
                    </p>
                    <p className="mt-1 text-xs font-medium tracking-widest text-neutral-500 uppercase">
                      {card.label}
                    </p>
                  </motion.div>
                ))}
          </motion.div>

          {/* ── Revenue Chart ── */}
          <motion.div
            className="mt-8"
            initial="hidden"
            animate="visible"
            variants={fadeUp}
          >
            <div className="border border-neutral-100 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-medium tracking-widest text-neutral-500 uppercase">
                  {t('admin.dashboard.revenue')}
                </h2>
                <div className="flex flex-wrap gap-1">
                  {(['7d', '30d', '90d'] as const).map(value => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={period === value}
                      onClick={() => setPeriod(value)}
                      className="min-h-[44px] bg-neutral-50 px-3 text-xs font-medium text-neutral-700 aria-pressed:bg-neutral-900 aria-pressed:text-white"
                    >
                      {t('admin.dashboard.period', { count: parseInt(value, 10) })}
                    </button>
                  ))}
                </div>
              </div>
              <p className="mt-2 text-sm text-neutral-600">{t('admin.dashboard.basis')}</p>
              {revenue.loading && <ChartSkeleton />}
              {revenue.error}
              {revenue.data && <RevenueChart key={period} data={revenue.data} />}
            </div>
          </motion.div>

          {/* ── Two column layout: Top Products + Recent Orders ── */}
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
            {/* Top Products */}
            <motion.div
              initial="hidden"
              animate="visible"
              variants={fadeUp}
            >
              {topProductsLoading ? (
                <TableSkeleton />
              ) : productsError ?? (
                <div className="border border-neutral-100 p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-medium tracking-widest text-neutral-500 uppercase">
                      {t('admin.dashboard.topProducts')}
                    </h2>
                    <Link
                      to="/admin/products"
                      className="flex min-h-[44px] items-center gap-1 text-xs text-neutral-600 transition-colors hover:text-neutral-900"
                    >
                      {t('admin.dashboard.viewAll')}
                      <ChevronRight className="h-3 w-3" />
                    </Link>
                  </div>

                  <p className="mt-2 text-sm text-neutral-600">{t('admin.dashboard.productBasis')}</p>
                  <div className="mt-6 space-y-3">
                    {topProducts.length === 0 ? (
                      <p className="py-8 text-center text-sm text-neutral-500">
                        {t('admin.dashboard.noProductData')}
                      </p>
                    ) : (
                      topProducts.map((product, i) => (
                        <div
                          key={product.productId ?? i}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center text-xs font-medium text-neutral-500">
                            {i + 1}
                          </span>
                          <div className="min-w-0 flex-[1_1_8rem]">
                            <p className="text-sm font-medium text-neutral-900">
                              {product.productName}
                            </p>
                            <p className="text-xs text-neutral-500">
                              {t('admin.dashboard.sold', { count: product.totalQuantity })}
                            </p>
                          </div>
                          <span className="ml-auto max-w-full text-sm font-medium text-neutral-700">
                            {formatCad(product.totalRevenueCents)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </motion.div>

            {/* Recent Orders */}
            <motion.div
              initial="hidden"
              animate="visible"
              variants={fadeUp}
            >
              {recentOrdersLoading ? (
                <TableSkeleton />
              ) : ordersError ?? (
                <div className="border border-neutral-100 p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-medium tracking-widest text-neutral-500 uppercase">
                      {t('admin.dashboard.recentOrders')}
                    </h2>
                    <Link
                      to="/admin/orders"
                      className="flex min-h-[44px] items-center gap-1 text-xs text-neutral-600 transition-colors hover:text-neutral-900"
                    >
                      {t('admin.dashboard.viewAll')}
                      <ChevronRight className="h-3 w-3" />
                    </Link>
                  </div>

                  <div className="mt-6 space-y-3">
                    {recentOrders.length === 0 ? (
                      <p className="py-8 text-center text-sm text-neutral-500">
                        {t('admin.dashboard.noOrders')}
                      </p>
                    ) : (
                      recentOrders.map((order) => {
                        const statusClass = statusStyles[order.status] ?? statusStyles.pending;
                        return (
                          <div
                            key={order.id}
                            className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-neutral-100 pb-3 last:border-0"
                          >
                            <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-neutral-50">
                              <Package className="h-3.5 w-3.5 text-neutral-500" />
                            </div>
                            <div className="min-w-0 flex-[1_1_10rem]">
                              <p className="text-sm font-medium text-neutral-900">
                                {order.customerName === 'Guest' ? t('admin.dashboard.guest') : order.customerName}
                              </p>
                              <p className="text-xs text-neutral-500">
                                {t('admin.orders.itemCount', { count: order.itemCount })}
                                {' \u00b7 '}
                                {new Date(order.createdAt).toLocaleDateString(i18n.resolvedLanguage, {
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </p>
                            </div>
                            <span
                              className={cn(
                                'max-w-full border px-2 py-0.5 text-[10px] font-medium uppercase',
                                statusClass,
                              )}
                            >
                              {t(`orders.status.${order.status}`)}
                            </span>
                            <span className="ml-auto max-w-full text-sm font-medium text-neutral-700">
                              {formatCad(order.totalCents)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          </div>

          {/* ── Reviews Management ── */}
          <motion.div
            className="mt-8"
            initial="hidden"
            animate="visible"
            variants={fadeUp}
          >
            {reviewsLoading ? (
              <TableSkeleton rows={6} />
            ) : reviewsError ?? (
              <div className="border border-neutral-100 p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-medium tracking-widest text-neutral-500 uppercase">
                    {t('admin.dashboard.recentReviews')}
                  </h2>
                  <Link to="/admin/reviews" className="flex min-h-[44px] items-center gap-1 text-xs text-neutral-600 hover:text-neutral-900">
                    {t('admin.dashboard.viewAll')}
                    <ChevronRight className="h-3 w-3" />
                  </Link>
                </div>

                <div className="mt-6 space-y-4">
                  {reviews.length === 0 ? (
                    <p className="py-8 text-center text-sm text-neutral-500">
                      {t('admin.dashboard.noReviews')}
                    </p>
                  ) : (
                    reviews.map((review) => (
                      <div
                        key={review.id}
                        className="flex items-start gap-4 border-b border-neutral-50 pb-4 last:border-0 last:pb-0"
                      >
                        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-neutral-50 text-xs font-medium text-neutral-500">
                          {review.user.firstName[0]}
                          {review.user.lastName[0]}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-neutral-900">
                              {review.user.firstName} {review.user.lastName}
                            </span>
                            <Stars rating={review.rating} />
                          </div>
                          <p className="mt-0.5 text-xs text-[#80603c]">
                            {review.productName}
                          </p>
                          {review.title && (
                            <p className="mt-1 text-sm font-medium text-neutral-700">
                              {review.title}
                            </p>
                          )}
                          {review.comment && (
                            <p className="mt-0.5 text-sm text-neutral-500 line-clamp-2">
                              {review.comment}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-neutral-500">
                            {new Date(review.createdAt).toLocaleDateString(i18n.resolvedLanguage, {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </motion.div>

          {/* ── Quick navigation ── */}
          <div className="mt-12">
            <h2 className="text-xs font-medium tracking-widest text-neutral-500 uppercase">
              {t('admin.dashboard.manage')}
            </h2>
            <div className="mt-4 space-y-2">
              <Link to="/admin/contact" className="flex min-h-14 items-center justify-between border border-neutral-200 p-5 text-sm font-medium hover:bg-neutral-50">{t('support.title')}</Link>
              <Link to="/admin/inventory" className="flex min-h-14 items-center justify-between border border-neutral-200 p-5 text-sm font-medium hover:bg-neutral-50">{t('inventory.title')}<Package className="h-5 w-5" aria-hidden="true" /></Link>
              <Link
                to="/admin/products"
                className="flex items-center justify-between border border-neutral-100 p-5 transition-colors hover:bg-neutral-50"
              >
                <div className="flex items-center gap-3">
                  <ShoppingBag className="h-5 w-5 text-neutral-500" />
                  <span className="text-sm font-medium text-neutral-900">
                    {t('admin.dashboard.products')}
                  </span>
                </div>
                <ChevronRight className="h-4 w-4 text-neutral-500" />
              </Link>
              <Link
                to="/admin/orders"
                className="flex items-center justify-between border border-neutral-100 p-5 transition-colors hover:bg-neutral-50"
              >
                <div className="flex items-center gap-3">
                  <Package className="h-5 w-5 text-neutral-500" />
                  <span className="text-sm font-medium text-neutral-900">
                    {t('admin.dashboard.orders')}
                  </span>
                </div>
                <ChevronRight className="h-4 w-4 text-neutral-500" />
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
