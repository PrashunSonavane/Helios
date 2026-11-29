export type NavSection =
  | 'overview'
  | 'assignments'
  | 'inbox'
  | 'opportunities'
  | 'calendar'
  | 'alerts';

export type OpportunityCategory =
  | 'tech_hackathon'
  | 'business_hackathon'
  | 'ai_ds_challenge'
  | 'internship';

export interface StudentProfile {
  year: string;
  branch: string;
  university: string;
  city: string;
  interests: string[];
}

export interface OpportunityPrerequisites {
  mustHaveSkills: string[];
  goodToKnow: string[];
  prepTimeHint: string;
  firstYearReadiness: 'Beginner Friendly' | 'Team Recommended' | 'Stretch Goal';
  quickPrepTip: string;
}

export interface Opportunity {
  id: string;
  title: string;
  organizer: string;
  category: OpportunityCategory;
  tier: string;
  locationMode: string;
  deadlineIso: string | null;
  deadlineDisplay: string;
  eligibility: string;
  summary: string;
  prerequisites: OpportunityPrerequisites;
  sourceUrl?: string;
  sourceName?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface Course {
  id: string;
  name: string;
  section?: string;
  descriptionHeading?: string;
  alternateLink?: string;
  courseState?: string;
}

export interface AssignmentMaterial {
  title: string;
  url?: string;
  type: 'drive' | 'link' | 'youtube' | 'form' | 'other';
}

export type SubmissionState =
  | 'NEW'
  | 'CREATED'
  | 'TURNED_IN'
  | 'RETURNED'
  | 'RECLAIMED_BY_STUDENT'
  | 'UNKNOWN';

export interface Assignment {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  description: string;
  dueDateIso: string | null;
  hasDueTime: boolean;
  maxPoints: number | null;
  alternateLink?: string;
  creationTime?: string;
  updateTime?: string;
  submissionState: SubmissionState;
  late: boolean;
  assignedGrade?: number | null;
  materials: AssignmentMaterial[];
}

export interface ClassroomEmail {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  dateIso: string;
  dateDisplay: string;
  snippet: string;
  body: string;
}

export interface EmailAnalysis {
  id: string;
  courseName?: string;
  summary: string;
  category: 'assignment' | 'deadline_change' | 'announcement' | 'material' | 'grade' | 'other';
  actionRequired: boolean;
  hasEvent: boolean;
  eventTitle?: string;
  startIso?: string;
  endIso?: string;
  isAllDay?: boolean;
  eventNotes?: string;
}

export interface AssignmentSummary {
  tldr: string;
  keyDeliverable: string;
  estimatedMinutes: number;
  actionSteps: string[];
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  isAllDay: boolean;
  htmlLink?: string;
  kairoSourceId?: string;
}

export interface DailyBriefing {
  headline: string;
  focusSummary: string;
  topPriorities: Array<{
    title: string;
    reason: string;
    suggestedBlock: string;
  }>;
  tip: string;
}

export interface NotificationPrefs {
  enabled: boolean;
  leadTimesMinutes: number[]; // e.g., [1440, 180, 30]
  soundEnabled: boolean;
  opportunityAlertsEnabled: boolean;
}

export interface AlertLogItem {
  id: string;
  title: string;
  body: string;
  timestampIso: string;
  kind: 'deadline' | 'opportunity' | 'test' | 'calendar' | 'focus';
}

export interface CalendarDraft {
  sourceId?: string;
  sourceLabel?: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endDate: string; // YYYY-MM-DD
  endTime: string; // HH:mm
  isAllDay: boolean;
  description: string;
  reminderMinutes: number;
}

export type PendingCalendarMutation =
  | {
      mode: 'create';
      draft: CalendarDraft;
    }
  | {
      mode: 'delete';
      event: CalendarEventItem;
    };
