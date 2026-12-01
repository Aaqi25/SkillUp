/**
 * SkillUp AI - Module 12: Unified Student Dashboard
 * 
 * Features:
 * - Student Profile & Target Career Goal status card
 * - Career Readiness Index gauge & dynamic completion progress
 * - Current Active Milestone with "Continue Learning" & Recommended Resources
 * - Top Skill Masteries & Critical Gaps side-by-side
 * - AI Career Mentor advice snippet with quick launcher
 * - Reassessment readiness indicator with direct action trigger
 * - Recent learning activity stream
 * - Rich glassmorphic dark/modern theme with responsive cards
 */

import React, { useState, useEffect } from 'react';
import { api } from '../../services/api.js';
import { UserProfile, StudentDashboardData } from '../../types/index.js';
import {
  Sparkles,
  TrendingUp,
  Target,
  Route,
  BookOpen,
  Award,
  Zap,
  CheckCircle2,
  Clock,
  ArrowRight,
  RefreshCw,
  Compass,
  AlertCircle,
  ExternalLink,
  ChevronRight,
  PlayCircle,
  BarChart2,
  Calendar,
  Flame,
} from 'lucide-react';

interface StudentDashboardPageProps {
  user: UserProfile;
  onNavigateToRoadmap: () => void;
  onNavigateToResources: () => void;
  onNavigateToAssessment: () => void;
  onNavigateToReassessment: () => void;
  onNavigateToCareers: () => void;
  onNavigateToSkillGap: () => void;
  onNavigateToSkills: () => void;
  onOpenAiMentor?: () => void;
}

export const StudentDashboardPage: React.FC<StudentDashboardPageProps> = ({
  user,
  onNavigateToRoadmap,
  onNavigateToResources,
  onNavigateToAssessment,
  onNavigateToReassessment,
  onNavigateToCareers,
  onNavigateToSkillGap,
  onNavigateToSkills,
  onOpenAiMentor,
}) => {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getDashboard();
      setData(res);
    } catch (err: any) {
      console.error('Failed to load dashboard:', err);
      setError(err.message || 'Could not load student dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [user.id]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 flex flex-col items-center justify-center min-h-[500px]">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600 mb-4 animate-bounce">
          <Sparkles className="w-6 h-6 animate-pulse" />
        </div>
        <p className="text-slate-600 font-medium">Assembling your personal dashboard...</p>
        <p className="text-xs text-slate-400 mt-1">Synthesizing skills, roadmap, and readiness</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-center">
          <AlertCircle className="w-8 h-8 text-rose-600 mx-auto mb-2" />
          <h3 className="text-base font-bold text-rose-900">Dashboard Unavailable</h3>
          <p className="text-xs text-rose-700 mt-1 mb-4">{error || 'Please try again later.'}</p>
          <button
            onClick={fetchDashboard}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold"
          >
            Retry Loading
          </button>
        </div>
      </div>
    );
  }

  const { metrics, targetCareer, activeMilestone, skillsOverview, aiInsight, recentActivity } = data;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Editorial Welcome Banner */}
      <div className="rounded-lg bg-slate-950 p-6 sm:p-8 text-white border border-slate-800 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Welcome back, {user.fullName || 'Student'}
            </h1>
            <p className="text-slate-300 text-sm max-w-xl">
              {data.hasTargetCareer && targetCareer ? (
                <>
                  Target Career Pathway:{' '}
                  <span className="font-semibold text-white">{targetCareer.title}</span>. Complete your active milestone to advance your verified competencies.
                </>
              ) : (
                'Discover your target career and build your personalized roadmap to get started.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {metrics.readyForReassessment && (
              <button
                id="dashboard-btn-reassessment"
                onClick={onNavigateToReassessment}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Take Reassessment</span>
              </button>
            )}

            <button
              id="dashboard-btn-resume-roadmap"
              onClick={onNavigateToRoadmap}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Route className="w-3.5 h-3.5" />
              <span>Resume Roadmap</span>
            </button>

            {onOpenAiMentor && (
              <button
                id="dashboard-btn-open-mentor"
                onClick={onOpenAiMentor}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-slate-300" />
                <span>Ask Mentor</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4 Key Metrics Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {/* Career Readiness Index */}
        <div className="bg-white rounded-lg p-5 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Readiness Index</span>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900">{metrics.careerReadinessScore}</span>
            <span className="text-xs text-slate-400 font-medium">/ 100</span>
          </div>
          <div className="mt-2 w-full bg-slate-100 rounded-sm h-1.5 overflow-hidden">
            <div
              className="bg-blue-600 h-full rounded-sm transition-all duration-500"
              style={{ width: `${Math.min(100, metrics.careerReadinessScore)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 mt-2">70% Skill Score + 30% Milestones</p>
        </div>

        {/* Skills Mastered */}
        <div className="bg-white rounded-lg p-5 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Skills Mastered</span>
            <Award className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900">{metrics.skillsMasteredCount}</span>
            <span className="text-xs text-slate-400 font-medium">/ {metrics.totalRequiredSkills} Required</span>
          </div>
          <p className="text-[11px] text-emerald-700 font-medium mt-2 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Target competency reached</span>
          </p>
        </div>

        {/* Roadmap Progress */}
        <div className="bg-white rounded-lg p-5 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Roadmap Progress</span>
            <Route className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900">{metrics.roadmapCompletionPercentage}%</span>
            <span className="text-xs text-slate-400 font-medium">Completed</span>
          </div>
          <div className="mt-2 w-full bg-slate-100 rounded-sm h-1.5 overflow-hidden">
            <div
              className="bg-blue-600 h-full rounded-sm transition-all duration-500"
              style={{ width: `${Math.min(100, metrics.roadmapCompletionPercentage)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 mt-2">Sequential prerequisite order</p>
        </div>

        {/* Study Hours Invested */}
        <div className="bg-white rounded-lg p-5 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Time Invested</span>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900">{metrics.hoursInvested}</span>
            <span className="text-xs text-slate-400 font-medium">hrs ({metrics.remainingEstimatedHours} hrs left)</span>
          </div>
          <p className="text-[11px] text-slate-600 font-medium mt-2 flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-amber-600" />
            <span>Consistent learning pace</span>
          </p>
        </div>
      </div>

      {/* Main 2-Column Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Columns: Active Milestone & Recommended Resources */}
        <div className="lg:col-span-2 space-y-8">
          {/* Current Active Milestone Card */}
          <div className="bg-white rounded-lg p-6 sm:p-7 border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Current Milestone in Progress</h2>
                <p className="text-xs text-slate-500">Immediate focus area for your roadmap</p>
              </div>
              <button
                onClick={onNavigateToRoadmap}
                className="text-xs text-blue-700 hover:text-blue-800 font-semibold inline-flex items-center gap-1"
              >
                <span>View Full Roadmap</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeMilestone ? (
              <div className="bg-slate-50 rounded-md p-5 border border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-blue-100 text-blue-800">
                        {activeMilestone.item.phase.replace('_', ' ')}
                      </span>
                      <span className="text-xs text-slate-400">Order #{activeMilestone.item.order}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1">
                      {activeMilestone.item.skillName}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Target: {activeMilestone.item.targetLevel}% • Current: {activeMilestone.item.currentLevel}% • Gap: {activeMilestone.item.gap} pts
                    </p>
                  </div>
                  <div className="text-right sm:self-center">
                    <span className="text-xs font-bold text-blue-700">
                      {activeMilestone.completionPercentage}% Complete
                    </span>
                    <p className="text-[11px] text-slate-500">Est. {activeMilestone.item.estimatedHours} Hours</p>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-200 rounded-sm h-2 overflow-hidden">
                  <div
                    className="bg-blue-600 h-full rounded-sm transition-all duration-500"
                    style={{ width: `${Math.max(5, activeMilestone.completionPercentage)}%` }}
                  />
                </div>

                {/* Handpicked Resources for this active milestone */}
                {activeMilestone.resources.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-slate-200">
                    <div className="flex items-center justify-between mb-2.5">
                      <h4 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                        <span>Recommended Resources For This Skill</span>
                      </h4>
                      <button
                        onClick={onNavigateToResources}
                        className="text-[11px] text-blue-700 hover:text-blue-800 font-semibold"
                      >
                        All Resources
                      </button>
                    </div>

                    <div className="space-y-2">
                      {activeMilestone.resources.map(res => (
                        <a
                          key={res.id}
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between p-3 rounded-md bg-white border border-slate-200 hover:border-slate-300 transition-all group"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-6 h-6 rounded bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-xs">
                              {res.type === 'video' ? '▶' : res.type === 'interactive' ? '⚡' : '📄'}
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-slate-800 group-hover:text-blue-700 transition-colors line-clamp-1">
                                {res.title}
                              </p>
                              <span className="text-[11px] text-slate-500">
                                {res.provider} • {res.difficulty} • {res.estimatedHours}h
                              </span>
                            </div>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 transition-colors shrink-0 ml-2" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-8 text-center bg-slate-50 rounded-md border border-slate-200">
                <Target className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">No active roadmap milestone</p>
                <p className="text-xs text-slate-500 mt-1 mb-4">Choose a target career to generate your sequential milestones.</p>
                <button
                  onClick={onNavigateToCareers}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold transition-colors"
                >
                  Select Career
                </button>
              </div>
            )}
          </div>

          {/* Skills Overview: Top Masteries & Critical Gaps */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Top Masteries */}
            <div className="bg-white rounded-lg p-6 border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-600" />
                  <span>Top Skill Masteries</span>
                </h3>
                <button
                  onClick={onNavigateToSkills}
                  className="text-xs text-blue-700 hover:text-blue-800 font-semibold"
                >
                  View All
                </button>
              </div>

              {skillsOverview.topMasteries.length > 0 ? (
                <div className="space-y-3">
                  {skillsOverview.topMasteries.map(s => (
                    <div key={s.skillId} className="p-3 rounded-md bg-slate-50 border border-slate-200/70">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-800">{s.name}</span>
                        <span className="font-bold text-emerald-700">{s.score}/100</span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-sm h-1.5 overflow-hidden">
                        <div
                          className="bg-emerald-600 h-full rounded-sm"
                          style={{ width: `${s.score}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                        <span>{s.category}</span>
                        <span className="capitalize font-medium text-slate-600">{s.proficiency}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 italic">No skills assessed yet.</p>
              )}
            </div>

            {/* Critical Gaps */}
            <div className="bg-white rounded-lg p-6 border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Target className="w-4 h-4 text-rose-600" />
                  <span>Critical Skill Gaps</span>
                </h3>
                <button
                  onClick={onNavigateToSkillGap}
                  className="text-xs text-blue-700 hover:text-blue-800 font-semibold"
                >
                  Analyze Gaps
                </button>
              </div>

              {skillsOverview.criticalGaps.length > 0 ? (
                <div className="space-y-3">
                  {skillsOverview.criticalGaps.map(g => (
                    <div key={g.skillId} className="p-3 rounded-md bg-slate-50 border border-slate-200/70">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-800">{g.name}</span>
                        <span className="font-bold text-rose-700">Δ -{g.gap} pts</span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-sm h-1.5 overflow-hidden">
                        <div
                          className="bg-rose-600 h-full rounded-sm"
                          style={{ width: `${Math.max(5, g.currentScore)}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                        <span>Target: {g.targetScore}%</span>
                        <span className="text-[9px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                          {g.priority}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-md bg-emerald-50 text-emerald-800 text-xs text-center border border-emerald-200">
                  No critical skill gaps identified. You are well-aligned.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right 1 Column: AI Insight, Target Career, and Activity Stream */}
        <div className="space-y-6">
          {/* Target Career Snapshot */}
          {targetCareer ? (
            <div className="bg-white rounded-lg p-6 border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">Target Career</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                  {targetCareer.matchQuality}
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-2">{targetCareer.title}</h3>
              <p className="text-xs text-slate-600 mt-1 line-clamp-2">{targetCareer.description}</p>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-medium">
                <span className="text-slate-500">Career Match Score</span>
                <span className="text-blue-700 font-bold">{targetCareer.matchScore}%</span>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-lg p-6 border border-slate-200 text-center shadow-xs">
              <Compass className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <h4 className="text-sm font-bold text-slate-800">No Target Career Selected</h4>
              <p className="text-xs text-slate-500 mt-1 mb-3">Explore recommended careers to guide your roadmap.</p>
              <button
                onClick={onNavigateToCareers}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold transition-colors"
              >
                Browse Careers
              </button>
            </div>
          )}

          {/* AI Career Mentor Insight Card */}
          {aiInsight && (
            <div className="bg-slate-900 text-white rounded-lg p-6 border border-slate-800 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span className="text-xs font-semibold text-slate-300">
                  Personalization Insight
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed italic border-l-2 border-blue-500 pl-3">
                "{aiInsight.narrative}"
              </p>
              <div className="mt-4 pt-3 border-t border-slate-800 space-y-2 text-xs">
                <div className="flex items-start gap-2">
                  <span className="font-semibold text-blue-300 shrink-0">Focus:</span>
                  <span className="text-slate-300">{aiInsight.recommendedFocus}</span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="font-semibold text-amber-300 shrink-0">Tip:</span>
                  <span className="text-slate-300">{aiInsight.strategicTip}</span>
                </div>
              </div>
            </div>
          )}

          {/* Recent Activity Stream */}
          <div className="bg-white rounded-lg p-6 border border-slate-200 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-500" />
              <span>Recent Activity</span>
            </h3>

            {recentActivity && recentActivity.length > 0 ? (
              <div className="space-y-4">
                {recentActivity.map((act, idx) => (
                  <div key={act.id || idx} className="flex items-start gap-3 text-xs">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-600 mt-1.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-slate-800">{act.title}</p>
                      <p className="text-slate-500 text-[11px]">{act.description}</p>
                      <span className="text-[10px] text-slate-400">
                        {new Date(act.timestamp).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">No recent activity logged yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
