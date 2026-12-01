import type { HeliosCommandPreferences } from '../types/helios';
import type {
  Assignment,
  CalendarEventItem,
  ClassroomEmail,
  Course,
  EmailAnalysis,
  GateMistakeEntry,
  GateTopicProgress,
  Opportunity,
  RegisteredEvent,
  StudentProfile,
} from '../types/workspace';
import type { FocusSessionRecord, QuickAcademicTask } from '../types/focus';
import type { BodyMeasurementEntry, WorkoutRecord } from '../types/fitness';
import type { FinanceBudgetConfig, FinanceTransaction } from '../types/finance';
import type { GoalRecord } from '../types/goals';
import type { ChessGameRecord, ChessProfileConfig } from '../types/chess';
import type { BookRecord } from '../types/library';
import type { JournalEntryRecord } from '../types/journal';
import { getDefaultHeliosPreferences } from './contextEngine';

export interface HeliosDemoDataset {
  studentProfile: StudentProfile;
  heliosPrefs: HeliosCommandPreferences;
  courses: Course[];
  assignments: Assignment[];
  emails: ClassroomEmail[];
  emailAnalyses: Record<string, EmailAnalysis>;
  calendarEvents: CalendarEventItem[];
  quickTasks: QuickAcademicTask[];
  gateTopics: Record<string, GateTopicProgress>;
  gateMistakes: GateMistakeEntry[];
  registeredEvents: RegisteredEvent[];
  publicOpportunities: Opportunity[];
  focusSessions: FocusSessionRecord[];
  workouts: WorkoutRecord[];
  bodyMeasurements: BodyMeasurementEntry[];
  financeBudgets: FinanceBudgetConfig;
  transactions: FinanceTransaction[];
  goals: GoalRecord[];
  chessProfile: ChessProfileConfig;
  chessGames: ChessGameRecord[];
  books: BookRecord[];
  journalEntries: JournalEntryRecord[];
}

function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function offsetDate(days: number, hours = 10, minutes = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

function offsetDateIso(days: number): string {
  return localDateKey(offsetDate(days));
}

function currentMonthDateIso(dayOfMonth: number): string {
  const now = new Date();
  const maxDay = Math.max(1, now.getDate());
  const clamped = Math.min(dayOfMonth, maxDay);
  const d = new Date(now.getFullYear(), now.getMonth(), clamped, 12, 0, 0, 0);
  return localDateKey(d);
}

/**
 * Generates a coherent, realistic B.Tech AI & Data Science student dataset
 * anchored to the current date so deadlines, due GATE revisions, streaks,
 * and monthly charts always look live and fresh for evaluators.
 */
export function buildDemoDataset(): HeliosDemoDataset {
  const now = new Date();
  const nowIso = now.toISOString();

  const studentProfile: StudentProfile = {
    year: '2nd Year B.Tech',
    branch: 'AI & Data Science',
    university: 'University of Mumbai',
    city: 'Mumbai, India',
    interests: [
      'AI & Data Science',
      'Tech Hackathons',
      'Systems & Algorithms',
      'GATE CS & DA Prep',
    ],
  };

  const basePrefs = getDefaultHeliosPreferences();
  const heliosPrefs: HeliosCommandPreferences = {
    ...basePrefs,
    modules: {
      ...basePrefs.modules,
      academics: { status: 'active', priority: 'high', allowAiAccess: true },
      gate: { status: 'active', priority: 'high', allowAiAccess: true },
      focus: { status: 'active', priority: 'normal', allowAiAccess: true },
      opportunities: { status: 'active', priority: 'normal', allowAiAccess: true },
      goals: { status: 'active', priority: 'normal', allowAiAccess: true },
      fitness: { status: 'active', priority: 'normal', allowAiAccess: true },
      // Sensitive defaults demonstrated transparently in Demo Mode:
      finance: { status: 'active', priority: 'normal', allowAiAccess: false },
      chess: { status: 'active', priority: 'low', allowAiAccess: true },
      reading: { status: 'active', priority: 'low', allowAiAccess: true },
      journal: { status: 'active', priority: 'low', allowAiAccess: false },
    },
    defaultFocusWindowMinutes: 90,
    updatedAtIso: nowIso,
  };

  // ---------- ACADEMICS ----------
  const courses: Course[] = [
    {
      id: 'demo-course-dsa',
      name: 'CS204 · Data Structures & Algorithms',
      section: 'Sem 4 · Div A',
      courseState: 'ACTIVE',
    },
    {
      id: 'demo-course-prob',
      name: 'AI202 · Probability & Statistical Inference',
      section: 'Sem 4 · AI & DS',
      courseState: 'ACTIVE',
    },
    {
      id: 'demo-course-os',
      name: 'CS208 · Operating Systems Lab',
      section: 'Sem 4 · Batch B2',
      courseState: 'ACTIVE',
    },
  ];

  const assignments: Assignment[] = [
    {
      id: 'demo-asgn-1',
      courseId: 'demo-course-dsa',
      courseName: 'CS204 · Data Structures & Algorithms',
      title: 'Lab 6: Dijkstra & Bellman-Ford Shortest Paths Benchmark',
      description:
        'Implement both Dijkstra (binary heap) and Bellman-Ford in C++ or Python, benchmark runtime on sparse vs. dense graphs (V=500..5000), and submit a 2-page complexity analysis PDF.',
      dueDateIso: offsetDate(1, 23, 59).toISOString(),
      hasDueTime: true,
      maxPoints: 25,
      submissionState: 'CREATED',
      late: false,
      materials: [
        { title: 'Lab6_Graph_Datasets.zip', type: 'drive' },
        { title: 'Rubric_ShortestPaths.pdf', type: 'link' },
      ],
    },
    {
      id: 'demo-asgn-2',
      courseId: 'demo-course-prob',
      courseName: 'AI202 · Probability & Statistical Inference',
      title: 'Problem Set 4: Bayesian Updating & Maximum Likelihood',
      description:
        'Solve 6 derivations covering conjugate Beta-Binomial priors, MLE for Gaussian variance, and Neyman-Pearson likelihood ratio tests.',
      dueDateIso: offsetDate(3, 18, 0).toISOString(),
      hasDueTime: true,
      maxPoints: 20,
      submissionState: 'NEW',
      late: false,
      materials: [{ title: 'PS4_Bayes_MLE.pdf', type: 'drive' }],
    },
    {
      id: 'demo-asgn-3',
      courseId: 'demo-course-os',
      courseName: 'CS208 · Operating Systems Lab',
      title: 'Assignment 3: Producer-Consumer Semaphore Synchronization',
      description:
        'Implement bounded buffer synchronization using POSIX pthreads and semaphores without busy waiting.',
      dueDateIso: offsetDate(-2, 23, 59).toISOString(),
      hasDueTime: true,
      maxPoints: 15,
      submissionState: 'TURNED_IN',
      late: false,
      assignedGrade: 14,
      materials: [{ title: 'OS_Lab3_Spec.pdf', type: 'drive' }],
    },
  ];

  const labVivaStart = offsetDate(2, 14, 0);
  const labVivaEnd = offsetDate(2, 16, 0);
  const quizStart = offsetDate(5, 10, 30);
  const quizEnd = offsetDate(5, 11, 30);

  const emails: ClassroomEmail[] = [
    {
      id: 'demo-mail-1',
      threadId: 'demo-thread-1',
      from: 'Prof. Kulkarni (Classroom) <no-reply@classroom.google.com>',
      subject: 'New announcement: CS208 OS Lab Viva shifted to Lab 302',
      dateIso: offsetDate(-1, 16, 20).toISOString(),
      dateDisplay: 'Yesterday · 4:20 PM',
      snippet:
        'Reminder: Batch B2 OS Lab viva covering POSIX threads and deadlock avoidance will be held in Lab 302 at 2:00 PM.',
      body: 'Reminder: Batch B2 OS Lab viva covering POSIX threads and deadlock avoidance will be held in Lab 302 at 2:00 PM. Bring your signed lab journal.',
    },
    {
      id: 'demo-mail-2',
      threadId: 'demo-thread-2',
      from: 'Prof. Deshmukh (Classroom) <no-reply@classroom.google.com>',
      subject: 'New material: AI202 Mid-Sem Quiz 2 Syllabus & Practice Sheet',
      dateIso: offsetDate(-2, 11, 10).toISOString(),
      dateDisplay: '2 days ago · 11:10 AM',
      snippet:
        'Quiz 2 is scheduled for 10:30 AM covering Bayes Theorem, Random Variables, and Central Limit Theorem.',
      body: 'Quiz 2 is scheduled for 10:30 AM covering Bayes Theorem, Random Variables, and Central Limit Theorem. Closed book, scientific calculator allowed.',
    },
  ];

  const emailAnalyses: Record<string, EmailAnalysis> = {
    'demo-mail-1': {
      id: 'demo-mail-1',
      courseName: 'CS208 · Operating Systems Lab',
      summary: 'OS Lab viva for Batch B2 moved to Lab 302; bring signed lab journal.',
      category: 'announcement',
      actionRequired: true,
      hasEvent: true,
      eventTitle: 'CS208 OS Lab Viva (Lab 302)',
      startIso: labVivaStart.toISOString(),
      endIso: labVivaEnd.toISOString(),
      isAllDay: false,
      eventNotes: 'Topics: POSIX threads, semaphores, deadlock avoidance.',
    },
    'demo-mail-2': {
      id: 'demo-mail-2',
      courseName: 'AI202 · Probability & Statistical Inference',
      summary: 'Mid-Sem Quiz 2 covers Bayes Theorem, Random Variables, and CLT.',
      category: 'announcement',
      actionRequired: true,
      hasEvent: true,
      eventTitle: 'AI202 Mid-Sem Quiz 2',
      startIso: quizStart.toISOString(),
      endIso: quizEnd.toISOString(),
      isAllDay: false,
      eventNotes: 'Closed book; scientific calculator allowed.',
    },
  };

  const calendarEvents: CalendarEventItem[] = [
    {
      id: 'demo-cal-1',
      summary: 'CS204 Algorithms Lecture · Dynamic Programming',
      location: 'Room 405 · Main Block',
      startIso: offsetDate(0, 14, 0).toISOString(),
      endIso: offsetDate(0, 15, 0).toISOString(),
      isAllDay: false,
    },
    {
      id: 'demo-cal-2',
      summary: 'GATE DA Focus Block · Eigenvalues & SVD PYQs',
      description: 'Scheduled via Helios Study Planner',
      startIso: offsetDate(0, 19, 0).toISOString(),
      endIso: offsetDate(0, 20, 30).toISOString(),
      isAllDay: false,
    },
    {
      id: 'demo-cal-3',
      summary: 'CS208 Operating Systems Practical Lab',
      location: 'Systems Lab 302',
      startIso: offsetDate(1, 11, 0).toISOString(),
      endIso: offsetDate(1, 13, 0).toISOString(),
      isAllDay: false,
    },
  ];

  const quickTasks: QuickAcademicTask[] = [
    {
      id: 'demo-qtask-1',
      title: 'Plot dense vs. sparse runtime chart for Lab 6 report',
      courseName: 'CS204 · Data Structures & Algorithms',
      dueDateIso: offsetDate(1, 20, 0).toISOString(),
      hasDueTime: true,
      notes: 'Export Matplotlib PNG at 300dpi and append to benchmark PDF.',
      completed: false,
      createdAtIso: offsetDate(-1, 18, 0).toISOString(),
    },
    {
      id: 'demo-qtask-2',
      title: 'Verify signed OS Lab journal before viva',
      courseName: 'CS208 · Operating Systems Lab',
      dueDateIso: offsetDate(2, 12, 0).toISOString(),
      hasDueTime: true,
      completed: false,
      createdAtIso: offsetDate(-1, 19, 30).toISOString(),
    },
  ];

  // ---------- GATE CS & DA ----------
  // 4 chapters tracked; 2 due for spaced-repetition revision TODAY / overdue!
  const gateTopics: Record<string, GateTopicProgress> = {
    'da-linear-algebra': {
      topicId: 'da-linear-algebra',
      status: 'pyqs_solved',
      revisionStage: 2,
      completed: false,
      completedSubtopics: [
        'Vector Spaces, Subspaces, Linear Dependence & Independence',
        'Matrices, Determinants, Rank & Nullity Theorem',
        'Systems of Linear Equations & Gaussian Elimination',
        'Eigenvalues, Eigenvectors & Diagonalization',
        'LU Decomposition & Singular Value Decomposition (SVD · DA Focus)',
      ],
      notes: 'Watch out for rank-nullity edge cases on singular matrices.',
      nextRevisionIso: offsetDateIso(0), // DUE TODAY
      lastStudiedIso: offsetDateIso(-7),
    },
    'da-prob-stats': {
      topicId: 'da-prob-stats',
      status: 'studying',
      revisionStage: 1,
      completed: false,
      completedSubtopics: [
        'Counting, Axioms of Probability, Independent & Mutually Exclusive Events',
        'Conditional Probability, Total Probability & Bayes Theorem',
        'Random Variables (Discrete & Continuous), PMF, PDF & CDF',
        'Mean, Median, Mode, Standard Deviation, Expectation & Variance',
      ],
      notes: 'Practice conditional expectation and Bayes posterior traps.',
      nextRevisionIso: offsetDateIso(-1), // 1 DAY OVERDUE -> DUE TODAY
      lastStudiedIso: offsetDateIso(-4),
    },
    'shared-prog-ds': {
      topicId: 'shared-prog-ds',
      status: 'mastered',
      revisionStage: 3,
      completed: true,
      completedSubtopics: [
        'Programming in C & Python — Control Flow, Scoping & Functions',
        'Recursion, Call Stack & Pointers (C Focus)',
        'Arrays, Strings & Linked Lists (Singly, Doubly, Circular)',
        'Stacks & Queues (Expression Evaluation, Circular & Priority Queues)',
      ],
      notes: 'Solved 2016–2024 GATE CS PYQs with 88% accuracy.',
      nextRevisionIso: offsetDateIso(14),
      lastStudiedIso: offsetDateIso(-2),
    },
    'da-calculus-opt': {
      topicId: 'da-calculus-opt',
      status: 'studying',
      revisionStage: 1,
      completed: false,
      completedSubtopics: [
        'Functions of a Single Variable — Limits, Continuity & Differentiability',
        'Taylor & Maclaurin Series Expansions',
      ],
      notes: 'Next up: Hessian definiteness tests for multivariable extrema.',
      nextRevisionIso: offsetDateIso(5),
      lastStudiedIso: offsetDateIso(-2),
    },
  };

  const gateMistakes: GateMistakeEntry[] = [
    {
      id: 'demo-mistake-1',
      subject: 'Linear Algebra',
      topic: 'Eigenvalues & Symmetric Matrices',
      mistake: 'Assumed eigenvectors of a non-symmetric matrix with distinct eigenvalues are orthogonal.',
      formulaOrFix:
        'Distinct eigenvalues guarantee linear independence, NOT orthogonality. Orthogonality requires a real symmetric (or normal) matrix.',
      sourceTag: 'GATE DA 2024 PYQ',
      createdAtIso: offsetDate(-3, 21, 0).toISOString(),
    },
    {
      id: 'demo-mistake-2',
      subject: 'Probability & Statistics',
      topic: 'Poisson & Exponential Distributions',
      mistake: 'Confused rate parameter lambda with mean 1/lambda in exponential waiting time.',
      formulaOrFix: 'If X ~ Exp(λ), then PDF = λe^(-λx), E[X] = 1/λ, Var(X) = 1/λ².',
      sourceTag: 'GATE CS 2023 PYQ',
      createdAtIso: offsetDate(-5, 19, 15).toISOString(),
    },
  ];

  // ---------- OPPORTUNITIES & COUNTDOWNS ----------
  const registeredEvents: RegisteredEvent[] = [
    {
      id: 'demo-reg-techfest',
      title: 'IIT Bombay Techfest · AI Systems Hackathon',
      organizer: 'IIT Bombay Techfest',
      targetDateIso: offsetDateIso(9),
      category: 'ai_ds_challenge',
      notes: 'Team of 3 · Track: Applied ML & Edge Inference',
      isCustom: false,
    },
    {
      id: 'demo-reg-sih',
      title: 'Smart India Hackathon · Internal Campus Round',
      organizer: 'University Innovation Cell',
      targetDateIso: offsetDateIso(16),
      category: 'tech_hackathon',
      notes: 'Submit 6-slide architecture pitch deck 48h prior.',
      isCustom: true,
    },
  ];

  const publicOpportunities: Opportunity[] = [
    {
      id: 'demo-opp-1',
      title: 'IIT Bombay Techfest · AI Systems Hackathon',
      organizer: 'IIT Bombay Techfest',
      category: 'ai_ds_challenge',
      roleOrTrack: 'Applied ML & Data Systems',
      tier: 'National Flagship',
      locationMode: 'Mumbai · Hybrid',
      deadlineIso: offsetDateIso(5),
      deadlineDisplay: `Closes in 5 days`,
      eventDateIso: offsetDateIso(9),
      eventDateDisplay: `In 9 days`,
      eligibility: 'Undergraduate B.Tech / B.E. students (Teams of 2–4)',
      summary:
        '36-hour engineering hackathon focused on real-world ML pipelines, deterministic evaluation, and reproducible deployments.',
      prerequisites: {
        mustHaveSkills: ['Python', 'PyTorch / scikit-learn', 'REST APIs'],
        goodToKnow: ['FastAPI', 'Vector Retrieval', 'Docker'],
        prepTimeHint: '6–8 hrs prep',
        firstYearReadiness: 'Team Recommended',
        quickPrepTip: 'Prepare a clean evaluation harness before optimizing model hyperparameters.',
      },
      sourceName: 'Demo Sandbox Feed',
      sourceType: 'public_feed',
      relevanceScore: 95,
      relevanceTags: ['AI & Data Science', 'Mumbai'],
    },
    {
      id: 'demo-opp-2',
      title: 'Summer Research Internship · Applied NLP & Retrieval',
      organizer: 'IIT Gandhinagar · SRIP',
      category: 'internship',
      roleOrTrack: 'Undergraduate Research Intern',
      tier: 'Premier Institute',
      locationMode: 'On-Site / Stipend Provided',
      deadlineIso: offsetDateIso(14),
      deadlineDisplay: 'Closes in 14 days',
      eligibility: '2nd & 3rd Year B.Tech CS / AI / DS students',
      summary:
        '8-week faculty-mentored summer research fellowship building reliable evaluation benchmarks for retrieval-augmented systems.',
      prerequisites: {
        mustHaveSkills: ['Python', 'Linear Algebra', 'Probability'],
        goodToKnow: ['Hugging Face', 'LaTeX', 'Git'],
        prepTimeHint: '1 weekend for SOP + GitHub cleanup',
        firstYearReadiness: 'Stretch Goal',
        quickPrepTip: 'Link 2 well-documented GitHub repos with reproducible READMEs in your SOP.',
      },
      sourceName: 'Demo Sandbox Feed',
      sourceType: 'public_feed',
      relevanceScore: 92,
      relevanceTags: ['Research', 'AI & DS'],
    },
    {
      id: 'demo-opp-3',
      title: 'FinTech Product & Analytics Case Challenge',
      organizer: 'IIM Bangalore Vista',
      category: 'business_hackathon',
      roleOrTrack: 'Product Strategy & Data Analytics',
      tier: 'National Case Comp',
      locationMode: 'Online Prelims + Campus Finale',
      deadlineIso: offsetDateIso(11),
      deadlineDisplay: 'Closes in 11 days',
      eligibility: 'All undergraduate & postgraduate students',
      summary:
        'Design a student credit & micro-savings analytics product backed by cohort retention modeling.',
      prerequisites: {
        mustHaveSkills: ['SQL / Pandas', 'Structured Storytelling'],
        goodToKnow: ['Unit Economics', 'Cohort Analysis'],
        prepTimeHint: '4–5 hrs prep',
        firstYearReadiness: 'Beginner Friendly',
        quickPrepTip: 'Lead your slide deck with quantified user pain points and a crisp KPI tree.',
      },
      sourceName: 'Demo Sandbox Feed',
      sourceType: 'public_feed',
      relevanceScore: 84,
      relevanceTags: ['Analytics', 'Product'],
    },
  ];

  // ---------- FOCUS SESSIONS ----------
  const focusSessions: FocusSessionRecord[] = [
    {
      id: 'demo-focus-1',
      startedAtIso: offsetDate(0, 8, 30).toISOString(),
      completedAtIso: offsetDate(0, 9, 20).toISOString(),
      durationMinutes: 50,
      targetKind: 'assignment',
      targetId: 'demo-asgn-1',
      targetLabel: 'Lab 6: Dijkstra & Bellman-Ford Benchmark',
      dateKey: offsetDateIso(0),
    },
    {
      id: 'demo-focus-2',
      startedAtIso: offsetDate(-1, 19, 0).toISOString(),
      completedAtIso: offsetDate(-1, 19, 45).toISOString(),
      durationMinutes: 45,
      targetKind: 'gate',
      targetId: 'da-prob-stats',
      targetLabel: 'GATE DA · Bayes Theorem & Random Variables',
      dateKey: offsetDateIso(-1),
    },
    {
      id: 'demo-focus-3',
      startedAtIso: offsetDate(-2, 16, 15).toISOString(),
      completedAtIso: offsetDate(-2, 17, 5).toISOString(),
      durationMinutes: 50,
      targetKind: 'gate',
      targetId: 'da-linear-algebra',
      targetLabel: 'GATE DA · SVD & Eigenvalues PYQs',
      dateKey: offsetDateIso(-2),
    },
    {
      id: 'demo-focus-4',
      startedAtIso: offsetDate(-3, 10, 0).toISOString(),
      completedAtIso: offsetDate(-3, 10, 40).toISOString(),
      durationMinutes: 40,
      targetKind: 'assignment',
      targetId: 'demo-asgn-3',
      targetLabel: 'OS Lab 3 · Semaphore Synchronization',
      dateKey: offsetDateIso(-3),
    },
    {
      id: 'demo-focus-5',
      startedAtIso: offsetDate(-5, 20, 0).toISOString(),
      completedAtIso: offsetDate(-5, 20, 30).toISOString(),
      durationMinutes: 30,
      targetKind: 'custom',
      targetLabel: 'Hackathon Architecture Notes',
      dateKey: offsetDateIso(-5),
    },
  ];

  // ---------- FITNESS ----------
  const workouts: WorkoutRecord[] = [
    {
      id: 'demo-wkt-1',
      dateIso: offsetDateIso(0),
      title: 'Upper Body Push & Pull',
      primaryFormat: 'strength',
      durationMinutes: 48,
      notes: 'Clean progressive overload on incline dumbbell press.',
      createdAtIso: offsetDate(0, 7, 15).toISOString(),
      exercises: [
        {
          id: 'ex-1',
          name: 'Incline Dumbbell Press',
          format: 'strength',
          muscleGroup: 'chest',
          sets: [
            { reps: 10, weight: 20, unit: 'kg' },
            { reps: 10, weight: 22.5, unit: 'kg' },
            { reps: 8, weight: 22.5, unit: 'kg' },
          ],
        },
        {
          id: 'ex-2',
          name: 'Seated Cable Row',
          format: 'strength',
          muscleGroup: 'back',
          sets: [
            { reps: 12, weight: 45, unit: 'kg' },
            { reps: 10, weight: 50, unit: 'kg' },
            { reps: 10, weight: 50, unit: 'kg' },
          ],
        },
        {
          id: 'ex-3',
          name: 'Lateral Raises',
          format: 'strength',
          muscleGroup: 'shoulders',
          sets: [
            { reps: 14, weight: 7.5, unit: 'kg' },
            { reps: 14, weight: 7.5, unit: 'kg' },
          ],
        },
      ],
    },
    {
      id: 'demo-wkt-2',
      dateIso: offsetDateIso(-2),
      title: '5km Evening Tempo Run',
      primaryFormat: 'cardio',
      durationMinutes: 28,
      notes: 'Steady breathing along Marine Drive promenade.',
      createdAtIso: offsetDate(-2, 18, 30).toISOString(),
      exercises: [
        {
          id: 'ex-4',
          name: 'Outdoor Running',
          format: 'cardio',
          muscleGroup: 'cardio',
          distance: 5.1,
          distanceUnit: 'km',
          durationMinutes: 28,
          intensity: 'moderate',
        },
      ],
    },
    {
      id: 'demo-wkt-3',
      dateIso: offsetDateIso(-4),
      title: 'Lower Body Strength',
      primaryFormat: 'strength',
      durationMinutes: 52,
      createdAtIso: offsetDate(-4, 7, 30).toISOString(),
      exercises: [
        {
          id: 'ex-5',
          name: 'Barbell Back Squat',
          format: 'strength',
          muscleGroup: 'legs',
          sets: [
            { reps: 8, weight: 65, unit: 'kg' },
            { reps: 8, weight: 70, unit: 'kg' },
            { reps: 6, weight: 75, unit: 'kg' },
          ],
        },
        {
          id: 'ex-6',
          name: 'Romanian Deadlift',
          format: 'strength',
          muscleGroup: 'legs',
          sets: [
            { reps: 10, weight: 60, unit: 'kg' },
            { reps: 10, weight: 60, unit: 'kg' },
          ],
        },
      ],
    },
    {
      id: 'demo-wkt-4',
      dateIso: offsetDateIso(-6),
      title: 'Core & Posture Mobility',
      primaryFormat: 'bodyweight',
      durationMinutes: 22,
      createdAtIso: offsetDate(-6, 8, 0).toISOString(),
      exercises: [
        {
          id: 'ex-7',
          name: 'Forearm Plank',
          format: 'bodyweight',
          muscleGroup: 'core',
          setCount: 3,
          holdSeconds: 60,
        },
        {
          id: 'ex-8',
          name: 'Push-ups',
          format: 'bodyweight',
          muscleGroup: 'chest',
          setCount: 3,
          reps: 18,
        },
      ],
    },
  ];

  const bodyMeasurements: BodyMeasurementEntry[] = [
    {
      id: 'demo-bm-1',
      dateIso: offsetDateIso(-1),
      weightKg: 68.4,
      heightCm: 175,
      waistCm: 78,
      notes: 'Morning weigh-in',
      createdAtIso: offsetDate(-1, 7, 0).toISOString(),
    },
    {
      id: 'demo-bm-2',
      dateIso: offsetDateIso(-14),
      weightKg: 69.1,
      heightCm: 175,
      waistCm: 79,
      createdAtIso: offsetDate(-14, 7, 0).toISOString(),
    },
  ];

  // ---------- PERSONAL FINANCE ----------
  const financeBudgets: FinanceBudgetConfig = {
    monthlyBudget: 6000,
    categoryBudgets: {
      Food: 2200,
      Transportation: 1000,
      Education: 1500,
      Subscriptions: 800,
    },
    warningThresholdPct: 80,
    currencySymbol: '₹',
    updatedAtIso: nowIso,
  };

  const transactions: FinanceTransaction[] = [
    {
      id: 'demo-tx-1',
      amount: 7500,
      type: 'income',
      category: 'Allowance',
      dateIso: currentMonthDateIso(1),
      description: 'Monthly student stipend & family allowance',
      paymentMethod: 'Bank Transfer',
      isRecurring: true,
      createdAtIso: offsetDate(-8, 9, 0).toISOString(),
    },
    {
      id: 'demo-tx-2',
      amount: 1450,
      type: 'expense',
      category: 'Food',
      dateIso: currentMonthDateIso(2),
      description: 'Campus mess & weekday lunch card',
      paymentMethod: 'UPI',
      merchant: 'College Canteen',
      isRecurring: true,
      createdAtIso: offsetDate(-6, 13, 10).toISOString(),
    },
    {
      id: 'demo-tx-3',
      amount: 420,
      type: 'expense',
      category: 'Transportation',
      dateIso: currentMonthDateIso(3),
      description: 'Mumbai Local quarterly pass renewal share',
      paymentMethod: 'UPI',
      merchant: 'UTS Rail',
      isRecurring: true,
      createdAtIso: offsetDate(-5, 8, 45).toISOString(),
    },
    {
      id: 'demo-tx-4',
      amount: 1000,
      type: 'expense',
      category: 'Education',
      dateIso: currentMonthDateIso(5),
      description: 'NPTEL Probabilistic ML exam registration fee',
      paymentMethod: 'Card',
      merchant: 'NPTEL IIT Madras',
      createdAtIso: offsetDate(-4, 17, 20).toISOString(),
    },
    {
      id: 'demo-tx-5',
      amount: 349,
      type: 'expense',
      category: 'Subscriptions',
      dateIso: currentMonthDateIso(6),
      description: 'Cloud sandbox hosting & student domain',
      paymentMethod: 'Card',
      isRecurring: true,
      createdAtIso: offsetDate(-3, 12, 0).toISOString(),
    },
    {
      id: 'demo-tx-6',
      amount: 380,
      type: 'expense',
      category: 'Food',
      dateIso: currentMonthDateIso(9),
      description: 'Team dinner after hackathon dry run',
      paymentMethod: 'UPI',
      merchant: 'Cafe Madras',
      createdAtIso: offsetDate(-2, 20, 40).toISOString(),
    },
    {
      id: 'demo-tx-7',
      amount: 210,
      type: 'expense',
      category: 'Transportation',
      dateIso: currentMonthDateIso(11),
      description: 'Auto rickshaw & Metro commute to lab',
      paymentMethod: 'UPI',
      createdAtIso: offsetDate(-1, 18, 15).toISOString(),
    },
    {
      id: 'demo-tx-8',
      amount: 185,
      type: 'expense',
      category: 'Food',
      dateIso: offsetDateIso(0),
      description: 'Filter coffee & protein snack before focus block',
      paymentMethod: 'UPI',
      createdAtIso: offsetDate(0, 11, 30).toISOString(),
    },
  ];

  // ---------- UNIFIED GOALS (AUTO-LINKED + MILESTONES) ----------
  const goals: GoalRecord[] = [
    {
      id: 'demo-goal-1',
      title: 'Complete 4 workouts per week',
      domain: 'fitness',
      status: 'active',
      cadence: 'weekly',
      trackingMode: 'auto_linked',
      autoMetric: 'workouts_weekly',
      targetValue: 4,
      currentValue: 0,
      unit: 'workouts',
      milestones: [],
      notes: 'Auto-synced directly from Fitness logs — zero duplicate tracking.',
      createdAtIso: offsetDate(-14, 9, 0).toISOString(),
      updatedAtIso: nowIso,
    },
    {
      id: 'demo-goal-2',
      title: 'Log 10 deep focus sessions this month',
      domain: 'focus',
      status: 'active',
      cadence: 'monthly',
      trackingMode: 'auto_linked',
      autoMetric: 'focus_sessions_monthly',
      targetValue: 10,
      currentValue: 0,
      unit: 'sessions',
      milestones: [],
      notes: 'Auto-linked to timestamp-verified Pomodoro & Focus Engine sessions.',
      createdAtIso: offsetDate(-10, 9, 0).toISOString(),
      updatedAtIso: nowIso,
    },
    {
      id: 'demo-goal-3',
      title: 'Finish GATE Linear Algebra & Probability PYQ Pack',
      domain: 'gate',
      status: 'active',
      cadence: 'deadline',
      trackingMode: 'milestones',
      targetValue: 3,
      currentValue: 2,
      unit: 'milestones',
      targetDateIso: offsetDateIso(12),
      milestones: [
        { id: 'ms-1', title: 'Solve 2018–2024 Linear Algebra PYQs', done: true },
        { id: 'ms-2', title: 'Compile Bayes & Distributions formula sheet', done: true },
        { id: 'ms-3', title: 'Complete timed 45-min mixed mock set', done: false },
      ],
      notes: 'Keep spaced-repetition queue clear before Techfest week.',
      createdAtIso: offsetDate(-9, 10, 0).toISOString(),
      updatedAtIso: nowIso,
    },
  ];

  // ---------- CHESS INTELLIGENCE (VALID PLAYABLE PGNS) ----------
  const chessProfile: ChessProfileConfig = {
    username: 'aarav_tactics',
    countryCode: 'IN',
    profileUrl: 'https://www.chess.com/member/aarav_tactics',
    lastSyncedAtIso: offsetDate(-1, 21, 0).toISOString(),
    ratings: {
      rapid: { current: 1385, best: 1412, wins: 64, losses: 49, draws: 7 },
      blitz: { current: 1260, best: 1295, wins: 82, losses: 76, draws: 9 },
      bullet: { current: 1180, best: 1210, wins: 40, losses: 42, draws: 3 },
    },
    updatedAtIso: nowIso,
  };

  const chessGames: ChessGameRecord[] = [
    {
      id: 'demo-chess-1',
      source: 'chess_com',
      playedAtIso: offsetDate(-1, 21, 10).toISOString(),
      dateIso: offsetDateIso(-1),
      timeClass: 'rapid',
      timeControl: '600',
      rated: true,
      userColor: 'white',
      whitePlayer: 'aarav_tactics',
      blackPlayer: 'knight_rider99',
      whiteRating: 1385,
      blackRating: 1372,
      result: 'win',
      termination: 'checkmate',
      eco: 'C50',
      openingName: 'Italian Game: Giuoco Piano',
      pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "aarav_tactics"]\n[Black "knight_rider99"]\n[Result "1-0"]\n[ECO "C50"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O 12. Rfe1 c6 13. Ne4 Rb8 14. Nc5 b6 15. Nd3 Be6 16. Nde5 Qd6 17. Ng5 Bf5 18. Qf3 Bg6 19. Nxg6 hxg6 20. Qh3 1-0`,
      moveCount: 20,
      gameCount: 1,
      notes: 'Strong central break with d4 and kingside attack after Nxg6.',
      createdAtIso: offsetDate(-1, 21, 30).toISOString(),
      updatedAtIso: offsetDate(-1, 21, 30).toISOString(),
    },
    {
      id: 'demo-chess-2',
      source: 'chess_com',
      playedAtIso: offsetDate(-2, 22, 0).toISOString(),
      dateIso: offsetDateIso(-2),
      timeClass: 'rapid',
      timeControl: '600',
      rated: true,
      userColor: 'black',
      whitePlayer: 'sicilian_crusher',
      blackPlayer: 'aarav_tactics',
      whiteRating: 1398,
      blackRating: 1376,
      result: 'loss',
      termination: 'resigned',
      eco: 'B20',
      openingName: 'Sicilian Defense: Bowdler Attack',
      pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "sicilian_crusher"]\n[Black "aarav_tactics"]\n[Result "1-0"]\n[ECO "B20"]\n\n1. e4 c5 2. Bc4 e6 3. Nc3 Nc6 4. Nf3 Nf6 5. O-O d5 6. exd5 exd5 7. Re1+ Be7 8. Bb5 O-O 9. d4 Bg4 10. dxc5 Bxc5 11. Bg5 Qb6 12. Qd2 Ne4 13. Nxe4 dxe4 14. Rxe4 Bxf3 15. Bxc6 Bxe4 16. Bxe4 1-0`,
      moveCount: 16,
      gameCount: 1,
      notes: 'Missed the pin on the e-file around move 12 — review Sicilian development.',
      createdAtIso: offsetDate(-2, 22, 20).toISOString(),
      updatedAtIso: offsetDate(-2, 22, 20).toISOString(),
    },
    {
      id: 'demo-chess-3',
      source: 'chess_com',
      playedAtIso: offsetDate(-4, 21, 45).toISOString(),
      dateIso: offsetDateIso(-4),
      timeClass: 'rapid',
      timeControl: '600',
      rated: true,
      userColor: 'white',
      whitePlayer: 'aarav_tactics',
      blackPlayer: 'rook_endgame_in',
      whiteRating: 1384,
      blackRating: 1365,
      result: 'win',
      termination: 'resigned',
      eco: 'D30',
      openingName: "Queen's Gambit Declined",
      pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "aarav_tactics"]\n[Black "rook_endgame_in"]\n[Result "1-0"]\n[ECO "D30"]\n\n1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 13. dxe5 Nxe5 14. Nxe5 Qxe5 15. f4 Qe7 16. f5 1-0`,
      moveCount: 16,
      gameCount: 1,
      createdAtIso: offsetDate(-4, 22, 5).toISOString(),
      updatedAtIso: offsetDate(-4, 22, 5).toISOString(),
    },
    {
      id: 'demo-chess-4',
      source: 'pgn_import',
      playedAtIso: offsetDate(-6, 20, 15).toISOString(),
      dateIso: offsetDateIso(-6),
      timeClass: 'blitz',
      timeControl: '300',
      rated: true,
      userColor: 'black',
      whitePlayer: 'campus_club_07',
      blackPlayer: 'aarav_tactics',
      whiteRating: 1270,
      blackRating: 1260,
      result: 'draw',
      termination: 'agreement',
      eco: 'B12',
      openingName: 'Caro-Kann Defense: Advance Variation',
      pgn: `[Event "Campus Blitz"]\n[Site "Imported PGN"]\n[White "campus_club_07"]\n[Black "aarav_tactics"]\n[Result "1/2-1/2"]\n[ECO "B12"]\n\n1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 c5 6. c3 Nc6 7. O-O cxd4 8. cxd4 Nge7 9. Nc3 Bg4 10. Be3 Nf5 11. h3 Bxf3 12. Bxf3 Be7 1/2-1/2`,
      moveCount: 12,
      gameCount: 1,
      createdAtIso: offsetDate(-6, 20, 30).toISOString(),
      updatedAtIso: offsetDate(-6, 20, 30).toISOString(),
    },
  ];

  // ---------- READING LIBRARY ----------
  const books: BookRecord[] = [
    {
      id: 'demo-book-1',
      title: 'Deep Work: Rules for Focused Success in a Distracted World',
      author: 'Cal Newport',
      categories: ['Productivity', 'Focus'],
      totalPages: 296,
      currentPage: 164,
      status: 'reading',
      startedDateIso: offsetDateIso(-12),
      rating: 5,
      notes: 'Time-blocking deep work before checking notifications immediately improved GATE retention.',
      createdAtIso: offsetDate(-12, 22, 0).toISOString(),
      updatedAtIso: offsetDate(-1, 22, 30).toISOString(),
    },
    {
      id: 'demo-book-2',
      title: 'Atomic Habits',
      author: 'James Clear',
      categories: ['Habits', 'Self-Improvement'],
      totalPages: 320,
      currentPage: 320,
      status: 'completed',
      startedDateIso: offsetDateIso(-45),
      completedDateIso: offsetDateIso(-15),
      rating: 5,
      notes: 'Reduce friction for good habits (2-minute rule) and measure consistency without guilt streaks.',
      createdAtIso: offsetDate(-45, 21, 0).toISOString(),
      updatedAtIso: offsetDate(-15, 22, 0).toISOString(),
    },
    {
      id: 'demo-book-3',
      title: 'Designing Data-Intensive Applications',
      author: 'Martin Kleppmann',
      categories: ['Computer Science', 'Systems'],
      totalPages: 616,
      currentPage: 0,
      status: 'want_to_read',
      notes: 'Queued for summer break alongside distributed systems electives.',
      createdAtIso: offsetDate(-7, 15, 0).toISOString(),
      updatedAtIso: offsetDate(-7, 15, 0).toISOString(),
    },
  ];

  // ---------- PRIVATE JOURNAL (STRICTLY PRIVATE BY DEFAULT) ----------
  const journalEntries: JournalEntryRecord[] = [
    {
      id: 'demo-journal-1',
      dateIso: offsetDateIso(0),
      title: 'Finding a calmer cadence before mid-sem week',
      content:
        'Started the day with a 50-minute Dijkstra benchmark block before opening Slack or email. Having all assignments, GATE revisions, and workouts in one quiet view took away the usual morning scramble. Need to protect sleep tonight instead of over-polishing the graph plots.',
      mood: 'focused',
      highlight: 'Finished the binary-heap Dijkstra implementation cleanly on the first run.',
      gratitude: 'Grateful for a reliable study partner for the Techfest hackathon track.',
      challenge: 'Balancing OS Lab viva prep with two GATE revisions due today.',
      tags: ['midsem', 'focus', 'balance'],
      wordCount: 49,
      createdAtIso: offsetDate(0, 10, 15).toISOString(),
      updatedAtIso: offsetDate(0, 10, 15).toISOString(),
    },
    {
      id: 'demo-journal-2',
      dateIso: offsetDateIso(-3),
      title: 'Post-run clarity on hackathon architecture',
      content:
        'The 5km tempo run cleared my head after getting stuck on POSIX semaphore edge cases. Realized our hackathon prototype should prioritize deterministic data pipelines over flashy prompts. Keeping things simple and inspectable feels much better.',
      mood: 'calm',
      highlight: 'Paced 5.1 km smoothly and solved the producer-consumer race condition afterward.',
      gratitude: 'Evening sea breeze and good music on the walk back.',
      tags: ['running', 'hackathon', 'clarity'],
      wordCount: 38,
      createdAtIso: offsetDate(-3, 21, 15).toISOString(),
      updatedAtIso: offsetDate(-3, 21, 15).toISOString(),
    },
  ];

  return {
    studentProfile,
    heliosPrefs,
    courses,
    assignments,
    emails,
    emailAnalyses,
    calendarEvents,
    quickTasks,
    gateTopics,
    gateMistakes,
    registeredEvents,
    publicOpportunities,
    focusSessions,
    workouts,
    bodyMeasurements,
    financeBudgets,
    transactions,
    goals,
    chessProfile,
    chessGames,
    books,
    journalEntries,
  };
}
