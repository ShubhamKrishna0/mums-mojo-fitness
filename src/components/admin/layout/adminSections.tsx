import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  Database,
  Dumbbell,
  FileText,
  FolderTree,
  HelpCircle,
  Image,
  LayoutTemplate,
  MessageSquare,
  PanelsTopLeft,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Ticket,
  UserCheck,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import React, { lazy } from 'react';

/**
 * Single source of truth for the admin console: sidebar groups, labels and the screen each section
 * loads. Screens are code-split, so opening the console only downloads the section in view.
 * To add a section, add one entry here.
 */

export interface AdminSection {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  component: React.LazyExoticComponent<React.ComponentType<any>>;
  /** Props passed to the component */
  props?: Record<string, unknown>;
  /** Screens that render their own page header */
  ownHeader?: boolean;
}

export interface AdminSectionGroup {
  title: string;
  sections: AdminSection[];
}

const named = <T extends string>(loader: () => Promise<Record<T, React.ComponentType<any>>>, name: T) =>
  lazy(() => loader().then((m) => ({ default: m[name] })));

const AdminTools = named(() => import('./AdminToolsSection'), 'AdminToolsSectionView');

export const ADMIN_SECTION_GROUPS: AdminSectionGroup[] = [
  {
    title: 'Operations',
    sections: [
      {
        id: 'bookings',
        label: 'Bookings & Refunds',
        description: 'Families per event, cancellations and the refund queue',
        icon: Ticket,
        component: named(() => import('../bookings/BookingsDashboard'), 'BookingsDashboard'),
        ownHeader: true,
      },
      {
        id: 'accountApprovals',
        label: 'Account Approvals',
        description: 'Review new member registrations',
        icon: ShieldCheck,
        component: lazy(() => import('../AccountApprovalsAdmin')),
      },
      {
        id: 'messages',
        label: 'Contact Inquiries',
        description: 'Messages from the public contact form',
        icon: MessageSquare,
        component: lazy(() => import('../ContactMessagesAdmin')),
      },
    ],
  },
  {
    title: 'Events & Page Content',
    sections: [
      {
        id: 'events',
        label: 'Events',
        description: 'Upcoming events, bookings at a glance, create and edit',
        icon: CalendarDays,
        component: named(() => import('../events/EventsManager'), 'EventsManager'),
      },
      {
        id: 'homeContent',
        label: 'Home page content',
        description: 'Headlines, photos and sections on the home page',
        icon: LayoutTemplate,
        component: named(() => import('../events/PageContentSection'), 'PageContentSection'),
        props: { page: 'home' },
      },
      {
        id: 'eventsPageContent',
        label: 'Events page content',
        description: 'Optional hero banner, trust points and signature line on the Events page',
        icon: PanelsTopLeft,
        component: named(() => import('../events/PageContentSection'), 'PageContentSection'),
        props: { page: 'events' },
      },
      {
        id: 'sponsors',
        label: 'Sponsors & Partners',
        description: 'Partner tiers and listings',
        icon: Award,
        component: named(() => import('../SponsorsAdminPanel'), 'SponsorsAdminPanel'),
      },
      {
        id: 'bulkAttendance',
        label: 'Bulk Attendees',
        description: 'Add offline-paid, VIP, sponsor or volunteer spots',
        icon: UserCheck,
        component: lazy(() => import('../BulkAttendeesPanel')),
      },
    ],
  },
  {
    title: 'Fitness',
    sections: [
      {
        id: 'workouts',
        label: 'Exercises & Workouts',
        description: 'Workout library and exercise videos',
        icon: Dumbbell,
        component: lazy(() => import('../../../pages/admin/ExercisesAdmin')),
      },
    ],
  },
  {
    title: 'Community',
    sections: [
      {
        id: 'users',
        label: 'Members & Blocking',
        description: 'All members; block, unblock or delete accounts',
        icon: Users,
        component: named(() => import('../members/MembersManager'), 'MembersManager'),
      },
      {
        id: 'trustedUsers',
        label: 'Trusted Members',
        description: 'Members whose posts skip review',
        icon: Star,
        component: named(() => import('../TrustedUsersPanel'), 'TrustedUsersPanel'),
      },
    ],
  },
  {
    title: 'Content',
    sections: [
      {
        id: 'media',
        label: 'Media & Gallery',
        description: 'Homepage hero and gallery',
        icon: Image,
        component: AdminTools,
        props: { section: 'media' },
      },
      {
        id: 'testimonials',
        label: 'Testimonials',
        description: 'MFM stories awaiting review',
        icon: Sparkles,
        component: lazy(() => import('../../../pages/AdminTestimonials')),
      },
      {
        id: 'moderation',
        label: 'Moderation',
        description: 'Flagged posts, comments and images',
        icon: Shield,
        component: named(() => import('../ContentModerationPanel'), 'ContentModerationPanel'),
      },
      {
        id: 'posts',
        label: 'Post AI Prompts',
        description: 'Prompts for community post suggestions',
        icon: FileText,
        component: AdminTools,
        props: { section: 'posts' },
      },
      {
        id: 'resourceCategories',
        label: 'Resource Categories',
        description: 'Categories for the Resources page',
        icon: FolderTree,
        component: lazy(() => import('../ResourceCategoriesPanel')),
      },
      {
        id: 'supportToolCategories',
        label: 'Support Tool Categories',
        description: 'Categories for member support guides',
        icon: Wrench,
        component: named(() => import('../SupportToolCategoriesPanel'), 'SupportToolCategoriesPanel'),
      },
    ],
  },
  {
    title: 'Assistant & Knowledge',
    sections: [
      {
        id: 'knowledge',
        label: 'Knowledge Base',
        description: 'Articles the assistant answers from',
        icon: BookOpen,
        component: named(() => import('../../../pages/AdminKnowledgeBaseTab'), 'AdminKnowledgeBaseTab'),
      },
      {
        id: 'kbGaps',
        label: 'Unanswered Questions',
        description: 'Questions the assistant could not answer',
        icon: HelpCircle,
        component: named(() => import('../KBGapsPanel'), 'KBGapsPanel'),
      },
      {
        id: 'assistantConfig',
        label: 'Assistant Settings',
        description: 'System prompt and model settings',
        icon: Sparkles,
        component: named(() => import('../AssistantConfigPanel'), 'AssistantConfigPanel'),
      },
    ],
  },
  {
    title: 'System',
    sections: [
      {
        id: 'analytics',
        label: 'Analytics',
        description: 'Traffic, engagement and RSVPs',
        icon: BarChart3,
        component: lazy(() => import('../AnalyticsDashboard')),
      },
      {
        id: 'notifications',
        label: 'Notification Settings',
        description: 'Which SMS, push and email messages are sent',
        icon: Bell,
        component: lazy(() => import('../NotificationSettingsPanel')),
      },
      {
        id: 'maintenance',
        label: 'Maintenance',
        description: 'Clean up duplicates and stuck uploads',
        icon: Database,
        component: AdminTools,
        props: { section: 'maintenance' },
      },
      {
        id: 'errorLogs',
        label: 'Error Logs',
        description: 'Recent application errors',
        icon: AlertTriangle,
        component: lazy(() => import('../../../pages/ErrorLogs')),
        ownHeader: true,
      },
    ],
  },
];

export const ADMIN_SECTIONS: AdminSection[] = ADMIN_SECTION_GROUPS.flatMap((g) => g.sections);
export const DEFAULT_ADMIN_SECTION = 'bookings';

export function findAdminSection(id: string | null | undefined): AdminSection {
  return ADMIN_SECTIONS.find((s) => s.id === id) || ADMIN_SECTIONS.find((s) => s.id === DEFAULT_ADMIN_SECTION)!;
}
