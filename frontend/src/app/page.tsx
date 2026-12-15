
import {
  PhoneCall,
  Mic,
  AudioLines,
  Brain,
  Languages,
  CloudSun,
  ShieldCheck,
  ArrowRight,
  Globe,
  Zap,
  Code2,
  BarChart3,
} from "lucide-react";

const features = [
  {
    icon: Languages,
    title: "Multilingual Intelligence",
    description:
      "Communicate naturally in Hindi, English and Hinglish.",
  },
  {
    icon: Brain,
    title: "Conversational Memory",
    description:
      "Intelligent conversations that remember context and understand follow-up questions.",
  },
  {
    icon: AudioLines,
    title: "Natural Voice Streaming",
    description:
      "Human-like voice responses delivered through streaming audio.",
  },
  {
    icon: CloudSun,
    title: "Live Information",
    description:
      "Access current weather information through simple voice questions.",
  },
  {
    icon: ShieldCheck,
    title: "Noise-Resistant Conversations",
    description:
      "Detect genuine speech interruptions while ignoring background noise.",
  },
  {
    icon: Globe,
    title: "Universal Accessibility",
    description:
      "Designed to bring artificial intelligence to ordinary and keypad phones.",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[#070B14] text-white">

      {/* Navigation */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#070B14]/90 backdrop-blur-xl">
        <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">

          <a href="#" className="flex items-center gap-3">
            <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 p-3">
              <PhoneCall className="h-6 w-6 text-cyan-400" />
            </div>

            <span className="text-2xl font-bold tracking-tight">
              Dial<span className="text-cyan-400">2AI</span>
            </span>
          </a>

          <div className="flex items-center gap-5 text-sm text-slate-400">
            <a href="#home" className="hover:text-cyan-400">
              Home
            </a>

            <a href="#features" className="hover:text-cyan-400">
              Features
            </a>

            <a href="#how-it-works" className="hover:text-cyan-400">
              How It Works
            </a>
          </div>

          <a
            href="#demo"
            className="rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
          >
            Explore Dial2AI
          </a>

        </nav>
      </header>

      {/* Hero Section */}
      <section
        id="home"
        className="relative isolate overflow-hidden px-6 pb-24 pt-24 text-center md:pt-32"
      >

        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(6,182,212,0.16),transparent_65%)]" />

        <div className="mx-auto max-w-5xl">

          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/5 px-5 py-2 text-sm text-cyan-300">
            <Zap className="h-4 w-4" />
            Intelligence Without Barriers
          </div>

          <h1 className="text-5xl font-bold leading-tight tracking-tight md:text-7xl lg:text-8xl">
            Artificial Intelligence.
            <br />

            <span className="bg-linear-to-r from-cyan-300 via-cyan-400 to-blue-500 bg-clip-text text-transparent">
              Just a Phone Call Away.
            </span>
          </h1>

          <p className="mt-8 text-xl font-medium text-slate-200 md:text-2xl">
            No Internet. No Smartphone. No App.
          </p>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-400 md:text-lg">
            Dial2AI is a multilingual voice assistant designed
            to make artificial intelligence accessible through
            ordinary telephone calls — even on basic keypad phones.
          </p>

          {/* Voice Waveform */}
          <div
            aria-hidden="true"
            className="mx-auto my-12 flex h-28 max-w-xl items-center justify-center gap-1.5"
          >
            {Array.from({ length: 41 }, (_, index) => (
              <div
                key={index}
                className="w-1.5 animate-pulse rounded-full bg-linear-to-t from-blue-600 to-cyan-300 md:w-2"
                style={{
                  height: `${
                    12 +
                    Math.abs(
                      Math.sin(index * 1.7) *
                        Math.cos(index * 0.15)
                    ) *
                      85
                  }px`,
                  animationDelay: `${index * 0.065}s`,
                  animationDuration: "1.4s",
                }}
              />
            ))}
          </div>

          <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">

            <a
              href="#demo"
              className="flex items-center gap-3 rounded-xl bg-cyan-400 px-8 py-4 font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:-translate-y-1 hover:bg-cyan-300"
            >
              <Mic className="h-5 w-5" />
              Explore Voice AI
              <ArrowRight className="h-5 w-5" />
            </a>

            <a
              href="#features"
              className="rounded-xl border border-white/15 bg-white/5 px-8 py-4 font-medium transition hover:border-cyan-400/50"
            >
              Discover Features
            </a>

          </div>

          <p className="mt-8 text-sm text-slate-500">
            Internet is required on the backend, not on the caller's phone.
          </p>

        </div>
      </section>

      {/* Technology Highlights */}
      <section className="border-y border-white/10 bg-white/2 px-6 py-10">

        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-8 text-center md:grid-cols-4">

          <div>
            <p className="text-4xl font-bold text-cyan-400">3</p>
            <p className="mt-2 text-sm text-slate-400">
              Supported Languages
            </p>
          </div>

          <div>
            <p className="text-4xl font-bold text-cyan-400">0</p>
            <p className="mt-2 text-sm text-slate-400">
              Smartphone Requirement
            </p>
          </div>

          <div>
            <p className="text-4xl font-bold text-cyan-400">1</p>
            <p className="mt-2 text-sm text-slate-400">
              Phone Call
            </p>
          </div>

          <div>
            <p className="text-4xl font-bold text-cyan-400">
              AI
            </p>
            <p className="mt-2 text-sm text-slate-400">
              Powered Conversations
            </p>
          </div>

        </div>

      </section>

      {/* Features */}
      <section
        id="features"
        className="mx-auto max-w-7xl scroll-mt-28 px-6 py-24"
      >

        <div className="mb-14 text-center">

          <p className="text-sm font-semibold uppercase tracking-widest text-cyan-400">
            Powerful Capabilities
          </p>

          <h2 className="mt-4 text-4xl font-bold md:text-5xl">
            More than a voice assistant.
          </h2>

          <p className="mt-5 text-slate-400">
            Built to make intelligent conversations more accessible.
          </p>

        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">

          {features.map((feature) => {
            const Icon = feature.icon;

            return (
              <article
                key={feature.title}
                className="group rounded-2xl border border-white/10 bg-[#101827] p-8 transition duration-300 hover:-translate-y-1 hover:border-cyan-400/40"
              >

                <div className="mb-6 inline-flex rounded-xl bg-cyan-400/10 p-4">
                  <Icon className="h-7 w-7 text-cyan-400" />
                </div>

                <h3 className="text-xl font-semibold">
                  {feature.title}
                </h3>

                <p className="mt-4 leading-relaxed text-slate-400">
                  {feature.description}
                </p>

              </article>
            );
          })}

        </div>

      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="scroll-mt-28 border-y border-white/10 bg-[#0B1220] px-6 py-24"
      >

        <div className="mx-auto max-w-6xl">

          <div className="mb-14 text-center">

            <p className="text-sm font-semibold uppercase tracking-widest text-cyan-400">
              Simple by Design
            </p>

            <h2 className="mt-4 text-4xl font-bold">
              How Dial2AI Works
            </h2>

          </div>

          <div className="grid gap-6 md:grid-cols-3">

            {[
              {
                number: "01",
                icon: PhoneCall,
                title: "Make a Phone Call",
                description:
                  "Connect using an ordinary telephone.",
              },
              {
                number: "02",
                icon: Mic,
                title: "Ask Your Question",
                description:
                  "Speak naturally in your preferred supported language.",
              },
              {
                number: "03",
                icon: Brain,
                title: "Receive an AI Answer",
                description:
                  "Listen to an intelligent voice response.",
              },
            ].map((step) => {
              const Icon = step.icon;

              return (
                <div
                  key={step.number}
                  className="rounded-2xl border border-white/10 bg-white/3 p-8"
                >

                  <p className="text-sm font-bold text-cyan-400">
                    STEP {step.number}
                  </p>

                  <Icon className="my-6 h-10 w-10 text-slate-200" />

                  <h3 className="text-xl font-bold">
                    {step.title}
                  </h3>

                  <p className="mt-4 leading-relaxed text-slate-400">
                    {step.description}
                  </p>

                </div>
              );
            })}

          </div>

          <p className="mt-10 text-center text-sm text-slate-500">
            Real telephone connectivity is currently pending
            provider verification.
          </p>

        </div>

      </section>

      {/* Demo and Dashboard */}
      <section
        id="demo"
        className="mx-auto max-w-7xl scroll-mt-28 px-6 py-24"
      >

        <h2 className="mb-12 text-center text-4xl font-bold">
          Experience Dial2AI
        </h2>

        <div className="grid gap-6 md:grid-cols-2">

          <div className="rounded-3xl border border-cyan-400/20 bg-linear-to-br from-cyan-950/30 to-[#101827] p-10">

            <Mic className="mb-6 h-12 w-12 text-cyan-400" />

            <h3 className="text-2xl font-bold">
              Interactive Voice Demo
            </h3>

            <p className="mt-4 leading-relaxed text-slate-400">
              Experience multilingual conversations directly
              from your browser.
            </p>

            
<a
  href="/voice"
  className="mt-8 inline-flex items-center gap-3 rounded-xl bg-cyan-500 px-6 py-4 font-semibold text-slate-950 transition hover:bg-cyan-400"
>
  Launch Voice Studio
  <ArrowRight className="h-5 w-5" />
</a>


          </div>

          <div className="rounded-3xl border border-blue-400/20 bg-linear-to-br from-blue-950/30 to-[#101827] p-10">

            <BarChart3 className="mb-6 h-12 w-12 text-blue-400" />

            <h3 className="text-2xl font-bold">
              Analytics Dashboard
            </h3>

            

<p className="mt-4 leading-relaxed text-slate-400">
  Monitor session statistics, conversation activity
  and system usage through real backend data.
</p>

<a
  href="/analytics"
  className="mt-8 inline-flex items-center gap-3 rounded-xl bg-blue-600 px-6 py-4 font-semibold text-white transition hover:bg-blue-500"
>
  Open Dashboard
  <ArrowRight className="h-5 w-5" />
</a>

            


          </div>

        </div>

      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 bg-[#070B14] px-6 py-10">

        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 md:flex-row">

          <div className="flex items-center gap-3">
            <PhoneCall className="h-6 w-6 text-cyan-400" />

            <span className="text-xl font-bold">
              Dial<span className="text-cyan-400">2AI</span>
            </span>
          </div>

          <p className="text-center text-sm text-slate-500">
            Making Artificial Intelligence Accessible to Everyone.
          </p>

          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Code2 className="h-5 w-5" />
            Student Innovation Project
          </div>

        </div>

      </footer>

    </main>
  );
}
