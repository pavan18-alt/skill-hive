export type AvatarTone = 'peach' | 'sky' | 'mint' | 'lavender' | 'lime' | 'coral';

export interface SubSkill {
  id: string;
  fieldId: string;
  slug: string;
  name: string;
  description: string;
}

export interface SkillField {
  id: string;
  slug: string;
  name: string;
  description: string;
  accentTone: string;
  subSkills: SubSkill[];
}

export interface UserSkill {
  subSkillId: string;
  subSkillName: string;
  fieldId: string;
  fieldName: string;
  proficiency: number;
  isLearningGoal: boolean;
  targetProficiency: number;
  yearsExperience: number;
}

export interface UserProfile {
  id: string;
  email?: string;
  displayName: string;
  headline: string;
  bio: string;
  avatarTone: AvatarTone | string;
  primaryFieldId: string | null;
  primaryFieldName: string | null;
  timezone: string;
  availabilityHoursPerWeek: number;
  lookingForCofounder: boolean;
  role: 'member' | 'moderator' | 'admin';
  trustScore: number;
  isDemo: boolean;
  createdAt: string;
  skills: UserSkill[];
}

export interface ComplementarySkillLink {
  subSkillId: string;
  subSkillName: string;
  teacherProficiency: number;
  learnerProficiency: number;
}

export interface MatchResult {
  candidate: {
    id: string;
    displayName: string;
    headline: string;
    avatarTone: string;
    primaryFieldId: string | null;
    primaryFieldName: string | null;
    availabilityHoursPerWeek: number;
    lookingForCofounder: boolean;
    trustScore: number;
  };
  baselineScore: number;
  finalScore: number;
  breakdown: {
    forwardScore: number;
    reverseScore: number;
    reciprocityBonus: number;
    fieldScore: number;
    trustBonus: number;
    availabilityScore: number;
    canTeachMe: ComplementarySkillLink[];
    iCanTeachThem: ComplementarySkillLink[];
  };
  explanation: string;
  aiProvider: string;
  computedAt: string;
}

export interface CommunitySummary {
  id: string;
  name: string;
  slug: string;
  fieldId: string;
  fieldName: string;
  topic: string;
  learningGoal: string;
  description: string;
  maxMembers: number;
  visibility: 'public' | 'invite_only';
  createdBy: string;
  isDemo: boolean;
  createdAt: string;
  memberCount: number;
  isMember: boolean;
  myRole: string | null;
}

export interface CommunityMember {
  userId: string;
  role: string;
  joinedAt: string;
  displayName: string;
  headline: string;
  avatarTone: string;
  trustScore: number;
  skills: Array<{
    subSkillId: string;
    subSkillName: string;
    proficiency: number;
    isLearningGoal: boolean;
  }>;
}

export interface CommunityMessage {
  id: string;
  communityId: string;
  authorId: string;
  authorName: string;
  authorTone: string;
  parentId: string | null;
  threadTitle: string | null;
  content: string;
  createdAt: string;
}

export interface CommunityResource {
  id: string;
  communityId: string;
  authorId: string;
  authorName: string;
  authorTone: string;
  title: string;
  resourceType: 'link' | 'note' | 'file';
  url: string | null;
  content: string | null;
  fileName: string | null;
  fileSize: number | null;
  fileMimeType: string | null;
  tags: string[];
  upvoteCount: number;
  upvotedByMe: boolean;
  createdAt: string;
}

export interface EndorsementItem {
  id: string;
  fromUserId?: string;
  fromUserName?: string;
  fromUserTone?: string;
  toUserId?: string;
  toUserName?: string;
  subSkillId: string;
  subSkillName: string;
  communityId?: string | null;
  communityName?: string | null;
  interactionType: 'taught_me' | 'pair_session' | 'code_review' | 'resource_help';
  note: string;
  createdAt: string;
}

export interface ProjectItem {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorTone: string;
  creatorTrustScore: number;
  title: string;
  tagline: string;
  description: string;
  fieldId: string;
  fieldName: string;
  stage: 'idea' | 'prototype' | 'mvp' | 'launched';
  lookingForRole: string;
  requiredSubSkills: Array<{ id: string; name: string }>;
  commitmentHours: number;
  status: 'open' | 'in_progress' | 'closed';
  isDemo: boolean;
  createdAt: string;
}

export interface SuggestedTeammate {
  userId: string;
  displayName: string;
  headline: string;
  avatarTone: string;
  trustScore: number;
  availabilityHoursPerWeek: number;
  fitScore: number;
  matchedSubSkills: Array<{ subSkillId: string; subSkillName: string; proficiency: number }>;
  reason: string;
}

export interface CollaborationRequest {
  id: string;
  projectId: string;
  projectTitle: string;
  senderId: string;
  senderName: string;
  senderTone: string;
  senderTrustScore: number;
  recipientId: string;
  recipientName: string;
  direction: 'applicant_to_owner' | 'owner_to_candidate';
  pitchMessage: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  linkTab: string;
  isRead: boolean;
  createdAt: string;
}

export interface ModerationReport {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: 'user' | 'message' | 'resource' | 'project' | 'community';
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface PublicStats {
  counts: {
    members: number;
    subSkills: number;
    communities: number;
    projects: number;
    endorsements: number;
  };
  featuredPeople: Array<{
    id: string;
    initials: string;
    name: string;
    role: string;
    skills: string[];
    tone: string;
    trustScore: number;
    isDemo: boolean;
  }>;
}
