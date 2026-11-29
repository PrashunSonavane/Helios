import { getJsonBody, sendJson, type ApiRequest, type ApiResponse } from './aiHandlers.js';

interface DevpostHackathon {
  id: number;
  title?: string;
  displayed_location?: { location?: string };
  open_state?: string;
  url?: string;
  time_left_to_submission?: string;
  submission_period_dates?: string;
  themes?: Array<{ name?: string }>;
  prize_amount?: string;
  organization_name?: string;
}

interface SimplifyListing {
  id?: string;
  title?: string;
  company_name?: string;
  category?: string;
  active?: boolean;
  is_visible?: boolean;
  terms?: string[];
  date_posted?: number;
  url?: string;
  locations?: string[];
  degrees?: string[];
}

export interface PublicOpportunityItem {
  id: string;
  title: string;
  organizer: string;
  category: 'tech_hackathon' | 'business_hackathon' | 'ai_ds_challenge' | 'internship';
  roleOrTrack?: string;
  tier: string;
  locationMode: string;
  deadlineIso: string | null;
  deadlineDisplay: string;
  eventDateIso?: string | null;
  eventDateDisplay?: string;
  eligibility: string;
  summary: string;
  sourceUrl?: string;
  sourceName: string;
  sourceType: 'public_feed';
  relevanceScore: number;
  relevanceTags: string[];
  prerequisites: {
    mustHaveSkills: string[];
    goodToKnow: string[];
    prepTimeHint: string;
    firstYearReadiness: 'Beginner Friendly' | 'Team Recommended' | 'Stretch Goal';
    quickPrepTip: string;
  };
}

function parseEndDateFromRange(rangeStr?: string): string | null {
  if (!rangeStr) return null;
  // Example: "Oct 30 - Dec 04, 2026" or "Nov 15, 2026 - Jan 10, 2027"
  const parts = rangeStr.split(/\s*-\s*/);
  const candidate = (parts[parts.length - 1] || '').trim();
  if (!candidate) return null;
  const parsed = new Date(candidate);
  if (isNaN(parsed.getTime())) return null;
  const yyyy = parsed.getFullYear();
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function stripHtml(str?: string): string {
  return (str || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function safeHttpUrl(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 5500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'KairoStudentRadar/1.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDevpostHackathons(): Promise<PublicOpportunityItem[]> {
  const [recentData, aiData] = await Promise.all([
    fetchJsonWithTimeout<{ hackathons?: DevpostHackathon[] }>(
      'https://devpost.com/api/hackathons?status[]=open&status[]=upcoming&order_by=recently-added&page=1'
    ),
    fetchJsonWithTimeout<{ hackathons?: DevpostHackathon[] }>(
      'https://devpost.com/api/hackathons?status[]=open&status[]=upcoming&search=AI&page=1'
    ),
  ]);

  const combined = [...(aiData?.hackathons || []), ...(recentData?.hackathons || [])];
  const seen = new Set<number>();
  const results: PublicOpportunityItem[] = [];

  for (const h of combined) {
    if (!h?.id || seen.has(h.id)) continue;
    seen.add(h.id);

    const url = safeHttpUrl(h.url);
    if (!url) continue;

    const themeNames = (h.themes || []).map((t) => t.name || '').filter(Boolean);
    const themeHaystack = `${h.title || ''} ${themeNames.join(' ')}`.toLowerCase();
    const isAiDs =
      /ai|machine learning|ml|data|llm|agent|vision|nlp|deep learning|analytics|genai/i.test(
        themeHaystack
      );
    const isBusiness =
      /business|fintech|startup|entrepreneur|finance|case|product|marketing/i.test(themeHaystack);
    const isBeginner = /beginner|student|open ended|education|social good/i.test(themeHaystack);

    const category: PublicOpportunityItem['category'] = isAiDs
      ? 'ai_ds_challenge'
      : isBusiness
      ? 'business_hackathon'
      : 'tech_hackathon';

    const deadlineIso = parseEndDateFromRange(h.submission_period_dates);
    const prizeClean = stripHtml(h.prize_amount);
    const location = h.displayed_location?.location || 'Online';

    let relevanceScore = 72;
    const relevanceTags: string[] = ['Devpost Live'];
    if (isAiDs) {
      relevanceScore += 15;
      relevanceTags.push('AI & DS Track');
    }
    if (isBeginner) {
      relevanceScore += 10;
      relevanceTags.push('1st-Year Eligible');
    }
    if (/online/i.test(location)) {
      relevanceScore += 4;
      relevanceTags.push('Remote / Online');
    }

    const firstYearReadiness: PublicOpportunityItem['prerequisites']['firstYearReadiness'] =
      isBeginner ? 'Beginner Friendly' : isAiDs ? 'Team Recommended' : 'Team Recommended';

    results.push({
      id: `devpost-${h.id}`,
      title: String(h.title || 'Devpost Hackathon').slice(0, 180),
      organizer: String(h.organization_name || 'Devpost Partner').slice(0, 120),
      category,
      roleOrTrack: themeNames.slice(0, 2).join(' · ') || (isAiDs ? 'AI & ML Build' : 'Open Build'),
      tier: /google|microsoft|aws|amazon|meta|nvidia|ibm|adobe|intel|stanford|mit/i.test(
        h.organization_name || ''
      )
        ? 'Global Organization'
        : 'Global Hackathon',
      locationMode: location,
      deadlineIso,
      deadlineDisplay:
        h.time_left_to_submission || h.submission_period_dates || 'Open Now',
      eventDateIso: deadlineIso,
      eventDateDisplay: h.submission_period_dates || undefined,
      eligibility: isBeginner
        ? 'Open to students & 1st-year beginners worldwide'
        : 'Open to university undergraduates & builders',
      summary: `${h.submission_period_dates ? `Window: ${h.submission_period_dates}. ` : ''}${
        prizeClean ? `Prizes: ${prizeClean}. ` : ''
      }${themeNames.length > 0 ? `Themes: ${themeNames.slice(0, 4).join(', ')}.` : 'Open innovation hackathon hosted on Devpost.'}`,
      sourceUrl: url,
      sourceName: 'Devpost Public API',
      sourceType: 'public_feed',
      relevanceScore: Math.min(99, relevanceScore),
      relevanceTags,
      prerequisites: isAiDs
        ? {
            mustHaveSkills: [
              'Python basics & REST API calls',
              'Intro Pandas / prompt engineering or ML workflow',
              'Git & GitHub repository setup',
              '2-minute demo video + README storytelling',
            ],
            goodToKnow: ['FastAPI or Streamlit quick prototype', 'Basic vector/LLM workflows'],
            prepTimeHint: 'Weekend sprint (8-12 hrs)',
            firstYearReadiness,
            quickPrepTip:
              'Ship a tight, working AI prototype with a clean 2-minute demo video — execution beats complexity, Boss.',
          }
        : {
            mustHaveSkills: [
              'HTML/CSS/JS or Python fundamentals',
              'Git & GitHub team collaboration',
              'Problem framing & clean pitch slides',
            ],
            goodToKnow: ['React or Streamlit rapid UI', 'Deploying a live preview link'],
            prepTimeHint: 'Weekend sprint (6-10 hrs)',
            firstYearReadiness,
            quickPrepTip:
              'Team up with 2-3 peers from Mumbai and focus on one crisp real-world pain point, Boss.',
          },
    });

    if (results.length >= 12) break;
  }

  return results;
}

async function fetchSimplifyInternships(): Promise<PublicOpportunityItem[]> {
  const listings = await fetchJsonWithTimeout<SimplifyListing[]>(
    'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json',
    6500
  );
  if (!Array.isArray(listings)) return [];

  const relevant = listings
    .filter((item) => {
      if (!item?.active || !item?.is_visible || !item?.url || !item?.title) return false;
      const hay = `${item.title} ${item.category || ''} ${(item.locations || []).join(' ')}`.toLowerCase();
      return /ai|machine learning|data|software|research|analytics|freshman|first year|undergrad|developer/i.test(
        hay
      );
    })
    .sort((a, b) => (b.date_posted || 0) - (a.date_posted || 0));

  const picked: PublicOpportunityItem[] = [];
  const seenCompanyTitle = new Set<string>();

  for (const item of relevant) {
    const url = safeHttpUrl(item.url);
    if (!url) continue;
    const key = `${item.company_name || ''}:${item.title || ''}`.toLowerCase();
    if (seenCompanyTitle.has(key)) continue;
    seenCompanyTitle.add(key);

    const hay = `${item.title} ${item.category || ''}`.toLowerCase();
    const isAiDs = /ai|machine learning|ml|data|analytics|research/i.test(hay);
    const isFreshman = /freshman|first year|step|explore|discover|undergrad|early/i.test(hay);
    const locations = (item.locations || []).slice(0, 2).join(', ') || 'Multiple Locations';
    const isRemoteOrIndia = /remote|india|mumbai|bengaluru|bangalore|hyderabad|pune/i.test(locations);

    const relevanceTags: string[] = ['Open-Source Feed'];
    let score = 70;
    if (isAiDs) {
      score += 14;
      relevanceTags.push('AI & DS Track');
    }
    if (isFreshman) {
      score += 12;
      relevanceTags.push('1st-Year Friendly');
    }
    if (isRemoteOrIndia) {
      score += 8;
      relevanceTags.push('India / Remote');
    }

    const postedDate = item.date_posted
      ? new Date(item.date_posted * 1000).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        })
      : 'Recently posted';

    picked.push({
      id: `simplify-${String(item.id || picked.length).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`,
      title: String(item.title).slice(0, 180),
      organizer: String(item.company_name || 'Tech Organization').slice(0, 120),
      category: 'internship',
      roleOrTrack: `${item.category || 'Engineering'} · ${(item.terms || ['Upcoming Term'])[0]}`,
      tier: 'Industry & Startup',
      locationMode: locations,
      deadlineIso: null,
      deadlineDisplay: `Rolling · Posted ${postedDate}`,
      eligibility:
        (item.degrees || []).length > 0
          ? `${item.degrees?.join(' / ')} students`
          : 'B.Tech / Undergraduate STEM students',
      summary: `Active internship listing at ${item.company_name || 'company'} (${locations}) for ${(item.terms || ['Upcoming Term']).join(', ')}. Sourced live from the open-source SimplifyJobs internship feed.`,
      sourceUrl: url,
      sourceName: 'SimplifyJobs Open Feed',
      sourceType: 'public_feed',
      relevanceScore: Math.min(97, score),
      relevanceTags,
      prerequisites: isAiDs
        ? {
            mustHaveSkills: [
              'Python, NumPy, Pandas & SQL fundamentals',
              'Basic Probability, Statistics & Linear Algebra',
              'Data Structures & Algorithms (arrays, hashmaps, trees)',
              '1-2 clean GitHub AI/DS mini-projects',
            ],
            goodToKnow: ['Scikit-learn / PyTorch basics', 'Kaggle notebook portfolio'],
            prepTimeHint: '2-3 weeks resume & DSA prep',
            firstYearReadiness: isFreshman ? 'Beginner Friendly' : 'Stretch Goal',
            quickPrepTip:
              'Even as a 1st-year student, studying real internship JDs early shows you the exact AI/DS stack to build this semester, Boss.',
          }
        : {
            mustHaveSkills: [
              'Solid C/C++ or Python programming basics',
              'Core Data Structures & LeetCode Easy/Medium',
              'Git, GitHub & 1-page ATS engineering resume',
            ],
            goodToKnow: ['REST APIs & web/backend basics', 'SQL fundamentals'],
            prepTimeHint: '2 weeks prep',
            firstYearReadiness: isFreshman ? 'Beginner Friendly' : 'Stretch Goal',
            quickPrepTip:
              'Track the role requirements and build one standout project on GitHub before applying, Boss.',
          },
    });

    if (picked.length >= 8) break;
  }

  return picked;
}

function getIndiaTopInstituteRadar(now: Date): PublicOpportunityItem[] {
  const year = now.getFullYear();
  const nextYear = year + 1;
  return [
    {
      id: 'india-unstop-hackathons',
      title: 'IIT / IIM Hackathons & Business Case Competitions Hub',
      organizer: 'Unstop (IITs, IIMs, Flipkart, Amazon, Tata)',
      category: 'business_hackathon',
      roleOrTrack: 'IIT Tech + IIM Case Comps',
      tier: 'Top Institute',
      locationMode: 'Online & Pan-India',
      deadlineIso: null,
      deadlineDisplay: 'Live Rolling Calendar',
      eligibility: 'Open to 1st-year B.Tech / Mumbai University students',
      summary:
        'Live directory of flagship IIT/NIT tech hackathons, IIM business case competitions, and corporate challenges across India open to 1st-year undergraduates.',
      sourceUrl: 'https://unstop.com/hackathons',
      sourceName: 'Unstop Official Portal',
      sourceType: 'public_feed',
      relevanceScore: 94,
      relevanceTags: ['Top Institute', '1st-Year Eligible', 'Tech + Business'],
      prerequisites: {
        mustHaveSkills: [
          'Structured problem solving & 5-slide pitch deck',
          'Python / prototyping basics for tech rounds',
          'Market sizing & basic business framing',
        ],
        goodToKnow: ['Figma wireframing', 'Data storytelling with charts'],
        prepTimeHint: 'Weekend prep (4-6 hrs)',
        firstYearReadiness: 'Beginner Friendly',
        quickPrepTip:
          'Filter by "Engineering Students" on Unstop — many IIT Bombay & IIM case rounds welcome sharp 1st-year teams, Boss.',
      },
    },
    {
      id: 'india-devfolio-hackathons',
      title: 'Devfolio Verified Student Hackathons (Mumbai & India)',
      organizer: 'Devfolio · IITs, VJTI, SPIT, NITs',
      category: 'tech_hackathon',
      roleOrTrack: 'AI, Web3 & Software Builds',
      tier: 'Top Institute',
      locationMode: 'Mumbai / Online / Hybrid',
      deadlineIso: null,
      deadlineDisplay: 'Open Weekly Batches',
      eligibility: '1st-year B.Tech engineering students welcome',
      summary:
        'India’s primary student hackathon platform hosting Mumbai college hackathons (SPIT, VJTI, DJ Sanghvi, IIT Bombay) and national online AI builds.',
      sourceUrl: 'https://devfolio.co/hackathons/open',
      sourceName: 'Devfolio Open Hackathons',
      sourceType: 'public_feed',
      relevanceScore: 96,
      relevanceTags: ['Mumbai & India', '1st-Year Eligible', 'AI & DS Track'],
      prerequisites: {
        mustHaveSkills: [
          'GitHub profile with 2 starter repos',
          'Python or React/TypeScript basics',
          'API integration & live deployment (Vercel)',
        ],
        goodToKnow: ['Gemini / LLM API prototyping', 'Tailwind UI speed'],
        prepTimeHint: 'Weekend sprint',
        firstYearReadiness: 'Beginner Friendly',
        quickPrepTip:
          'Complete your Devfolio builder profile once — it lets you apply to Mumbai college hackathons in 60 seconds, Boss.',
      },
    },
    {
      id: 'india-kaggle-ai-ds',
      title: 'Kaggle Live AI, ML & Data Science Competitions',
      organizer: 'Kaggle (Google)',
      category: 'ai_ds_challenge',
      roleOrTrack: 'Data Science & ML Modeling',
      tier: 'Global Organization',
      locationMode: 'Online',
      deadlineIso: null,
      deadlineDisplay: 'Active Monthly Tracks',
      eligibility: '1st-year AI & DS students worldwide',
      summary:
        'Hands-on machine learning, tabular data science, and generative AI competitions with free GPU notebooks and global leaderboards.',
      sourceUrl: 'https://www.kaggle.com/competitions',
      sourceName: 'Kaggle Competitions',
      sourceType: 'public_feed',
      relevanceScore: 93,
      relevanceTags: ['AI & DS Track', '1st-Year Eligible', 'Free GPUs'],
      prerequisites: {
        mustHaveSkills: [
          'Python, NumPy, Pandas & Matplotlib',
          'Train/validation split & basic regression/classification',
          'Jupyter Notebook workflow',
        ],
        goodToKnow: ['Scikit-learn & XGBoost/LightGBM', 'Cross-validation'],
        prepTimeHint: 'Start with Getting Started track (1 week)',
        firstYearReadiness: 'Beginner Friendly',
        quickPrepTip:
          'Start with the monthly Playground Series to build real tabular ML intuition for both hackathons and GATE DA, Boss.',
      },
    },
    {
      id: `india-iit-summer-research-${nextYear}`,
      title: `IIT Bombay / IISc / IIT Madras Summer Research Fellowship Portal (${nextYear})`,
      organizer: 'IASc-INSA-NASI / IIT Research Programs',
      category: 'internship',
      roleOrTrack: 'AI & CS Research Internship',
      tier: 'Top Institute',
      locationMode: 'Mumbai / Bengaluru / Chennai',
      deadlineIso: `${nextYear}-02-28`,
      deadlineDisplay: `Typical Window: Jan–Feb ${nextYear}`,
      eventDateIso: `${nextYear}-05-15`,
      eventDateDisplay: `Summer ${nextYear}`,
      eligibility: 'Undergraduates (build profile from 1st year; check institute year rules)',
      summary:
        'Prestigious national summer research fellowships across IISc Bengaluru, IIT Bombay, IIT Madras, and IIT Delhi in AI, Data Science, and Computer Science.',
      sourceUrl: 'https://webjapps.ias.ac.in/fellowship2026/',
      sourceName: 'IASc Research Fellowship Portal',
      sourceType: 'public_feed',
      relevanceScore: 91,
      relevanceTags: ['Research Internship', 'Top Institute', 'AI & DS Track'],
      prerequisites: {
        mustHaveSkills: [
          'Strong 1st-year CGPA & Engineering Mathematics',
          'Python + clean GitHub research/implementation repo',
          'Concise 1-page Statement of Purpose (SOP)',
        ],
        goodToKnow: ['LaTeX resume/report writing', 'Reading & reproducing 1 ML paper'],
        prepTimeHint: 'Long-term build (2-3 months)',
        firstYearReadiness: 'Stretch Goal',
        quickPrepTip:
          'Start cold-emailing IIT Bombay AI/DS professors with one reproducible GitHub project by Semester 2, Boss.',
      },
    },
  ];
}

export async function handlePublicOpportunityFeeds(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  try {
    const body = req.method === 'POST' ? getJsonBody(req) : {};
    const focusTrack = typeof body.focusTrack === 'string' ? body.focusTrack : 'all';

    const [devpostItems, simplifyItems] = await Promise.all([
      fetchDevpostHackathons(),
      fetchSimplifyInternships(),
    ]);

    const indiaRadar = getIndiaTopInstituteRadar(new Date());

    let combined = [...indiaRadar, ...devpostItems, ...simplifyItems];

    // Sort by 1st-year AI & DS relevance score descending, boosting focusTrack if requested
    combined = combined.sort((a, b) => {
      const aBoost = focusTrack !== 'all' && a.category === focusTrack ? 12 : 0;
      const bBoost = focusTrack !== 'all' && b.category === focusTrack ? 12 : 0;
      return b.relevanceScore + bBoost - (a.relevanceScore + aBoost);
    });

    const groundingSources = [
      { title: 'Devpost Live Hackathons API', uri: 'https://devpost.com/hackathons' },
      { title: 'SimplifyJobs Open Internships Feed', uri: 'https://github.com/SimplifyJobs/Summer2026-Internships' },
      { title: 'Devfolio Open Hackathons', uri: 'https://devfolio.co/hackathons/open' },
      { title: 'Unstop Hackathons & Case Comps', uri: 'https://unstop.com/hackathons' },
      { title: 'Kaggle Live AI Competitions', uri: 'https://www.kaggle.com/competitions' },
    ];

    sendJson(res, 200, {
      opportunities: combined,
      groundingSources,
      fetchedAtIso: new Date().toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to load public opportunity feeds.';
    sendJson(res, 500, { error: msg });
  }
}
