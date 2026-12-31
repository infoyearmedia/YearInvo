import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Lightbulb,
  Clock,
  TrendingUp,
  Boxes,
  Users,
  MessageSquare,
  Bell,
  CheckCircle2,
  Zap,
  Hammer,
  ShieldAlert,
} from 'lucide-react';

export const AiInsightsView: React.FC = () => {
  const { language } = useApp();
  const isBn = language === 'bn';
  const [notified, setNotified] = useState(false);

  const upcomingFeatures = [
    {
      icon: TrendingUp,
      title: isBn ? 'স্মার্ট বিক্রি ও আয়ের পূর্বাভাস' : 'Smart Sales & Revenue Forecasting',
      desc: isBn ? 'পরিকল্পিত: চাহিদার হঠাৎ বৃদ্ধি, মৌসুমি বিক্রির ধারা ও লাভের হার বুঝতে সাহায্য করবে।' : 'Planned: help spot demand spikes, seasonal sales trends, and profit margins.',
      color: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400',
    },
    {
      icon: Boxes,
      title: isBn ? 'স্টক পূরণ ও মেয়াদ শেষের সহায়ক (পরিকল্পিত)' : 'Restock & Expiry Assistant (planned)',
      desc: isBn ? 'পরিকল্পিত: কম স্টকের প্রোডাক্ট ও মেয়াদ শেষ হওয়ার কাছাকাছি প্রোডাক্টের জন্য অ্যালার্ট দেবে।' : 'Planned: alerts for low-stock products and items nearing their expiration dates.',
      color: 'bg-[#ff5c01]/10 text-[#ff5c01] dark:bg-[#ff5c01]/20 dark:text-[#ff8038]',
    },
    {
      icon: Users,
      title: isBn ? 'বাকি আদায় ও কাস্টমার অ্যানালাইসিস' : 'Due Recovery & Customer Intelligence',
      desc: isBn ? 'পরিকল্পিত: মেয়াদ পেরিয়ে যাওয়া বাকির কাস্টমারদের চিহ্নিত করে পেমেন্টের কথা মনে করিয়ে দেওয়ার পরামর্শ দেবে।' : 'Planned: highlight overdue customers and suggest payment reminders.',
      color: 'bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400',
    },
    {
      icon: MessageSquare,
      title: isBn ? 'কণ্ঠ ও লেখায় স্বাভাবিক ভাষার পরামর্শক' : 'Voice & Text Natural Language Advisor',
      desc: isBn ? 'পরিকল্পিত: ইংরেজি বা বাংলায় ব্যবসা সম্পর্কে প্রশ্ন করা যাবে। এখনো চালু হয়নি।' : 'Planned: ask business questions in English or Bengali. Not available yet.',
      color: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-10 animate-fade-in">
      {/* Hero Coming Soon Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-purple-950 p-8 text-white shadow-2xl border border-indigo-800/40">
        {/* Ambient Glows */}
        <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-purple-600/30 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-[#ff5c01]/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-[#ff5c01] text-white text-[11px] font-black uppercase tracking-wider shadow-md shadow-[#ff5c01]/30 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {isBn ? 'শীঘ্রই আসছে' : 'Coming Soon'}
              </span>
            </div>
            <span className="text-xs text-indigo-300/80 font-mono">{isBn ? 'শীঘ্রই আসছে' : 'Coming soon'}</span>
          </div>

          <div className="space-y-3 max-w-2xl">
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white flex items-center gap-3">
              <Lightbulb className="w-8 h-8 text-amber-300 shrink-0 animate-pulse" />
              {isBn ? 'AI ব্যবসা পরামর্শক' : 'AI Business Advisor'}
            </h1>
            <p className="text-sm text-indigo-100/90 leading-relaxed font-medium">
              {isBn ? 'বাংলাদেশি ব্যবসায়ী ও খুচরা দোকানের জন্য আমরা একটি AI ব্যবসা পরামর্শক তৈরি করছি। এটি এখনো চালু হয়নি — নিচের সুবিধাগুলো পরিকল্পনায় আছে, আর বর্তমান কোনো প্ল্যানেই AI সুবিধা নেই।' : 'We are building an AI Business Advisor for Bangladeshi merchants and retail stores. It is not available yet — the features below are planned, and no current plan includes AI tools.'}
            </p>
          </div>

          {/* Action / Notification Toggle */}
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              onClick={() => setNotified(!notified)}
              className={`px-6 py-3.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-2.5 transition-all shadow-xl cursor-pointer ${
                notified
                  ? 'bg-emerald-500 text-white shadow-emerald-500/30'
                  : 'bg-[#ff5c01] hover:bg-[#e05100] text-white shadow-[#ff5c01]/30 active:scale-95'
              }`}
            >
              {notified ? (
                <>
                  <CheckCircle2 className="w-4.5 h-4.5" />
                  <span>{isBn ? 'আগ্রহ এই ডিভাইসে সংরক্ষিত হয়েছে' : 'Interest saved on this device'}</span>
                </>
              ) : (
                <>
                  <Bell className="w-4.5 h-4.5" />
                  <span>{isBn ? 'আমি আগ্রহী' : "I'm Interested"}</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 text-xs font-semibold text-indigo-100">
              <Hammer className="w-4 h-4 text-amber-300" />
              <span>{isBn ? 'তৈরির কাজ চলছে' : 'Under Active Development'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Feature Roadmap Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#ff5c01]" />
            {isBn ? 'AI ব্যবসা পরামর্শকে যা যা থাকবে' : 'What to expect in AI Business Advisor'}
          </h2>
          <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 rounded-xl">
            {isBn ? 'পরিকল্পিত সুবিধা' : 'Planned features'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {upcomingFeatures.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <div
                key={idx}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all flex items-start gap-4 group"
              >
                <div className={`p-3 rounded-2xl ${feat.color} shrink-0 group-hover:scale-110 transition-transform`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {feat.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {feat.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Info Banner */}
      <div className="p-4 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/20 flex items-center gap-3 text-amber-800 dark:text-amber-300">
        <ShieldAlert className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="text-xs font-semibold leading-normal">
          {isBn ? 'AI ব্যবসা পরামর্শক শীঘ্রই আসছে এবং এটি বর্তমান কোনো প্ল্যানের অংশ নয়। বিদ্যমান POS, কুইক সেল, স্টক, বাকি ও রিপোর্টের সুবিধা আগের মতোই চলবে।' : 'AI Business Advisor is coming soon and is not part of any current plan. Existing POS, Quick Sale, Inventory, Dues, and Reports features work as before.'}
        </p>
      </div>
    </div>
  );
};
