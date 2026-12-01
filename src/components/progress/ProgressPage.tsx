/**
 * SkillUp AI - Module 8: Unified Progress Tracking Page
 * Displays multi-dimensional learning progression across career readiness, skills,
 * roadmap milestones, learning resources, and assessment history.
 */

import React, { useState, useEffect } from 'react';
import {
  UserProfile,
  UnifiedProgressSnapshot,
  CareerRoleItem,
  SkillProgressSummary,
  CategoryProgressSummary,
  ResourceProgressSummary,
} from '../../types/index.js';
import { api } from '../../services/api.js';
import {
  TrendingUp,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Layers,
  ChevronRight,
  Compass,
  ArrowRight,
  Sparkles,
  BarChart3,
  Calendar,
  CheckCircle,
  FileCheck,
  ShieldCheck,
  Zap,
} from 'lucide-react';

interface ProgressPageProps {
  user: UserProfile;
  onNavigateToRoadmap: () => void;
  onNavigateToResources: () => void;
  onNavigateToAssessment: () => void;
  onNavigateToReassessment?: () => void;
  onNavigateToCareers: () => void;
}

export function ProgressPage({
  user,
  onNavigateToRoadmap,
  onNavigateToResources,
  onNavigateToAssessment,
  onNavigateToReassessment,
  onNavigateToCareers,
}: ProgressPageProps) {
  const [snapshot, setSnapshot] = useState<UnifiedProgressSnapshot | null>(null);
  const [availableCareers, setAvailableCareers] = useState<CareerRoleItem[]>([]);
  const [selectedCareerId, setSelectedCareerId] = useState<string>('');
  const [skillProgress, setSkillProgress] = useState<{
    skills: SkillProgressSummary[];
    categories: CategoryProgressSummary[];
  } | null>(null);
  const [resourceSummary, setResourceSummary] = useState<ResourceProgressSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'skills' | 'resources' | 'activity'>('overview');

  const loadProgressData = async (targetCareerId?: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    setErrorCode(null);

    try {
      const careers = await api.getCareers().catch(() => []);
      setAvailableCareers(careers);

      const snap = await api.getProgressSnapshot(targetCareerId);
      setSnapshot(snap);
      setSelectedCareerId(snap.careerId);

      const [skillsData, resData] = await Promise.all([
        api.getSkillProgress().catch(() => null),
        api.getResourceProgressSummary().catch(() => null),
      ]);

      setSkillProgress(skillsData);
      setResourceSummary(resData);
    } catch (err: any) {
      console.error('Failed to load progress snapshot:', err);
      const code = err?.data?.code || err?.code;
      setErrorCode(code);
      setErrorMessage(err?.message || 'Unable to load learning progress snapshot.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadProgressData();
  }, []);

  const handleCareerChange = (newCareerId: string) => {
    setSelectedCareerId(newCareerId);
    loadProgressData(newCareerId);
  };

  const getReadinessTier = (score: number) => {
    if (score >= 85) return { label: 'Job Ready', color: 'emerald', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20', text: 'text-emerald-400' };
    if (score >= 70) return { label: 'Approaching Ready', color: 'blue', bg: 'bg-blue-500/10', border: 'border-blue-500/20', text: 'text-blue-400' };
    if (score >= 50) return { label: 'Developing Competence', color: 'amber', bg: 'bg-amber-500/10', border: 'border-amber-500/20', text: 'text-amber-400' };
    if (score >= 25) return { label: 'Foundational Stage', color: 'purple', bg: 'bg-purple-500/10', border: 'border-purple-500/20', text: 'text-purple-400' };
    return { label: 'Early Learner', color: 'slate', bg: 'bg-slate-500/10', border: 'border-slate-500/20', text: 'text-slate-500' };
  };

  if (isLoading && !snapshot) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[65vh] text-center px-4">
        <div className="relative">
          <div className="w-16 h-16 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin"></div>
          <TrendingUp className="w-6 h-6 text-indigo-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
        </div>
        <h3 className="text-xl font-bold text-slate-900 mt-6">Aggregating Learning Progress</h3>
        <p className="text-slate-500 text-sm max-w-md mt-2">
          Synthesizing roadmap milestones, verified skill competencies, and learning resource progress...
        </p>
      </div>
    );
  }

  if (errorCode === 'CAREER_NOT_SELECTED' || !snapshot) {
    return (
      <div className="max-w-3xl mx-auto py-16 px-4 text-center">
        <div className="w-12 h-12 bg-indigo-500/10 border border-indigo-500/20 rounded-md flex items-center justify-center mx-auto mb-6 text-indigo-400">
          <Compass className="w-6 h-6" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900 mb-3">No Career Goal Selected Yet</h2>
        <p className="text-slate-500 text-base mb-8 max-w-lg mx-auto">
          Progress tracking requires a target career goal to calculate milestone completion and career readiness.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={onNavigateToCareers}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-md shadow-xs transition-colors flex items-center justify-center gap-2"
          >
            <Compass className="w-4 h-4" />
            Explore Career Recommendations
          </button>
          <button
            onClick={onNavigateToAssessment}
            className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold rounded-md border border-slate-200 transition-colors flex items-center justify-center gap-2"
          >
            <Award className="w-4 h-4" />
            Take Skill Assessment
          </button>
        </div>
      </div>
    );
  }

  const readiness = getReadinessTier(snapshot.careerReadinessScore);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Header & Switcher */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
            Learning Progress & Readiness
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Deterministic career readiness calculated from skill masteries and roadmap milestone completion.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {availableCareers.length > 0 && (
            <div className="relative">
              <select
                aria-label="Target Career"
                value={selectedCareerId}
                onChange={(e) => handleCareerChange(e.target.value)}
                className="bg-white border border-slate-200 text-slate-900 text-sm rounded-md px-4 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none font-medium"
              >
                {availableCareers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <ChevronRight className="w-4 h-4 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 rotate-90 pointer-events-none" />
            </div>
          )}

          <button
            onClick={() => loadProgressData(selectedCareerId)}
            className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md border border-slate-200 transition-colors"
            title="Refresh Progress"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Reassessment Ready Banner */}
      {snapshot.readyForReassessment && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-md bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                Reassessment Ready!
                <span className="text-xs px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold border border-emerald-300">
                  Ready to test
                </span>
              </h4>
              <p className="text-slate-600 text-xs sm:text-sm mt-0.5">
                You have made significant milestone progress. Reassess to update your verified skill levels and adapt your roadmap!
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              if (onNavigateToReassessment) onNavigateToReassessment();
              else onNavigateToAssessment();
            }}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-md shadow-xs transition-colors flex items-center justify-center gap-1.5 shrink-0"
          >
            <Zap className="w-4 h-4" />
            Take Reassessment
          </button>
        </div>
      )}

      {/* Hero Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Card 1: Career Readiness Index */}
        <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6 relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold text-blue-700 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              Career Readiness Index
            </span>
            <span className={`text-xs px-2 py-0.5 rounded font-semibold border ${readiness.bg} ${readiness.text} ${readiness.border}`}>
              {readiness.label}
            </span>
          </div>

          <div className="flex items-baseline gap-3 my-2">
            <span className="text-5xl font-black text-slate-900 tracking-tight">
              {snapshot.careerReadinessScore}
            </span>
            <span className="text-xl font-semibold text-slate-500">/ 100</span>
          </div>

          <p className="text-xs text-slate-500 mb-4">
            Target Career: <strong className="text-slate-800">{snapshot.careerTitle}</strong>
          </p>

          <div>
            <div className="w-full bg-slate-100 rounded-sm h-2 overflow-hidden">
              <div
                className="bg-blue-600 h-full rounded-sm transition-all duration-700"
                style={{ width: `${Math.min(100, Math.max(0, snapshot.careerReadinessScore))}%` }}
              ></div>
            </div>
            <div className="flex justify-between text-[11px] text-slate-500 mt-1.5">
              <span>70% Skill Benchmark</span>
              <span>30% Roadmap Milestones</span>
            </div>
          </div>
        </div>

        {/* Card 2: Roadmap Milestone Completion */}
        <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6 relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-blue-600" />
              Roadmap Milestones
            </span>
            <span className="text-xs text-blue-700 font-semibold">
              {snapshot.completedSkills} of {snapshot.totalSkills} Skills
            </span>
          </div>

          <div className="flex items-baseline gap-3 my-2">
            <span className="text-5xl font-black text-slate-900 tracking-tight">
              {snapshot.overallCompletionPercentage}%
            </span>
            <span className="text-xs text-slate-500">Roadmap Progress</span>
          </div>

          <div className="grid grid-cols-3 gap-2 my-2 text-center text-xs">
            <div className="bg-slate-50 rounded-md py-1.5 border border-slate-200">
              <div className="font-bold text-emerald-600">{snapshot.completedSkills}</div>
              <div className="text-[10px] text-slate-500">Completed</div>
            </div>
            <div className="bg-slate-50 rounded-md py-1.5 border border-slate-200">
              <div className="font-bold text-blue-700">{snapshot.inProgressSkills}</div>
              <div className="text-[10px] text-slate-500">In Progress</div>
            </div>
            <div className="bg-slate-50 rounded-md py-1.5 border border-slate-200">
              <div className="font-bold text-slate-600">{snapshot.notStartedSkills}</div>
              <div className="text-[10px] text-slate-500">Remaining</div>
            </div>
          </div>

          <button
            onClick={onNavigateToRoadmap}
            className="w-full mt-3 py-2 px-3 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 rounded-md border border-slate-200 transition-colors flex items-center justify-center gap-1.5"
          >
            Open Interactive Roadmap <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Card 3: Learning Hours & Resources */}
        <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6 relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-slate-700" />
              Resources & Study Time
            </span>
            <span className="text-xs text-slate-700 font-semibold">
              {snapshot.completedResources} / {snapshot.totalResources} Completed
            </span>
          </div>

          <div className="flex items-baseline gap-3 my-2">
            <span className="text-5xl font-black text-slate-900 tracking-tight">
              {snapshot.completedLearningHours}
            </span>
            <span className="text-sm font-semibold text-slate-500">
              / {snapshot.totalLearningHours} hrs study
            </span>
          </div>

          <div className="space-y-1.5 my-2">
            <div className="flex justify-between text-xs text-slate-600">
              <span>Curated Material Finished</span>
              <span className="font-medium text-slate-800">
                {snapshot.totalResources > 0
                  ? Math.round((snapshot.completedResources / snapshot.totalResources) * 100)
                  : 0}%
              </span>
            </div>
            <div className="w-full bg-slate-100 rounded-sm h-2 overflow-hidden">
              <div
                className="bg-blue-600 h-full rounded-sm transition-all duration-700"
                style={{
                  width: `${
                    snapshot.totalResources > 0
                      ? (snapshot.completedResources / snapshot.totalResources) * 100
                      : 0
                  }%`,
                }}
              ></div>
            </div>
          </div>

          <button
            onClick={onNavigateToResources}
            className="w-full mt-3 py-2 px-3 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 rounded-md border border-slate-200 transition-colors flex items-center justify-center gap-1.5"
          >
            Explore Learning Resources <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto pb-1">
        {[
          { id: 'overview', label: 'Competency Overview', icon: BarChart3 },
          { id: 'skills', label: 'Skill Breakdown', icon: CheckCircle2 },
          { id: 'resources', label: 'Resource Metrics', icon: BookOpen },
          { id: 'activity', label: 'Recent Activity', icon: Calendar },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-t-md transition-all border-b-2 whitespace-nowrap ${
                isActive
                  ? 'border-blue-600 text-blue-600 bg-blue-50/50'
                  : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Competency Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {skillProgress && skillProgress.categories.length > 0 && (
            <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6">
              <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-blue-600" />
                Category Competency Averages
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {skillProgress.categories.map((cat) => (
                  <div
                    key={cat.category}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-md hover:border-slate-300 transition-colors"
                  >
                    <div className="flex justify-between items-center mb-2">
                      <h4 className="text-sm font-bold text-slate-900 truncate">{cat.category}</h4>
                      <span className="text-xs font-semibold text-blue-700">
                        {cat.averageScore}/100
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-sm h-2 mb-2 overflow-hidden">
                      <div
                        className="bg-blue-600 h-full rounded-sm"
                        style={{ width: `${Math.min(100, Math.max(0, cat.averageScore))}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>{cat.completedSkills} of {cat.totalSkills} mastered</span>
                      <span>{cat.completionPercentage}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-white border border-slate-200 shadow-xs rounded-md text-center">
              <div className="text-2xl font-black text-slate-900">{snapshot.assessmentCount}</div>
              <div className="text-xs text-slate-500 mt-1">Assessments Taken</div>
            </div>
            <div className="p-4 bg-white border border-slate-200 shadow-xs rounded-md text-center">
              <div className="text-2xl font-black text-emerald-600">{snapshot.completedSkills}</div>
              <div className="text-xs text-slate-500 mt-1">Skills Mastered</div>
            </div>
            <div className="p-4 bg-white border border-slate-200 shadow-xs rounded-md text-center">
              <div className="text-2xl font-black text-blue-700">{snapshot.inProgressSkills}</div>
              <div className="text-xs text-slate-500 mt-1">Skills In Progress</div>
            </div>
            <div className="p-4 bg-white border border-slate-200 shadow-xs rounded-md text-center">
              <div className="text-2xl font-black text-slate-900">{snapshot.completedResources}</div>
              <div className="text-xs text-slate-500 mt-1">Resources Completed</div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Skill Breakdown */}
      {activeTab === 'skills' && (
        <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Target Career Skills</h3>
              <p className="text-xs text-slate-500">
                Detailed gap, current verified proficiency, and completion status for each skill.
              </p>
            </div>
            <button
              onClick={onNavigateToAssessment}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <Award className="w-4 h-4" />
              Re-test Skills
            </button>
          </div>

          <div className="space-y-3">
            {skillProgress?.skills.map((skill) => {
              const statusColors = {
                COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200',
                NOT_STARTED: 'bg-slate-100 text-slate-600 border-slate-200',
                BLOCKED: 'bg-rose-50 text-rose-700 border-rose-200',
              };

              return (
                <div
                  key={skill.skillId}
                  className="p-4 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-md transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900">{skill.skillName}</h4>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white text-slate-600 border border-slate-200">
                        {skill.category}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                          statusColors[skill.status]
                        }`}
                      >
                        {skill.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-4">
                      <span>Priority: <strong className="text-slate-700">{skill.priority}</strong></span>
                      <span>Target Level: <strong className="text-slate-700">{skill.targetScore}/100</strong></span>
                      <span>Resources: <strong className="text-slate-700">{skill.resourcesCompleted}/{skill.resourcesTotal}</strong></span>
                    </div>
                  </div>

                  <div className="flex items-center gap-6">
                    <div className="w-36 text-right">
                      <div className="text-xs font-semibold text-slate-900">
                        {skill.currentScore} / {skill.targetScore}
                      </div>
                      <div className="w-full bg-slate-200 rounded-sm h-1.5 mt-1 overflow-hidden">
                        <div
                          className={`h-full rounded-sm ${
                            skill.status === 'COMPLETED' ? 'bg-emerald-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${Math.min(100, (skill.currentScore / (skill.targetScore || 100)) * 100)}%` }}
                        ></div>
                      </div>
                    </div>

                    <button
                      onClick={onNavigateToResources}
                      className="px-3 py-1.5 bg-white hover:bg-slate-100 text-xs text-slate-700 hover:text-slate-900 rounded-md border border-slate-200 transition-colors flex items-center gap-1 shadow-xs"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Learn
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Resource Metrics */}
      {activeTab === 'resources' && resourceSummary && (
        <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Learning Materials Progress</h3>
              <p className="text-xs text-slate-500">
                Breakdown of curriculum study materials and completed hours by resource format.
              </p>
            </div>
            <button
              onClick={onNavigateToResources}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <BookOpen className="w-4 h-4" />
              View Resources Catalog
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Object.entries(resourceSummary.byType).map(([type, rawStats]) => {
              const stats = rawStats as { total: number; completed: number };
              return (
                <div
                  key={type}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-md flex flex-col justify-between"
                >
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                      {type}
                    </h4>
                    <div className="text-2xl font-black text-slate-900">
                      {stats.completed} / {stats.total}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0}% completed
                    </p>
                  </div>
                  <div className="w-full bg-slate-200 rounded-sm h-1.5 mt-3 overflow-hidden">
                    <div
                      className="bg-blue-600 h-full rounded-sm"
                      style={{
                        width: `${stats.total > 0 ? (stats.completed / stats.total) * 100 : 0}%`,
                      }}
                    ></div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Clock className="w-5 h-5 text-slate-500" />
              <div>
                <h5 className="text-sm font-semibold text-slate-900">Total Time Investment</h5>
                <p className="text-xs text-slate-500">
                  {resourceSummary.completedHours} of {resourceSummary.totalEstimatedHours} estimated study hours completed
                </p>
              </div>
            </div>
            <span className="text-lg font-bold text-slate-900">
              {resourceSummary.totalEstimatedHours > 0
                ? Math.round((resourceSummary.completedHours / resourceSummary.totalEstimatedHours) * 100)
                : 0}%
            </span>
          </div>
        </div>
      )}

      {/* Tab 4: Recent Activity */}
      {activeTab === 'activity' && (
        <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6">
          <h3 className="text-lg font-bold text-slate-900 mb-2 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-blue-600" />
            Learning Activity Stream
          </h3>
          <p className="text-xs text-slate-500 mb-6">
            Chronological log of roadmap milestone progression, resource study, and skill assessments.
          </p>

          {snapshot.recentActivity.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-sm">
              No recent activity recorded yet. Start working on roadmap milestones or learning resources!
            </div>
          ) : (
            <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {snapshot.recentActivity.map((activity) => {
                const getIcon = () => {
                  switch (activity.type) {
                    case 'assessment':
                      return <Award className="w-3.5 h-3.5 text-amber-600" />;
                    case 'roadmap_item':
                      return <Layers className="w-3.5 h-3.5 text-blue-600" />;
                    case 'resource':
                      return <BookOpen className="w-3.5 h-3.5 text-slate-700" />;
                    default:
                      return <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />;
                  }
                };

                return (
                  <div key={activity.id} className="relative group">
                    <div className="absolute -left-6 top-1 w-4 h-4 rounded bg-white border border-slate-300 flex items-center justify-center">
                      {getIcon()}
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-md p-4 hover:border-slate-300 transition-colors">
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">{activity.title}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">{activity.description}</p>
                        </div>
                        <span className="text-[11px] text-slate-500 whitespace-nowrap">
                          {new Date(activity.timestamp).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

