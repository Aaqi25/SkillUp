/**
 * SkillUp AI - Module 7: Learning Resources Page
 * Displays curated, authoritative learning resources tailored to the student's roadmap skills.
 * Features deterministic difficulty matching, progress tracking, and multidimensional filtering.
 */

import React, { useState, useEffect } from 'react';
import {
  UserProfile,
  LearningResource,
  RoadmapResourcesResponse,
  RoadmapSkillResources,
  ResourceType,
  ResourceDifficulty,
  ResourceProgressStatus,
  CareerRoleItem,
} from '../../types/index.js';
import { api } from '../../services/api.js';
import {
  BookOpen,
  ExternalLink,
  CheckCircle2,
  Clock,
  Filter,
  Search,
  Sparkles,
  AlertCircle,
  RefreshCw,
  PlayCircle,
  GraduationCap,
  Video,
  FileText,
  Code,
  Terminal,
  Compass,
  ArrowRight,
  Check,
  Tag,
  Layers,
  Award,
} from 'lucide-react';

interface LearningResourcesPageProps {
  user: UserProfile;
  onNavigateToRoadmap: () => void;
  onNavigateToSkillGap: () => void;
  onNavigateToCareers: () => void;
}

export function LearningResourcesPage({
  user,
  onNavigateToRoadmap,
  onNavigateToSkillGap,
  onNavigateToCareers,
}: LearningResourcesPageProps) {
  const [data, setData] = useState<RoadmapResourcesResponse | null>(null);
  const [availableCareers, setAvailableCareers] = useState<CareerRoleItem[]>([]);
  const [selectedCareerId, setSelectedCareerId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  // Filters & Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  const [freeOnly, setFreeOnly] = useState<boolean>(false);
  const [updatingResourceId, setUpdatingResourceId] = useState<string | null>(null);

  // Load roadmap-mapped learning resources
  const loadResources = async (targetCareerId?: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    setErrorCode(null);

    try {
      // 1. Load careers for career switcher
      const careers = await api.getCareers().catch(() => []);
      setAvailableCareers(careers);

      // 2. Load roadmap resources
      const res = await api.getRoadmapResources(targetCareerId);
      setData(res);
      setSelectedCareerId(res.careerId);
    } catch (err: any) {
      console.error('Failed to load roadmap resources:', err);
      const msg = err.message || 'Failed to load learning resources.';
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
    loadResources();
  }, [user.id]);

  // Handle switching career
  const handleCareerChange = async (newCareerId: string) => {
    if (!newCareerId || newCareerId === selectedCareerId) return;
    setIsLoading(true);
    try {
      await api.selectCareer(newCareerId).catch(() => {});
      await loadResources(newCareerId);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to switch career target.');
      setIsLoading(false);
    }
  };

  // Handle updating resource progress
  const handleUpdateProgress = async (
    resourceId: string,
    percentage: number,
    status?: ResourceProgressStatus
  ) => {
    setUpdatingResourceId(resourceId);
    try {
      const updated = await api.updateResourceProgress(resourceId, {
        progressPercentage: percentage,
        status,
      });

      // Update local state smoothly
      setData(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          skillResources: prev.skillResources.map(skillGroup => ({
            ...skillGroup,
            resources: skillGroup.resources.map(r => {
              if (r.id === resourceId) {
                return {
                  ...r,
                  userProgress: updated,
                };
              }
              return r;
            }),
          })),
        };
      });
    } catch (err: any) {
      console.error('Failed to update resource progress:', err);
    } finally {
      setUpdatingResourceId(null);
    }
  };

  // Icon helper for resource types
  const getResourceTypeIcon = (type: ResourceType) => {
    switch (type) {
      case 'course':
        return <GraduationCap size={15} className="text-indigo-600" />;
      case 'video':
        return <Video size={15} className="text-rose-600" />;
      case 'documentation':
        return <BookOpen size={15} className="text-blue-600" />;
      case 'tutorial':
        return <FileText size={15} className="text-emerald-600" />;
      case 'project':
        return <Terminal size={15} className="text-amber-600" />;
      case 'practice':
        return <Code size={15} className="text-purple-600" />;
      case 'article':
      default:
        return <Tag size={15} className="text-slate-600" />;
    }
  };

  // Difficulty badge styling
  const getDifficultyBadge = (diff: ResourceDifficulty) => {
    switch (diff) {
      case 'beginner':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'intermediate':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'advanced':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  // Calculate high-level progress aggregates
  const allFlattenedResources = data
    ? data.skillResources.flatMap(s => s.resources)
    : [];

  const completedCount = allFlattenedResources.filter(
    r => r.userProgress?.status === 'COMPLETED' || (r.userProgress?.progressPercentage || 0) >= 100
  ).length;

  const inProgressCount = allFlattenedResources.filter(
    r => r.userProgress?.status === 'IN_PROGRESS' || ((r.userProgress?.progressPercentage || 0) > 0 && (r.userProgress?.progressPercentage || 0) < 100)
  ).length;

  const totalHours = allFlattenedResources.reduce((sum, r) => sum + r.estimatedHours, 0);

  // Filter skills and resources based on active controls
  const filteredSkillGroups = (data?.skillResources || [])
    .filter(group => {
      if (selectedSkillId !== 'all' && group.skillId !== selectedSkillId) {
        return false;
      }
      return true;
    })
    .map(group => {
      const filtered = group.resources.filter(r => {
        if (selectedType !== 'all' && r.type !== selectedType) {
          return false;
        }
        if (selectedDifficulty !== 'all' && r.difficulty !== selectedDifficulty) {
          return false;
        }
        if (freeOnly && !r.isFree) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchTitle = r.title.toLowerCase().includes(q);
          const matchDesc = r.description.toLowerCase().includes(q);
          const matchProvider = r.provider.toLowerCase().includes(q);
          const matchSkill = r.skillName.toLowerCase().includes(q);
          if (!matchTitle && !matchDesc && !matchProvider && !matchSkill) {
            return false;
          }
        }
        return true;
      });

      return {
        ...group,
        resources: filtered,
      };
    })
    .filter(group => group.resources.length > 0 || (selectedSkillId === group.skillId && !searchQuery));

  // Render: Loading State
  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex flex-col items-center justify-center min-h-[360px] text-center">
          <div className="w-12 h-12 rounded-full border-3 border-indigo-200 border-t-indigo-600 animate-spin mb-4" />
          <h2 className="text-base font-bold text-slate-800">Curating Learning Resources...</h2>
          <p className="text-xs text-slate-500 max-w-sm mt-1">
            Analyzing your roadmap skills, proficiency gaps, and authoritative tutorials.
          </p>
        </div>
      </div>
    );
  }

  // Render: No Career Selected State
  if (errorCode === 'CAREER_NOT_SELECTED') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-md flex items-center justify-center mx-auto mb-4 border border-amber-200 shadow-xs">
          <Compass size={24} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Target Career Selection Required</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto mt-2 mb-6">
          To provide personalized, roadmap-aligned learning resources, please choose your target career first.
        </p>
        <button
          onClick={onNavigateToCareers}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors"
        >
          <Compass size={16} />
          <span>Explore Recommended Careers</span>
          <ArrowRight size={14} />
        </button>
      </div>
    );
  }

  // Render: General Error State
  if (errorMessage && !data) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-md flex items-center justify-center mx-auto mb-4 border border-rose-200 shadow-xs">
          <AlertCircle size={24} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Failed to Load Resources</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto mt-2 mb-6">{errorMessage}</p>
        <button
          onClick={() => loadResources()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
        >
          <RefreshCw size={14} />
          <span>Retry Loading</span>
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Banner & Career Context Header */}
      <div className="bg-slate-950 rounded-lg p-6 text-white border border-slate-800 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-black tracking-tight text-white">
              Learning Resources for {data?.careerName || 'Your Career'}
            </h1>
            <p className="text-xs text-slate-300 max-w-2xl">
              Deterministic, quality-ranked tutorials, documentations, and projects directly mapped to your active roadmap skill gaps.
            </p>
          </div>

          {/* Inline Career Switcher */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {availableCareers.length > 0 && (
              <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-md px-3 py-1.5">
                <Compass size={14} className="text-slate-400 shrink-0" />
                <select
                  aria-label="Switch active target career"
                  value={selectedCareerId}
                  onChange={e => handleCareerChange(e.target.value)}
                  className="bg-transparent text-xs text-white font-semibold focus:outline-none cursor-pointer pr-4"
                >
                  {availableCareers.map(c => (
                    <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              onClick={onNavigateToRoadmap}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <span>View Full Roadmap</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        {/* Aggregate KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-slate-800 text-xs">
          <div className="bg-slate-900/60 rounded-md p-3 border border-slate-800">
            <span className="text-[11px] text-slate-400 block font-medium">Roadmap Skills Covered</span>
            <span className="text-lg font-bold text-white mt-0.5 block">
              {data?.totalRoadmapSkills || 0} Skills
            </span>
          </div>
          <div className="bg-slate-900/60 rounded-md p-3 border border-slate-800">
            <span className="text-[11px] text-slate-400 block font-medium">Curated Materials</span>
            <span className="text-lg font-bold text-slate-200 mt-0.5 block">
              {data?.totalResourcesAvailable || 0} Resources
            </span>
          </div>
          <div className="bg-slate-900/60 rounded-md p-3 border border-slate-800">
            <span className="text-[11px] text-slate-400 block font-medium">Estimated Study Time</span>
            <span className="text-lg font-bold text-amber-300 mt-0.5 block">
              {totalHours} Hours
            </span>
          </div>
          <div className="bg-slate-900/60 rounded-md p-3 border border-slate-800">
            <span className="text-[11px] text-slate-400 block font-medium">Resources Completed</span>
            <span className="text-lg font-bold text-emerald-400 mt-0.5 block">
              {completedCount} Completed
              {inProgressCount > 0 && <span className="text-xs text-slate-400 font-normal ml-1">({inProgressCount} in prog)</span>}
            </span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-lg p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by tutorial title, provider, technology, or topic..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-colors"
            />
          </div>

          {/* Quick Clear Button */}
          {(searchQuery || selectedSkillId !== 'all' || selectedType !== 'all' || selectedDifficulty !== 'all' || freeOnly) && (
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedSkillId('all');
                setSelectedType('all');
                setSelectedDifficulty('all');
                setFreeOnly(false);
              }}
              className="text-xs text-blue-600 hover:text-blue-800 font-semibold px-2 py-1 transition-colors self-end md:self-center"
            >
              Reset Filters
            </button>
          )}
        </div>

        {/* Dropdown Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 text-xs">
          {/* Skill Selector */}
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-500 mb-1 tracking-wider">
              Roadmap Skill
            </label>
            <select
              value={selectedSkillId}
              onChange={e => setSelectedSkillId(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Roadmap Skills ({data?.skillResources.length || 0})</option>
              {data?.skillResources.map(s => (
                <option key={s.skillId} value={s.skillId}>
                  {s.skillName} (Gap: {s.gap})
                </option>
              ))}
            </select>
          </div>

          {/* Resource Type Selector */}
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-500 mb-1 tracking-wider">
              Resource Type
            </label>
            <select
              value={selectedType}
              onChange={e => setSelectedType(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Formats</option>
              <option value="documentation">Documentation</option>
              <option value="tutorial">Tutorials</option>
              <option value="course">Courses</option>
              <option value="project">Projects</option>
              <option value="practice">Practice / Labs</option>
              <option value="article">Articles</option>
            </select>
          </div>

          {/* Difficulty Selector */}
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-500 mb-1 tracking-wider">
              Difficulty Tier
            </label>
            <select
              value={selectedDifficulty}
              onChange={e => setSelectedDifficulty(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Levels</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>

          {/* Pricing Toggle */}
          <div className="flex flex-col justify-end">
            <label className="inline-flex items-center gap-2 cursor-pointer py-1.5 px-2 rounded-md hover:bg-slate-50">
              <input
                type="checkbox"
                checked={freeOnly}
                onChange={e => setFreeOnly(e.target.checked)}
                className="w-3.5 h-3.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
              />
              <span className="text-xs font-semibold text-slate-700">Free Materials Only</span>
            </label>
          </div>
        </div>
      </div>

      {/* Main Resource Feed Grouped by Roadmap Skill */}
      {filteredSkillGroups.length === 0 ? (
        <div className="bg-white rounded-lg border border-slate-200 p-12 text-center shadow-xs">
          <div className="w-10 h-10 rounded-md bg-slate-50 text-slate-400 flex items-center justify-center mx-auto mb-3 border border-slate-200">
            <Filter size={20} />
          </div>
          <h3 className="text-sm font-bold text-slate-900">No Matching Learning Resources</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
            No resources match your current filter combination. Try clearing some filters or searching for another keyword.
          </p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedSkillId('all');
              setSelectedType('all');
              setSelectedDifficulty('all');
              setFreeOnly(false);
            }}
            className="px-3 py-1.5 rounded-md bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold hover:bg-slate-200 transition-colors"
          >
            Clear All Filters
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {filteredSkillGroups.map(skillGroup => (
            <section key={skillGroup.skillId} className="space-y-3">
              {/* Skill Section Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-slate-200 gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-800 border border-slate-200 flex items-center justify-center text-xs font-bold font-mono">
                    #{skillGroup.order}
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <span>{skillGroup.skillName}</span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                        skillGroup.priority === 'CRITICAL' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                        skillGroup.priority === 'HIGH' ? 'bg-orange-50 text-orange-700 border-orange-200' :
                        skillGroup.priority === 'MET' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        'bg-slate-50 text-slate-700 border-slate-200'
                      }`}>
                        {skillGroup.priority} Priority
                      </span>
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Current Score: <span className="font-semibold text-slate-700">{skillGroup.currentLevel}</span> / Target: <span className="font-semibold text-slate-700">{skillGroup.targetLevel}</span> • Gap: <span className="font-semibold text-slate-700">{skillGroup.gap} pts</span>
                    </p>
                  </div>
                </div>

                <div className="text-xs text-slate-500">
                  {skillGroup.resources.length} {skillGroup.resources.length === 1 ? 'Resource' : 'Resources'}
                </div>
              </div>

              {/* Resource Cards Grid for this Skill */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {skillGroup.resources.map(resource => {
                  const progress = resource.userProgress;
                  const isCompleted = progress?.status === 'COMPLETED' || (progress?.progressPercentage || 0) >= 100;
                  const isInProgress = progress?.status === 'IN_PROGRESS' || ((progress?.progressPercentage || 0) > 0 && !isCompleted);
                  const progressPct = progress?.progressPercentage || 0;
                  const isUpdating = updatingResourceId === resource.id;

                  return (
                    <div
                      key={resource.id}
                      className={`bg-white rounded-md border transition-all flex flex-col justify-between p-4 shadow-xs ${
                        isCompleted
                          ? 'border-emerald-200 bg-emerald-50/20'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {/* Card Header: Type, Difficulty, Provider */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                            {getResourceTypeIcon(resource.type)}
                            <span className="capitalize">{resource.type}</span>
                          </span>

                          <div className="flex items-center gap-1.5">
                            {resource.isFree ? (
                              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Free
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                Paid
                              </span>
                            )}

                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${getDifficultyBadge(
                                resource.difficulty
                              )}`}
                            >
                              {resource.difficulty}
                            </span>
                          </div>
                        </div>

                        {/* Title & Provider */}
                        <div>
                          <h3 className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                            {resource.title}
                          </h3>
                          <span className="text-[11px] text-slate-500 font-medium block mt-0.5">
                            Provider: {resource.provider}
                          </span>
                        </div>

                        {/* Description */}
                        <p className="text-[11px] text-slate-600 line-clamp-3 leading-relaxed">
                          {resource.description}
                        </p>

                        {/* Metadata Pills */}
                        <div className="flex items-center gap-3 text-[11px] text-slate-500 pt-1">
                          <span className="inline-flex items-center gap-1">
                            <Clock size={12} className="text-slate-400" />
                            <span>{resource.estimatedHours}h estimated</span>
                          </span>
                          <span>•</span>
                          <span>{resource.language}</span>
                        </div>
                      </div>

                      {/* Card Footer: Progress Slider, External Link, Quick Actions */}
                      <div className="mt-4 pt-3 border-t border-slate-100 space-y-3">
                        {/* Progress Bar & Status Pill */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-semibold text-slate-600">
                              {isCompleted ? (
                                <span className="text-emerald-700 font-bold flex items-center gap-1">
                                  <CheckCircle2 size={11} /> Completed
                                </span>
                              ) : isInProgress ? (
                                <span className="text-blue-700 font-bold flex items-center gap-1">
                                  <PlayCircle size={11} /> In Progress ({progressPct}%)
                                </span>
                              ) : (
                                <span className="text-slate-400">Not Started</span>
                              )}
                            </span>

                            <span className="font-mono text-slate-500">{progressPct}%</span>
                          </div>

                          <div className="w-full bg-slate-100 rounded-sm h-1.5 overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 ${
                                isCompleted ? 'bg-emerald-500' : 'bg-blue-600'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <a
                            href={resource.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors"
                            title="Open external learning material in new tab"
                          >
                            <span>Open Link</span>
                            <ExternalLink size={12} />
                          </a>

                          <div className="flex items-center gap-1">
                            {!isCompleted && !isInProgress && (
                              <button
                                disabled={isUpdating}
                                onClick={() => handleUpdateProgress(resource.id, 25, 'IN_PROGRESS')}
                                className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold transition-colors"
                              >
                                Start
                              </button>
                            )}

                            {!isCompleted ? (
                              <button
                                disabled={isUpdating}
                                onClick={() => handleUpdateProgress(resource.id, 100, 'COMPLETED')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold transition-colors"
                              >
                                <Check size={11} />
                                <span>Complete</span>
                              </button>
                            ) : (
                              <button
                                disabled={isUpdating}
                                onClick={() => handleUpdateProgress(resource.id, 0, 'NOT_STARTED')}
                                className="px-2 py-1 rounded-md text-slate-400 hover:text-slate-600 text-[10px] font-medium transition-colors"
                                title="Reset progress to 0%"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
