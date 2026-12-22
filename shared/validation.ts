import { z } from 'zod';

export const AVATAR_TONES = ['peach', 'sky', 'mint', 'lavender', 'lime', 'coral'] as const;

export const signupSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters.').max(80),
  headline: z.string().trim().max(140).optional().default(''),
  bio: z.string().trim().max(1000).optional().default(''),
  primaryFieldId: z.string().trim().min(1).optional(),
  avatarTone: z.enum(AVATAR_TONES).optional().default('peach'),
  timezone: z.string().trim().max(64).optional().default('UTC'),
  availabilityHoursPerWeek: z.coerce.number().int().min(1).max(80).optional().default(6),
  lookingForCofounder: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Reset token is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  headline: z.string().trim().max(140).default(''),
  bio: z.string().trim().max(1000).default(''),
  primaryFieldId: z.string().trim().min(1).nullable().optional(),
  avatarTone: z.enum(AVATAR_TONES).default('peach'),
  timezone: z.string().trim().min(1).max(64).default('UTC'),
  availabilityHoursPerWeek: z.coerce.number().int().min(1).max(80).default(6),
  lookingForCofounder: z.boolean().default(false),
});

export const userSkillInputSchema = z.object({
  subSkillId: z.string().trim().min(1),
  proficiency: z.coerce.number().int().min(1).max(5),
  isLearningGoal: z.boolean().default(false),
  targetProficiency: z.coerce.number().int().min(1).max(5).default(4),
  yearsExperience: z.coerce.number().int().min(0).max(50).default(1),
});

export const updateSkillsSchema = z.object({
  skills: z.array(userSkillInputSchema).max(50),
});

export const createCommunitySchema = z.object({
  name: z.string().trim().min(3, 'Community name must be at least 3 characters.').max(90),
  fieldId: z.string().trim().min(1),
  topic: z.string().trim().min(3).max(120),
  learningGoal: z.string().trim().min(5, 'Describe what members want to learn together.').max(300),
  description: z.string().trim().max(1000).default(''),
  maxMembers: z.coerce.number().int().min(2).max(50).default(10),
  visibility: z.enum(['public', 'invite_only']).default('public'),
});

export const inviteToCommunitySchema = z.object({
  userId: z.string().trim().min(1),
  role: z.enum(['member', 'mentor']).optional().default('member'),
});

export const createMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty.').max(4000),
  parentId: z.string().trim().min(1).nullable().optional(),
  threadTitle: z.string().trim().min(2).max(140).nullable().optional(),
});

export const createResourceSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(140),
  resourceType: z.enum(['link', 'note', 'file']).default('link'),
  url: z
    .string()
    .trim()
    .url('Please enter a valid http/https URL.')
    .refine((val) => val.startsWith('http://') || val.startsWith('https://'), {
      message: 'URL must start with http:// or https://',
    })
    .nullable()
    .optional(),
  content: z.string().trim().max(5000).nullable().optional(),
  tags: z
    .union([z.array(z.string().trim().min(1).max(32)), z.string()])
    .optional()
    .transform((val) => {
      if (!val) return [] as string[];
      if (Array.isArray(val)) return val.slice(0, 8);
      return val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8);
    }),
});

export const createEndorsementSchema = z.object({
  toUserId: z.string().trim().min(1),
  subSkillId: z.string().trim().min(1),
  communityId: z.string().trim().min(1).nullable().optional(),
  interactionType: z.enum(['taught_me', 'pair_session', 'code_review', 'resource_help']),
  note: z.string().trim().max(500).default(''),
});

export const createProjectSchema = z.object({
  title: z.string().trim().min(3, 'Project title must be at least 3 characters.').max(100),
  tagline: z.string().trim().min(5, 'Add a short tagline.').max(160),
  description: z.string().trim().min(15, 'Describe the project problem & goals.').max(3000),
  fieldId: z.string().trim().min(1),
  stage: z.enum(['idea', 'prototype', 'mvp', 'launched']).default('idea'),
  lookingForRole: z.string().trim().min(2).max(120),
  requiredSubSkills: z.array(z.string().trim().min(1)).min(1, 'Select at least one required skill.').max(10),
  commitmentHours: z.coerce.number().int().min(1).max(80).default(10),
});

export const createCollaborationRequestSchema = z.object({
  recipientId: z.string().trim().min(1).optional(),
  direction: z.enum(['applicant_to_owner', 'owner_to_candidate']).default('applicant_to_owner'),
  pitchMessage: z.string().trim().min(5, 'Write a brief intro message.').max(1000),
});

export const respondCollaborationRequestSchema = z.object({
  status: z.enum(['accepted', 'declined']),
});

export const createReportSchema = z.object({
  targetType: z.enum(['user', 'message', 'resource', 'project', 'community']),
  targetId: z.string().trim().min(1),
  reason: z.string().trim().min(3).max(120),
  details: z.string().trim().max(1000).default(''),
});

export const resolveReportSchema = z.object({
  status: z.enum(['resolved', 'dismissed']),
  resolutionNote: z.string().trim().max(500).default(''),
  suspendUser: z.boolean().optional().default(false),
  deleteContent: z.boolean().optional().default(false),
});

export const waitlistSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  source: z.string().trim().max(64).optional().default('landing_page'),
});
