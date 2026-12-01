/**
 * SkillUp AI - Module 9: Reassessment Page
 * Allows students to re-test their skills after completing roadmap milestones,
 * displays before/after score deltas, and visualizes automated roadmap adaptations.
 */

import React, { useState, useEffect } from 'react';
import {
  UserProfile,
  ReassessmentTargetSkill,
  ReassessmentStartResponse,
  ReassessmentResultResponse,
  ReassessmentQuestionItem,
} from '../../types/index.js';
import { api } from '../../services/api.js';
import {
  Zap,
  TrendingUp,
  Award,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  Clock,
  Sparkles,
  Layers,
  BarChart3,
  Check,
  ChevronRight,
  ShieldCheck,
  BookOpen,
  HelpCircle,
} from 'lucide-react';

interface ReassessmentPageProps {
  user: UserProfile;
  onNavigateToRoadmap: () => void;
  onNavigateToProgress: () => void;
  onNavigateToResources: () => void;
}

export function ReassessmentPage({
  user,
  onNavigateToRoadmap,
  onNavigateToProgress,
  onNavigateToResources,
}: ReassessmentPageProps) {
  // Wizard state: 'select' | 'testing' | 'result'
  const [step, setStep] = useState<'select' | 'testing' | 'result'>('select');

  // Step 1: Candidate skills
  const [targetSkills, setTargetSkills] = useState<ReassessmentTargetSkill[]>([]);
  const [selectedSkillIds, setSelectedSkillIds] = useState<Set<string>>(new Set());
  const [isLoadingTargets, setIsLoadingTargets] = useState(true);

  // Step 2: Quiz session
  const [session, setSession] = useState<ReassessmentStartResponse | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Map<string, number>>(new Map());
  const [questionStartTimes, setQuestionStartTimes] = useState<Map<string, number>>(new Map());
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Step 3: Result deltas
  const [result, setResult] = useState<ReassessmentResultResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Load target skills on mount
  useEffect(() => {
    const loadTargets = async () => {
      setIsLoadingTargets(true);
      setErrorMessage(null);
      try {
        const skills = await api.getReassessmentTargetSkills();
        setTargetSkills(skills);
        // Default select all recommended skills
        setSelectedSkillIds(new Set(skills.map(s => s.skillId)));
      } catch (err: any) {
        console.error('Failed to load reassessment targets:', err);
        setErrorMessage(err?.message || 'Unable to load candidate reassessment skills.');
      } finally {
        setIsLoadingTargets(false);
      }
    };

    loadTargets();
  }, []);

  const toggleSkill = (skillId: string) => {
    const updated = new Set(selectedSkillIds);
    if (updated.has(skillId)) {
      updated.delete(skillId);
    } else {
      updated.add(skillId);
    }
    setSelectedSkillIds(updated);
  };

  const handleStartQuiz = async () => {
    if (selectedSkillIds.size === 0) return;
    setIsLoadingTargets(true);
    setErrorMessage(null);
    try {
      const startRes = await api.startReassessment(Array.from(selectedSkillIds));
      setSession(startRes);
      setCurrentQuestionIndex(0);
      setSelectedAnswers(new Map());
      const times = new Map<string, number>();
      if (startRes.questions.length > 0) {
        times.set(startRes.questions[0].id, Date.now());
      }
      setQuestionStartTimes(times);
      setStep('testing');
    } catch (err: any) {
      console.error('Failed to start reassessment:', err);
      setErrorMessage(err?.message || 'Failed to start reassessment quiz.');
    } finally {
      setIsLoadingTargets(false);
    }
  };

  const handleSelectOption = (questionId: string, optionIndex: number) => {
    const updated = new Map(selectedAnswers);
    updated.set(questionId, optionIndex);
    setSelectedAnswers(updated);
  };

  const handleNextQuestion = () => {
    if (!session) return;
    if (currentQuestionIndex < session.questions.length - 1) {
      const nextIdx = currentQuestionIndex + 1;
      setCurrentQuestionIndex(nextIdx);
      const nextQ = session.questions[nextIdx];
      if (!questionStartTimes.has(nextQ.id)) {
        const updatedTimes = new Map(questionStartTimes);
        updatedTimes.set(nextQ.id, Date.now());
        setQuestionStartTimes(updatedTimes);
      }
    }
  };

  const handlePrevQuestion = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(currentQuestionIndex - 1);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!session) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const answers = session.questions.map((q) => {
        const selectedIndex = selectedAnswers.get(q.id) ?? 0;
        const startTime = questionStartTimes.get(q.id) || Date.now();
        const timeSpent = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        return {
          questionId: q.id,
          selectedOptionIndex: selectedIndex,
          timeSpentSeconds: timeSpent,
        };
      });

      const res = await api.submitReassessment({
        attemptId: session.attemptId,
        answers,
      });

      setResult(res);
      setStep('result');
    } catch (err: any) {
      console.error('Failed to submit reassessment:', err);
      setErrorMessage(err?.message || 'Failed to process reassessment score.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // RENDER STEP 1: TARGET SELECTION
  // -------------------------------------------------------------
  if (step === 'select') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <div className="border-b border-slate-200 pb-6">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">
            Skill Reassessment
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Re-test your skills to reflect newly mastered competencies, update your score profile, and unlock downstream roadmap phases.
          </p>
        </div>

        {errorMessage && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-md text-rose-800 text-sm">
            {errorMessage}
          </div>
        )}

        {isLoadingTargets ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-10 h-10 rounded-md bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 mb-4">
              <RefreshCw size={20} className="animate-spin" />
            </div>
            <p className="text-slate-500 text-sm mt-2">Analyzing roadmap gaps and target skills...</p>
          </div>
        ) : targetSkills.length === 0 ? (
          <div className="p-8 bg-white border border-slate-200 shadow-xs rounded-lg text-center space-y-4">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h3 className="text-lg font-bold text-slate-900">All Skills Currently Up to Date</h3>
            <p className="text-slate-500 text-sm max-w-md mx-auto">
              You do not have any pending skill gaps or un-tested completed milestones right now!
            </p>
            <button
              onClick={onNavigateToRoadmap}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-md transition-colors shadow-xs"
            >
              Continue Learning on Roadmap
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700">
                Select Skills to Re-test ({selectedSkillIds.size} selected)
              </span>
              <button
                onClick={() => {
                  if (selectedSkillIds.size === targetSkills.length) {
                    setSelectedSkillIds(new Set());
                  } else {
                    setSelectedSkillIds(new Set(targetSkills.map(s => s.skillId)));
                  }
                }}
                className="text-xs text-blue-600 hover:text-blue-700 font-semibold"
              >
                {selectedSkillIds.size === targetSkills.length ? 'Deselect All' : 'Select All'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {targetSkills.map((target) => {
                const isSelected = selectedSkillIds.has(target.skillId);
                const reasonLabels = {
                  COMPLETED_MILESTONE: { label: 'Milestone Finished', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                  CAREER_GAP: { label: 'Career Gap', color: 'bg-blue-50 text-blue-700 border-blue-200' },
                  MANUAL_REQUEST: { label: 'Manual Retest', color: 'bg-slate-100 text-slate-600 border-slate-200' },
                };
                const badge = reasonLabels[target.reason] || reasonLabels.CAREER_GAP;

                return (
                  <div
                    key={target.skillId}
                    onClick={() => toggleSkill(target.skillId)}
                    className={`p-4 rounded-md border transition-all cursor-pointer flex items-center justify-between ${
                      isSelected
                        ? 'bg-blue-50/40 border-blue-400 text-slate-900 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{target.skillName}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded border ${badge.color}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Current: <strong className="text-slate-800">{target.currentScore}/100</strong> • Target: <strong className="text-slate-800">{target.targetScore}/100</strong>
                      </div>
                    </div>

                    <div
                      className={`w-6 h-6 rounded-md border flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 bg-slate-100'
                      }`}
                    >
                      {isSelected && <Check className="w-4 h-4" />}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 flex justify-end">
              <button
                onClick={handleStartQuiz}
                disabled={selectedSkillIds.size === 0}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm rounded-md shadow-xs transition-colors flex items-center gap-2"
              >
                <Zap className="w-4 h-4" />
                Start Targeted Reassessment ({selectedSkillIds.size * 2} Questions)
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // RENDER STEP 2: QUIZ SESSION
  // -------------------------------------------------------------
  if (step === 'testing' && session) {
    const currentQ = session.questions[currentQuestionIndex];
    const totalQ = session.questions.length;
    const progressPct = Math.round(((currentQuestionIndex + 1) / totalQ) * 100);
    const selectedOption = selectedAnswers.get(currentQ.id);

    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        {/* Header & Progress */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <span className="text-xs text-blue-700 font-semibold uppercase tracking-wider">
              Targeted Reassessment
            </span>
            <h2 className="text-xl font-bold text-slate-900">
              Question {currentQuestionIndex + 1} of {totalQ}
            </h2>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 border border-slate-200 text-slate-600">
            {currentQ.difficulty.toUpperCase()} • {currentQ.source === 'ai' ? 'Adaptive AI' : 'Curated'}
          </span>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-slate-200 rounded-sm h-2 overflow-hidden">
          <div
            className="bg-blue-600 h-full rounded-sm transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          ></div>
        </div>

        {/* Question Card */}
        <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6 sm:p-8 space-y-6">
          <div className="text-base sm:text-lg font-semibold text-slate-900 leading-relaxed">
            {currentQ.questionText}
          </div>

          {/* Options */}
          <div className="space-y-3">
            {currentQ.options.map((optionText, idx) => {
              const isChosen = selectedOption === idx;
              return (
                <button
                  key={idx}
                  onClick={() => handleSelectOption(currentQ.id, idx)}
                  className={`w-full text-left p-4 rounded-md border transition-all flex items-center gap-4 ${
                    isChosen
                      ? 'bg-blue-50/40 border-blue-500 text-slate-900 font-medium shadow-xs'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-md text-xs font-bold flex items-center justify-center border shrink-0 ${
                      isChosen
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-300 text-slate-600 bg-white'
                    }`}
                  >
                    {String.fromCharCode(65 + idx)}
                  </div>
                  <span className="text-sm leading-relaxed">{optionText}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quiz Controls */}
        <div className="flex items-center justify-between pt-2">
          <button
            onClick={handlePrevQuestion}
            disabled={currentQuestionIndex === 0}
            className="px-4 py-2 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-sm font-semibold rounded-md border border-slate-200 transition-colors shadow-xs"
          >
            Previous
          </button>

          {currentQuestionIndex < totalQ - 1 ? (
            <button
              onClick={handleNextQuestion}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-md transition-colors flex items-center gap-1.5 shadow-xs"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleSubmitQuiz}
              disabled={isSubmitting}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-md shadow-xs transition-colors flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              {isSubmitting ? 'Grading Answers...' : 'Submit Reassessment'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // RENDER STEP 3: RESULT DELTAS & ROADMAP ADAPTATION
  // -------------------------------------------------------------
  if (step === 'result' && result) {
    const isImproved = result.overallDelta > 0;

    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        {/* Top Hero Result Banner */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 relative overflow-hidden shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <span className="text-xs font-bold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                Reassessment Evaluated Successfully
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                Skill Mastery Updated
              </h2>
              <p className="text-slate-600 text-sm max-w-lg">
                Your deterministic scores have been recalibrated. Your learning roadmap has automatically adapted to reflect your progress!
              </p>
            </div>

            {/* Overall Delta Badge */}
            <div className="flex items-center gap-4 bg-slate-50 border border-slate-200 rounded-md p-4 shrink-0">
              <div className="text-center">
                <div className="text-xs text-slate-500 font-semibold uppercase">Overall Score</div>
                <div className="text-3xl font-black text-slate-900 mt-1">
                  {result.overallScore}
                  <span className="text-xs text-slate-500 font-normal"> / 100</span>
                </div>
              </div>

              <div className="h-10 w-px bg-slate-200"></div>

              <div className="text-center">
                <div className="text-xs text-slate-500 font-semibold uppercase">Change</div>
                <div
                  className={`text-2xl font-black flex items-center justify-center gap-0.5 mt-1 ${
                    isImproved ? 'text-emerald-600' : 'text-slate-600'
                  }`}
                >
                  {result.overallDelta > 0 ? `+${result.overallDelta}` : result.overallDelta}
                </div>
              </div>
            </div>
          </div>

          {/* Career Readiness Change Bar */}
          <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              <div>
                <div className="text-xs text-slate-500">Career Readiness Index</div>
                <div className="text-base font-bold text-slate-900">
                  {result.readinessScoreAfter}/100{' '}
                  <span className="text-xs text-emerald-600 font-semibold">
                    ({result.readinessDelta >= 0 ? `+${result.readinessDelta}` : result.readinessDelta} pts)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Layers className="w-5 h-5 text-slate-700" />
              <div>
                <div className="text-xs text-slate-500">Roadmap Status</div>
                <div className="text-base font-bold text-slate-900">
                  {result.roadmapUpdated ? 'Roadmap Adapted & Updated' : 'Roadmap Maintained'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Per-Skill Score Deltas Breakdown */}
        <div className="bg-white border border-slate-200 shadow-xs rounded-lg p-6 space-y-4">
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600" />
            Skill Performance Deltas
          </h3>

          <div className="space-y-3">
            {result.skillDeltas.map((delta) => {
              const statusColors = {
                IMPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                MAINTAINED: 'bg-slate-100 text-slate-600 border-slate-200',
                REGRESSED: 'bg-rose-50 text-rose-700 border-rose-200',
              };

              return (
                <div
                  key={delta.skillId}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900">{delta.skillName}</h4>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
                          statusColors[delta.status]
                        }`}
                      >
                        {delta.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Tier transition: <strong className="text-slate-700">{delta.beforeProficiency}</strong> →{' '}
                      <strong className="text-emerald-700">{delta.newProficiency}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-6">
                    <div className="text-right">
                      <div className="text-xs text-slate-500">
                        {delta.beforeScore} → <strong className="text-slate-900 text-sm">{delta.newScore}</strong>
                      </div>
                      <div className="text-xs font-bold text-emerald-600">
                        {delta.delta > 0 ? `+${delta.delta}` : delta.delta} pts
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Action CTAs */}
        <div className="flex flex-col sm:flex-row gap-3 justify-between pt-2">
          <button
            onClick={onNavigateToProgress}
            className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-md border border-slate-200 transition-colors flex items-center justify-center gap-2"
          >
            <TrendingUp className="w-4 h-4 text-blue-600" />
            View Unified Progress
          </button>

          <div className="flex gap-3">
            <button
              onClick={onNavigateToResources}
              className="px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs rounded-md border border-slate-300 transition-colors flex items-center justify-center gap-2"
            >
              <BookOpen className="w-4 h-4" />
              Study Materials
            </button>

            <button
              onClick={onNavigateToRoadmap}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-md shadow-xs transition-colors flex items-center justify-center gap-2"
            >
              Explore Adapted Roadmap <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}

