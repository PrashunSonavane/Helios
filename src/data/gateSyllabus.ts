import type { GateTopicDef, GateTopicProgress, GateTopicStatus, GateTrack } from '../types/workspace';

export const GATE_TARGET_EXAMS = [
  {
    id: 'gate-2029',
    label: 'GATE 2029',
    subtitle: '1st Eligible Attempt · 3rd Year B.Tech',
    targetDateIso: '2029-02-03',
  },
  {
    id: 'gate-2030',
    label: 'GATE 2030',
    subtitle: 'Final Attempt · 4th Year B.Tech',
    targetDateIso: '2030-02-02',
  },
] as const;

export const GATE_TRACK_META: Record<
  GateTrack,
  { label: string; description: string; shortLabel: string }
> = {
  shared: {
    label: 'Shared High-ROI Core',
    shortLabel: 'Shared Core',
    description: 'Counts in BOTH GATE CS & GATE DA — highest return on every hour studied.',
  },
  cs: {
    label: 'GATE CS Core',
    shortLabel: 'GATE CS',
    description: 'Systems, hardware, formal languages, and core computer science subjects.',
  },
  da: {
    label: 'GATE DA Core',
    shortLabel: 'GATE DA',
    description: 'Probability, linear algebra, optimization, machine learning, and AI.',
  },
};

export const GATE_SYLLABUS: GateTopicDef[] = [
  // 1. SHARED HIGH-ROI CORE (CS + DA)
  {
    id: 'shared-aptitude',
    subject: 'General Aptitude',
    title: 'Quantitative, Verbal, Analytical & Spatial Aptitude',
    track: 'shared',
    weightageTag: '15% Guaranteed · CS & DA',
    subtopics: 'Percentages, ratios, probability puzzles, syllogisms, grammar, data interpretation',
  },
  {
    id: 'shared-eng-math',
    subject: 'Engineering Mathematics',
    title: 'Discrete Mathematics, Logic, Sets, Relations & Graph Theory',
    track: 'shared',
    weightageTag: '~13% CS · Core Foundation',
    subtopics: 'Propositional & FOL logic, posets, lattices, combinatorics, recurrences, graph coloring & connectivity',
  },
  {
    id: 'shared-prog-ds',
    subject: 'Programming & Data Structures',
    title: 'C & Python Programming, Recursion, Arrays, Linked Lists, Stacks, Queues & Trees',
    track: 'shared',
    weightageTag: '~11% CS / ~14% DA',
    subtopics: 'Pointers, recursion trees, BST, AVL, heaps, hash tables, Python data structures',
  },
  {
    id: 'shared-algorithms',
    subject: 'Algorithms',
    title: 'Asymptotics, Divide & Conquer, Greedy, Dynamic Programming & Graph Algorithms',
    track: 'shared',
    weightageTag: '~8% CS / ~9% DA',
    subtopics: 'Master theorem, sorting/searching, MST, Dijkstra, Bellman-Ford, topological sort, NP-completeness',
  },
  {
    id: 'shared-dbms',
    subject: 'Database Management Systems',
    title: 'ER Model, Relational Algebra, SQL, Normalization, Indexing & Transactions',
    track: 'shared',
    weightageTag: '~8% CS / ~9% DA',
    subtopics: 'Functional dependencies, BCNF/3NF, SQL joins & subqueries, B/B+ trees, ACID & serializability',
  },

  // 2. GATE CS CORE
  {
    id: 'cs-os',
    subject: 'Operating Systems',
    title: 'Processes, Threads, CPU Scheduling, Synchronization, Deadlocks & Virtual Memory',
    track: 'cs',
    weightageTag: '~9% GATE CS',
    subtopics: 'Semaphores, Banker’s algorithm, paging, segmentation, TLB, page replacement, disk scheduling',
  },
  {
    id: 'cs-cn',
    subject: 'Computer Networks',
    title: 'OSI/TCP-IP, Switching, Framing, IPv4 Subnetting, Routing & Congestion Control',
    track: 'cs',
    weightageTag: '~8% GATE CS',
    subtopics: 'Sliding window, CSMA/CD, CIDR subnetting, Distance Vector/Link State, TCP/UDP, DNS/HTTP',
  },
  {
    id: 'cs-coa',
    subject: 'Computer Organization & Architecture',
    title: 'Instruction Sets, ALU, Pipelining, Cache Hierarchy & I/O Interfaces',
    track: 'cs',
    weightageTag: '~8% GATE CS',
    subtopics: 'Addressing modes, IEEE 754 floating point, pipeline hazards, cache mapping & AMAT, DMA',
  },
  {
    id: 'cs-digital',
    subject: 'Digital Logic',
    title: 'Boolean Algebra, K-Maps, Combinational & Sequential Circuits, Number Systems',
    track: 'cs',
    weightageTag: '~6% GATE CS',
    subtopics: 'Minimization, MUX/decoders, adders, flip-flops, counters, finite state machines, 2’s complement',
  },
  {
    id: 'cs-toc',
    subject: 'Theory of Computation',
    title: 'Regular Languages, DFA/NFA, Context-Free Grammars, PDA, Turing Machines & Decidability',
    track: 'cs',
    weightageTag: '~8% GATE CS',
    subtopics: 'Pumping lemma, Myhill-Nerode, closure properties, Chomsky hierarchy, halting problem & reductions',
  },
  {
    id: 'cs-compiler',
    subject: 'Compiler Design',
    title: 'Lexical Analysis, LL/LR Parsing, Syntax-Directed Translation & Intermediate Code',
    track: 'cs',
    weightageTag: '~5% GATE CS',
    subtopics: 'FIRST/FOLLOW sets, LL(1), SLR/CLR/LALR, SDD/SDT, three-address code, basic blocks & liveness',
  },

  // 3. GATE DA CORE
  {
    id: 'da-prob-stats',
    subject: 'Probability & Statistics',
    title: 'Conditional Probability, Bayes Theorem, Distributions, Expectations & Hypothesis Testing',
    track: 'da',
    weightageTag: '~15% GATE DA',
    subtopics: 'Random variables, Binomial/Poisson/Normal/Exponential, CLT, MLE, z/t/chi-square tests',
  },
  {
    id: 'da-linear-algebra',
    subject: 'Linear Algebra',
    title: 'Vector Spaces, Matrices, Rank, Systems of Equations, Eigenvalues, PCA & SVD',
    track: 'da',
    weightageTag: '~12% GATE DA',
    subtopics: 'Orthogonality, projections, determinant, positive definiteness, LU/QR/SVD decompositions',
  },
  {
    id: 'da-calculus-opt',
    subject: 'Calculus & Optimization',
    title: 'Limits, Continuity, Taylor Series, Gradients, Convexity & Single-Variable Optimization',
    track: 'da',
    weightageTag: '~8% GATE DA',
    subtopics: 'Partial derivatives, maxima/minima, Hessian conditions, gradient descent fundamentals',
  },
  {
    id: 'da-ml',
    subject: 'Machine Learning',
    title: 'Supervised & Unsupervised Learning, Regularization, Trees, SVM, PCA & Neural Nets',
    track: 'da',
    weightageTag: '~18% GATE DA',
    subtopics: 'Linear/logistic regression, Ridge/Lasso, bias-variance tradeoff, kNN, Naive Bayes, K-means, MLP',
  },
  {
    id: 'da-ai',
    subject: 'Artificial Intelligence',
    title: 'Informed/Uninformed Search, Adversarial Search, Propositional/Predicate Logic & Bayes Nets',
    track: 'da',
    weightageTag: '~10% GATE DA',
    subtopics: 'BFS/DFS/UCS/A* admissibility, minimax & alpha-beta pruning, resolution, variable elimination',
  },
];

// Spaced repetition intervals: Stage 1 = +3 days, Stage 2 = +7 days, Stage 3 = +21 days
export const SPACED_REP_DAYS = [0, 3, 7, 21] as const;

export function addDaysIso(baseDate: Date, days: number): string {
  const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIso(now = new Date()): string {
  return addDaysIso(now, 0);
}

export function getDaysUntilDate(targetDateIso: string, now = new Date()): number {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const parts = targetDateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return 0;
  const targetStart = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  return Math.round((targetStart - todayStart) / (24 * 60 * 60 * 1000));
}

export function computeNextProgressForStatus(
  topicId: string,
  newStatus: GateTopicStatus,
  current?: GateTopicProgress,
  now = new Date()
): GateTopicProgress {
  const todayIso = getTodayIso(now);
  if (newStatus === 'todo') {
    return {
      topicId,
      status: 'todo',
      revisionStage: 0,
    };
  }
  if (newStatus === 'mastered') {
    return {
      topicId,
      status: 'mastered',
      revisionStage: 3,
      lastStudiedIso: todayIso,
      nextRevisionIso: addDaysIso(now, 21),
    };
  }
  if (newStatus === 'studying') {
    return {
      topicId,
      status: 'studying',
      revisionStage: 1,
      lastStudiedIso: todayIso,
      nextRevisionIso: addDaysIso(now, 3),
    };
  }
  // pyqs_solved -> jump to +7 days (or +21 if already passed stage 2)
  const stage = current && current.revisionStage >= 2 ? 3 : 2;
  const days = SPACED_REP_DAYS[stage];
  return {
    topicId,
    status: 'pyqs_solved',
    revisionStage: stage,
    lastStudiedIso: todayIso,
    nextRevisionIso: addDaysIso(now, days),
  };
}

export function advanceSpacedRepetition(
  current: GateTopicProgress,
  now = new Date()
): GateTopicProgress {
  const nextStage = Math.min(3, (current.revisionStage || 0) + 1);
  const days = SPACED_REP_DAYS[nextStage];
  return {
    ...current,
    revisionStage: nextStage,
    lastStudiedIso: getTodayIso(now),
    nextRevisionIso: addDaysIso(now, days),
  };
}

export function getTopicsDueForRevision(
  progressMap: Record<string, GateTopicProgress>,
  now = new Date()
): Array<{ topic: GateTopicDef; progress: GateTopicProgress; daysOverdue: number }> {
  const todayIso = getTodayIso(now);
  const due: Array<{ topic: GateTopicDef; progress: GateTopicProgress; daysOverdue: number }> = [];

  for (const topic of GATE_SYLLABUS) {
    const prog = progressMap[topic.id];
    if (!prog || prog.status === 'todo' || !prog.nextRevisionIso) continue;
    if (prog.nextRevisionIso <= todayIso) {
      const daysUntil = getDaysUntilDate(prog.nextRevisionIso, now);
      due.push({
        topic,
        progress: prog,
        daysOverdue: Math.abs(Math.min(0, daysUntil)),
      });
    }
  }

  return due.sort((a, b) => b.daysOverdue - a.daysOverdue);
}
