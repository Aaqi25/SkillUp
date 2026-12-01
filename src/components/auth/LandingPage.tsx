import React from 'react';
import {
  Compass,
  ArrowRight,
  Award,
  Layers,
  CheckCircle,
  GraduationCap,
  TrendingUp,
} from 'lucide-react';

interface LandingProps {
  onGetStarted: () => void;
  onLogin: () => void;
  onTryDemo: () => void;
}

export const LandingPage: React.FC<LandingProps> = ({ onGetStarted, onLogin, onTryDemo }) => {
  return (
    <div className="flex flex-col min-h-[calc(100vh-65px)]">
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-16 md:pt-20 md:pb-24 border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto space-y-6">

            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight text-slate-900 leading-[1.12]">
              Bridge the gap between <br className="hidden sm:inline" />
              <span className="text-blue-600">
                classroom learning
              </span>{' '}
              and industry careers.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
              SkillUp AI evaluates your exact technical proficiencies through deterministic assessments, identifies real skill gaps, and sequences an adaptive roadmap toward your target role.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                id="btn-landing-get-started"
                onClick={onGetStarted}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
              >
                Create Student Account
                <ArrowRight size={16} />
              </button>

              <button
                id="btn-landing-login"
                onClick={onLogin}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-semibold shadow-xs transition-colors"
              >
                Sign In to Account
              </button>

              <button
                id="btn-landing-try-demo"
                onClick={onTryDemo}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-md text-blue-700 hover:text-blue-800 hover:bg-blue-50/60 text-xs font-semibold transition-colors"
              >
                Explore as Alex (Demo Student)
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 10-Stage Learning Journey Preview */}
      <section className="py-14 bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-xl mx-auto mb-10">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-blue-700 mb-1.5">
              The SkillUp AI Journey
            </h2>
            <h3 className="text-2xl font-bold text-slate-900">
              From Baseline Assessment to Career Readiness
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              A structured 10-stage lifecycle designed for modern computer science & software engineering students.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-md border border-slate-200 bg-white shadow-xs space-y-3">
              <div className="w-9 h-9 rounded-md bg-slate-100 text-slate-800 flex items-center justify-center font-bold">
                <GraduationCap size={18} />
              </div>
              <h4 className="text-base font-bold text-slate-900">1. Baseline Assessment</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Complete a curated diagnostic assessment across TypeScript, backend architecture, databases, and algorithms with 100% mathematical scoring.
              </p>
            </div>

            <div className="p-6 rounded-md border border-slate-200 bg-white shadow-xs space-y-3">
              <div className="w-9 h-9 rounded-md bg-slate-100 text-slate-800 flex items-center justify-center font-bold">
                <TrendingUp size={18} />
              </div>
              <h4 className="text-base font-bold text-slate-900">2. Skill Gap Analysis</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Select your target career (e.g. Full Stack, Backend Systems) and view exact deterministic skill gaps measured against current market standards.
              </p>
            </div>

            <div className="p-6 rounded-md border border-slate-200 bg-white shadow-xs space-y-3">
              <div className="w-9 h-9 rounded-md bg-slate-100 text-slate-800 flex items-center justify-center font-bold">
                <Compass size={18} />
              </div>
              <h4 className="text-base font-bold text-slate-900">3. Adaptive Roadmap</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Follow milestone-driven learning paths, unlock curated practical resources, and take hybrid reassessments to dynamically update your verified profile.
              </p>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
};
