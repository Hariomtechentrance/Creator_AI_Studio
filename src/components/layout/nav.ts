import {
  LayoutDashboard, Users, MessageSquare, FileText, Calendar, Send, Zap, MessagesSquare, Workflow, Settings, Target, Megaphone, Fingerprint, Image as ImageIcon, Video, Layers, TrendingUp, Bell, CreditCard, Share2, Palette, Puzzle, UserCircle, CheckCircle2, Clapperboard, PackageSearch, Rocket, Globe, Activity, MapPin, SlidersHorizontal, Box, Maximize2, PenTool, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Small, quiet tag (e.g. "Beta"). Kept rare on purpose. */
  tag?: string;
  /** Extra words the command palette matches on. */
  keywords?: string;
}

export interface NavSection {
  title: string;
  items: NavItem[];
  defaultOpen?: boolean;
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, keywords: "home overview" },
      { label: "Claude Copilot", href: "/claude-studio", icon: MessagesSquare, keywords: "ai assistant chat prompt" },
    ],
  },
  {
    title: "Growth",
    items: [
      { label: "Brand Intelligence", href: "/brand", icon: Fingerprint, keywords: "brand voice audience onboarding" },
      { label: "Brand Kit", href: "/brand-kit", icon: Palette, keywords: "logo colours fonts" },
      { label: "Campaigns", href: "/campaigns", icon: Megaphone },
      { label: "Launch Ad Campaign", href: "/ad-campaign", icon: Rocket, keywords: "meta google ads facebook instagram" },
      { label: "Ad Performance", href: "/performance", icon: Activity, keywords: "roas cpl spend review" },
      { label: "Website & Tracking", href: "/website", icon: Globe, keywords: "ga4 gtm analytics search console pixel" },
      { label: "Google Business Profile", href: "/business-profile", icon: MapPin, keywords: "gbp maps reviews local seo" },
    ],
  },
  {
    title: "Content",
    items: [
      { label: "Content Studio", href: "/content", icon: FileText, keywords: "captions posts write" },
      { label: "Calendar", href: "/content/calendar", icon: Calendar, keywords: "schedule" },
      { label: "Publishing Hub", href: "/publish", icon: Send },
      { label: "Approvals", href: "/approvals", icon: CheckCircle2 },
      { label: "Landing Pages", href: "/landing-pages", icon: Layers, keywords: "lp forms website" },
    ],
  },
  {
    title: "Audience",
    items: [
      { label: "Leads", href: "/leads", icon: Users, keywords: "contacts customers" },
      { label: "Tasks", href: "/tasks", icon: Target, keywords: "todo follow up" },
      { label: "Inbox", href: "/community", icon: MessageSquare, keywords: "dms comments messages whatsapp" },
      { label: "Social Accounts", href: "/social-accounts", icon: Share2, keywords: "connect instagram facebook linkedin youtube" },
    ],
  },
  {
    title: "Automation",
    items: [
      { label: "AI Agents", href: "/ai-agents", icon: Workflow, tag: "Beta" },
      { label: "Automations", href: "/automations", icon: Zap, keywords: "workflows triggers" },
      { label: "Marketplace", href: "/marketplace", icon: Puzzle, tag: "Soon" },
    ],
  },
  {
    title: "Insights",
    items: [
      { label: "AI Insights", href: "/ai-insights", icon: TrendingUp, keywords: "analysis recommendations" },
    ],
  },
  {
    title: "Creative Studio",
    items: [
      { label: "Image Studio", href: "/image-generation", icon: ImageIcon, keywords: "generate picture photo" },
      { label: "Video Studio", href: "/video-generation", icon: Video, keywords: "generate clip" },
      { label: "Avatar Studio", href: "/avatar-studio", icon: UserCircle, keywords: "heygen talking head" },
      { label: "Video Pipeline", href: "/video-pipeline", icon: Clapperboard, keywords: "script render reel" },
      { label: "Product Reel", href: "/product-reel", icon: PackageSearch },
      { label: "Textures & 3D", href: "/textures-3d", icon: Box },
      { label: "Upscaler", href: "/upscaler", icon: Maximize2 },
      { label: "Model Training", href: "/model-training", icon: SlidersHorizontal, keywords: "lora fine tune" },
      { label: "Canvas", href: "/canvas", icon: PenTool },
    ],
  },
  {
    title: "Account",
    defaultOpen: false,
    items: [
      { label: "Notifications", href: "/notifications", icon: Bell },
      { label: "Plans & Credits", href: "/pricing", icon: CreditCard, keywords: "billing upgrade subscription" },
      { label: "Settings", href: "/settings", icon: Settings, keywords: "team members profile white label" },
    ],
  },
];

/** The most specific nav entry for a path ("/content/calendar" → Calendar, not Content Studio). */
export function matchNav(pathname: string): { section: NavSection; item: NavItem } | null {
  let best: { section: NavSection; item: NavItem } | null = null;
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      const hit = pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (hit && (!best || item.href.length > best.item.href.length)) best = { section, item };
    }
  }
  return best;
}
