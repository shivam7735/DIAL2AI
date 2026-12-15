
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import {
  PhoneCall,
  MessageSquare,
  Clock,
  Activity,
  CheckCircle,
  Target,
  ArrowLeft,
  RefreshCw,
  Database,
  Wifi,
  WifiOff,
  BarChart3,
} from "lucide-react";

import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import {
  getAnalytics,
  type AnalyticsData,
} from "@/lib/analytics";


const COLORS = [
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#10b981",
  "#f59e0b",
];

const REFRESH_INTERVAL = 10000;


export default function AnalyticsPage() {

  const [data, setData] =
    useState<AnalyticsData | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [lastUpdated, setLastUpdated] =
    useState<Date | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);


  // Retrieve real backend analytics
  useEffect(() => {

    const controller = new AbortController();

    let requestRunning = false;

    async function loadAnalytics() {

      if (requestRunning) return;

      requestRunning = true;

      try {

        const result = await getAnalytics(
          controller.signal
        );

        if (controller.signal.aborted) return;

        setData(result);
        setError("");
        setLastUpdated(new Date());

      } catch {

        if (!controller.signal.aborted) {

          setError(
            "Unable to connect to the analytics backend."
          );

        }

      } finally {

        requestRunning = false;

        if (!controller.signal.aborted) {

          setLoading(false);

        }

      }

    }

    loadAnalytics();

    const interval = setInterval(
      loadAnalytics,
      REFRESH_INTERVAL
    );

    return () => {

      controller.abort();
      clearInterval(interval);

    };

  }, [refreshKey]);


  const questionsPerSession =
    data && data.total_sessions > 0
      ? (
          data.total_questions /
          data.total_sessions
        ).toFixed(2)
      : "0.00";


  const completionRate =
    data && data.total_sessions > 0
      ? (
          data.completed_sessions /
          data.total_sessions * 100
        ).toFixed(1)
      : "0.0";


  const metrics = [
    {
      label: "Total Sessions",
      value: data?.total_sessions ?? "—",
      icon: PhoneCall,
    },
    {
      label: "Questions Processed",
      value: data?.total_questions ?? "—",
      icon: MessageSquare,
    },
    {
      label: "Average Duration",
      value: data
        ? `${data.average_duration.toFixed(2)}s`
        : "—",
      icon: Clock,
    },
    {
      label: "Active Sessions",
      value: data?.active_sessions ?? "—",
      icon: Activity,
    },
    {
      label: "Completed Sessions",
      value: data?.completed_sessions ?? "—",
      icon: CheckCircle,
    },
    {
      label: "Questions per Session",
      value: data ? questionsPerSession : "—",
      icon: Target,
    },
  ];


  const sourceData = (data?.sources ?? []).map(
    (item) => ({
      name:
        item.source === "telephone"
          ? "Telephone Engine"
          : item.source === "websocket"
          ? "WebSocket"
          : item.source,
      value: item.total,
    })
  );


  const statusData = [
    {
      name: "Completed",
      total: data?.completed_sessions ?? 0,
    },
    {
      name: "Active",
      total: data?.active_sessions ?? 0,
    },
  ];


  return (

    <main className="min-h-screen bg-[#070b14] text-slate-100">

      {/* Navigation */}

      <header className="border-b border-white/10">

        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">

          <Link
            href="/"
            className="flex items-center gap-3"
          >

            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3">

              <PhoneCall className="h-6 w-6 text-cyan-400" />

            </div>

            <span className="text-2xl font-bold">

              Dial<span className="text-cyan-400">2AI</span>

            </span>

          </Link>


          <div className="flex items-center gap-5">

            <div
              className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${
                error
                  ? "border-red-500/30 bg-red-500/10 text-red-400"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              }`}
            >

              {error ? (
                <WifiOff size={16} />
              ) : (
                <Wifi size={16} />
              )}

              {error
                ? "Backend Offline"
                : data
                ? "Backend Online"
                : "Connecting..."}

            </div>

            <Link
              href="/"
              className="flex items-center gap-2 text-sm text-slate-400 hover:text-white"
            >

              <ArrowLeft size={16} />

              Home

            </Link>

          </div>

        </div>

      </header>


      {/* Page heading */}

      <section className="mx-auto max-w-7xl px-6 py-12">

        <div className="mb-10 text-center">

          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-sm text-cyan-400">

            <BarChart3 size={16} />

            System Intelligence

          </div>

          <h1 className="text-4xl font-bold md:text-6xl">

            Dial2AI{" "}

            <span className="bg-linear-to-r from-cyan-300 to-blue-500 bg-clip-text text-transparent">

              Analytics Dashboard

            </span>

          </h1>

          <p className="mt-4 text-slate-400">

            Monitor real session statistics and system activity.

          </p>

        </div>


        {/* Refresh controls */}

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">

          <div>

            <p className="text-sm text-slate-400">

              Automatically refreshes every 10 seconds

            </p>

            <p className="mt-1 text-xs text-slate-500">

              Last updated:{" "}

              {lastUpdated
                ? lastUpdated.toLocaleTimeString()
                : "Not yet updated"}

            </p>

          </div>


          <button
            onClick={() =>
              setRefreshKey((previous) => previous + 1)
            }
            className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-5 py-3 text-sm text-cyan-400 transition hover:bg-cyan-500/20"
          >

            <RefreshCw size={16} />

            Refresh Data

          </button>

        </div>


        {/* Error state */}

        {error && (

          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-red-400">

            {error}

            {data && (
              <p className="mt-2 text-sm">

                Showing the last successful statistics.

              </p>
            )}

          </div>

        )}


        {/* Loading state */}

        {loading && (

          <div className="mb-6 flex items-center gap-3 rounded-xl border border-white/10 bg-[#111827] p-5 text-slate-400">

            <RefreshCw
              size={18}
              className="animate-spin"
            />

            Loading analytics...

          </div>

        )}


        {/* Metric cards */}

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">

          {metrics.map((metric) => {

            const Icon = metric.icon;

            return (

              <div
                key={metric.label}
                className="rounded-2xl border border-white/10 bg-[#111827] p-6 transition hover:border-cyan-500/40"
              >

                <div className="mb-5 inline-flex rounded-xl bg-cyan-500/10 p-3">

                  <Icon className="h-6 w-6 text-cyan-400" />

                </div>

                <div className="text-3xl font-bold text-cyan-400">

                  {metric.value}

                </div>

                <p className="mt-2 text-sm text-slate-400">

                  {metric.label}

                </p>

              </div>

            );

          })}

        </div>


        {/* Analytics charts */}

        <div className="mt-8 grid gap-6 lg:grid-cols-2">

          {/* Session sources */}

          <div className="rounded-2xl border border-white/10 bg-[#111827] p-6">

            <h2 className="mb-2 text-xl font-semibold">

              Session Distribution

            </h2>

            <p className="mb-5 text-sm text-slate-400">

              Recorded sessions grouped by source

            </p>

            {data && data.total_sessions > 0 ? (

              <>

                <div className="h-64 w-full">

                  <ResponsiveContainer
                    width="100%"
                    height="100%"
                  >

                    <PieChart>

                      <Pie
                        data={sourceData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={65}
                        outerRadius={100}
                        paddingAngle={3}
                      >

                        {sourceData.map((item, index) => (

                          <Cell
                            key={item.name}
                            fill={
                              COLORS[index % COLORS.length]
                            }
                            stroke="none"
                          />

                        ))}

                      </Pie>

                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#070b14",
                          border: "1px solid #334155",
                          borderRadius: "12px",
                          color: "#f8fafc",
                        }}
                        itemStyle={{
                          color: "#f8fafc",
                        }}
                      />

                    </PieChart>

                  </ResponsiveContainer>

                </div>


                <div className="space-y-3">

                  {sourceData.map((item, index) => (

                    <div
                      key={item.name}
                      className="flex items-center justify-between rounded-lg bg-[#070b14] px-4 py-3"
                    >

                      <div className="flex items-center gap-3">

                        <span
                          className="h-3 w-3 rounded-full"
                          style={{
                            backgroundColor:
                              COLORS[index % COLORS.length],
                          }}
                        />

                        <span className="text-sm text-slate-300">

                          {item.name}

                        </span>

                      </div>

                      <span className="font-semibold">

                        {item.value}

                      </span>

                    </div>

                  ))}

                </div>

              </>

            ) : (

              <div className="flex h-64 items-center justify-center text-slate-500">

                No session data available.

              </div>

            )}

          </div>


          {/* Session status */}

          <div className="rounded-2xl border border-white/10 bg-[#111827] p-6">

            <h2 className="mb-2 text-xl font-semibold">

              Session Status

            </h2>

            <p className="mb-5 text-sm text-slate-400">

              Completed and active sessions

            </p>

            {data ? (

              <div className="h-64 w-full">

                <ResponsiveContainer
                  width="100%"
                  height="100%"
                >

                  <BarChart data={statusData}>

                    <CartesianGrid
                      stroke="#263548"
                      strokeDasharray="3 3"
                      vertical={false}
                    />

                    <XAxis
                      dataKey="name"
                      stroke="#94a3b8"
                      tickLine={false}
                    />

                    <YAxis
                      stroke="#94a3b8"
                      allowDecimals={false}
                      tickLine={false}
                    />

                    <Tooltip
                      cursor={{
                        fill: "#1e293b",
                      }}
                      contentStyle={{
                        backgroundColor: "#070b14",
                        border: "1px solid #334155",
                        borderRadius: "12px",
                      }}
                      itemStyle={{
                        color: "#f8fafc",
                      }}
                    />

                    <Bar
                      dataKey="total"
                      name="Sessions"
                      radius={[8, 8, 0, 0]}
                      barSize={55}
                    >

                      <Cell fill="#06b6d4" />

                      <Cell fill="#3b82f6" />

                    </Bar>

                  </BarChart>

                </ResponsiveContainer>

              </div>

            ) : (

              <div className="flex h-64 items-center justify-center text-slate-500">

                No session data available.

              </div>

            )}


            <div className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-5">

              <p className="text-sm text-slate-400">

                Session Completion Rate

              </p>

              <p className="mt-2 text-3xl font-bold text-emerald-400">

                {data && data.total_sessions > 0
                  ? `${completionRate}%`
                  : "—"}

              </p>

            </div>

          </div>

        </div>


        {/* Data transparency */}

        <div className="mt-8 rounded-2xl border border-white/10 bg-[#111827] p-6">

          <div className="flex items-center gap-3">

            <Database className="h-6 w-6 text-cyan-400" />

            <h2 className="text-lg font-semibold">

              About These Statistics

            </h2>

          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-400">

            These statistics are retrieved directly from
            the Dial2AI SQLite database through the
            FastAPI analytics endpoint. Session counts
            may include simulated telephone sessions
            and development testing. They do not
            represent verified real telephone calls.

          </p>

        </div>

      </section>


      <footer className="border-t border-white/10 px-6 py-8 text-center text-sm text-slate-500">

        Dial2AI — Intelligence Without Barriers

      </footer>

    </main>

  );

}
