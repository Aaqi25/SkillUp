/**
 * SkillUp AI - Module 6: Learning Roadmap Page
 * 
 * Interactive deterministic learning pathway displaying sequenced milestones,
 * categorized phases, dependency blocking, estimated hours, progress slider,
 * and seamless cross-module navigation.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../../services/api.js';
import {
  UserProfile,
  CareerRoleItem,
  LearningRoadmap,
  RoadmapItem,
  RoadmapPhaseId,
  RoadmapItemStatus,
} from '../../types/index.js';
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowRight,
  RefreshCw,
  Compass,
  FileCheck2,
  BarChart3,
  Target,
  ChevronDown,
  ChevronRight,
  Layers,
  Sparkles,
  Lock,
  Unlock,
  PlayCircle,
  Check,
  AlertTriangle,
  BookOpen,
  Briefcase,
  TrendingUp,
} from 'lucide-react';

interface RoadmapPageProps {
  user: UserProfile;
  onNavigateToAssessment: () => void;
  onNavigateToCareers: () => void;
  onNavigateToSkillGap: () => void;
  onNavigateToSkills?: () => void;
  onNavigateToProfile?: () => void;
  onNavigateToResources?: () => void;
}

export function RoadmapPage({
  user,
  onNavigateToAssessment,
  onNavigateToSkills,
  onNavigateToCareers,
  onNavigateToSkillGap,
  onNavigateToProfile,
  onNavigateToResources,
}: RoadmapPageProps) {
  const [roadmap, setRoadmap] = useState<LearningRoadmap | null>(null);
  const [availableCareers, setAvailableCareers] = useState<CareerRoleItem[]>([]);
  const [selectedCareerId, setSelectedCareerId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [updatingItemId, setUpdatingItemId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [collapsedPhases, setCollapsedPhases] = useState<Record<string, boolean>>({});
  const [statusFilter, setStatusFilter] = useState<'all' | 'remaining' | 'in_progress' | 'completed' | 'blocked'>('all');

  // Load available careers and current roadmap
  const loadData = async (targetCareerId?: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    setErrorCode(null);

    try {
      // 1. Fetch careers for quick career switcher
      const careers = await api.getCareers().catch(() => []);
      setAvailableCareers(careers);

      // 2. Fetch learning roadmap
      const roadmapData = await api.getRoadmap(targetCareerId);
      setRoadmap(roadmapData);
      setSelectedCareerId(roadmapData.careerId);
    } catch (err: any) {
      console.error('Failed to load learning roadmap:', err);
      const msg = err.message || 'Failed to load learning roadmap.';
      setErrorMessage(msg);
      if (msg.includes('Career selection required') || msg.includes('CAREER_NOT_SELECTED')) {
        setErrorCode('CAREER_NOT_SELECTED');
      } else if (msg.includes('not found') || msg.includes('CAREER_NOT_FOUND')) {
        setErrorCode('CAREER_NOT_FOUND');
      } else {
        setErrorCode('API_ERROR');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user.id]);

  // Handle regenerating roadmap with latest skill gaps
  const handleRegenerateRoadmap = async () => {
    setIsRegenerating(true);
    setErrorMessage(null);
    try {
      const regenerated = await api.generateRoadmap(selectedCareerId || undefined, true);
      setRoadmap(regenerated);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to regenerate roadmap.');
    } finally {
      setIsRegenerating(false);
    }
  };

  // Handle switching target career directly on roadmap page
  const handleCareerChange = async (newCareerId: string) => {
    if (!newCareerId || newCareerId === selectedCareerId) return;
    setIsLoading(true);
    try {
      await api.selectCareer(newCareerId).catch(() => {});
      const newRoadmap = await api.getRoadmap(newCareerId);
      setRoadmap(newRoadmap);
      setSelectedCareerId(newCareerId);
      setErrorMessage(null);
      setErrorCode(null);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to switch career roadmap.');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle updating an item's progress or status
  const handleUpdateProgress = async (itemId: string, percentage: number) => {
    setUpdatingItemId(itemId);
    try {
      const res = await api.updateRoadmapItem(itemId, { completionPercentage: percentage });
      setRoadmap(res.roadmap);
    } catch (err: any) {
      console.error('Failed to update milestone progress:', err);
    } finally {
      setUpdatingItemId(null);
    }
  };

  const handleQuickStatusChange = async (itemId: string, newStatus: RoadmapItemStatus) => {
    setUpdatingItemId(itemId);
    try {
      const res = await api.updateRoadmapItem(itemId, { status: newStatus });
      setRoadmap(res.roadmap);
    } catch (err: any) {
      console.error('Failed to update status:', err);
    } finally {
      setUpdatingItemId(null);
    }
  };

  const togglePhaseCollapse = (phaseId: string) => {
    setCollapsedPhases(prev => ({ ...prev, [phaseId]: !prev[phaseId] }));
  };

  // Filter tasks based on statusFilter
  const filteredItems = useMemo(() => {
    if (!roadmap || !roadmap.orderedItems) return [];
    switch (statusFilter) {
      case 'remaining':
        return roadmap.orderedItems.filter(it => it.status !== 'COMPLETED');
      case 'in_progress':
        return roadmap.orderedItems.filter(it => it.status === 'IN_PROGRESS');
      case 'completed':
        return roadmap.orderedItems.filter(it => it.status === 'COMPLETED');
      case 'blocked':
        return roadmap.orderedItems.filter(it => it.status === 'BLOCKED');
      case 'all':
      default:
        return roadmap.orderedItems;
    }
  }, [roadmap, statusFilter]);

  // Loading State
  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8">
        <div className="w-10 h-10 border-3 border-amber-500 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm text-slate-600 font-medium">Assembling deterministic learning roadmap...</p>
      </div>
    );
  }

  // Error State: Career Not Selected
  if (errorCode === 'CAREER_NOT_SELECTED') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 space-y-6">
        <div className="p-8 rounded-lg border-2 border-dashed border-amber-300 bg-amber-50/70 text-center space-y-4">
          <div className="w-12 h-12 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center mx-auto shadow-xs">
            <Compass size={24} />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900">Career Goal Required</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Your personalized learning roadmap is customized specifically for your target career requirements.
              Please choose a target role from our career recommendations.
            </p>
          </div>
          <button
            onClick={onNavigateToCareers}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            <span>Explore Career Recommendations</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    );
  }

  // General Error State
  if (errorMessage && !roadmap) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 space-y-6">
        <div className="p-6 rounded-lg border border-rose-200 bg-rose-50 text-rose-900 flex items-start gap-4">
          <AlertCircle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          <div className="space-y-2 flex-1">
            <h3 className="font-semibold text-sm">Roadmap Assembly Error</h3>
            <p className="text-xs text-rose-700">{errorMessage}</p>
            <button
              onClick={() => loadData()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 text-white rounded-md text-xs font-semibold hover:bg-rose-700 transition-colors"
            >
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const overallProgress = roadmap?.overallCompletionPercentage || 0;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      {/* Top Header & Context */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Personalized Learning Roadmap</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            A sequenced, phase-structured learning pathway derived directly from your skill gaps and ordered by curriculum prerequisites.
          </p>
        </div>

        {/* Action Controls & Navigation */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={onNavigateToSkillGap}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition-colors"
          >
            <Target size={14} className="text-amber-600" />
            <span>Skill Gaps</span>
          </button>
          <button
            onClick={onNavigateToCareers}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition-colors"
          >
            <Compass size={14} className="text-blue-600" />
            <span>Careers</span>
          </button>
          <button
            onClick={handleRegenerateRoadmap}
            disabled={isRegenerating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={isRegenerating ? 'animate-spin' : ''} />
            <span>{isRegenerating ? 'Recalculating...' : 'Regenerate Roadmap'}</span>
          </button>
        </div>
      </div>

      {/* Target Career Banner & Summary Cards */}
      {roadmap && (
        <div className="space-y-6">
          {/* Active Career Banner */}
          <div className="p-6 rounded-lg bg-slate-950 text-white border border-slate-800 shadow-sm relative overflow-hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
                    Target Role
                  </span>
                  <span className="text-slate-400 text-xs">
                    Generated: {new Date(roadmap.generatedAt).toLocaleDateString()}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2 mt-1">
                  <Briefcase size={20} className="text-amber-400" />
                  {roadmap.careerTitle || roadmap.careerName}
                </h2>
              </div>

              {/* Career Switcher Dropdown */}
              {availableCareers.length > 0 && (
                <div className="flex items-center gap-2 bg-slate-900 p-1.5 rounded-md border border-slate-800">
                  <span className="text-xs text-slate-300 font-medium pl-2">Switch Target:</span>
                  <select
                    value={selectedCareerId}
                    onChange={e => handleCareerChange(e.target.value)}
                    className="bg-slate-950 text-white text-xs font-semibold rounded-md px-2.5 py-1.5 border border-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    {availableCareers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.title || c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Metric KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Overall Completion */}
            <div className="p-4 rounded-lg border border-slate-200 bg-white shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Roadmap Progress</span>
                <TrendingUp size={16} className="text-blue-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900">{overallProgress}%</span>
                <span className="text-xs text-slate-500">completed</span>
              </div>
              <div className="w-full bg-slate-100 rounded-sm h-2 overflow-hidden">
                <div
                  className="bg-blue-600 h-2 rounded-sm transition-all duration-500"
                  style={{ width: `${overallProgress}%` }}
                />
              </div>
            </div>

            {/* Estimated Total Effort */}
            <div className="p-4 rounded-lg border border-slate-200 bg-white shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Estimated Learning Effort</span>
                <Clock size={16} className="text-blue-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900">{roadmap.estimatedTotalHours}</span>
                <span className="text-xs text-slate-500">total hours</span>
              </div>
              <p className="text-[11px] text-slate-500">
                ~{Math.max(1, Math.ceil(roadmap.estimatedTotalHours / 10))} weeks at 10h/week
              </p>
            </div>

            {/* Completed Tasks */}
            <div className="p-4 rounded-lg border border-slate-200 bg-white shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Completed Tasks</span>
                <CheckCircle2 size={16} className="text-emerald-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-emerald-600">{roadmap.completedSkills}</span>
                <span className="text-xs text-slate-500">of {roadmap.totalSkills} skills</span>
              </div>
              <p className="text-[11px] text-slate-500">
                {roadmap.remainingSkills} remaining to achieve role mastery
              </p>
            </div>

            {/* Total Milestones */}
            <div className="p-4 rounded-lg border border-slate-200 bg-white shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Learning Phases</span>
                <Layers size={16} className="text-slate-700" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900">{roadmap.phases.length}</span>
                <span className="text-xs text-slate-500">structured tiers</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Sequenced by foundational dependencies
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-1.5 p-1 rounded-md bg-slate-100 border border-slate-200">
              <button
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  statusFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Tasks ({roadmap.totalSkills})
              </button>
              <button
                onClick={() => setStatusFilter('remaining')}
                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  statusFilter === 'remaining'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Remaining ({roadmap.remainingSkills})
              </button>
              <button
                onClick={() => setStatusFilter('in_progress')}
                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  statusFilter === 'in_progress'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                In Progress ({roadmap.orderedItems.filter(it => it.status === 'IN_PROGRESS').length})
              </button>
              <button
                onClick={() => setStatusFilter('blocked')}
                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  statusFilter === 'blocked'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Blocked ({roadmap.orderedItems.filter(it => it.status === 'BLOCKED').length})
              </button>
              <button
                onClick={() => setStatusFilter('completed')}
                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  statusFilter === 'completed'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Completed ({roadmap.completedSkills})
              </button>
            </div>
          </div>

          {/* Phases and Task List */}
          <div className="space-y-6">
            {roadmap.phases.map(phase => {
              const phaseItems = filteredItems.filter(it => it.phase === phase.id);
              const isCollapsed = collapsedPhases[phase.id];
              const phaseProgress = phase.totalItems > 0
                ? Math.round((phase.completedItems / phase.totalItems) * 100)
                : 100;

              return (
                <div
                  key={phase.id}
                  className="rounded-lg border border-slate-200 bg-white shadow-xs overflow-hidden transition-all"
                >
                  {/* Phase Header Accordion */}
                  <div
                    onClick={() => togglePhaseCollapse(phase.id)}
                    className="p-5 bg-slate-50/80 border-b border-slate-200 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 select-none hover:bg-slate-100/70 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-md flex items-center justify-center font-bold text-sm ${
                          phase.completedItems === phase.totalItems && phase.totalItems > 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : phase.isUnlocked
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {phase.completedItems === phase.totalItems && phase.totalItems > 0 ? (
                          <Check size={16} />
                        ) : (
                          phase.phaseNumber
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-900 text-base">{phase.title}</h3>
                          {phase.isUnlocked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                              <Unlock size={10} /> Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">
                              <Lock size={10} /> Locked
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{phase.subtitle}</p>
                      </div>
                    </div>

                    {/* Phase Stats & Collapse Indicator */}
                    <div className="flex items-center gap-4 text-xs font-semibold text-slate-600">
                      <span>{phase.completedItems} / {phase.totalItems} tasks completed</span>
                      <span className="text-slate-400">•</span>
                      <span>{phase.totalEstimatedHours}h effort</span>
                      {isCollapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </div>

                  {/* Task Items inside Phase */}
                  {!isCollapsed && (
                    <div className="divide-y divide-slate-100 p-2 sm:p-4 space-y-3">
                      {phaseItems.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-500 italic">
                          No tasks match the active filter in this phase.
                        </div>
                      ) : (
                        phaseItems.map(item => {
                          const isUpdating = updatingItemId === item.id;

                          return (
                            <div
                              key={item.id}
                              className={`p-4 rounded-md border transition-all ${
                                item.status === 'COMPLETED'
                                  ? 'bg-slate-50/60 border-slate-200'
                                  : item.status === 'BLOCKED'
                                  ? 'bg-rose-50/20 border-rose-200/60'
                                  : item.status === 'IN_PROGRESS'
                                  ? 'bg-amber-50/30 border-amber-200 shadow-xs'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                {/* Left Info */}
                                <div className="space-y-1.5 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="w-5 h-5 rounded bg-slate-200 text-slate-700 text-xs font-mono font-bold flex items-center justify-center">
                                      {item.order}
                                    </span>
                                    <h4 className="font-bold text-slate-900 text-sm">{item.skillName}</h4>

                                    {/* Priority Badge */}
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        item.priority === 'CRITICAL'
                                          ? 'bg-rose-100 text-rose-800'
                                          : item.priority === 'HIGH'
                                          ? 'bg-orange-100 text-orange-800'
                                          : item.priority === 'MEDIUM'
                                          ? 'bg-amber-100 text-amber-800'
                                          : item.priority === 'LOW'
                                          ? 'bg-blue-100 text-blue-800'
                                          : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {item.priority}
                                    </span>

                                    {/* Status Badge */}
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                        item.status === 'COMPLETED'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : item.status === 'IN_PROGRESS'
                                          ? 'bg-amber-100 text-amber-900'
                                          : item.status === 'BLOCKED'
                                          ? 'bg-rose-100 text-rose-800'
                                          : 'bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      {item.status === 'IN_PROGRESS' ? 'In Progress' : item.status.replace('_', ' ')}
                                    </span>
                                  </div>

                                  {/* Level & Benchmark Details */}
                                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                                    <span>Current: <strong>{item.currentLevel}</strong> / Target: <strong>{item.targetLevel}</strong></span>
                                    <span className="text-slate-300">•</span>
                                    <span>Gap: <strong>{item.gap}</strong> pts</span>
                                    <span className="text-slate-300">•</span>
                                    <span className="inline-flex items-center gap-1 text-slate-600">
                                      <Clock size={12} className="text-amber-600" />
                                      {item.estimatedHours}h effort
                                    </span>
                                  </div>

                                  {/* Prerequisites & Blocked Notice */}
                                  {item.prerequisites.length > 0 && (
                                    <div className="pt-1 text-[11px] text-slate-500">
                                      <span className="font-semibold text-slate-600">Prerequisites: </span>
                                      {item.prerequisiteNames.join(', ')}
                                      {item.isBlocked && (
                                        <span className="ml-2 text-rose-600 font-semibold inline-flex items-center gap-1">
                                          <AlertTriangle size={11} /> Blocked: Complete prerequisites first
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {/* Right Controls: Progress slider & quick actions */}
                                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 shrink-0">
                                  {/* Progress display */}
                                  <div className="w-36 space-y-1">
                                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                                      <span>Progress</span>
                                      <span>{item.completionPercentage}%</span>
                                    </div>
                                    <input
                                      type="range"
                                      min="0"
                                      max="100"
                                      step="5"
                                      value={item.completionPercentage}
                                      disabled={isUpdating || item.status === 'BLOCKED'}
                                      onChange={e => handleUpdateProgress(item.id, Number(e.target.value))}
                                      className="w-full accent-blue-600 cursor-pointer disabled:opacity-40"
                                    />
                                  </div>

                                  {/* Quick Action Buttons */}
                                  <div className="flex items-center gap-1.5">
                                    {onNavigateToResources && (
                                      <button
                                        onClick={onNavigateToResources}
                                        className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
                                        title="View curated learning resources for this skill"
                                      >
                                        <BookOpen size={13} />
                                        <span className="hidden sm:inline">Resources</span>
                                      </button>
                                    )}

                                    {item.status !== 'COMPLETED' ? (
                                      <>
                                        {item.status === 'NOT_STARTED' && !item.isBlocked && (
                                          <button
                                            onClick={() => handleQuickStatusChange(item.id, 'IN_PROGRESS')}
                                            disabled={isUpdating}
                                            className="p-1.5 rounded-md border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold inline-flex items-center gap-1"
                                            title="Start Task"
                                          >
                                            <PlayCircle size={14} /> Start
                                          </button>
                                        )}
                                        <button
                                          onClick={() => handleQuickStatusChange(item.id, 'COMPLETED')}
                                          disabled={isUpdating || item.isBlocked}
                                          className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                                        >
                                          <Check size={14} /> Complete
                                        </button>
                                      </>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 px-2 py-1 bg-emerald-50 rounded-md border border-emerald-200">
                                        <CheckCircle2 size={14} /> Mastered
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
