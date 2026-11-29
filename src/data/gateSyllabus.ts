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
    label: 'Overlapping Chapters (CS + DA)',
    shortLabel: 'Overlap CS+DA',
    description: 'Chapters tested in BOTH GATE CS and GATE DA — finish once for double credit.',
  },
  cs: {
    label: 'GATE CS Chapters',
    shortLabel: 'GATE CS',
    description: 'Full GATE Computer Science syllabus (includes overlapping + CS-exclusive chapters).',
  },
  da: {
    label: 'GATE DA Chapters',
    shortLabel: 'GATE DA',
    description: 'Full GATE Data Science & AI syllabus (includes overlapping + DA-exclusive chapters).',
  },
};

export const GATE_SYLLABUS: GateTopicDef[] = [
  // 1. OVERLAPPING CHAPTERS (TESTED IN BOTH GATE CS & GATE DA)
  {
    id: 'shared-aptitude',
    subject: 'General Aptitude',
    title: 'Verbal, Quantitative, Analytical & Spatial Aptitude',
    track: 'shared',
    weightageTag: '15% Guaranteed · CS & DA',
    subtopics: 'Grammar & comprehension, ratios, percentages, data interpretation, logic puzzles, spatial reasoning',
    subtopicsList: [
      'Verbal Aptitude — Basic English Grammar, Tenses & Vocabulary',
      'Reading Comprehension, Narrative Sequencing & Inference',
      'Quantitative Aptitude — Data Interpretation (Graphs, Charts, Tables)',
      'Ratios, Percentages, Powers, Exponents & Logarithms',
      'Permutations, Combinations & Elementary Mensuration/Geometry',
      'Analytical Aptitude — Deduction, Induction, Analogy & Numerical Relations',
      'Spatial Aptitude — Translation, Rotation, Scaling, Mirroring & Paper Folding',
    ],
  },
  {
    id: 'da-linear-algebra',
    subject: 'Linear Algebra',
    title: 'Vector Spaces, Matrices, Systems of Equations, Eigenvalues & SVD',
    track: 'shared',
    weightageTag: '~4% CS / ~12% DA',
    subtopics: 'Vector spaces, rank, determinants, LU decomposition, eigenvalues, orthogonality, projections & SVD',
    subtopicsList: [
      'Vector Spaces, Subspaces, Linear Dependence & Independence',
      'Matrices, Determinants, Rank & Nullity Theorem',
      'Systems of Linear Equations & Gaussian Elimination',
      'Projection Matrix, Orthogonal Matrix & Idempotent/Partition Matrices',
      'Eigenvalues, Eigenvectors & Diagonalization',
      'Quadratic Forms, Positive Definiteness & Symmetric Matrices',
      'LU Decomposition & Singular Value Decomposition (SVD · DA Focus)',
    ],
  },
  {
    id: 'da-calculus-opt',
    subject: 'Calculus & Optimization',
    title: 'Limits, Continuity, Taylor Series, Derivatives & Optimization',
    track: 'shared',
    weightageTag: '~3% CS / ~8% DA',
    subtopics: 'Limits, continuity, differentiability, Taylor series, partial derivatives, maxima/minima & integrals',
    subtopicsList: [
      'Functions of a Single Variable — Limits, Continuity & Differentiability',
      'Mean Value Theorems (Rolle’s, Lagrange’s, Cauchy’s) & L’Hôpital’s Rule',
      'Taylor & Maclaurin Series Expansions',
      'Maxima, Minima & Single-Variable Optimization',
      'Partial Derivatives, Gradients & Hessian Conditions (DA Focus)',
      'Definite & Indefinite Integrals (CS Focus)',
    ],
  },
  {
    id: 'da-prob-stats',
    subject: 'Probability & Statistics',
    title: 'Counting, Bayes Theorem, Random Variables, Distributions & Testing',
    track: 'shared',
    weightageTag: '~4% CS / ~15% DA',
    subtopics: 'Conditional probability, Bayes theorem, discrete/continuous distributions, CLT & hypothesis testing',
    subtopicsList: [
      'Counting, Axioms of Probability, Independent & Mutually Exclusive Events',
      'Conditional Probability, Total Probability & Bayes Theorem',
      'Random Variables (Discrete & Continuous), PMF, PDF & CDF',
      'Mean, Median, Mode, Standard Deviation, Expectation & Variance',
      'Discrete Distributions — Uniform, Bernoulli, Binomial & Poisson',
      'Continuous Distributions — Uniform, Exponential, Normal, Standard Normal, t & Chi-Square',
      'Joint/Conditional Distributions, Covariance, Correlation & Central Limit Theorem',
      'Confidence Intervals & Hypothesis Testing (z-test, t-test, Chi-Square · DA Focus)',
    ],
  },
  {
    id: 'shared-prog-ds',
    subject: 'Programming & Data Structures',
    title: 'C & Python Programming, Recursion, Linear Structures, Trees & Hash Tables',
    track: 'shared',
    weightageTag: '~11% CS / ~14% DA',
    subtopics: 'C/Python basics, recursion, pointers, arrays, linked lists, stacks, queues, trees, heaps & hashing',
    subtopicsList: [
      'Programming in C & Python — Control Flow, Scoping & Functions',
      'Recursion, Call Stack & Pointers (C Focus)',
      'Arrays, Strings & Linked Lists (Singly, Doubly, Circular)',
      'Stacks & Queues (Expression Evaluation, Circular & Priority Queues)',
      'Trees, Binary Trees, Traversals & Binary Search Trees (BST)',
      'AVL Trees, Binary Heaps & Hash Tables (Collision Resolution)',
    ],
  },
  {
    id: 'shared-algorithms',
    subject: 'Algorithms',
    title: 'Asymptotics, Sorting, Divide & Conquer, Greedy, DP & Graph Algorithms',
    track: 'shared',
    weightageTag: '~8% CS / ~9% DA',
    subtopics: 'Asymptotic notation, recurrences, sorting/searching, greedy, DP, MST, shortest paths & graph traversals',
    subtopicsList: [
      'Asymptotic Worst-Case Time & Space Complexity & Recurrence Relations',
      'Searching & Sorting (Binary Search, Merge, Quick, Heap, Counting/Radix Sort)',
      'Divide & Conquer Algorithms (Master Theorem & Matrix Multiplication)',
      'Greedy Algorithms (Activity Selection, Huffman Coding, Fractional Knapsack)',
      'Dynamic Programming (0/1 Knapsack, LCS, Matrix Chain, Edit Distance)',
      'Graph Traversals (BFS, DFS), Topological Sort & Connected Components',
      'Shortest Paths (Dijkstra, Bellman-Ford, Floyd-Warshall) & MST (Prim’s, Kruskal’s)',
    ],
  },
  {
    id: 'shared-dbms',
    subject: 'Database Management Systems',
    title: 'ER Model, Relational Algebra, SQL, Normalization, Indexing & Warehousing',
    track: 'shared',
    weightageTag: '~8% CS / ~9% DA',
    subtopics: 'ER diagrams, relational algebra, SQL queries, normal forms, B/B+ trees, transactions & data warehousing',
    subtopicsList: [
      'ER-Model & Relational Model (Keys, Integrity Constraints)',
      'Relational Algebra & Tuple Relational Calculus',
      'SQL — Joins, Nested Subqueries, Aggregation & Views',
      'Functional Dependencies, Canonical Cover & Normalization (1NF–BCNF)',
      'File Organization, Indexing, B Trees & B+ Trees',
      'Transactions, ACID Properties, Concurrency Control & Serializability (CS Focus)',
      'Data Warehousing — Schema Modeling, Concept Hierarchies & Normalization (DA Focus)',
    ],
  },

  // 2. GATE CS EXCLUSIVE CHAPTERS
  {
    id: 'shared-eng-math',
    subject: 'Discrete Mathematics',
    title: 'Propositional & FOL Logic, Sets, Relations, Graph Theory & Combinatorics',
    track: 'cs',
    weightageTag: '~9% GATE CS',
    subtopics: 'Propositional & first-order logic, posets, lattices, groups, graph theory & combinatorics',
    subtopicsList: [
      'Propositional Logic & First-Order Predicate Logic (Quantifiers, Inference)',
      'Sets, Relations, Functions, Partial Orders (Posets) & Lattices',
      'Monoids, Groups & Algebraic Structures',
      'Graph Theory — Connectivity, Matching, Coloring, Planarity & Euler/Hamilton',
      'Combinatorics — Counting, Recurrence Relations & Generating Functions',
    ],
  },
  {
    id: 'cs-digital',
    subject: 'Digital Logic',
    title: 'Boolean Algebra, Combinational & Sequential Circuits, Number Systems',
    track: 'cs',
    weightageTag: '~6% GATE CS',
    subtopics: 'Boolean minimization, K-Maps, MUX/decoders, adders, flip-flops, counters & IEEE-754',
    subtopicsList: [
      'Boolean Algebra, Canonical Forms & Logic Gate Minimization (K-Maps)',
      'Combinational Circuits — MUX, Demux, Decoders, Encoders & Adders',
      'Sequential Circuits — Latches, Flip-Flops (SR, JK, D, T) & Excitation Tables',
      'Registers, Synchronous/Asynchronous Counters & Finite State Machines',
      'Number Representations — 2’s Complement, Fixed & Floating Point (IEEE-754)',
    ],
  },
  {
    id: 'cs-coa',
    subject: 'Computer Organization & Architecture',
    title: 'Machine Instructions, ALU, Pipelining, Cache Hierarchy & I/O Interfaces',
    track: 'cs',
    weightageTag: '~8% GATE CS',
    subtopics: 'Addressing modes, CPU control unit, instruction pipelining, cache mapping, AMAT & DMA',
    subtopicsList: [
      'Machine Instructions & Addressing Modes',
      'ALU, Data-Path & Control Unit (Hardwired & Microprogrammed)',
      'Instruction Pipelining, Speedup & Pipeline Hazards (Structural, Data, Control)',
      'Cache Memory — Direct, Associative, Set-Associative Mapping & AMAT',
      'Main Memory, Secondary Storage & I/O Interface (Interrupt & DMA Mode)',
    ],
  },
  {
    id: 'cs-toc',
    subject: 'Theory of Computation',
    title: 'Regular Languages, DFA/NFA, CFGs, Push-Down Automata, Turing Machines',
    track: 'cs',
    weightageTag: '~8% GATE CS',
    subtopics: 'Finite automata, pumping lemma, CFG/PDA, Turing machines, Chomsky hierarchy & undecidability',
    subtopicsList: [
      'Regular Expressions, DFA, NFA, Minimization & Equivalence',
      'Pumping Lemma, Myhill-Nerode Theorem & Closure Properties of Regular Languages',
      'Context-Free Grammars (CFG), Chomsky Normal Form & Push-Down Automata (PDA)',
      'Regular & Context-Free Decision Problems and Closure Properties',
      'Turing Machines, Recursive / Recursively Enumerable Languages & Undecidability',
    ],
  },
  {
    id: 'cs-compiler',
    subject: 'Compiler Design',
    title: 'Lexical Analysis, Parsing, Syntax-Directed Translation & Code Optimization',
    track: 'cs',
    weightageTag: '~5% GATE CS',
    subtopics: 'Lexical tokenization, LL(1)/LR parsers, SDD/SDT, runtime environments, 3-address code & liveness',
    subtopicsList: [
      'Lexical Analysis — Tokens, Patterns & Regular Expressions',
      'Top-Down Parsing — FIRST/FOLLOW Sets, LL(1) & Recursive Descent',
      'Bottom-Up Parsing — Shift-Reduce, LR(0), SLR(1), LALR(1) & CLR(1)',
      'Syntax-Directed Translation (SDD, S-Attributed & L-Attributed SDT)',
      'Runtime Environments, Activation Records & Static/Dynamic Scoping',
      'Intermediate Code (Three-Address Code, SSA) & Local Data-Flow Optimization',
    ],
  },
  {
    id: 'cs-os',
    subject: 'Operating Systems',
    title: 'Processes, Threads, CPU Scheduling, Synchronization, Deadlocks & Virtual Memory',
    track: 'cs',
    weightageTag: '~9% GATE CS',
    subtopics: 'System calls, scheduling, semaphores, Banker’s algorithm, paging, TLB & page replacement',
    subtopicsList: [
      'System Calls, Processes, Threads & Inter-Process Communication (IPC)',
      'CPU & I/O Scheduling Algorithms (FCFS, SJF, SRTF, Round Robin, Priority)',
      'Concurrency, Critical Section Problem & Synchronization (Semaphores, Mutex)',
      'Deadlocks — Necessary Conditions, Banker’s Algorithm & Recovery',
      'Main Memory Management, Paging, Multi-Level Paging & TLB',
      'Virtual Memory, Demand Paging, Page Replacement (FIFO, LRU, Optimal) & Disk Scheduling',
    ],
  },
  {
    id: 'cs-cn',
    subject: 'Computer Networks',
    title: 'OSI/TCP-IP, Data Link, IPv4 Subnetting, Routing & Congestion Control',
    track: 'cs',
    weightageTag: '~8% GATE CS',
    subtopics: 'Layering, framing, sliding window, CSMA/CD, CIDR subnetting, routing, TCP/UDP & DNS/HTTP',
    subtopicsList: [
      'OSI & TCP/IP Layering, Packet vs Circuit Switching & Transmission Delays',
      'Data Link Layer — Framing, CRC Error Detection, Ethernet & CSMA/CD',
      'Flow & Error Control — Stop-and-Wait, Go-Back-N & Selective Repeat',
      'Network Layer — IPv4, CIDR Subnetting, Fragmentation, ARP, ICMP & NAT',
      'Routing Algorithms — Distance Vector (RIP) & Link State (OSPF)',
      'Transport Layer — UDP, TCP 3-Way Handshake, Flow & Congestion Control',
      'Application Layer Protocols — DNS, HTTP, SMTP, POP & Basic Network Security',
    ],
  },

  // 3. GATE DA EXCLUSIVE CHAPTERS
  {
    id: 'da-ml',
    subject: 'Machine Learning — Supervised',
    title: 'Regression, Classification, Regularization, Trees, SVM & Neural Networks',
    track: 'da',
    weightageTag: '~14% GATE DA',
    subtopics: 'Linear/logistic regression, Ridge/Lasso, kNN, Naive Bayes, LDA, SVM, trees, bias-variance & MLP',
    subtopicsList: [
      'Simple & Multiple Linear Regression, Normal Equations & R² / MSE Metrics',
      'Ridge (L2) & Lasso (L1) Regression and Regularization',
      'Logistic Regression, Decision Boundaries & Evaluation Metrics (ROC-AUC, F1)',
      'k-Nearest Neighbours (kNN) & Naive Bayes Classifier',
      'Linear Discriminant Analysis (LDA) & Support Vector Machines (SVM, Kernels)',
      'Decision Trees (ID3/CART, Entropy, Gini) & Bias-Variance Tradeoff',
      'Cross-Validation (LOOCV, k-Fold) & Multi-Layer Perceptron (Feed-Forward NN)',
    ],
  },
  {
    id: 'da-ml-unsupervised',
    subject: 'Machine Learning — Unsupervised',
    title: 'Clustering (k-Means, Hierarchical) & Dimensionality Reduction (PCA)',
    track: 'da',
    weightageTag: '~6% GATE DA',
    subtopics: 'k-Means, k-Medoids, hierarchical clustering, linkage criteria & Principal Component Analysis (PCA)',
    subtopicsList: [
      'Partition Clustering — k-Means, k-Medoids & Elbow/Silhouette Evaluation',
      'Hierarchical Clustering — Agglomerative (Bottom-Up) & Divisive (Top-Down)',
      'Linkage Criteria (Single, Complete, Average) & Dendrograms',
      'Principal Component Analysis (PCA) — Covariance Matrix & Variance Explained',
    ],
  },
  {
    id: 'da-ai',
    subject: 'Artificial Intelligence — Search & Logic',
    title: 'Informed/Uninformed Search, Adversarial Search & Logic Reasoning',
    track: 'da',
    weightageTag: '~7% GATE DA',
    subtopics: 'BFS, DFS, UCS, A* admissibility, minimax, alpha-beta pruning, propositional & predicate logic',
    subtopicsList: [
      'Uninformed Search — BFS, DFS, Uniform Cost Search & Iterative Deepening',
      'Informed Search — Greedy Best-First, A* Search, Admissibility & Consistency',
      'Adversarial Search — Game Trees, Minimax & Alpha-Beta Pruning',
      'Propositional Logic — Syntax, Semantics, Entailment & Resolution',
      'Predicate (First-Order) Logic — Unification, Forward/Backward Chaining',
    ],
  },
  {
    id: 'da-ai-uncertainty',
    subject: 'Artificial Intelligence — Uncertainty & Bayes Nets',
    title: 'Conditional Independence, Bayesian Networks & Exact/Approximate Inference',
    track: 'da',
    weightageTag: '~5% GATE DA',
    subtopics: 'Conditional independence, D-separation, Bayesian networks, variable elimination & sampling',
    subtopicsList: [
      'Reasoning Under Uncertainty & Conditional Independence',
      'Bayesian Networks — Representation, Factorization & D-Separation',
      'Exact Inference — Enumeration & Variable Elimination Algorithm',
      'Approximate Inference — Prior/Rejection Sampling, Likelihood Weighting & MCMC',
    ],
  },
];

export type GatePaperListFilter = 'shared' | 'cs' | 'da';

/**
 * Returns chapters for one of the 3 dedicated lists:
 * - 'shared': Overlapping chapters tested in BOTH GATE CS & GATE DA
 * - 'cs': Complete GATE CS syllabus (Overlapping + CS exclusive)
 * - 'da': Complete GATE DA syllabus (Overlapping + DA exclusive)
 */
export function getChaptersForPaperList(list: GatePaperListFilter): GateTopicDef[] {
  if (list === 'shared') {
    return GATE_SYLLABUS.filter((t) => t.track === 'shared');
  }
  if (list === 'cs') {
    return GATE_SYLLABUS.filter((t) => t.track === 'shared' || t.track === 'cs');
  }
  return GATE_SYLLABUS.filter((t) => t.track === 'shared' || t.track === 'da');
}

export function isTopicCompleted(progress?: GateTopicProgress): boolean {
  if (!progress) return false;
  if (typeof progress.completed === 'boolean') return progress.completed;
  return progress.status === 'mastered';
}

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
  const preserved: Pick<GateTopicProgress, 'completedSubtopics' | 'notes'> = {
    ...(current?.completedSubtopics ? { completedSubtopics: current.completedSubtopics } : {}),
    ...(current?.notes !== undefined ? { notes: current.notes } : {}),
  };

  if (newStatus === 'todo') {
    return {
      ...preserved,
      topicId,
      status: 'todo',
      completed: false,
      revisionStage: 0,
    };
  }
  if (newStatus === 'mastered') {
    return {
      ...preserved,
      topicId,
      status: 'mastered',
      completed: true,
      revisionStage: 3,
      lastStudiedIso: todayIso,
      nextRevisionIso: addDaysIso(now, 21),
    };
  }
  if (newStatus === 'studying') {
    return {
      ...preserved,
      topicId,
      status: 'studying',
      completed: false,
      revisionStage: 1,
      lastStudiedIso: todayIso,
      nextRevisionIso: addDaysIso(now, 3),
    };
  }
  // pyqs_solved -> jump to +7 days (or +21 if already passed stage 2)
  const stage = current && current.revisionStage >= 2 ? 3 : 2;
  const days = SPACED_REP_DAYS[stage];
  return {
    ...preserved,
    topicId,
    status: 'pyqs_solved',
    completed: Boolean(current?.completed),
    revisionStage: stage,
    lastStudiedIso: todayIso,
    nextRevisionIso: addDaysIso(now, days),
  };
}

export function toggleTopicCompletedProgress(
  topicId: string,
  current?: GateTopicProgress,
  now = new Date()
): GateTopicProgress {
  const currentlyCompleted = isTopicCompleted(current);
  const nextCompleted = !currentlyCompleted;
  const todayIso = getTodayIso(now);
  const preserved: Pick<GateTopicProgress, 'completedSubtopics' | 'notes'> = {
    ...(current?.completedSubtopics ? { completedSubtopics: current.completedSubtopics } : {}),
    ...(current?.notes !== undefined ? { notes: current.notes } : {}),
  };

  if (nextCompleted) {
    return {
      ...preserved,
      topicId,
      status: 'mastered',
      completed: true,
      revisionStage: Math.max(current?.revisionStage || 0, 3),
      lastStudiedIso: todayIso,
      nextRevisionIso: addDaysIso(now, 21),
    };
  }

  // Unchecking completed moves it back to studying (if subtopics or progress exist) or todo
  const hasSubtopicWork = (current?.completedSubtopics?.length || 0) > 0;
  return {
    ...preserved,
    topicId,
    status: hasSubtopicWork ? 'studying' : 'todo',
    completed: false,
    revisionStage: hasSubtopicWork ? 1 : 0,
    ...(hasSubtopicWork
      ? { lastStudiedIso: todayIso, nextRevisionIso: addDaysIso(now, 3) }
      : {}),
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
