import { useCallback, useEffect, useState, useRef } from "react";
import {
  Badge,
  Card,
  Group,
  Progress,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { DatePickerInput } from "@mantine/dates";
import { formatDateISO, formatDateLocale } from "../utils/dates";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { api, formatCurrency } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { formatProductMixLabel } from "../utils/productMix.js";
import DownloadSalesReportModal from "./DownloadSalesReportModal";
import useIsMobile from "../hooks/useIsMobile";
import { CardGridSkeleton } from "./ui/skeletons";

const BRAND_PALETTE = [
  "bg-red-500",
  "bg-blue-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-purple-500",
  "bg-slate-500",
];

function GrossIncomeIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V6m0 10v2m9-8a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function NetIncomeIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M3 17l6-6 4 4 8-8M14 7h7v7"
      />
    </svg>
  );
}

function ExpensesIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M9 14l2 2 4-4m5 2a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function CreditBalanceIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M3 10h18M7 15h1m4 0h1m4 0h1M7 6h10a2 2 0 012 2v8a2 2 0 01-2 2H7a2 2 0 01-2-2V8a2 2 0 012-2z"
      />
    </svg>
  );
}

function OrdersIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
      />
    </svg>
  );
}

function MetricCard({ label, value, icon, tone = "text-slate-900", formula }) {
  return (
    <Card withBorder padding="lg" radius="md" shadow="sm">
      <Group justify="space-between" align="flex-start" mb="xs">
        <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
          {label}
        </Text>
        <span
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 ${tone}`}
          aria-hidden="true"
        >
          {icon}
        </span>
      </Group>
      <Text size="xl" fw={800} className={tone}>
        {value}
      </Text>
      {formula ? (
        <Text size="xs" c="dimmed" mt={2} className="leading-relaxed">
          {formula}
        </Text>
      ) : null}
    </Card>
  );
}

function SegmentBlock({ title, items, valueKey = "revenue" }) {
  if (!items?.length) {
    return (
      <Card withBorder padding="md" radius="md">
        <Text fw={700} mb="sm">
          {title}
        </Text>
        <Text size="sm" c="dimmed">
          No data for selected period.
        </Text>
      </Card>
    );
  }

  return (
    <Card withBorder padding="md" radius="md">
      <Text fw={700} mb="md">
        {title}
      </Text>
      <Stack gap="sm">
        {items.map((item) => (
          <div key={item.label}>
            <Group justify="space-between" mb={4}>
              <Text size="sm" fw={600}>
                {item.label}
              </Text>
              <Text size="sm" fw={700}>
                {formatCurrency(item[valueKey])}
              </Text>
            </Group>
            <Progress
              value={item.percentage}
              size="sm"
              radius="xl"
              aria-label={`${item.label} share`}
            />
            <Text size="xs" c="dimmed" mt={2}>
              {item.percentage}%
            </Text>
          </div>
        ))}
      </Stack>
    </Card>
  );
}

const SALE_TYPE_OPTIONS = [
  { value: "all", label: "All Sale" },
  { value: "lpg", label: "LPG Sale" },
  { value: "utility", label: "Utility Sale" },
];

const formatChartDateTick = (date) =>
  formatDateLocale(date, "en-PH", { month: "short", day: "numeric" });

// onFiltersChange(params) receives the resolved report filters
// ({ quickFilter, startDate?, endDate?, branchId, saleType }) whenever they
// change, so other dashboard widgets can follow the same filters.
export default function SalesReportSection({ refreshKey = 0, onFiltersChange }) {
  const { showToast } = useToast();
  const { branches, selectedBranchId, isAdministrator, canSwitchBranch } = useAuth();
  const [quickFilter, setQuickFilter] = useState("today");
  const [branchFilter, setBranchFilter] = useState(selectedBranchId || "all");
  const [saleType, setSaleType] = useState("all");
  const [dateRange, setDateRange] = useState([null, null]);
  const [singleDate, setSingleDate] = useState(null);
  const [report, setReport] = useState(null);
  const [dailyMetrics, setDailyMetrics] = useState([]);
  const [utilityReport, setUtilityReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);

  const requestIdRef = useRef(0);
  const onFiltersChangeRef = useRef(onFiltersChange);
  onFiltersChangeRef.current = onFiltersChange;
  // Mobile shows only the filters and metric cards; charts are desktop-only.
  const isMobile = useIsMobile();
  // Staff see a fixed set of LPG + utility cards, so they always load both
  // reports and never the chart data.
  const isStaffView = !isAdministrator;
  const showLpg = isStaffView || saleType !== "utility";
  const showUtility = isStaffView || saleType !== "lpg";

  const loadReport = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    try {
      setLoading(true);
      const params = { branchId: branchFilter || "all" };

      if (quickFilter === "single") {
        if (!singleDate) {
          params.quickFilter = "custom";
        } else {
          const isoDate = formatDateISO(singleDate);
          params.quickFilter = "custom";
          params.startDate = isoDate;
          params.endDate = isoDate;
        }
      } else if (quickFilter === "custom") {
        if (dateRange[0] && dateRange[1]) {
          params.quickFilter = "custom";
          params.startDate = formatDateISO(dateRange[0]);
          params.endDate = formatDateISO(dateRange[1]);
        } else {
          return;
        }
      } else {
        params.quickFilter = quickFilter;
      }

      onFiltersChangeRef.current?.({ ...params, saleType: isStaffView ? "all" : saleType });

      // Only request the data the selected Sale Type needs.
      const [reportRes, metricsRes, utilityRes] = await Promise.all([
        showLpg ? api.getSalesReport(params) : null,
        showLpg && !isMobile && !isStaffView ? api.getDailyMetrics(params) : null,
        showUtility ? api.getUtilitySalesReport(params) : null,
      ]);

      if (requestId !== requestIdRef.current) return;

      setReport(reportRes?.data ?? null);
      setDailyMetrics(metricsRes?.data ?? []);
      setUtilityReport(utilityRes?.data ?? null);
      setHasLoaded(true);
    } catch (err) {
      if (requestId === requestIdRef.current) {
        showToast("Report Failed", err.message, "error");
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [quickFilter, singleDate, dateRange, branchFilter, saleType, showLpg, showUtility, isMobile, isStaffView, showToast]);

  useEffect(() => {
    loadReport();
  }, [loadReport, refreshKey]);

  const summary = report?.summary;
  const brandMetrics = report?.brandMetrics || [];
  const utilitySummary = utilityReport?.summary;
  const utilityDailyMetrics = utilityReport?.dailyMetrics || [];

  // "All Sale" adds utility figures to the LPG totals. Expenses are already
  // deducted once in the LPG net income, so only the utility gross profit
  // (revenue - cost) is added to avoid subtracting expenses twice.
  const lpgRevenue = Number(summary?.totalSalesRevenue ?? summary?.grossIncome ?? 0);
  const lpgNetIncome = Number(summary?.netIncomeQualified ?? 0);
  const utilityRevenue = Number(utilitySummary?.totalSalesRevenue ?? 0);
  const utilityGrossProfit = Number(utilitySummary?.grossProfit ?? 0);
  const combinedRevenue = lpgRevenue + utilityRevenue;
  const combinedNetIncome = lpgNetIncome + utilityGrossProfit;
  const totalTanksSold = (report?.productMix || []).reduce(
    (sum, item) => sum + Number(item.unitsSold || 0),
    0,
  );
  // Staff view: items sold per brand + weight, as a share of all tanks sold.
  const brandWeightDistribution = (report?.productMix || [])
    .filter((item) => Number(item.unitsSold || 0) > 0)
    .map((item) => ({
      key: `${item.brand || "unknown"}-${item.weightClass ?? item.weight_class}`,
      label: formatProductMixLabel(item),
      unitsSold: Number(item.unitsSold || 0),
      percentage: totalTanksSold > 0
        ? Number(((Number(item.unitsSold || 0) / totalTanksSold) * 100).toFixed(1))
        : 0,
    }))
    .sort((a, b) => b.unitsSold - a.unitsSold || a.label.localeCompare(b.label));

  return (
    <section
      className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-6"
      aria-label="Sales Report"
    >
      <div className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Title order={3}>Sales Report</Title>
          <Text size="sm" c="dimmed" mt={4}>
            Sales Overview — filter to refresh all widgets
          </Text>
        </div>
        {/* The Sales Report download endpoint is administrator-only. */}
        {isAdministrator && (
          <button
            type="button"
            onClick={() => setDownloadModalOpen(true)}
            className="bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs px-4 py-2.5 rounded-xl shrink-0"
          >
            Download Sales Report
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        <Select
          label="Quick Filters"
          value={quickFilter}
          onChange={(v) => setQuickFilter(v || "today")}
          data={[
            { value: "today", label: "Today" },
            { value: "week", label: "This Week" },
            { value: "month", label: "This Month" },
            { value: "first_half", label: "First Half (Jan–Jun)" },
            { value: "second_half", label: "Second Half (Jul–Dec)" },
            { value: "year", label: "This Year" },
            { value: "single", label: "Custom Date" },
            { value: "custom", label: "Custom Date Range" },
          ]}
        />
        {/* Staff assigned to a branch are always scoped to it by the API. */}
        {canSwitchBranch && (
          <Select
            label="Branch"
            value={branchFilter}
            onChange={(v) => setBranchFilter(v || "all")}
            data={[
              { value: "all", label: "All Branches" },
              ...branches.map((branch) => ({ value: String(branch.branch_id), label: branch.name })),
            ]}
          />
        )}
        {/* Staff cards already split LPG and utility sales. */}
        {!isStaffView && (
          <Select
            label="Sale Type"
            value={saleType}
            onChange={(v) => setSaleType(v || "all")}
            data={SALE_TYPE_OPTIONS}
          />
        )}
        {quickFilter === "custom" && (
          <DatePickerInput
            type="range"
            label="Custom Date Range"
            placeholder="Pick dates"
            value={dateRange}
            onChange={setDateRange}
            className="md:col-span-2"
          />
        )}
        {quickFilter === "single" && (
          <DatePickerInput
            type="default"
            label="Custom Date"
            placeholder="Pick date"
            value={singleDate}
            onChange={setSingleDate}
            className="md:col-span-2"
          />
        )}
      </div>

      {loading && !hasLoaded ? (
        <CardGridSkeleton
          count={isStaffView ? 6 : isMobile ? 4 : 8}
          lines={1}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          label="Loading sales report"
        />
      ) : (
        <>
          {isStaffView ? (
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
              <MetricCard
                label="Total LPG Sales"
                value={formatCurrency(lpgRevenue)}
                icon={<GrossIncomeIcon />}
                tone="text-emerald-600"
              />
              <MetricCard
                label="Total Paid Credit"
                value={formatCurrency(summary?.totalPaidCredit)}
                icon={<CreditBalanceIcon />}
                tone="text-yellow-600"
              />
              <MetricCard
                label="Total Unpaid Credit"
                value={formatCurrency(summary?.totalCreditBalance)}
                icon={<CreditBalanceIcon />}
                tone="text-violet-600"
              />
              <MetricCard
                label="Total Utilities Sales"
                value={formatCurrency(utilityRevenue)}
                icon={<GrossIncomeIcon />}
                tone="text-cyan-600"
              />
              <MetricCard
                label="Total Expenses"
                value={formatCurrency(summary?.totalExpenses)}
                icon={<ExpensesIcon />}
                tone="text-red-600"
              />
              <MetricCard
                label="Total Tank Sold"
                value={`${totalTanksSold} Tanks`}
                icon={<OrdersIcon />}
                tone="text-slate-700"
              />
            </SimpleGrid>
          ) : saleType === "utility" ? (
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
              <MetricCard
                label="Total Sales Revenue"
                value={formatCurrency(utilityRevenue)}
                icon={<GrossIncomeIcon />}
                tone="text-emerald-600"
                formula={utilitySummary?.totalSalesRevenueFormula}
              />
              <MetricCard
                label="Net Income"
                value={formatCurrency(utilitySummary?.netIncome)}
                icon={<NetIncomeIcon />}
                tone="text-cyan-600"
                formula={utilitySummary?.netIncomeFormula}
              />
              <MetricCard
                label="Total Expenses"
                value={formatCurrency(utilitySummary?.totalExpenses)}
                icon={<ExpensesIcon />}
                tone="text-red-600"
              />
            </SimpleGrid>
          ) : (
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
            <MetricCard
              label="Total Sales Revenue"
              value={formatCurrency(saleType === "all" ? combinedRevenue : lpgRevenue)}
              icon={<GrossIncomeIcon />}
              tone="text-emerald-600"
              formula={
                saleType === "all"
                  ? `LPG ${formatCurrency(lpgRevenue)} + Utility ${formatCurrency(utilityRevenue)}`
                  : summary?.totalSalesRevenueFormula ?? summary?.grossIncomeFormula
              }
            />
            <MetricCard
              label="Total Net Income"
              value={formatCurrency(saleType === "all" ? combinedNetIncome : lpgNetIncome)}
              icon={<NetIncomeIcon />}
              tone="text-cyan-600"
              formula={
                saleType === "all"
                  ? `LPG ${formatCurrency(lpgNetIncome)} + Utility profit ${formatCurrency(utilityGrossProfit)}`
                  : summary?.netIncomeQualifiedFormula
              }
            />
            <MetricCard
              label="Fully Paid Net Income"
              value={formatCurrency(summary?.netIncomeFullyPaid)}
              icon={<NetIncomeIcon />}
              tone="text-yellow-600"
              formula={summary?.netIncomeFullyPaidFormula}
            />
            <MetricCard
              label="Expected Credit Net Income"
              value={formatCurrency(summary?.expectedNetIncome ?? summary?.netIncome)}
              icon={<NetIncomeIcon />}
              tone="text-violet-600"
              formula={summary?.expectedNetIncomeFormula ?? summary?.netIncomeFormula}
            />
            <MetricCard
              label="Remaining Credit Balance"
              value={formatCurrency(summary?.totalCreditBalance)}
              icon={<CreditBalanceIcon />}
              tone="text-slate-700"
              formula={summary?.totalCreditBalanceFormula}
            />
            <MetricCard
              label="Total Expenses"
              value={formatCurrency(summary?.totalExpenses)}
              icon={<ExpensesIcon />}
              tone="text-red-600"
            />
            <MetricCard
              label="Total Orders"
              value={summary?.totalOrders ?? 0}
              icon={<OrdersIcon />}
              tone="text-slate-700"
            />
          </SimpleGrid>
          )}

          {isStaffView && (
            <div>
              <Title order={4} mb="md">
                Brand &amp; Weight Sales Volume Distribution
              </Title>
              <Card withBorder padding="md" radius="md">
                {brandWeightDistribution.length === 0 ? (
                  <Text size="sm" c="dimmed">
                    No sales data for the selected period.
                  </Text>
                ) : (
                  <div className="space-y-4">
                    {brandWeightDistribution.map((item, index) => (
                      <div key={item.key} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="font-bold text-slate-800">
                            {item.label}
                          </span>
                          <span className="shrink-0 text-slate-500">
                            {item.unitsSold} items ·{" "}
                            <span className="font-bold text-slate-700">
                              {item.percentage}%
                            </span>
                          </span>
                        </div>
                        <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${BRAND_PALETTE[index % BRAND_PALETTE.length]}`}
                            style={{ width: `${item.percentage}%` }}
                            role="progressbar"
                            aria-valuenow={item.percentage}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`${item.label} sales share`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* Sales Trends and LPG Business Metrics are administrator-only. */}
          {!isMobile && !isStaffView && (
          <>
          <div>
            <Title order={4} mb="md">
              Sales Trends
            </Title>
            {showLpg && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
              <Card withBorder padding="md" radius="md">
                <Text fw={700} mb="md">
                  Income Analysis
                </Text>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={dailyMetrics}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12 }}
                      tickFormatter={(date) =>
                        formatDateLocale(date, "en-PH", {
                          month: "short",
                          day: "numeric",
                        })
                      }
                    />
                    <YAxis />
                    <Tooltip
                      formatter={(value) => formatCurrency(value)}
                      labelFormatter={(label) => formatDateLocale(label)}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="grossIncome"
                      stroke="#10b981"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Total Sales Revenue"
                    />
                    <Line
                      type="monotone"
                      dataKey="totalExpenses"
                      stroke="#ef4444"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Expenses"
                    />
                    <Line
                      type="monotone"
                      dataKey="netIncome"
                      stroke="#8b5cf6"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Net Income (All Sales)"
                    />
                    <Line
                      type="monotone"
                      dataKey="expectedCreditIncome"
                      stroke="#14b8a6"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Expected Credit Income"
                    />
                    <Line
                      type="monotone"
                      dataKey="netIncomeFullyPaid"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Net Income (Fully Paid Payment)"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </Card>

              <Card withBorder padding="md" radius="md">
                <Text fw={700} mb="md">
                  Metrics Comparison
                </Text>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={dailyMetrics}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12 }}
                      tickFormatter={(date) =>
                        formatDateLocale(date, "en-PH", {
                          month: "short",
                          day: "numeric",
                        })
                      }
                    />
                    <YAxis />
                    <Tooltip
                      formatter={(value) => formatCurrency(value)}
                      labelFormatter={(label) => formatDateLocale(label)}
                    />
                    <Legend itemSorter={null} />
                    <Bar
                      dataKey="grossIncome"
                      fill="#10b981"
                      name="Total Sales Revenue"
                    />
                    <Bar 
                      dataKey="netIncome" 
                      fill="#498CE4" 
                      name="Net Income (All Sales)" 
                    />
                    <Bar
                      dataKey="netIncomeFullyPaid"
                      fill="#f59e0b"
                      name="Net Income (Fully Paid Payment)"
                    />
                    <Bar
                      dataKey="expectedCreditIncome"
                      fill="#5D3FD3"
                      name="Expected Credit Income"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            </div>
            )}

            {showUtility && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
              <Card withBorder padding="md" radius="md">
                <Text fw={700} mb="md">
                  Utility Income Analysis
                </Text>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={utilityDailyMetrics}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12 }}
                      tickFormatter={formatChartDateTick}
                    />
                    <YAxis />
                    <Tooltip
                      formatter={(value) => formatCurrency(value)}
                      labelFormatter={(label) => formatDateLocale(label)}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="revenue"
                      stroke="#10b981"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Utility Sales Revenue"
                    />
                    <Line
                      type="monotone"
                      dataKey="totalExpenses"
                      stroke="#ef4444"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Expenses"
                    />
                    <Line
                      type="monotone"
                      dataKey="netIncome"
                      stroke="#8b5cf6"
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Net Income"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </Card>

              <Card withBorder padding="md" radius="md">
                <Text fw={700} mb="md">
                  Utility Metrics Comparison
                </Text>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={utilityDailyMetrics}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12 }}
                      tickFormatter={formatChartDateTick}
                    />
                    <YAxis />
                    <Tooltip
                      formatter={(value) => formatCurrency(value)}
                      labelFormatter={(label) => formatDateLocale(label)}
                    />
                    <Legend itemSorter={null} />
                    <Bar
                      dataKey="revenue"
                      fill="#10b981"
                      name="Utility Sales Revenue"
                    />
                    <Bar
                      dataKey="cost"
                      fill="#94a3b8"
                      name="Cost of Goods"
                    />
                    <Bar
                      dataKey="grossProfit"
                      fill="#498CE4"
                      name="Gross Profit"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            </div>
            )}
          </div>

          {showLpg && (
          <>
          <div>
            <Title order={4} mb="md">
              LPG Business Metrics
            </Title>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Stack gap="md">
                <Card withBorder padding="md" radius="md">
                  <Text fw={700} mb="md">
                    Product & Inventory Mix
                  </Text>
                  <Stack gap="sm">
                    {(report?.productMix || []).map((item) => {
                      const mixLabel = formatProductMixLabel(item);

                      return (
                      <div key={`${item.brand || 'unknown'}-${item.weightClass ?? item.weight_class}`}>
                        <Group justify="space-between" mb={4}>
                          <Group gap="xs">
                            <Text size="sm" fw={600}>
                              {mixLabel}
                            </Text>
                            <Badge size="sm" variant="light">
                              {item.unitsSold} units
                            </Badge>
                          </Group>
                          <Text size="sm" fw={700}>
                            {formatCurrency(item.revenue)}
                          </Text>
                        </Group>
                        <Progress
                          value={item.percentage}
                          size="sm"
                          radius="xl"
                          color="red"
                        />
                        <Text size="xs" c="dimmed" mt={2}>
                          {item.percentage}% of total units
                        </Text>
                      </div>
                      );
                    })}
                  </Stack>
                </Card>
              </Stack>

              <Stack gap="md">
                <SegmentBlock
                  title="Customer Type"
                  items={report?.customerType}
                />
                <SegmentBlock
                  title="Payment Method"
                  items={report?.paymentMethod}
                />
              </Stack>
            </div>
          </div>

          <div>
            <Title order={4} mb="md">
              Brand Sales Metric Volume Distribution
            </Title>
            <Card withBorder padding="md" radius="md">
              {brandMetrics.length === 0 ? (
                <Text size="sm" c="dimmed">
                  No sales data for the selected period.
                </Text>
              ) : (
                <div className="space-y-4">
                  {brandMetrics.map((item, index) => (
                    <div key={item.brand} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-bold text-slate-800">
                          {item.brand}
                        </span>
                        <span className="text-slate-500">
                          {item.total_items_sold} items ·{" "}
                          <span className="font-bold text-slate-700">
                            {item.percentage}%
                          </span>
                        </span>
                      </div>
                      <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${BRAND_PALETTE[index % BRAND_PALETTE.length]}`}
                          style={{ width: `${item.percentage}%` }}
                          role="progressbar"
                          aria-valuenow={item.percentage}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${item.brand} sales share`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
          </>
          )}
          </>
          )}
        </>
      )}

      {downloadModalOpen && (
        <DownloadSalesReportModal onClose={() => setDownloadModalOpen(false)} />
      )}
    </section>
  );
}
