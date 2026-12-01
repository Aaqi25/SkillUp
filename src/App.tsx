/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { api, authStorage } from './services/api.js';
import { UserProfile } from './types/index.js';
import { LandingPage } from './components/auth/LandingPage.js';
import { RegisterPage } from './components/auth/RegisterPage.js';
import { LoginPage } from './components/auth/LoginPage.js';
import { OnboardingPage } from './components/profile/OnboardingPage.js';
import { StudentProfilePage } from './components/profile/StudentProfilePage.js';
import { AssessmentFlow } from './components/assessment/AssessmentFlow.js';
import { SkillAnalysisPage } from './components/skills/SkillAnalysisPage.js';
import { CareerRecommendationsPage } from './components/careers/CareerRecommendationsPage.js';
import { SkillGapPage } from './components/skill-gap/SkillGapPage.js';
import { RoadmapPage } from './components/roadmap/RoadmapPage.js';
import { LearningResourcesPage } from './components/resources/LearningResourcesPage.js';
import { ProgressPage } from './components/progress/ProgressPage.js';
import { ReassessmentPage } from './components/reassessment/ReassessmentPage.js';
import { AiMentorModal } from './components/ai/AiMentorModal.js';
import { StudentDashboardPage } from './components/dashboard/StudentDashboardPage.js';
import {
  GraduationCap,
  LogOut,
  User,
  ShieldCheck,
  ChevronDown,
  Sparkles,
  Loader2,
  FileCheck2,
  BarChart3,
  Compass,
  Target,
  Route,
  BookOpen,
  TrendingUp,
  Zap,
  LayoutDashboard,
} from 'lucide-react';

type ScreenState = 'landing' | 'register' | 'login' | 'onboarding' | 'dashboard' | 'profile' | 'assessment' | 'skills' | 'careers' | 'skill-gap' | 'roadmap' | 'resources' | 'progress' | 'reassessment';

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<ScreenState>('landing');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [isMentorOpen, setIsMentorOpen] = useState(false);

  // Initialize session on mount
  useEffect(() => {
    async function checkSession() {
      const token = authStorage.getToken();
      if (!token) {
        setIsLoadingSession(false);
        return;
      }

      try {
        const user = await api.getCurrentUser();
        setCurrentUser(user);
        if (!user.onboardingCompleted) {
          setCurrentScreen('onboarding');
        } else {
          setCurrentScreen('dashboard');
        }
      } catch {
        authStorage.clearToken();
        setCurrentUser(null);
        setCurrentScreen('landing');
      } finally {
        setIsLoadingSession(false);
      }
    }

    checkSession();
  }, []);

  const handleRegisterSuccess = (user: UserProfile) => {
    setCurrentUser(user);
    setCurrentScreen('onboarding');
  };

  const handleLoginSuccess = (user: UserProfile) => {
    setCurrentUser(user);
    if (!user.onboardingCompleted) {
      setCurrentScreen('onboarding');
    } else {
      setCurrentScreen('dashboard');
    }
  };

  const handleQuickDemoLogin = async () => {
    try {
      setIsLoadingSession(true);
      const res = await api.login({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
      });
      setCurrentUser(res.user);
      setCurrentScreen('dashboard');
    } catch (err) {
      console.error('Demo login failed:', err);
      setCurrentScreen('login');
    } finally {
      setIsLoadingSession(false);
    }
  };

  const handleOnboardingComplete = (updated: UserProfile) => {
    setCurrentUser(updated);
    setCurrentScreen('dashboard');
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Clear token regardless
    } finally {
      setCurrentUser(null);
      setCurrentScreen('landing');
    }
  };

  if (isLoadingSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-2 text-slate-500 text-xs">
          <Loader2 size={24} className="animate-spin text-blue-600" />
          <span>Verifying student session...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans antialiased">
      {/* Universal Top Application Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo & Name */}
          <button
            onClick={() => {
              if (currentUser) {
                setCurrentScreen('dashboard');
              } else {
                setCurrentScreen('landing');
              }
            }}
            className="flex items-center gap-3 text-left focus:outline-none"
          >
            <img
              src="/skillup-logo.png"
              alt="SkillUp AI"
              className="w-14 h-14 object-contain"
            />
          </button>

          {/* Right Navigation / Session Controls */}
          <div className="flex items-center gap-3">
            {currentUser ? (
              <div className="flex items-center gap-2 sm:gap-3">
                {/* Dashboard Button */}
                <button
                  id="btn-nav-dashboard"
                  onClick={() => setCurrentScreen('dashboard')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    currentScreen === 'dashboard'
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/50'
                  }`}
                >
                  <LayoutDashboard size={14} />
                  <span>Dashboard</span>
                </button>

                {/* Career Recommendations Button */}
                <button
                  id="btn-nav-careers"
                  onClick={() => setCurrentScreen('careers')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    currentScreen === 'careers'
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : 'text-slate-600 hover:text-blue-700 hover:bg-blue-50/50'
                  }`}
                >
                  <Compass size={14} />
                  <span>Careers</span>
                </button>

                {/* Skill Gap Analysis Button */}
                <button
                  id="btn-nav-skill-gap"
                  onClick={() => setCurrentScreen('skill-gap')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    currentScreen === 'skill-gap'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'text-slate-600 hover:text-amber-700 hover:bg-amber-50/50'
                  }`}
                >
                  <Target size={14} />
                  <span>Skill Gap</span>
                </button>

                {/* Learning Roadmap Button */}
                <button
                  id="btn-nav-roadmap"
                  onClick={() => setCurrentScreen('roadmap')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    currentScreen === 'roadmap'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'text-slate-600 hover:text-emerald-700 hover:bg-emerald-50/50'
                  }`}
                >
                  <Route size={14} />
                  <span>Roadmap</span>
                </button>

                {/* Learning Resources Button */}
                <button
                  id="btn-nav-resources"
                  onClick={() => setCurrentScreen('resources')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    currentScreen === 'resources'
                      ? 'bg-purple-50 text-purple-700 border border-purple-200'
                      : 'text-slate-600 hover:text-purple-700 hover:bg-purple-50/50'
                  }`}
                >
                  <BookOpen size={14} />
                  <span>Resources</span>
                </button>

                {/* Progress Tracking Button */}
                <button
                  id="btn-nav-progress"
                  onClick={() => setCurrentScreen('progress')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    currentScreen === 'progress'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'text-slate-600 hover:text-amber-700 hover:bg-amber-50/50'
                  }`}
                >
                  <TrendingUp size={14} />
                  <span>Progress</span>
                </button>

                {/* Skill Analysis Button */}
                <button
                  id="btn-nav-skills"
                  onClick={() => setCurrentScreen('skills')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    currentScreen === 'skills'
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/50'
                  }`}
                >
                  <BarChart3 size={14} />
                  <span>Skill Analysis</span>
                </button>

                {/* Take / View Assessment Button */}
                <button
                  id="btn-nav-assessment"
                  onClick={() => setCurrentScreen('assessment')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    currentScreen === 'assessment'
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : 'text-slate-600 hover:text-blue-700 hover:bg-blue-50/50'
                  }`}
                >
                  <FileCheck2 size={14} />
                  <span>Assessment</span>
                </button>

                {/* Active Student Pill */}
                <button
                  onClick={() => setCurrentScreen('profile')}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                    currentScreen === 'profile'
                      ? 'bg-slate-100 border-slate-300 text-slate-900'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="w-6 h-6 rounded-md bg-blue-600 text-white text-[11px] flex items-center justify-center font-bold">
                    {currentUser.fullName ? currentUser.fullName[0] : 'S'}
                  </div>
                  <span className="hidden sm:inline">{currentUser.fullName}</span>
                </button>

                {/* Logout Button */}
                <button
                  id="btn-nav-logout"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 text-xs font-semibold transition-colors"
                  title="Sign out of student account"
                >
                  <LogOut size={14} />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {currentScreen !== 'login' && (
                  <button
                    id="btn-nav-login"
                    onClick={() => setCurrentScreen('login')}
                    className="px-3.5 py-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-slate-100 text-xs font-semibold transition-colors"
                  >
                    Sign In
                  </button>
                )}

                {currentScreen !== 'register' && (
                  <button
                    id="btn-nav-register"
                    onClick={() => setCurrentScreen('register')}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    Get Started
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main View Router */}
      <main className="flex-1">
        {currentScreen === 'landing' && (
          <LandingPage
            onGetStarted={() => setCurrentScreen('register')}
            onLogin={() => setCurrentScreen('login')}
            onTryDemo={handleQuickDemoLogin}
          />
        )}

        {currentScreen === 'register' && (
          <RegisterPage
            onSuccess={handleRegisterSuccess}
            onSwitchToLogin={() => setCurrentScreen('login')}
          />
        )}

        {currentScreen === 'login' && (
          <LoginPage
            onSuccess={handleLoginSuccess}
            onSwitchToRegister={() => setCurrentScreen('register')}
            onQuickDemo={handleQuickDemoLogin}
          />
        )}

        {currentScreen === 'onboarding' && currentUser && (
          <OnboardingPage
            user={currentUser}
            onComplete={handleOnboardingComplete}
          />
        )}

        {currentScreen === 'dashboard' && currentUser && (
          <StudentDashboardPage
            user={currentUser}
            onNavigateToRoadmap={() => setCurrentScreen('roadmap')}
            onNavigateToResources={() => setCurrentScreen('resources')}
            onNavigateToAssessment={() => setCurrentScreen('assessment')}
            onNavigateToReassessment={() => setCurrentScreen('reassessment')}
            onNavigateToCareers={() => setCurrentScreen('careers')}
            onNavigateToSkillGap={() => setCurrentScreen('skill-gap')}
            onNavigateToSkills={() => setCurrentScreen('skills')}
            onOpenAiMentor={() => setIsMentorOpen(true)}
          />
        )}

        {currentScreen === 'profile' && currentUser && (
          <StudentProfilePage
            user={currentUser}
            onUpdateUser={updated => setCurrentUser(updated)}
            onStartAssessment={() => setCurrentScreen('assessment')}
            onNavigateToSkills={() => setCurrentScreen('skills')}
          />
        )}

        {currentScreen === 'assessment' && currentUser && (
          <AssessmentFlow
            user={currentUser}
            onReturnToProfile={() => setCurrentScreen('profile')}
            onViewSkillAnalysis={() => setCurrentScreen('skills')}
            onAssessmentCompleted={() => {
              // Refresh user profile after assessment completion
              api.getCurrentUser().then(refreshed => {
                setCurrentUser(refreshed);
              }).catch(() => {});
            }}
          />
        )}

        {currentScreen === 'skills' && currentUser && (
          <SkillAnalysisPage
            user={currentUser}
            onNavigateToAssessment={() => setCurrentScreen('assessment')}
            onNavigateToProfile={() => setCurrentScreen('profile')}
            onNavigateToCareers={() => setCurrentScreen('careers')}
          />
        )}

        {currentScreen === 'careers' && currentUser && (
          <CareerRecommendationsPage
            user={currentUser}
            onNavigateToAssessment={() => setCurrentScreen('assessment')}
            onNavigateToSkills={() => setCurrentScreen('skills')}
            onNavigateToProfile={() => setCurrentScreen('profile')}
            onNavigateToSkillGap={() => setCurrentScreen('skill-gap')}
          />
        )}

        {currentScreen === 'skill-gap' && currentUser && (
          <SkillGapPage
            user={currentUser}
            onNavigateToAssessment={() => setCurrentScreen('assessment')}
            onNavigateToSkills={() => setCurrentScreen('skills')}
            onNavigateToCareers={() => setCurrentScreen('careers')}
            onNavigateToProfile={() => setCurrentScreen('profile')}
            onNavigateToRoadmap={() => setCurrentScreen('roadmap')}
          />
        )}

        {currentScreen === 'roadmap' && currentUser && (
          <RoadmapPage
            user={currentUser}
            onNavigateToSkillGap={() => setCurrentScreen('skill-gap')}
            onNavigateToCareers={() => setCurrentScreen('careers')}
            onNavigateToAssessment={() => setCurrentScreen('assessment')}
            onNavigateToSkills={() => setCurrentScreen('skills')}
            onNavigateToProfile={() => setCurrentScreen('profile')}
            onNavigateToResources={() => setCurrentScreen('resources')}
          />
        )}

        {currentScreen === 'resources' && currentUser && (
          <LearningResourcesPage
            user={currentUser}
            onNavigateToRoadmap={() => setCurrentScreen('roadmap')}
            onNavigateToSkillGap={() => setCurrentScreen('skill-gap')}
            onNavigateToCareers={() => setCurrentScreen('careers')}
          />
        )}

        {currentScreen === 'progress' && currentUser && (
          <ProgressPage
            user={currentUser}
            onNavigateToRoadmap={() => setCurrentScreen('roadmap')}
            onNavigateToResources={() => setCurrentScreen('resources')}
            onNavigateToAssessment={() => setCurrentScreen('assessment')}
            onNavigateToReassessment={() => setCurrentScreen('reassessment')}
            onNavigateToCareers={() => setCurrentScreen('careers')}
          />
        )}

        {currentScreen === 'reassessment' && currentUser && (
          <ReassessmentPage
            user={currentUser}
            onNavigateToRoadmap={() => setCurrentScreen('roadmap')}
            onNavigateToProgress={() => setCurrentScreen('progress')}
            onNavigateToResources={() => setCurrentScreen('resources')}
          />
        )}
      </main>

      {/* Floating AI Career Mentor Button */}
      {currentUser && (
        <button
          id="btn-open-ai-mentor"
          onClick={() => setIsMentorOpen(true)}
          className="fixed bottom-6 right-6 z-40 px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md shadow-sm flex items-center gap-2 font-medium text-xs sm:text-sm transition-colors border border-blue-700"
        >
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span>AI Mentor</span>
        </button>
      )}

      {/* Interactive AI Mentor Modal */}
      {currentUser && (
        <AiMentorModal
          user={currentUser}
          isOpen={isMentorOpen}
          onClose={() => setIsMentorOpen(false)}
          onNavigateToRoadmap={() => setCurrentScreen('roadmap')}
          onNavigateToProgress={() => setCurrentScreen('progress')}
          onNavigateToResources={() => setCurrentScreen('resources')}
          onNavigateToReassessment={() => setCurrentScreen('reassessment')}
        />
      )}

      {/* Platform Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 px-4 sm:px-6 lg:px-8 text-center text-xs text-slate-400">
        <span>© 2026 SkillUp AI. All rights reserved.</span>
      </footer>
    </div>
  );
}
