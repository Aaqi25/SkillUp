# Module 5: Skill Gap Analysis - Integration Guide

This archive (`module5-skill-gap-files.tar.gz`) contains all dedicated files for **Module 5: Skill Gap Analysis** of the SkillUp AI platform.

---

## 1. Primary Module 5 Files Included in This Package

The following files are preserved in their exact directory locations:

- `server/modules/skill-gap/gapEngine.ts` — Pure deterministic algorithmic gap calculation engine.
  - Implements: `gap = max(requiredLevel - currentLevel, 0)`
  - Classifies priorities: `CRITICAL` (>= 40), `HIGH` (25-39), `MEDIUM` (10-24), `LOW` (1-9), `MET` (= 0).
  - Handles deterministic multi-factor ranking, unassessed skills (`currentLevel = 0`, `isUnassessed = true`), and parent/child skill taxonomy matching.
- `server/modules/skill-gap/routes.ts` — Express REST API router with endpoints:
  - `GET /api/skill-gap`: Active career goal gap report for authenticated student.
  - `GET /api/skill-gap/:careerId`: On-demand gap report for any catalog career.
  - `GET /api/skill-gap/:careerId/summary`: Compact dashboard summary.
  - Enforces HTTP 401 unauthenticated and HTTP 403 cross-student ownership rules.
- `server/modules/skill-gap/types.ts` — Backend TypeScript type contracts for Module 5.
- `src/components/skill-gap/SkillGapPage.tsx` — Complete frontend interactive skill gap dashboard.
  - Target career selection & summary stats (Readiness %, Met vs Gap counts, Critical gaps).
  - Priority-tiered cards, category badges, progress bars, and requirement benchmarks.
  - Search & priority filtering controls.
  - Seamless navigation to assessment, skill profile, and career catalog.
- `tests/gapEngine.test.ts` — Focused unit test suite for deterministic gap math & priority classification.
- `tests/skillGapModule.test.ts` — Comprehensive 20-point architectural verification test suite.

---

## 2. Supporting Files Outside Module 5 to Update in Host Repository

To seamlessly integrate Module 5 into an existing SkillUp AI repository without overwriting your Modules 1–4 implementations, apply the following surgical updates:

### A. `server/common/middleware/auth.ts`
Export an alias for `authenticate` if using `requireAuth`:
```typescript
export const requireAuth = authenticate;
```

### B. `server/common/types.ts`
Ensure `SkillGapItem` supports optional properties and uppercase priority tags:
```typescript
export interface SkillGapItem {
  skillId: string;
  skillName: string;
  currentScore?: number;
  requiredScore?: number;
  gap: number;
  priority: 'critical' | 'high' | 'medium' | 'low' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'MET';
  estimatedWeeksToBridge?: number;
  category?: string;
  currentLevel?: number;
  requiredLevel?: number;
  careerWeight?: number;
  isUnassessed?: boolean;
  gapPercentage?: number;
  status?: 'MET' | 'GAP';
}
```

### C. `server/db/client.ts`
Ensure `saveStudentSkillProfile` supports `userId` fallback:
```typescript
saveStudentSkillProfile(profile: StudentSkillProfile): void {
  const id = profile.userId || (profile as any).studentId;
  if (id) {
    this.state.studentSkillProfiles.set(id, profile);
  }
}
```

### D. `src/types/index.ts`
Add the Module 5 frontend types:
```typescript
export type SkillGapPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'MET';
export type SkillGapStatus = 'MET' | 'GAP';

export interface SkillGap {
  skillId: string;
  skillName: string;
  category: string;
  currentLevel: number;
  requiredLevel: number;
  gap: number;
  gapPercentage: number;
  status: SkillGapStatus;
  priority: SkillGapPriority;
  careerWeight: number;
  isUnassessed: boolean;
  prerequisites?: string[];
  dependencies?: string[];
  currentScore?: number;
  requiredScore?: number;
  estimatedWeeksToBridge?: number;
}

export interface SkillGapReport {
  studentId: string;
  userId?: string;
  careerId: string;
  careerName: string;
  careerTitle?: string;
  careerCategory?: string;
  overallGapScore: number;
  overallReadiness: number;
  totalRequiredSkills: number;
  skillsMet: number;
  skillsWithGaps: number;
  criticalGaps: number;
  highPriorityGaps: number;
  mediumPriorityGaps: number;
  lowPriorityGaps: number;
  unassessedSkills: number;
  generatedAt: string;
  orderedSkillGaps: SkillGap[];
  gaps?: SkillGap[];
  strengths?: string[];
  hasCompletedAssessment?: boolean;
  aiExplanation?: string;
}

export interface SkillGapReportSummary {
  studentId: string;
  careerId: string;
  careerName: string;
  overallGapScore: number;
  overallReadiness: number;
  totalRequiredSkills: number;
  skillsMet: number;
  skillsWithGaps: number;
  criticalGaps: number;
  highPriorityGaps: number;
  mediumPriorityGaps: number;
  lowPriorityGaps: number;
  unassessedSkills: number;
  topSkillGaps: SkillGap[];
  generatedAt: string;
}
```

### E. `src/services/api.ts`
Add API service methods for Module 5:
```typescript
// Module 5: Deterministic Skill Gap Analysis Engine
getSkillGapReport: (careerId?: string): Promise<SkillGapReport> =>
  fetchJson<SkillGapReport>(`/api/skill-gap${careerId ? `/${careerId}` : ''}`),
getSkillGapSummary: (careerId: string): Promise<SkillGapReportSummary> =>
  fetchJson<SkillGapReportSummary>(`/api/skill-gap/${careerId}/summary`),
```

### F. `src/App.tsx`
1. Import `SkillGapPage`:
```typescript
import { SkillGapPage } from './components/skill-gap/SkillGapPage.js';
import { Target } from 'lucide-react';
```
2. Add `'skill-gap'` to `ScreenState`:
```typescript
type ScreenState = ... | 'skill-gap';
```
3. Add the navigation button to the header nav bar:
```tsx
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
```
4. Render `SkillGapPage`:
```tsx
{currentScreen === 'skill-gap' && currentUser && (
  <SkillGapPage
    user={currentUser}
    onNavigateToAssessment={() => setCurrentScreen('assessment')}
    onNavigateToSkills={() => setCurrentScreen('skills')}
    onNavigateToCareers={() => setCurrentScreen('careers')}
    onNavigateToProfile={() => setCurrentScreen('profile')}
  />
)}
```

### G. `src/components/careers/CareerRecommendationsPage.tsx`
Add `onNavigateToSkillGap?: () => void` prop to `CareerRecommendationsPageProps` and link the "Analyze Skill Gaps" button on the active career banner.

### H. `tests/runTests.ts`
Import and execute `runSkillGapModuleTests`:
```typescript
import { runSkillGapModuleTests } from './skillGapModule.test.js';
// ...
await runSkillGapModuleTests();
```

---

## 3. Verification Commands

Run the following commands in the repository root after extraction:
```bash
npm run lint
npx tsx tests/runTests.ts
npm run build
```
