"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  Coins,
  Database,
  FileCheck2,
  Hammer,
  Handshake,
  Info,
  LayoutGrid,
  Loader2,
  Megaphone,
  Palette,
  Pause,
  PenLine,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  SquarePen,
  Trophy,
  UserCheck,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { handleTxError, useFlapSdk, ZERO_ADDRESS } from "@/src/sdk";
import { Alert, Button, CopyButton, Countdown, ExternalLink, Input, IpfsImage, TxButton, type TxButtonState } from "@/src/ui";
import { BuilderBountiesAbi } from "./VaultABI";

const CHAIN_ID = 56;
const CONTRACT_ADDRESS = "0xa07c71d15b71c4575db9ce58a01c883b2ee8dd82" as const;
const IS_LIVE = CONTRACT_ADDRESS !== ZERO_ADDRESS;

const OFFICIAL_X_URL = "https://x.com/thebnbmascot";

const MAX_BOUNTY_DURATION_SECONDS = 30 * 24 * 3600;
const MIN_POST_DURATION_SECONDS = 48 * 3600;
const PAGE_SIZE = 25;
const REVIEW_TIMEOUT_SECONDS = 14 * 24 * 3600;
const MIN_SELECT_LEAD_TIME_SECONDS = 24 * 3600;

type Status = 0 | 1 | 2 | 3 | 4 | 5;
type BountyTuple = readonly [
  poster: `0x${string}`,
  builder: `0x${string}`,
  title: string,
  briefLink: string,
  rewardLabel: string,
  category: string,
  deadline: bigint,
  submittedAt: bigint,
  status: number,
  proofLink: string,
  nonPaymentReported: boolean,
];

interface Bounty {
  id: number;
  poster: `0x${string}`;
  builder: `0x${string}`;
  title: string;
  briefLink: string;
  rewardLabel: string;
  category: string;
  deadline: number;
  submittedAt: number;
  status: Status;
  proofLink: string;
  nonPaymentReported: boolean;
}

interface Reputation {
  points: bigint;
  completed: bigint;
  strikes: bigint;
  blacklisted: boolean;
}

const STATUS_I18N_KEYS = ["status.open", "status.claimed", "status.submitted", "status.approved", "status.expired", "status.cancelled"] as const;
/** Index-aligned with Status: open = lime (available), claimed = cyan (in progress), submitted =
 *  amber (waiting on a review), approved = white with a check, expired = red, cancelled = grey. */
const STATUS_STYLE: Array<{ pill: string; dot: string }> = [
  { pill: "border-[#FCD535]/40 bg-[#FCD535]/10 text-[#FCD535]", dot: "bg-[#FCD535]" },
  { pill: "border-[#22D3EE]/40 bg-[#22D3EE]/10 text-[#22D3EE]", dot: "bg-[#22D3EE]" },
  { pill: "border-[#FF9F43]/45 bg-[#FF9F43]/10 text-[#FF9F43]", dot: "bg-[#FF9F43]" },
  { pill: "border-white/25 bg-white/10 text-white", dot: "bg-white" },
  { pill: "border-[#FF8A91]/40 bg-[#FF8A91]/10 text-[#FF8A91]", dot: "bg-[#FF8A91]" },
  { pill: "border-white/15 bg-white/5 text-white/60", dot: "bg-white/60" },
];
const CATEGORIES = ["Dev", "Design", "Content", "Community"] as const;
type Category = (typeof CATEGORIES)[number];
const CATEGORY_I18N_KEYS: Record<Category, string> = {
  Dev: "categories.dev",
  Design: "categories.design",
  Content: "categories.content",
  Community: "categories.community",
};
const CATEGORY_ICON: Record<Category, LucideIcon> = {
  Dev: Code2,
  Design: Palette,
  Content: PenLine,
  Community: Users,
};

const LABEL = "text-[10px] font-semibold uppercase tracking-wider text-white/45";
const FIELD_LABEL = "block text-[11px] font-semibold uppercase tracking-wider text-white/55";
const PANEL = "rounded-[16px] border border-white/10 bg-[#0E0B24]";
const LINK_PILL =
  "max-w-full rounded-full border border-[#FCD535]/25 bg-[#FCD535]/5 px-3 py-1.5 text-xs font-semibold hover:border-[#FCD535]/55 hover:no-underline";
const CONTACT_PILL =
  "max-w-full rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold hover:border-[#FCD535]/45 hover:no-underline";

function toBounty(id: number, tuple: BountyTuple): Bounty {
  return {
    id,
    poster: tuple[0],
    builder: tuple[1],
    title: tuple[2],
    briefLink: tuple[3],
    rewardLabel: tuple[4],
    category: tuple[5],
    deadline: Number(tuple[6]),
    submittedAt: Number(tuple[7]),
    status: tuple[8] as Status,
    proofLink: tuple[9],
    nonPaymentReported: tuple[10],
  };
}

function formatDeadline(unixSeconds: number) {
  if (!unixSeconds) return "-";
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

function isoDate(unixSeconds: number) {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

function isHttpsUrl(value: string) {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** The host is what a reader needs to judge a link before opening it. */
function hostOf(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

function shortAddr(address: string) {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/** The host buttons ship in Flap lime. These tints restyle them for the gold/violet theme;
 *  the host's className merge keeps the last value for each custom property, so ours win. */
const BUTTON_TINT: Record<string, string> = {
  default:
    "text-[#1C1300] [--ui20-chamfer-bg:#FCD535] [--ui20-chamfer-border:#FCD535] hover:[--ui20-chamfer-bg:#FFE680] hover:[--ui20-chamfer-border:#FFE680] focus-visible:ring-[#FCD535]/45",
  secondary: "hover:text-[#FCD535] focus-visible:ring-[#FCD535]/45",
  outline:
    "[--ui20-chamfer-bg:#0C0A20] [--ui20-chamfer-border:#3A3560] hover:text-[#FCD535] hover:[--ui20-chamfer-border:#FCD535] focus-visible:ring-[#FCD535]/45",
  ghost: "hover:text-[#FCD535] focus-visible:ring-[#FCD535]/45",
  destructive: "focus-visible:ring-[#FCD535]/45",
};

function GButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button className={cx(BUTTON_TINT[props.variant ?? "default"], className)} {...props} />;
}

function GTxButton({ className, ...props }: ComponentProps<typeof TxButton>) {
  return <TxButton className={cx(BUTTON_TINT[props.variant ?? "default"], className)} {...props} />;
}

type Translate = (key: string) => string;
type Tab = "browse" | "post" | "profile" | "guide";
type GuideRole = "poster" | "builder";

/** A deterministic two-tone disc derived from the address, so the same wallet is recognisable
 *  across bounty cards, applicant lists and the builder directory without loading any image. */
function Avatar({ address, className }: { address: string; className?: string }) {
  const seed = Number.parseInt(address.slice(2, 10), 16) || 0;
  const hueA = seed % 360;
  const hueB = (hueA + 40 + (seed % 90)) % 360;
  return (
    <span
      aria-hidden="true"
      className={cx("inline-block shrink-0 rounded-full ring-1 ring-white/15", className ?? "h-8 w-8")}
      style={{ backgroundImage: `linear-gradient(135deg, hsl(${hueA} 90% 62%), hsl(${hueB} 85% 40%))` }}
    />
  );
}

type ChipTone = "default" | "lime" | "cyan" | "amber" | "red";
const CHIP_TONE: Record<ChipTone, string> = {
  default: "border-white/10 bg-white/5 text-white/70",
  lime: "border-[#FCD535]/30 bg-[#FCD535]/10 text-[#FCD535]",
  cyan: "border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#22D3EE]",
  amber: "border-[#FF9F43]/35 bg-[#FF9F43]/10 text-[#FF9F43]",
  red: "border-[#FF8A91]/35 bg-[#FF8A91]/10 text-[#FF8A91]",
};

function Chip({ Icon, children, tone = "default" }: { Icon?: LucideIcon; children: ReactNode; tone?: ChipTone }) {
  return (
    <span className={cx("inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-4", CHIP_TONE[tone])}>
      {Icon ? <Icon className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

function StatusPill({ status, label }: { status: Status; label: string }) {
  const style = STATUS_STYLE[status];
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase leading-none tracking-wide",
        style.pill,
      )}
    >
      {status === 3 ? (
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      ) : (
        <span aria-hidden="true" className={cx("h-1.5 w-1.5 rounded-full", style.dot)} />
      )}
      {label}
    </span>
  );
}

function CategoryTag({ category, label }: { category: string; label: string }) {
  const Icon = CATEGORY_ICON[category as Category] ?? Code2;
  return (
    <span className="inline-flex min-w-0 items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white/65">
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function StatTile({ Icon, label, value, tone = "white" }: { Icon: LucideIcon; label: string; value: string; tone?: "lime" | "cyan" | "amber" | "white" }) {
  const color = tone === "lime" ? "text-[#FCD535]" : tone === "cyan" ? "text-[#22D3EE]" : tone === "amber" ? "text-[#FF9F43]" : "text-white";
  const glow = tone === "lime" ? "[text-shadow:0_0_24px_rgba(252,213,53,0.5)]" : tone === "cyan" ? "[text-shadow:0_0_24px_rgba(34,211,238,0.45)]" : "";
  return (
    <div className="min-w-0 rounded-[14px] border border-[#A88CFF]/20 bg-[#120E2C]/70 px-3 py-2.5 backdrop-blur-sm sm:px-4 sm:py-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-white/45 sm:text-[11px] sm:tracking-wider">
        <Icon className={cx("hidden h-3.5 w-3.5 shrink-0 sm:block", color)} aria-hidden="true" />
        <span className="truncate">{label}</span>
      </div>
      <div className={cx("mt-1.5 text-2xl font-black leading-none tabular-nums sm:text-3xl", color, glow)}>{value}</div>
    </div>
  );
}

function Hint({ children, Icon = Info, tone = "muted" }: { children: ReactNode; Icon?: LucideIcon; tone?: "muted" | "amber" }) {
  return (
    <p className={cx("flex items-start gap-1.5 text-xs leading-5", tone === "amber" ? "text-[#FF9F43]/90" : "text-white/55")}>
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

function EmptyState({ Icon, text, action }: { Icon: LucideIcon; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[16px] border border-dashed border-white/15 bg-white/[0.02] px-4 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/5">
        <Icon className="h-5 w-5 text-white/40" aria-hidden="true" />
      </span>
      <p className="max-w-xs text-sm leading-6 text-white/60">{text}</p>
      {action}
    </div>
  );
}

function SkeletonCards({ label }: { label: string }) {
  return (
    <>
      <p className="sr-only" role="status">
        {label}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
        {[0, 1, 2].map((key) => (
          <div key={key} className="h-[176px] animate-pulse rounded-[16px] border border-white/5 bg-white/[0.03]" />
        ))}
      </div>
    </>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className={FIELD_LABEL}>{label}</span>
      {children}
      {hint ? <span className="block text-xs leading-5 text-white/45">{hint}</span> : null}
    </label>
  );
}

/** Brief/proof links can be any URL a user typed in, or just plain text — never a raw clickable
 *  anchor either way. A URL goes through Flap's own "leaving FLAP" warning gate and shows only
 *  its host, so the reader sees where it goes; plain text is just shown as-is. */
function LinkOrText({ value, label, locale }: { value: string; label: string; locale: string }) {
  if (!value) return null;
  return (
    <div className="space-y-1.5">
      <div className={LABEL}>{label}</div>
      {isHttpsUrl(value) ? (
        <ExternalLink url={value} locale={locale} className={LINK_PILL}>
          {hostOf(value)}
        </ExternalLink>
      ) : (
        <p className="whitespace-pre-wrap break-words rounded-[10px] border border-white/5 bg-black/40 px-3 py-2 text-sm leading-6 text-white/80">{value}</p>
      )}
    </div>
  );
}

/** Points, completed jobs, strikes and blacklist status for an applicant, a selected builder or a
 *  directory listing — the numbers a poster actually judges reliability on. */
function ReputationChips({ rep, t }: { rep?: Reputation; t: Translate }) {
  if (!rep) return null;
  return (
    <div className="space-y-2">
    <LevelBar points={Number(rep.points)} label={t("levels.lv")} pointsLabel={t("labels.points")} nextLabel={t("levels.nextAt")} />
    <div className="flex flex-wrap gap-1.5">
      <Chip Icon={CheckCircle2}>
        {t("labels.completedCount")} {rep.completed.toString()}
      </Chip>
      {rep.strikes > 0n ? (
        <Chip Icon={AlertTriangle} tone="amber">
          {t("labels.strikes")} {rep.strikes.toString()}
        </Chip>
      ) : null}
      {rep.blacklisted ? <Chip tone="red">{t("status.blacklisted")}</Chip> : null}
    </div>
    </div>
  );
}

/** X/Telegram pills for a poster, builder or applicant — omitted entirely for a field nobody set.
 *  Every handle is self-reported, so a group of them carries a short "verify first" note. */
function ContactPills({
  contact,
  xLabel,
  tgLabel,
  note,
  locale,
}: {
  contact?: { x: string; tg: string };
  xLabel: string;
  tgLabel: string;
  note?: string;
  locale: string;
}) {
  if (!contact || (!contact.x && !contact.tg)) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {contact.x ? (
          <ExternalLink url={`https://x.com/${contact.x.replace(/^@/, "")}`} locale={locale} className={CONTACT_PILL}>
            <span className="text-white/45">{xLabel}</span> {contact.x}
          </ExternalLink>
        ) : null}
        {contact.tg ? (
          <ExternalLink url={`https://t.me/${contact.tg.replace(/^@/, "")}`} locale={locale} className={CONTACT_PILL}>
            <span className="text-white/45">{tgLabel}</span> {contact.tg}
          </ExternalLink>
        ) : null}
      </div>
      {note ? <ContactNote text={note} /> : null}
    </div>
  );
}

function ContactNote({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-1.5 text-[11px] leading-4 text-[#FF9F43]/85">
      <ShieldAlert className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

/** One party on a bounty (poster or builder): who they are, then whatever track record and
 *  contact details are known about them. */
function PartyBlock({ label, address, children }: { label: string; address: string; children?: ReactNode }) {
  return (
    <div className="space-y-2.5 rounded-[12px] border border-white/[0.07] bg-white/[0.02] p-3">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar address={address} className="h-6 w-6" />
        <span className={LABEL}>{label}</span>
        <span className="ml-auto truncate font-mono text-xs text-white/75" title={address}>
          {shortAddr(address)}
        </span>
      </div>
      {children}
    </div>
  );
}

/** The face of a bounty: category, status, title, reward and time left. Shared by the browse
 *  cards and the live preview on the Post tab, so a poster sees exactly what builders will see.
 *  Built from spans only, since on a card it sits inside the expand/collapse button. */
function BountyFace({
  t,
  id,
  category,
  status,
  title,
  titlePlaceholder,
  reward,
  deadline,
  live,
  expanded,
  children,
}: {
  t: Translate;
  id?: number;
  category: string;
  status: Status;
  title: string;
  titlePlaceholder?: string;
  reward: string;
  deadline: number;
  live: boolean;
  expanded?: boolean;
  children?: ReactNode;
}) {
  return (
    <span className="block space-y-3">
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <CategoryTag category={category} label={t(CATEGORY_I18N_KEYS[category as Category] ?? "categories.dev")} />
          {id !== undefined ? <span className="shrink-0 font-mono text-[11px] text-white/35">#{id}</span> : null}
        </span>
        <StatusPill status={status} label={t(STATUS_I18N_KEYS[status])} />
      </span>
      <span
        className={cx(
          "line-clamp-2 break-words text-[15px] font-semibold leading-snug sm:min-h-[2.75rem]",
          title ? "text-white" : "text-white/30",
        )}
      >
        {title || titlePlaceholder}
      </span>
      {children}
      <span className="flex items-end justify-between gap-3 border-t border-white/5 pt-3">
        <span className="block min-w-0">
          <span className={cx("block", LABEL)}>{t("labels.reward")}</span>
          <span className="mt-1 flex min-w-0 items-center gap-1.5 text-base font-bold text-[#FCD535]">
            <Coins className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{reward}</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 pb-0.5 text-xs font-medium tabular-nums text-white/60">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {deadline ? live ? <Countdown targetTimeMs={deadline * 1000} fallback={formatDeadline(deadline)} /> : <span>{formatDeadline(deadline)}</span> : <span>-</span>}
          {expanded !== undefined ? (
            <ChevronDown
              className={cx("ml-0.5 h-4 w-4 transition-transform duration-200", expanded ? "rotate-180 text-[#FCD535]" : "text-white/40")}
              aria-hidden="true"
            />
          ) : null}
        </span>
      </span>
    </span>
  );
}

const TABS: Array<{ id: Tab; key: string; Icon: LucideIcon }> = [
  { id: "browse", key: "tabs.browse", Icon: LayoutGrid },
  { id: "post", key: "tabs.post", Icon: SquarePen },
  { id: "profile", key: "tabs.profile", Icon: UserRound },
  { id: "guide", key: "tabs.guide", Icon: BookOpen },
];

const RULES: Array<{ key: string; Icon: LucideIcon }> = [
  { key: "notices.rules", Icon: AlertTriangle },
  { key: "notices.reviewTimeout", Icon: Clock },
  { key: "notices.moderation", Icon: ShieldCheck },
];

/** The happy path, one node per guide step. The last node is drawn dashed/amber: it happens
 *  off-platform and the contract has no part in it. */
const FLOW_NODES: Array<{ key: string; Icon: LucideIcon; offChain?: boolean }> = [
  { key: "guide.flow.post", Icon: SquarePen },
  { key: "guide.flow.apply", Icon: Send },
  { key: "guide.flow.select", Icon: UserCheck },
  { key: "guide.flow.submit", Icon: FileCheck2 },
  { key: "guide.flow.approve", Icon: Trophy },
  { key: "guide.flow.settle", Icon: Handshake, offChain: true },
];
const GUIDE_STEP_COUNT = FLOW_NODES.length;
const GUIDE_TICK_MS = 2400;

const GUIDE_DETOURS: Array<{ key: string; Icon: LucideIcon; tone: string }> = [
  { key: "guide.detour.reopen", Icon: RotateCcw, tone: "text-[#FCD535]" },
  { key: "guide.detour.expired", Icon: AlertTriangle, tone: "text-[#FF8A91]" },
  { key: "guide.detour.timeout", Icon: Clock, tone: "text-[#22D3EE]" },
];

const GUIDE_LIMITS: Array<{ label: string; value: string }> = [
  { label: "guide.limits.deadline", value: "guide.limits.deadlineValue" },
  { label: "guide.limits.select", value: "guide.limits.selectValue" },
  { label: "guide.limits.review", value: "guide.limits.reviewValue" },
  { label: "guide.limits.applicants", value: "guide.limits.applicantsValue" },
  { label: "guide.limits.strikes", value: "guide.limits.strikesValue" },
  { label: "guide.limits.points", value: "guide.limits.pointsValue" },
];
const SAFETY_CHECKS = [
  "safety.check.1",
  "safety.check.2",
  "safety.check.3",
  "safety.check.4",
  "safety.check.5",
  "safety.check.6",
] as const;

/** Step copy per role, index-aligned with FLOW_NODES. */
const GUIDE_STEPS: Record<GuideRole, Array<{ title: string; body: string }>> = {
  poster: [
    { title: "guide.poster.s1.title", body: "guide.poster.s1.body" },
    { title: "guide.poster.s2.title", body: "guide.poster.s2.body" },
    { title: "guide.poster.s3.title", body: "guide.poster.s3.body" },
    { title: "guide.poster.s4.title", body: "guide.poster.s4.body" },
    { title: "guide.poster.s5.title", body: "guide.poster.s5.body" },
    { title: "guide.poster.s6.title", body: "guide.poster.s6.body" },
  ],
  builder: [
    { title: "guide.builder.s1.title", body: "guide.builder.s1.body" },
    { title: "guide.builder.s2.title", body: "guide.builder.s2.body" },
    { title: "guide.builder.s3.title", body: "guide.builder.s3.body" },
    { title: "guide.builder.s4.title", body: "guide.builder.s4.body" },
    { title: "guide.builder.s5.title", body: "guide.builder.s5.body" },
    { title: "guide.builder.s6.title", body: "guide.builder.s6.body" },
  ],
};

function SectionTitle({ Icon, children, tone = "text-[#FCD535]" }: { Icon: LucideIcon; children: string; tone?: string }) {
  return (
    <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/70">
      <Icon className={cx("h-4 w-4 shrink-0", tone)} aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </h4>
  );
}

/** Animated SVG workflow: a dim track runs between the first and last step badge; a lime
 *  overlay grows to the active step, with dashes that flow forward on every tick. Badges are
 *  buttons so a reader can jump to a step (which pauses autoplay). On narrow screens only the
 *  active label is shown, under the rail, so six labels never collide. */
function FlowRail({
  t,
  active,
  tick,
  playing,
  onSelect,
}: {
  t: Translate;
  active: number;
  tick: number;
  playing: boolean;
  onSelect: (index: number) => void;
}) {
  const n = FLOW_NODES.length;
  const progress = n > 1 ? active / (n - 1) : 0;
  const inset = `${50 / n}%`;
  const activeNode = FLOW_NODES[active];
  return (
    <div className="space-y-2">
      <div className="relative">
        <div aria-hidden="true" className="pointer-events-none absolute top-[17px] h-[3px] sm:top-[21px]" style={{ left: inset, right: inset }}>
          <svg className="block h-full w-full" viewBox="0 0 100 3" preserveAspectRatio="none">
            <line x1="0" y1="1.5" x2="100" y2="1.5" stroke="#3A3560" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            <g style={{ transform: `scaleX(${progress})`, transformOrigin: "0 0", transition: "transform 700ms ease-out" }}>
              <line x1="0" y1="1.5" x2="100" y2="1.5" stroke="#FCD535" strokeOpacity="0.35" strokeWidth="3" vectorEffect="non-scaling-stroke" />
              <line
                x1="0"
                y1="1.5"
                x2="100"
                y2="1.5"
                stroke="#FCD535"
                strokeWidth="3"
                strokeDasharray="2 1.2"
                vectorEffect="non-scaling-stroke"
                style={{ strokeDashoffset: -tick * 6.4, transition: playing ? `stroke-dashoffset ${GUIDE_TICK_MS}ms linear` : "none" }}
              />
            </g>
          </svg>
        </div>
        <div className="relative grid grid-cols-6">
          {FLOW_NODES.map((node, index) => {
            const isActive = index === active;
            const isDone = index < active;
            const amber = node.offChain;
            return (
              <button
                key={node.key}
                type="button"
                onClick={() => onSelect(index)}
                className="flex min-w-0 flex-col items-center gap-1.5 text-center focus-visible:outline-none"
              >
                <span
                  className={cx(
                    "relative flex h-9 w-9 items-center justify-center rounded-full border-2 bg-black transition-colors duration-300 sm:h-11 sm:w-11",
                    amber && "border-dashed",
                    isActive
                      ? amber
                        ? "border-[#FF9F43] bg-[#1F1006] text-[#FF9F43] shadow-[0_0_22px_-4px_rgba(255,159,67,0.7)]"
                        : "border-[#FCD535] bg-[#1C1300] text-[#FCD535] shadow-[0_0_22px_-4px_rgba(252,213,53,0.7)]"
                      : isDone
                        ? "border-[#FCD535]/50 text-[#FCD535]/80"
                        : amber
                          ? "border-[#FF9F43]/45 text-[#FF9F43]/60"
                          : "border-[#3A3560] text-white/45",
                  )}
                >
                  {isActive && playing ? (
                    <span
                      aria-hidden="true"
                      className={cx(
                        "pointer-events-none absolute inset-0 animate-ping rounded-full border motion-reduce:animate-none",
                        amber ? "border-[#FF9F43]/60" : "border-[#FCD535]/60",
                      )}
                    />
                  ) : null}
                  <node.Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                </span>
                <span
                  className={cx(
                    "hidden break-words text-[11px] font-semibold uppercase leading-tight sm:block",
                    isActive ? (amber ? "text-[#FF9F43]" : "text-white") : "text-white/50",
                  )}
                >
                  {t(node.key)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className={cx("text-center text-xs font-semibold uppercase sm:hidden", activeNode.offChain ? "text-[#FF9F43]" : "text-[#FCD535]")}>
        {active + 1} / {n} · {t(activeNode.key)}
      </p>
    </div>
  );
}

function TrustNode({ Icon, label, detail, primary }: { Icon: LucideIcon; label: string; detail?: string; primary?: boolean }) {
  return (
    <div
      className={cx(
        "relative z-10 flex h-full min-w-0 flex-col items-center justify-start gap-1.5 rounded-[12px] border px-1.5 py-2.5 text-center sm:p-3",
        primary ? "border-[#FCD535]/60 bg-[#1C1300]" : "border-[#3A3560] bg-[#0C0A20]",
      )}
    >
      <span
        className={cx(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border",
          primary ? "border-[#FCD535]/60 text-[#FCD535]" : "border-white/15 text-white/70",
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="break-words text-[11px] font-semibold uppercase leading-tight text-white sm:text-xs">{label}</span>
      {detail ? <span className="break-words text-[10px] leading-4 text-white/55 sm:text-[11px]">{detail}</span> : null}
    </div>
  );
}

/** Animated SVG trust model. Three equal columns, so the node centres sit at exactly 1/6, 1/2
 *  and 5/6 of the width and both SVGs can be anchored to them:
 *  - solid lime line, poster to contract to builder: everything the chain records;
 *  - dashed amber arc over the top, poster to builder: payment, chat and identity, which never
 *    touch the contract. */
function TrustDiagram({ t, tick, playing }: { t: Translate; tick: number; playing: boolean }) {
  const flow = (step: number) => ({
    strokeDashoffset: -tick * step,
    transition: playing ? `stroke-dashoffset ${GUIDE_TICK_MS}ms linear` : "none",
  });
  return (
    <div className="space-y-3">
      <div className="relative pt-14 sm:pt-12">
        <div aria-hidden="true" className="pointer-events-none absolute left-[16.667%] right-[16.667%] top-0 h-14 sm:h-12">
          <svg className="block h-full w-full" viewBox="0 0 100 48" preserveAspectRatio="none">
            <path
              d="M0 48 C 0 6, 100 6, 100 48"
              fill="none"
              stroke="#FF9F43"
              strokeOpacity="0.9"
              strokeWidth="1.5"
              strokeDasharray="5 5"
              vectorEffect="non-scaling-stroke"
              style={flow(20)}
            />
          </svg>
        </div>
        <div className="absolute inset-x-0 top-0 flex justify-center px-6">
          <span className="rounded-full border border-[#FF9F43]/45 bg-[#1F1006] px-2.5 py-1 text-center text-[10px] font-semibold leading-tight text-[#FF9F43] sm:text-[11px]">
            {t("guide.trust.offchain")}
          </span>
        </div>
        <div className="relative grid grid-cols-3">
          <div aria-hidden="true" className="pointer-events-none absolute left-[16.667%] right-[16.667%] top-1/2 h-[3px] -translate-y-1/2">
            <svg className="block h-full w-full" viewBox="0 0 100 3" preserveAspectRatio="none">
              <line x1="0" y1="1.5" x2="100" y2="1.5" stroke="#FCD535" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <line
                x1="0"
                y1="1.5"
                x2="100"
                y2="1.5"
                stroke="#07061A"
                strokeWidth="2"
                strokeDasharray="1 7"
                vectorEffect="non-scaling-stroke"
                style={flow(16)}
              />
            </svg>
          </div>
          <div className="px-1.5 sm:px-4">
            <TrustNode Icon={Megaphone} label={t("guide.trust.poster")} />
          </div>
          <div className="px-1.5 sm:px-4">
            <TrustNode Icon={Database} label={t("guide.trust.ledger")} detail={t("guide.trust.ledgerBody")} primary />
          </div>
          <div className="px-1.5 sm:px-4">
            <TrustNode Icon={Hammer} label={t("guide.trust.builder")} />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/60">
        <span className="flex items-center gap-1.5">
          <svg aria-hidden="true" className="h-2 w-6" viewBox="0 0 24 4">
            <line x1="0" y1="2" x2="24" y2="2" stroke="#FCD535" strokeWidth="2" />
          </svg>
          {t("guide.trust.legendOn")}
        </span>
        <span className="flex items-center gap-1.5">
          <svg aria-hidden="true" className="h-2 w-6" viewBox="0 0 24 4">
            <line x1="0" y1="2" x2="24" y2="2" stroke="#FF9F43" strokeWidth="2" strokeDasharray="4 3" />
          </svg>
          {t("guide.trust.legendOff")}
        </span>
      </div>
    </div>
  );
}

/** Safety block — shared by the Guide page. States plainly that the contract records points and
 *  status only, and that every contact handle is self-reported. */
function SafetyPanel({ t }: { t: Translate }) {
  return (
    <div className="space-y-3 rounded-[16px] border border-[#FF9F43]/30 bg-gradient-to-b from-[#1F1006] to-black p-4">
      <SectionTitle Icon={ShieldAlert} tone="text-[#FF9F43]">
        {t("safety.title")}
      </SectionTitle>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-[12px] border border-white/10 bg-black/40 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Database className="h-4 w-4 shrink-0 text-[#FCD535]" aria-hidden="true" />
            <span className="min-w-0">{t("safety.onchain.title")}</span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-white/65">{t("safety.onchain.body")}</p>
        </div>
        <div className="rounded-[12px] border border-white/10 bg-black/40 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <UserRound className="h-4 w-4 shrink-0 text-[#FF9F43]" aria-hidden="true" />
            <span className="min-w-0">{t("safety.contact.title")}</span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-white/65">{t("safety.contact.body")}</p>
        </div>
      </div>
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#FF9F43]">{t("safety.check.title")}</div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {SAFETY_CHECKS.map((key) => (
            <li key={key} className="flex items-start gap-2 text-xs leading-5 text-white/75">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FCD535]" aria-hidden="true" />
              <span className="min-w-0">{t(key)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The Guide tab: role switch, animated workflow, step-by-step list, detours, trust model,
 *  safety checklist and the contract's timers. Its own timer only runs while it's mounted. */
function GuideView({ t }: { t: Translate }) {
  const [role, setRole] = useState<GuideRole>("poster");
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setTick((value) => value + 1);
      setActive((value) => (value + 1) % GUIDE_STEP_COUNT);
    }, GUIDE_TICK_MS);
    return () => clearInterval(timer);
  }, [playing]);

  function pick(index: number) {
    setPlaying(false);
    setActive(index);
  }

  function switchRole(next: GuideRole) {
    setRole(next);
    setActive(0);
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-base font-bold uppercase tracking-wide text-white sm:text-lg">{t("guide.title")}</h3>
        <p className="text-sm leading-6 text-white/60">{t("guide.subtitle")}</p>
      </div>

      <div className={cx("space-y-4 p-3 sm:p-4", PANEL)}>
        <div className="flex items-center justify-between gap-2">
          <div className="grid min-w-0 grid-cols-2 gap-1 rounded-[12px] border border-white/10 bg-white/[0.03] p-1">
            {(["poster", "builder"] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={role === item}
                onClick={() => switchRole(item)}
                className={cx(
                  "h-8 min-w-0 truncate rounded-[8px] px-3 text-[11px] font-semibold uppercase tracking-wide transition-colors sm:text-xs",
                  role === item ? "bg-[#FCD535] text-black" : "text-white/60 hover:bg-white/5 hover:text-white",
                )}
              >
                {t(item === "poster" ? "guide.role.poster" : "guide.role.builder")}
              </button>
            ))}
          </div>
          <GButton
            size="sm"
            variant="outline"
            className="shrink-0"
            aria-label={playing ? t("actions.pause") : t("actions.play")}
            onClick={() => setPlaying((value) => !value)}
          >
            {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
            <span className="hidden sm:inline">{playing ? t("actions.pause") : t("actions.play")}</span>
          </GButton>
        </div>

        <FlowRail t={t} active={active} tick={tick} playing={playing} onSelect={pick} />

        <ol className="space-y-2">
          {FLOW_NODES.map((node, index) => {
            const isActive = index === active;
            const step = GUIDE_STEPS[role][index];
            return (
              <li key={`${role}-${node.key}`}>
                <button
                  type="button"
                  onClick={() => pick(index)}
                  className={cx(
                    "flex w-full items-start gap-3 rounded-[12px] border p-3 text-left transition-colors duration-300",
                    isActive ? "border-[#FCD535]/55 bg-[#1C1300]" : "border-white/10 bg-black/30 hover:border-white/20",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                      isActive ? "bg-[#FCD535] text-black" : "border border-white/15 text-white/60",
                    )}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx("block text-sm font-semibold", isActive ? "text-[#FCD535]" : "text-white")}>{t(step.title)}</span>
                    <span className="mt-1 block text-xs leading-5 text-white/65">{t(step.body)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="space-y-2">
        <SectionTitle Icon={RotateCcw}>{t("guide.detours.title")}</SectionTitle>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {GUIDE_DETOURS.map((detour) => (
            <div key={detour.key} className="flex items-start gap-2.5 rounded-[12px] border border-white/10 bg-black/30 p-3">
              <detour.Icon className={cx("mt-0.5 h-4 w-4 shrink-0", detour.tone)} aria-hidden="true" />
              <span className="min-w-0 text-xs leading-5 text-white/75">{t(detour.key)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={cx("space-y-3 p-3 sm:p-4", PANEL)}>
        <SectionTitle Icon={Database}>{t("guide.trust.title")}</SectionTitle>
        <TrustDiagram t={t} tick={tick} playing={playing} />
      </div>

      <SafetyPanel t={t} />

      <div className="space-y-2">
        <SectionTitle Icon={Clock}>{t("guide.limits.title")}</SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {GUIDE_LIMITS.map((item) => (
            <div key={item.label} className="flex min-w-0 flex-col justify-between gap-2 rounded-[12px] border border-white/10 bg-[#0E0B24] p-3">
              <div className="break-words text-[11px] font-medium uppercase leading-4 text-white/50">{t(item.label)}</div>
              <div className="break-words text-base font-semibold leading-snug text-[#FCD535]">{t(item.value)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Builder Finder art pinned through Flap's own image uploader (sdk.uploadImage / flap.sh).
 *  An empty CID falls back to the built-in gradient mark, so the app never shows a broken image. */
const BRAND_CIDS = {
  mascot: "",
  banner: "",
};

/** Cosmetic level from on-chain points (one approval = +100): level n starts at 50·n·(n−1),
 *  so Lv2 = 100, Lv3 = 300, Lv4 = 600, Lv5 = 1000. Purely a UI reading of `points`. */
function levelFor(points: number) {
  let level = 1;
  while (level < 99 && 50 * (level + 1) * level <= points) level += 1;
  const floor = 50 * level * (level - 1);
  const next = 50 * (level + 1) * level;
  return { level, next, pct: Math.max(0, Math.min(100, Math.round(((points - floor) / (next - floor)) * 100))) };
}

/** Deterministic star positions (no randomness, so server and client render the same). */
const STARS = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37.7) % 100,
  top: (i * 23.3) % 64,
  size: 1 + (i % 3),
  delay: ((i % 7) * 0.45).toFixed(2),
  duration: (2.4 + (i % 5) * 0.7).toFixed(2),
}));

function Stars({ count }: { count: number }) {
  return (
    <>
      {STARS.slice(0, count).map((star, index) => (
        <span
          key={index}
          className="absolute animate-pulse rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)] motion-reduce:animate-none"
          style={{
            left: `${star.left}%`,
            top: `${star.top}%`,
            width: star.size,
            height: star.size,
            animationDelay: `${star.delay}s`,
            animationDuration: `${star.duration}s`,
          }}
        />
      ))}
    </>
  );
}

/** Page-wide backdrop: slow violet and gold glows plus a few pulsing sparks behind every tab. */
function NightSky() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute left-1/2 top-[30%] h-[520px] w-[90%] -translate-x-1/2 animate-pulse rounded-full bg-[#6D28D9]/15 blur-[120px] [animation-duration:11s] motion-reduce:animate-none" />
      <div className="absolute -left-[10%] bottom-[5%] h-[420px] w-[50%] animate-pulse rounded-full bg-[#FCD535]/5 blur-[110px] [animation-delay:3s] [animation-duration:13s] motion-reduce:animate-none" />
      {[12, 28, 46, 63, 79, 91].map((left, index) => (
        <span
          key={left}
          className={cx(
            "absolute h-1.5 w-1.5 animate-pulse rounded-full motion-reduce:animate-none",
            index % 2 ? "bg-[#FCD535]/80 shadow-[0_0_14px_4px_rgba(252,213,53,0.45)]" : "bg-[#C084FC]/80 shadow-[0_0_14px_4px_rgba(168,85,247,0.45)]",
          )}
          style={{ left: `${left}%`, top: `${18 + ((index * 29) % 70)}%`, animationDelay: `${index * 0.9}s`, animationDuration: `${5 + (index % 3) * 2}s` }}
        />
      ))}
    </div>
  );
}

/** Gentle up-and-down float. Updates the transform on a ref (no React re-render) and stays
 *  still when the viewer asked for reduced motion: the probe is hidden by motion-reduce. */
function Floating({ children, amplitude = 10, period = 7000, className }: { children: ReactNode; amplitude?: number; period?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!probe.current || probe.current.offsetParent === null) return undefined;
    const start = Date.now();
    const id = setInterval(() => {
      const y = Math.sin(((Date.now() - start) / period) * Math.PI * 2) * amplitude;
      if (ref.current) ref.current.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
    }, 33);
    return () => clearInterval(id);
  }, [amplitude, period]);
  return (
    <div ref={ref} className={cx("relative will-change-transform", className)}>
      <span ref={probe} aria-hidden="true" className="absolute left-0 top-0 h-px w-px motion-reduce:hidden" />
      {children}
    </div>
  );
}

function BrandMark() {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-gradient-to-br from-[#2A1F5C] to-[#120E2C] shadow-[0_0_0_1px_rgba(252,213,53,0.35),0_10px_30px_-10px_rgba(252,213,53,0.8)] sm:h-12 sm:w-12">
      {BRAND_CIDS.mascot ? (
        <IpfsImage alt="" cid={BRAND_CIDS.mascot} loading="eager" className="h-full w-full object-contain p-1" />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FFE680] to-[#F5A300] text-[#1C1300]">
          <Hammer className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

function HeroBanner({ alt, rewardTitle, rewardBody }: { alt: string; rewardTitle: string; rewardBody: string }) {
  return (
    <Floating className="min-w-0 pb-6 lg:pb-0">
      <div aria-hidden="true" className="absolute -inset-5 rounded-[36px] bg-gradient-to-br from-[#FCD535]/40 to-[#A855F7]/45 opacity-70 blur-[40px]" />
      <div className="relative rounded-[26px] bg-gradient-to-br from-[#FCD535] via-[#A855F7] to-[#FCD535] p-[2px]">
        <div className="relative aspect-[2064/960] overflow-hidden rounded-[24px] bg-black">
          {BRAND_CIDS.banner ? (
            <IpfsImage alt={alt} cid={BRAND_CIDS.banner} loading="eager" className="block h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_30%,rgba(252,213,53,0.35),transparent_55%),radial-gradient(circle_at_75%_70%,rgba(168,85,247,0.45),transparent_60%)]">
              <Trophy className="h-16 w-16 text-[#FCD535]/80" aria-hidden="true" />
            </div>
          )}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 animate-shimmer bg-[linear-gradient(110deg,transparent_35%,rgba(255,255,255,0.14)_50%,transparent_65%)] bg-[length:250%_100%] [animation-duration:7s] motion-reduce:animate-none" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 shadow-[inset_0_0_80px_rgba(0,0,0,0.55)]" />
        </div>
      </div>
      <div className="absolute -bottom-1 left-3 flex items-center gap-2.5 rounded-[14px] border border-[#A88CFF]/20 bg-[#120E2C] px-3 py-2 shadow-[0_20px_40px_-20px_rgba(0,0,0,0.8)] sm:-left-4 lg:-bottom-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#FCD535]/15 text-[#FCD535]">
          <Trophy className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-xs leading-4">
          <b className="block text-white">{rewardTitle}</b>
          <span className="text-[#ABA5CC]">{rewardBody}</span>
        </span>
      </div>
    </Floating>
  );
}

/** The mascot as the board's guide, with a speech bubble above the bounty and builder lists. */
function MascotGuide({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex items-end gap-3">
      <Floating amplitude={6} period={4500} className="h-16 w-16 shrink-0 sm:h-20 sm:w-20">
        {BRAND_CIDS.mascot ? (
          <IpfsImage alt="" cid={BRAND_CIDS.mascot} className="h-full w-full object-contain drop-shadow-[0_12px_24px_rgba(252,213,53,0.35)]" />
        ) : (
          <span className="flex h-full w-full items-center justify-center rounded-[18px] bg-gradient-to-br from-[#FFE680] to-[#F5A300] text-[#1C1300]">
            <Hammer className="h-7 w-7" aria-hidden="true" />
          </span>
        )}
      </Floating>
      <div className="relative min-w-0 flex-1 rounded-[16px] border border-[#A88CFF]/20 bg-[#120E2C]/80 px-3.5 py-2.5 sm:px-4 sm:py-3">
        <span aria-hidden="true" className="absolute -left-[7px] bottom-5 h-3 w-3 rotate-45 border-b border-l border-[#A88CFF]/20 bg-[#120E2C]" />
        <p className="text-[11px] font-black uppercase tracking-[0.1em] text-[#FCD535]">{title}</p>
        <p className="mt-0.5 text-sm leading-5 text-white/85">{body}</p>
      </div>
    </div>
  );
}

/** Level badge + XP bar for a builder's on-chain points. */
function LevelBar({ points, label, pointsLabel, nextLabel }: { points: number; label: string; pointsLabel: string; nextLabel: string }) {
  const { level, next, pct } = levelFor(points);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.06em] text-[#ABA5CC]">
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded-full bg-[#FCD535] px-2 py-0.5 text-[10px] font-black text-[#1C1300] shadow-[0_0_14px_rgba(252,213,53,0.55)]">
            {label} {level}
          </span>
          <span className="tabular-nums">
            {pointsLabel} {points}
          </span>
        </span>
        <span className="tabular-nums">
          {nextLabel} {next}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#F5A300] to-[#FCD535] shadow-[0_0_12px_rgba(252,213,53,0.7)] transition-[width] duration-700"
          style={{ width: `${Math.max(pct, 4)}%` }}
        />
      </div>
    </div>
  );
}

export default function Component() {
  const sdk = useFlapSdk({ chainId: CHAIN_ID });
  const { wallet, i18n } = sdk;
  const t = i18n.t;
  const locale = i18n.locale;

  const [tab, setTab] = useState<Tab>("browse");
  const [browseView, setBrowseView] = useState<"bounties" | "builders">("bounties");
  const [bounties, setBounties] = useState<Bounty[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Read failures are kept apart from transaction errors: nothing was signed, so the message must
  // not tell the user to check their wallet, and it offers a retry instead.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [txState, setTxState] = useState<TxButtonState>("idle");
  const [activeId, setActiveId] = useState<number | null>(null);
  const [proofDraftId, setProofDraftId] = useState<number | null>(null);
  const [proofDraft, setProofDraft] = useState("");
  const [applicants, setApplicants] = useState<Record<number, `0x${string}`[]>>({});
  const [myApplied, setMyApplied] = useState<Record<number, boolean>>({});
  const [applicantsOpenId, setApplicantsOpenId] = useState<number | null>(null);
  const [expandedBountyId, setExpandedBountyId] = useState<number | null>(null);
  const [expandedBuilderKey, setExpandedBuilderKey] = useState<string | null>(null);
  const [applicantsLoading, setApplicantsLoading] = useState(false);
  // Keyed by lowercased address — fetched lazily and cached so the same poster/builder/applicant
  // appearing on multiple bounties only costs one read each.
  const [contacts, setContacts] = useState<Record<string, { x: string; tg: string }>>({});
  const [posterReports, setPosterReports] = useState<Record<string, bigint>>({});
  const [posterHistory, setPosterHistory] = useState<Record<string, { approved: number; rejected: number } | "unavailable">>({});
  const [reputations, setReputations] = useState<Record<string, Reputation>>({});
  const [categoryFilter, setCategoryFilter] = useState<"All" | Category>("All");
  const [bountyLimit, setBountyLimit] = useState(PAGE_SIZE);
  const [bountyTotal, setBountyTotal] = useState(0);
  const [builderLimit, setBuilderLimit] = useState(PAGE_SIZE);
  const [builderTotal, setBuilderTotal] = useState(0);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [profileLoadedFor, setProfileLoadedFor] = useState<string | null>(null);
  const [rejectConfirmId, setRejectConfirmId] = useState<number | null>(null);
  const fetchedContactsRef = useRef<Set<string>>(new Set());
  const fetchedReportsRef = useRef<Set<string>>(new Set());
  const fetchedPosterHistoryRef = useRef<Set<string>>(new Set());
  const fetchedReputationRef = useRef<Set<string>>(new Set());

  const [builders, setBuilders] = useState<`0x${string}`[]>([]);
  const [buildersLoading, setBuildersLoading] = useState(false);
  const [openForWorkOnly, setOpenForWorkOnly] = useState(false);
  const [builderProfiles, setBuilderProfiles] = useState<
    Record<string, { available: boolean; rate: string; skills: string; github: string; portfolio: string }>
  >({});
  const fetchedBuilderProfileRef = useRef<Set<string>>(new Set());

  // Whether the connected wallet has X or Telegram set — null until checked. Needed outside the
  // Profile tab too, to gate Post/Apply with a friendly message instead of a raw contract revert.
  const [myHasContact, setMyHasContact] = useState<boolean | null>(null);

  const [postTitle, setPostTitle] = useState("");
  const [postBrief, setPostBrief] = useState("");
  const [postReward, setPostReward] = useState("");
  const [postCategory, setPostCategory] = useState<Category>("Dev");
  const [postDeadline, setPostDeadline] = useState("");

  const [profile, setProfile] = useState<Reputation | null>(null);
  const [profileAvailable, setProfileAvailable] = useState(false);
  const [profileRate, setProfileRate] = useState("");
  const [profileSkills, setProfileSkills] = useState("");
  const [profileX, setProfileX] = useState("");
  const [profileTg, setProfileTg] = useState("");
  const [profileGithub, setProfileGithub] = useState("");
  const [profilePortfolio, setProfilePortfolio] = useState("");

  const txErrorMessages = useMemo(
    () => ({
      userRejected: t("errors.userRejected"),
      walletDisconnected: t("errors.walletDisconnected"),
      wrongNetwork: t("errors.wrongNetwork"),
      insufficientFunds: t("errors.insufficientFunds"),
      simulationFailed: t("errors.simulationFailed"),
      reverted: t("errors.reverted"),
      unknown: t("errors.unknown"),
    }),
    [t],
  );

  const loadBounties = useCallback(async () => {
    if (!IS_LIVE) {
      setBounties([]);
      return;
    }
    setLoading(true);
    setError(null);
    setLoadError(null);
    try {
      const count = await sdk.readContract<bigint>({
        address: CONTRACT_ADDRESS,
        abi: BuilderBountiesAbi,
        functionName: "bountyCount",
      });
      const total = Number(count);
      setBountyTotal(total);
      const ids = Array.from({ length: total }, (_, index) => total - 1 - index).slice(0, bountyLimit);
      const rows = await Promise.all(
        ids.map(async (id) => {
          const tuple = await sdk.readContract<BountyTuple>({
            address: CONTRACT_ADDRESS,
            abi: BuilderBountiesAbi,
            functionName: "bounties",
            args: [BigInt(id)],
          });
          return toBounty(id, tuple);
        }),
      );
      setBounties(rows);
      const addresses = new Set<`0x${string}`>();
      rows.forEach((b) => {
        if (b.poster !== ZERO_ADDRESS) addresses.add(b.poster);
        if (b.builder !== ZERO_ADDRESS) addresses.add(b.builder);
      });
      addresses.forEach((addr) => {
        void ensureContact(addr);
        void ensurePosterReports(addr);
        void ensurePosterHistory(addr);
      });
      rows.forEach((b) => {
        if (b.builder !== ZERO_ADDRESS) void ensureReputation(b.builder);
      });
      if (wallet.address) {
        const openRows = rows.filter((b) => b.status === 0);
        const mine = wallet.address;
        const applied = await Promise.all(
          openRows.map((b) =>
            sdk.readContract<boolean>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "hasApplied", args: [BigInt(b.id), mine] }),
          ),
        );
        setMyApplied((prev) => {
          const next = { ...prev };
          openRows.forEach((b, i) => {
            next[b.id] = applied[i];
          });
          return next;
        });
      }
    } catch {
      setLoadError(t("errors.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [sdk, t, wallet.address, bountyLimit]);

  /** Fetches and caches an address's X/Telegram handles once — same address across many
   *  bounties costs one read, not one per appearance. */
  const ensureContact = useCallback(
    async (address: `0x${string}`) => {
      const key = address.toLowerCase();
      if (fetchedContactsRef.current.has(key)) return;
      fetchedContactsRef.current.add(key);
      try {
        const [x, tg] = await Promise.all([
          sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "xHandle", args: [address] }),
          sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "tgHandle", args: [address] }),
        ]);
        setContacts((prev) => ({ ...prev, [key]: { x, tg } }));
      } catch {
        fetchedContactsRef.current.delete(key);
      }
    },
    [sdk],
  );

  /** A poster's non-payment report count — shown so a builder can self-vet before applying. */
  const ensurePosterReports = useCallback(
    async (address: `0x${string}`) => {
      const key = address.toLowerCase();
      if (fetchedReportsRef.current.has(key)) return;
      fetchedReportsRef.current.add(key);
      try {
        const count = await sdk.readContract<bigint>({
          address: CONTRACT_ADDRESS,
          abi: BuilderBountiesAbi,
          functionName: "posterNonPaymentReports",
          args: [address],
        });
        setPosterReports((prev) => ({ ...prev, [key]: count }));
      } catch {
        fetchedReportsRef.current.delete(key);
      }
    },
    [sdk],
  );

  /** A poster's approved/rejected counts, read from FSI (ns="bounty", Template L) since the
   *  contract itself keeps no counter. Two spoofing holes were found after U-11 shipped and are
   *  closed here: (U-14) a poster can post a bounty titled "approved" and cancel it, which writes
   *  a row with actor = poster and data = "approved" but related = the zero address — a real
   *  approval always names the builder in `related`, so that's excluded. (U-15) a selected builder
   *  can submit "rejected" as their proof link, which writes a row with related = poster and
   *  data = "rejected" one sequence number after that bounty's "selected" row — a real rejection
   *  can only come after the proof row, never in the proof row's own position, so a matching row
   *  sitting immediately after "selected" (same bounty id, seq - 1) is excluded too.
   *  Shows "unavailable" rather than a false "0" if the FSI read fails — a missing record must
   *  never look like a clean one. */
  const ensurePosterHistory = useCallback(
    async (address: `0x${string}`) => {
      const key = address.toLowerCase();
      if (fetchedPosterHistoryRef.current.has(key)) return;
      fetchedPosterHistoryRef.current.add(key);
      try {
        const fsiPath = `${CONTRACT_ADDRESS}/L/bounty`;
        const approvedResponse = await sdk.readFsi(fsiPath, { actor: address, limit: "1000" });
        const relatedResponse = await sdk.readFsi(fsiPath, { related: address, limit: "1000" });
        const approvedRows = ((approvedResponse as { items?: unknown[] }).items ?? []) as Record<string, unknown>[];
        const relatedRows = ((relatedResponse as { items?: unknown[] }).items ?? []) as Record<string, unknown>[];
        const fieldKey = "data";

        const approved = approvedRows.filter((row) => {
          const related = String(row.related ?? "").toLowerCase();
          return row[fieldKey] === "approved" && related !== ZERO_ADDRESS.toLowerCase();
        }).length;

        const selectedSeqKeys = new Set(
          relatedRows.filter((row) => row[fieldKey] === "selected").map((row) => `${row.id}:${row.seq}`),
        );
        const rejected = relatedRows.filter((row) => {
          const text = row[fieldKey];
          if (text !== "rejected" && text !== "rejected-expired") return false;
          const precedingSeqKey = `${row.id}:${Number(row.seq) - 1}`;
          return !selectedSeqKeys.has(precedingSeqKey);
        }).length;

        setPosterHistory((prev) => ({ ...prev, [key]: { approved, rejected } }));
      } catch {
        setPosterHistory((prev) => ({ ...prev, [key]: "unavailable" }));
      }
    },
    [sdk],
  );

  /** A builder's track record (points/completed/strikes/blacklisted) — shown for applicants and a
   *  selected builder so a poster can actually judge reliability, not just see an address. */
  const ensureReputation = useCallback(
    async (address: `0x${string}`) => {
      const key = address.toLowerCase();
      if (fetchedReputationRef.current.has(key)) return;
      fetchedReputationRef.current.add(key);
      try {
        const [points, completed, strikes, blacklisted] = await Promise.all([
          sdk.readContract<bigint>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "builderPoints", args: [address] }),
          sdk.readContract<bigint>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "buildersCompleted", args: [address] }),
          sdk.readContract<bigint>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "builderMissedStrikes", args: [address] }),
          sdk.readContract<boolean>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "builderBlacklisted", args: [address] }),
        ]);
        setReputations((prev) => ({ ...prev, [key]: { points, completed, strikes, blacklisted } }));
      } catch {
        fetchedReputationRef.current.delete(key);
      }
    },
    [sdk],
  );

  const loadBuilders = useCallback(async () => {
    if (!IS_LIVE) {
      setBuilders([]);
      return;
    }
    setBuildersLoading(true);
    try {
      const count = await sdk.readContract<bigint>({
        address: CONTRACT_ADDRESS,
        abi: BuilderBountiesAbi,
        functionName: "registeredBuilderCount",
      });
      const total = Number(count);
      setBuilderTotal(total);
      const indexes = Array.from({ length: total }, (_, index) => total - 1 - index).slice(0, builderLimit);
      const addresses = await Promise.all(
        indexes.map((index) =>
          sdk.readContract<`0x${string}`>({
            address: CONTRACT_ADDRESS,
            abi: BuilderBountiesAbi,
            functionName: "registeredBuilderAt",
            args: [BigInt(index)],
          }),
        ),
      );
      setBuilders(addresses);
      addresses.forEach((addr) => {
        void ensureReputation(addr);
        void ensureContact(addr);
        void ensureBuilderProfile(addr);
      });
    } catch {
      setLoadError(t("errors.loadFailed"));
    } finally {
      setBuildersLoading(false);
    }
  }, [sdk, t, builderLimit]);

  /** The rest of a builder's listing beyond X/TG (already cached by ensureContact) and
   *  points/completed/strikes (already cached by ensureReputation) — kept separate since this
   *  data is only needed in the Builders directory, not on every bounty card. */
  const ensureBuilderProfile = useCallback(
    async (address: `0x${string}`) => {
      const key = address.toLowerCase();
      if (fetchedBuilderProfileRef.current.has(key)) return;
      fetchedBuilderProfileRef.current.add(key);
      try {
        const [available, rate, skills, github, portfolio] = await Promise.all([
          sdk.readContract<boolean>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "openForWork", args: [address] }),
          sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "rateLabel", args: [address] }),
          sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "skillsLabel", args: [address] }),
          sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "githubHandle", args: [address] }),
          sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "portfolioLink", args: [address] }),
        ]);
        setBuilderProfiles((prev) => ({ ...prev, [key]: { available, rate, skills, github, portfolio } }));
      } catch {
        fetchedBuilderProfileRef.current.delete(key);
      }
    },
    [sdk],
  );

  const loadProfile = useCallback(async () => {
    if (!IS_LIVE || !wallet.address) {
      setProfile(null);
      return;
    }
    try {
      const [points, completed, strikes, blacklisted, openWork, rate, skills, x, tg, github, portfolio] = await Promise.all([
        sdk.readContract<bigint>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "builderPoints", args: [wallet.address] }),
        sdk.readContract<bigint>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "buildersCompleted", args: [wallet.address] }),
        sdk.readContract<bigint>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "builderMissedStrikes", args: [wallet.address] }),
        sdk.readContract<boolean>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "builderBlacklisted", args: [wallet.address] }),
        sdk.readContract<boolean>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "openForWork", args: [wallet.address] }),
        sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "rateLabel", args: [wallet.address] }),
        sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "skillsLabel", args: [wallet.address] }),
        sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "xHandle", args: [wallet.address] }),
        sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "tgHandle", args: [wallet.address] }),
        sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "githubHandle", args: [wallet.address] }),
        sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "portfolioLink", args: [wallet.address] }),
      ]);
      setProfile({ points, completed, strikes, blacklisted });
      setProfileAvailable(openWork);
      setProfileRate(rate);
      setProfileSkills(skills);
      setProfileX(x);
      setProfileTg(tg);
      setProfileGithub(github);
      setProfilePortfolio(portfolio);
      setProfileLoadedFor(wallet.address.toLowerCase());
    } catch {
      setLoadError(t("errors.loadFailed"));
    }
  }, [sdk, t, wallet.address]);

  useEffect(() => {
    setProfileLoadedFor(null);
  }, [wallet.address]);

  useEffect(() => {
    void loadBounties();
  }, [loadBounties]);

  useEffect(() => {
    const timer = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (tab === "profile") void loadProfile();
  }, [tab, loadProfile]);

  useEffect(() => {
    if (tab === "browse" && browseView === "builders") void loadBuilders();
  }, [tab, browseView, loadBuilders]);

  useEffect(() => {
    if (!IS_LIVE || !wallet.address) {
      setMyHasContact(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [x, tg] = await Promise.all([
          sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "xHandle", args: [wallet.address as `0x${string}`] }),
          sdk.readContract<string>({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName: "tgHandle", args: [wallet.address as `0x${string}`] }),
        ]);
        if (!cancelled) setMyHasContact(Boolean(x) || Boolean(tg));
      } catch {
        if (!cancelled) setMyHasContact(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sdk, wallet.address]);

  const openCount = bounties.filter((b) => b.status === 0).length;
  const completedCount = bounties.filter((b) => b.status === 3).length;
  const builderCount = useMemo(() => new Set(bounties.filter((b) => b.builder !== ZERO_ADDRESS).map((b) => b.builder)).size, [bounties]);
  // Expired/Cancelled listings are dead weight in the active list — everything else, including
  // Approved, stays visible (a builder still needs to see it to use the report-non-payment action).
  const visibleBounties = useMemo(() => bounties.filter((b) => b.status !== 4 && b.status !== 5), [bounties]);
  const filteredBounties = useMemo(
    () => (categoryFilter === "All" ? visibleBounties : visibleBounties.filter((b) => b.category === categoryFilter)),
    [visibleBounties, categoryFilter],
  );
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: visibleBounties.length };
    CATEGORIES.forEach((category) => {
      counts[category] = visibleBounties.filter((b) => b.category === category).length;
    });
    return counts;
  }, [visibleBounties]);

  const canWrite = IS_LIVE && wallet.isConnected && !wallet.isWrongNetwork;

  async function runWrite(functionName: string, args: unknown[], id: number, successMessage: string): Promise<boolean> {
    setActiveId(id);
    setError(null);
    try {
      setTxState("simulating");
      const simulation = await sdk.simulateContract({ address: CONTRACT_ADDRESS, abi: BuilderBountiesAbi, functionName, args });
      setTxState("writing");
      const hash = await sdk.writeContract(simulation.request);
      setTxState("confirming");
      await sdk.waitForTx(hash);
      setTxState("success");
      sdk.notify.success(successMessage);
      await loadBounties();
      if (tab === "profile") await loadProfile();
      return true;
    } catch (nextError) {
      setError(handleTxError(nextError, txErrorMessages));
      setTxState("failed");
      return false;
    } finally {
      setActiveId(null);
    }
  }

  function retryLoad() {
    setLoadError(null);
    void loadBounties();
    if (tab === "browse" && browseView === "builders") void loadBuilders();
    if (tab === "profile") void loadProfile();
  }

  async function submitPost() {
    if (!myHasContact) {
      setError(t("errors.contactRequired"));
      return;
    }
    if (!postTitle.trim()) {
      setError(t("errors.titleRequired"));
      return;
    }
    if (!postReward.trim()) {
      setError(t("errors.rewardRequired"));
      return;
    }
    const deadlineUnix = postDeadline ? Math.floor(new Date(`${postDeadline}T23:59:59Z`).getTime() / 1000) : 0;
    if (!deadlineUnix || deadlineUnix < nowSec + MIN_POST_DURATION_SECONDS) {
      setError(t("errors.deadlineTooSoon"));
      return;
    }
    if (deadlineUnix > nowSec + MAX_BOUNTY_DURATION_SECONDS) {
      setError(t("errors.deadlineTooFar"));
      return;
    }
    const ok = await runWrite(
      "postBounty",
      [postTitle.trim(), postBrief.trim(), postReward.trim(), postCategory, BigInt(deadlineUnix)],
      -1,
      t("messages.postSuccess"),
    );
    if (ok) {
      setPostTitle("");
      setPostBrief("");
      setPostReward("");
      setPostDeadline("");
    }
  }

  async function confirmProof(id: number) {
    if (!proofDraft.trim()) {
      setError(t("errors.proofRequired"));
      return;
    }
    const ok = await runWrite("submitProof", [BigInt(id), proofDraft.trim()], id, t("messages.submitSuccess"));
    if (ok) {
      setProofDraftId(null);
      setProofDraft("");
    }
  }

  async function saveProfile() {
    const ok = await runWrite(
      "setProfile",
      [
        {
          available: profileAvailable,
          rate: profileRate.trim(),
          skills: profileSkills.trim(),
          x: profileX.trim(),
          tg: profileTg.trim(),
          github: profileGithub.trim(),
          portfolio: profilePortfolio.trim(),
        },
      ],
      -2,
      t("messages.profileSaved"),
    );
    if (ok) setMyHasContact(Boolean(profileX.trim()) || Boolean(profileTg.trim()));
  }

  async function toggleApplicants(id: number) {
    if (applicantsOpenId === id) {
      setApplicantsOpenId(null);
      return;
    }
    setApplicantsOpenId(id);
    setApplicantsLoading(true);
    try {
      const list = await sdk.readContract<`0x${string}`[]>({
        address: CONTRACT_ADDRESS,
        abi: BuilderBountiesAbi,
        functionName: "getApplicants",
        args: [BigInt(id)],
      });
      // A released or rejected builder can reapply, adding a second entry for the same
      // address; dedupe here, keeping the first-seen (checksummed) casing.
      const seen = new Set<string>();
      const unique: `0x${string}`[] = [];
      for (const addr of list) {
        const key = addr.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          unique.push(addr);
        }
      }
      // getApplicants is a historical list — it never drops an address once added, even after
      // they release or get rejected, so confirm each one is still actively applied. Always
      // re-read on open (not cached) so a newly submitted application shows up right away.
      const stillApplied = await Promise.all(
        unique.map((addr) =>
          sdk.readContract<boolean>({
            address: CONTRACT_ADDRESS,
            abi: BuilderBountiesAbi,
            functionName: "hasApplied",
            args: [BigInt(id), addr],
          })
        )
      );
      const active = unique.filter((_, i) => stillApplied[i]);
      setApplicants((prev) => ({ ...prev, [id]: active }));
      active.forEach((addr) => {
        void ensureContact(addr);
        void ensureReputation(addr);
      });
    } catch {
      setLoadError(t("errors.loadFailed"));
    } finally {
      setApplicantsLoading(false);
    }
  }

  async function selectApplicant(id: number, applicant: `0x${string}`) {
    await runWrite("selectBuilder", [BigInt(id), applicant], id, t("messages.selectSuccess"));
    setApplicantsOpenId(null);
  }

  async function removeApplicant(id: number, applicant: `0x${string}`) {
    const ok = await runWrite("removeApplicant", [BigInt(id), applicant], id, t("messages.removeApplicantSuccess"));
    if (ok) {
      setApplicants((prev) => ({ ...prev, [id]: (prev[id] ?? []).filter((addr) => addr.toLowerCase() !== applicant.toLowerCase()) }));
    }
  }

  const contactRequiredAlert =
    wallet.isConnected && myHasContact === false ? (
      <Alert tone="warning">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{t("errors.contactRequired")}</span>
          <GButton size="sm" variant="outline" onClick={() => setTab("profile")}>
            {t("tabs.profile")}
          </GButton>
        </div>
      </Alert>
    ) : null;

  const previewDeadline = postDeadline ? Math.floor(new Date(`${postDeadline}T23:59:59Z`).getTime() / 1000) || 0 : 0;

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#07061A] p-3 sm:p-6">
      <NightSky />
      <div className="relative mx-auto w-full max-w-6xl space-y-4">
        <section className="relative overflow-hidden rounded-[24px] border border-[#A88CFF]/20 bg-[#0C0A20]/80 shadow-[0_40px_120px_-60px_rgba(168,85,247,0.8)]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute -left-[15%] -top-40 h-[420px] w-[70%] animate-pulse rounded-full bg-[#A855F7]/30 blur-[90px] [animation-duration:7s] motion-reduce:animate-none" />
            <div className="absolute -right-[20%] top-1/3 h-[380px] w-[60%] animate-pulse rounded-full bg-[#FCD535]/15 blur-[100px] [animation-delay:2s] [animation-duration:9s] motion-reduce:animate-none" />
            <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[length:40px_40px] [mask-image:linear-gradient(to_bottom,black,transparent_70%)]" />
            <Stars count={STARS.length} />
          </div>
          <div className="relative p-4 sm:p-6 lg:p-8">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <BrandMark />
                <h2 className="min-w-0 truncate text-base font-black uppercase tracking-[0.06em] text-white sm:text-xl">
                  <span className="text-[#FCD535]">{t("hero.brandFirst")}</span> {t("hero.brandSecond")}
                </h2>
              </div>
              <div className="shrink-0">
                {wallet.isConnected ? (
                  <span
                    className={cx(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold",
                      wallet.isWrongNetwork ? "border-[#FF9F43]/40 bg-[#1F1006] text-[#FF9F43]" : "border-[#FCD535]/30 bg-[#1C1300] text-[#FCD535]",
                    )}
                    title={wallet.address}
                  >
                    <span aria-hidden="true" className={cx("h-1.5 w-1.5 rounded-full", wallet.isWrongNetwork ? "bg-[#FF9F43]" : "bg-[#FCD535]")} />
                    {shortAddr(wallet.address ?? "")}
                  </span>
                ) : (
                  <GButton size="sm" onClick={() => wallet.connect()}>
                    {t("actions.connect")}
                  </GButton>
                )}
              </div>
            </div>
            <div className="mt-6 grid items-center gap-8 lg:mt-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-10">
              <div className="min-w-0 space-y-5">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#ABA5CC]">
                  <span className="relative flex h-2 w-2">
                    <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-[#FCD535] motion-reduce:animate-none" />
                    <span className="relative h-2 w-2 rounded-full bg-[#FCD535]" />
                  </span>
                  {t("hero.live")}
                </span>
                <h1 className="break-words text-[34px] font-black uppercase leading-[1.02] tracking-[-0.02em] text-white sm:text-5xl lg:text-6xl">
                  {t("hero.headline1")}
                  <br />
                  <span className="animate-shimmer bg-[linear-gradient(90deg,#FFE680,#FCD535,#F5A300,#C084FC,#FFE680)] bg-[length:200%_auto] bg-clip-text text-transparent [animation-duration:6s] motion-reduce:animate-none">
                    {t("hero.headline2")}
                  </span>
                </h1>
                <p className="max-w-xl text-sm leading-6 text-[#ABA5CC] sm:text-base sm:leading-7">{t("app.subtitle")}</p>
                <div className="flex flex-wrap gap-2.5">
                  <GButton size="lg" onClick={() => setTab("post")}>
                    <SquarePen className="h-4 w-4" aria-hidden="true" />
                    {t("hero.ctaPost")}
                  </GButton>
                  <GButton
                    size="lg"
                    variant="outline"
                    onClick={() => {
                      setTab("browse");
                      setBrowseView("bounties");
                    }}
                  >
                    {t("hero.ctaBrowse")}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </GButton>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  <StatTile Icon={Coins} label={t("stats.open")} value={String(openCount)} tone="lime" />
                  <StatTile Icon={Users} label={t("stats.builders")} value={String(builderCount)} />
                  <StatTile Icon={CheckCircle2} label={t("stats.completed")} value={String(completedCount)} tone="cyan" />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCD535]/30 bg-[#1C1300]/80 px-2.5 py-1 text-[11px] font-semibold text-[#FCD535]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t("hero.pointsOnly")}
                  </span>
                  <ExternalLink url={OFFICIAL_X_URL} locale={locale} className="text-xs text-white/50 hover:text-[#FCD535]">
                    {t("actions.followX")}
                  </ExternalLink>
                </div>
              </div>
              <HeroBanner alt={t("hero.bannerAlt")} rewardTitle={t("hero.rewardTitle")} rewardBody={t("hero.rewardBody")} />
            </div>
          </div>
        </section>

        <div className="flex items-start gap-2.5 rounded-[14px] border border-[#FF9F43]/25 bg-[#FF9F43]/5 px-3 py-2.5 sm:items-center sm:px-4">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF9F43] sm:mt-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] leading-[18px] text-[#FF9F43]/85 sm:text-xs sm:leading-5">
              <span className="font-semibold text-[#FF9F43]">{t("safety.strip.title")}</span> {t("safety.strip.body")}
            </p>
            {tab !== "guide" ? (
              <button
                type="button"
                onClick={() => setTab("guide")}
                className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-[#FF9F43] hover:underline sm:hidden"
              >
                {t("actions.readGuide")}
              </button>
            ) : null}
          </div>
          {tab !== "guide" ? (
            <button
              type="button"
              onClick={() => setTab("guide")}
              className="hidden shrink-0 rounded-[6px] px-1 text-xs font-semibold uppercase tracking-wide text-[#FF9F43] hover:underline sm:block"
            >
              {t("actions.readGuide")}
            </button>
          ) : null}
        </div>

        <nav className="grid grid-cols-4 gap-1 rounded-[14px] border border-white/10 bg-white/[0.03] p-1">
          {TABS.map((item) => {
            const on = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={on ? "page" : undefined}
                onClick={() => setTab(item.id)}
                className={cx(
                  "flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-[10px] px-1.5 text-[11px] font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCD535]/45 sm:text-xs",
                  on ? "bg-[#FCD535] text-black shadow-[0_8px_24px_-12px_rgba(252,213,53,0.9)]" : "text-white/55 hover:bg-white/5 hover:text-white",
                )}
              >
                <item.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t(item.key)}</span>
              </button>
            );
          })}
        </nav>

        {!IS_LIVE ? <Alert tone="warning">{t("states.notLiveYet")}</Alert> : null}
        {wallet.isConnected && wallet.isWrongNetwork ? (
          <Alert tone="warning">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{t("errors.wrongNetwork")}</span>
              <GButton size="sm" variant="outline" onClick={() => void wallet.switchChain()}>
                {wallet.requiredChainLabel}
              </GButton>
            </div>
          </Alert>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {loadError ? (
          <Alert tone="danger">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{loadError}</span>
              <GButton size="sm" variant="outline" onClick={retryLoad}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {t("actions.retry")}
              </GButton>
            </div>
          </Alert>
        ) : null}

        {tab === "browse" ? (
          <div className="space-y-3">
            <MascotGuide
              title={t(browseView === "builders" ? "mascot.buildersTitle" : "mascot.bountiesTitle")}
              body={t(browseView === "builders" ? "mascot.buildersBody" : "mascot.bountiesBody")}
            />
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="grid grid-cols-2 gap-1 rounded-[12px] border border-white/10 bg-white/[0.03] p-1 sm:w-72">
                {(["bounties", "builders"] as const).map((view) => {
                  const on = browseView === view;
                  const ViewIcon = view === "bounties" ? Coins : Users;
                  return (
                    <button
                      key={view}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setBrowseView(view)}
                      className={cx(
                        "flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-[8px] text-xs font-semibold transition-colors",
                        on ? "bg-white/10 text-[#FCD535]" : "text-white/55 hover:text-white",
                      )}
                    >
                      <ViewIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t(view === "bounties" ? "labels.bounties" : "tabs.builders")}</span>
                    </button>
                  );
                })}
              </div>
              {browseView === "bounties" ? (
                <div className="flex flex-wrap gap-1.5">
                  {(["All", ...CATEGORIES] as const).map((cat) => {
                    const on = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setCategoryFilter(cat)}
                        className={cx(
                          "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                          on ? "border-[#FCD535] bg-[#FCD535] text-black" : "border-white/10 bg-white/[0.03] text-white/65 hover:border-white/25 hover:text-white",
                        )}
                      >
                        {cat === "All" ? t("categories.all") : t(CATEGORY_I18N_KEYS[cat])}
                        <span className={cx("rounded-full px-1.5 text-[10px] tabular-nums", on ? "bg-black/15 text-black" : "bg-white/10 text-white/60")}>
                          {categoryCounts[cat] ?? 0}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex gap-1.5">
                  {[false, true].map((onlyOpen) => {
                    const on = openForWorkOnly === onlyOpen;
                    return (
                      <button
                        key={String(onlyOpen)}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setOpenForWorkOnly(onlyOpen)}
                        className={cx(
                          "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                          on ? "border-[#FCD535] bg-[#FCD535] text-black" : "border-white/10 bg-white/[0.03] text-white/65 hover:border-white/25 hover:text-white",
                        )}
                      >
                        {onlyOpen ? <span aria-hidden="true" className={cx("h-1.5 w-1.5 rounded-full", on ? "bg-black" : "bg-[#FCD535]")} /> : null}
                        {onlyOpen ? t("labels.openForWork") : t("categories.all")}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {browseView === "bounties" ? (
              <>
                {contactRequiredAlert}
                {loading && bounties.length === 0 ? <SkeletonCards label={t("states.loading")} /> : null}
                {loading && bounties.length > 0 ? (
                  <p className="flex items-center gap-2 text-xs text-white/50" role="status">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    {t("states.loading")}
                  </p>
                ) : null}
                {!loading && !loadError && filteredBounties.length === 0 ? (
                  <EmptyState
                    Icon={Coins}
                    text={t("states.noBounties")}
                    action={
                      <GButton size="sm" variant="outline" onClick={() => setTab("post")}>
                        {t("tabs.post")}
                      </GButton>
                    }
                  />
                ) : null}
                <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredBounties.map((bounty) => {
                    const mine = wallet.address?.toLowerCase();
                    const isPoster = mine && bounty.poster.toLowerCase() === mine;
                    const isBuilder = mine && bounty.builder.toLowerCase() === mine;
                    const busy = activeId === bounty.id && txState !== "idle" && txState !== "failed";
                    const applicantList = applicants[bounty.id] ?? [];
                    const isExpanded = expandedBountyId === bounty.id;
                    const nowUnix = nowSec;
                    const claimableAtUnix = bounty.submittedAt + REVIEW_TIMEOUT_SECONDS;
                    const canClaimAbandoned = nowUnix >= claimableAtUnix;
                    const hasSelectLeadTime = bounty.deadline - nowUnix >= MIN_SELECT_LEAD_TIME_SECONDS;
                    const deadlinePassed = nowUnix >= bounty.deadline;
                    const needsAction =
                      (bounty.status === 2 && Boolean(isPoster)) ||
                      (bounty.status === 1 && Boolean(isBuilder) && !deadlinePassed) ||
                      (bounty.status === 2 && Boolean(isBuilder) && canClaimAbandoned);
                    const hasRoleChip = needsAction || Boolean(isPoster) || Boolean(isBuilder) || (bounty.status === 0 && Boolean(myApplied[bounty.id]));
                    const history = posterHistory[bounty.poster.toLowerCase()];
                    const reports = posterReports[bounty.poster.toLowerCase()] ?? 0n;
                    return (
                      <article
                        key={bounty.id}
                        className={cx(
                          "rounded-[16px] border bg-gradient-to-b from-[#130F2E] to-[#07061A] transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5",
                          isExpanded
                            ? "border-[#FCD535]/40 shadow-[0_24px_60px_-36px_rgba(252,213,53,0.55)]"
                            : needsAction
                              ? "border-[#FF9F43]/40 hover:border-[#FF9F43]/65"
                              : "border-white/10 hover:border-white/25",
                        )}
                      >
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedBountyId(isExpanded ? null : bounty.id)}
                          className="block w-full rounded-[16px] p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCD535]/45"
                        >
                          <BountyFace
                            t={t}
                            id={bounty.id}
                            category={bounty.category}
                            status={bounty.status}
                            title={bounty.title}
                            reward={bounty.rewardLabel}
                            deadline={bounty.deadline}
                            live={bounty.status === 0 || bounty.status === 1 || bounty.status === 2}
                            expanded={isExpanded}
                          >
                            {/* Reserved on multi-column layouts so collapsed cards in a row line up; on a phone's single column an empty row would only waste space. */}
                            <span className={cx("min-h-[22px] flex-wrap gap-1.5", hasRoleChip ? "flex" : "hidden sm:flex")}>
                                {needsAction ? (
                                  <Chip Icon={AlertTriangle} tone="amber">
                                    {t("role.actionNeeded")}
                                  </Chip>
                                ) : null}
                                {isPoster ? (
                                  <Chip Icon={Megaphone} tone="lime">
                                    {t("role.poster")}
                                  </Chip>
                                ) : null}
                                {isBuilder ? (
                                  <Chip Icon={Hammer} tone="cyan">
                                    {t("role.builder")}
                                  </Chip>
                                ) : null}
                                {bounty.status === 0 && !isPoster && myApplied[bounty.id] ? <Chip Icon={Send}>{t("role.applied")}</Chip> : null}
                            </span>
                          </BountyFace>
                        </button>
                        {!isExpanded ? null : (
                          <div className="space-y-3 border-t border-white/10 px-4 pb-4 pt-3">
                            <LinkOrText value={bounty.briefLink} label={t("labels.brief")} locale={locale} />
                            <PartyBlock label={t("labels.poster")} address={bounty.poster}>
                              {(history && history !== "unavailable") || reports > 0n ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {history && history !== "unavailable" ? (
                                    <>
                                      <Chip Icon={CheckCircle2} tone="lime">
                                        {t("labels.approved")} {history.approved}
                                      </Chip>
                                      <Chip Icon={RotateCcw} tone={history.rejected > 0 ? "amber" : "default"}>
                                        {t("labels.rejected")} {history.rejected}
                                      </Chip>
                                    </>
                                  ) : null}
                                  {reports > 0n ? (
                                    <Chip Icon={AlertTriangle} tone="red">
                                      {t("labels.nonPaymentReports")} {reports.toString()}
                                    </Chip>
                                  ) : null}
                                </div>
                              ) : null}
                              {history === "unavailable" ? <p className="text-xs text-white/45">{t("states.posterHistoryUnavailable")}</p> : null}
                              <ContactPills
                                contact={contacts[bounty.poster.toLowerCase()]}
                                xLabel={t("labels.x")}
                                tgLabel={t("labels.telegram")}
                                note={t("safety.contactNote")}
                                locale={locale}
                              />
                            </PartyBlock>
                            {bounty.builder !== ZERO_ADDRESS ? (
                              <PartyBlock label={t("labels.builder")} address={bounty.builder}>
                                <ReputationChips rep={reputations[bounty.builder.toLowerCase()]} t={t} />
                                <ContactPills
                                  contact={contacts[bounty.builder.toLowerCase()]}
                                  xLabel={t("labels.x")}
                                  tgLabel={t("labels.telegram")}
                                  note={t("safety.contactNote")}
                                  locale={locale}
                                />
                              </PartyBlock>
                            ) : null}
                            {bounty.status >= 2 ? <LinkOrText value={bounty.proofLink} label={t("labels.proof")} locale={locale} /> : null}

                            {(bounty.status === 0 || bounty.status === 1) && deadlinePassed ? (
                              <GTxButton
                                className="w-full"
                                idleLabel={t("actions.markExpired")}
                                state={activeId === bounty.id ? txState : "idle"}
                                onClick={() => void runWrite("markExpired", [BigInt(bounty.id)], bounty.id, t("messages.markExpiredSuccess"))}
                                disabled={!canWrite || busy}
                              />
                            ) : null}
                            {bounty.status === 1 && deadlinePassed ? <Hint Icon={AlertTriangle}>{t("states.markExpiredStrikes")}</Hint> : null}

                            {bounty.status === 0 && isPoster ? (
                              <div className="space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                  <GButton size="sm" variant="outline" onClick={() => void toggleApplicants(bounty.id)}>
                                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                                    {t("actions.viewApplicants")}
                                  </GButton>
                                  <GButton
                                    size="sm"
                                    variant="outline"
                                    onClick={() => void runWrite("cancelBounty", [BigInt(bounty.id)], bounty.id, t("messages.cancelSuccess"))}
                                    disabled={!canWrite || busy}
                                  >
                                    {t("actions.cancel")}
                                  </GButton>
                                </div>
                                {!hasSelectLeadTime && !deadlinePassed ? <Hint Icon={Clock}>{t("states.tooCloseToSelect")}</Hint> : null}
                                {applicantsOpenId === bounty.id ? (
                                  <div className="space-y-2 rounded-[12px] border border-white/10 bg-black/40 p-2.5">
                                    {applicantsLoading ? (
                                      <p className="flex items-center gap-2 text-xs text-white/55">
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                        {t("states.loading")}
                                      </p>
                                    ) : null}
                                    {!applicantsLoading && applicantList.length === 0 ? (
                                      <p className="py-2 text-center text-xs text-white/45">{t("states.noApplicants")}</p>
                                    ) : null}
                                    {applicantList.length > 0 ? <ContactNote text={t("safety.applicantNote")} /> : null}
                                    {applicantList.map((applicant) => (
                                      <div key={applicant} className="space-y-2 rounded-[10px] border border-white/[0.07] bg-white/[0.02] p-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="flex min-w-0 items-center gap-2">
                                            <Avatar address={applicant} className="h-6 w-6" />
                                            <span className="truncate font-mono text-xs text-white/80" title={applicant}>
                                              {shortAddr(applicant)}
                                            </span>
                                          </span>
                                          <div className="flex gap-1.5">
                                            <GButton size="sm" variant="outline" onClick={() => void removeApplicant(bounty.id, applicant)} disabled={!canWrite || busy}>
                                              {t("actions.removeApplicant")}
                                            </GButton>
                                            <GButton size="sm" onClick={() => void selectApplicant(bounty.id, applicant)} disabled={!canWrite || busy || !hasSelectLeadTime}>
                                              {t("actions.select")}
                                            </GButton>
                                          </div>
                                        </div>
                                        <ReputationChips rep={reputations[applicant.toLowerCase()]} t={t} />
                                        <ContactPills contact={contacts[applicant.toLowerCase()]} xLabel={t("labels.x")} tgLabel={t("labels.telegram")} locale={locale} />
                                      </div>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            ) : null}

                            {bounty.status === 0 && !isPoster ? (
                              myApplied[bounty.id] ? (
                                <GTxButton
                                  className="w-full"
                                  variant="outline"
                                  idleLabel={t("actions.withdraw")}
                                  state={activeId === bounty.id ? txState : "idle"}
                                  onClick={() => void runWrite("withdrawApplication", [BigInt(bounty.id)], bounty.id, t("messages.withdrawSuccess"))}
                                  disabled={!canWrite || busy}
                                />
                              ) : hasSelectLeadTime ? (
                                <GTxButton
                                  className="w-full"
                                  idleLabel={t("actions.apply")}
                                  state={activeId === bounty.id ? txState : "idle"}
                                  onClick={() => {
                                    if (!myHasContact) {
                                      setError(t("errors.contactRequired"));
                                      return;
                                    }
                                    void runWrite("applyToBounty", [BigInt(bounty.id)], bounty.id, t("messages.applySuccess"));
                                  }}
                                  disabled={!canWrite || busy}
                                />
                              ) : !deadlinePassed ? (
                                <Hint Icon={Clock}>{t("states.tooCloseToApply")}</Hint>
                              ) : null
                            ) : null}

                            {bounty.status === 1 && isBuilder ? (
                              <div className="space-y-2">
                                {deadlinePassed ? (
                                  <Hint Icon={Clock}>{t("states.submitDeadlinePassed")}</Hint>
                                ) : proofDraftId === bounty.id ? (
                                  <div className="space-y-2">
                                    <Input value={proofDraft} placeholder={t("placeholders.proofLink")} onChange={(event) => setProofDraft(event.target.value)} />
                                    <GTxButton
                                      className="w-full"
                                      idleLabel={t("actions.submitProof")}
                                      state={activeId === bounty.id ? txState : "idle"}
                                      onClick={() => void confirmProof(bounty.id)}
                                      disabled={!canWrite || busy}
                                    />
                                  </div>
                                ) : (
                                  <GButton className="w-full" size="sm" onClick={() => setProofDraftId(bounty.id)} disabled={!canWrite}>
                                    <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    {t("actions.submitProof")}
                                  </GButton>
                                )}
                                <GButton
                                  className="w-full"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void runWrite("releaseBounty", [BigInt(bounty.id)], bounty.id, t("messages.releaseSuccess"))}
                                  disabled={!canWrite || busy || !hasSelectLeadTime}
                                >
                                  {t("actions.release")}
                                </GButton>
                                {!hasSelectLeadTime && !deadlinePassed ? <Hint Icon={Clock}>{t("states.tooCloseToRelease")}</Hint> : null}
                              </div>
                            ) : null}

                            {bounty.status === 2 && isPoster ? (
                              <div className="space-y-2">
                                <Hint Icon={Clock} tone="amber">
                                  {canClaimAbandoned ? (
                                    t("states.reviewWindowClosed")
                                  ) : (
                                    <>
                                      {t("states.posterReviewDue")} <Countdown targetTimeMs={claimableAtUnix * 1000} fallback="" />
                                    </>
                                  )}
                                </Hint>
                                <div className={canClaimAbandoned ? "" : "grid grid-cols-2 gap-2"}>
                                  <GTxButton
                                    className={canClaimAbandoned ? "w-full" : undefined}
                                    idleLabel={t("actions.approve")}
                                    state={activeId === bounty.id ? txState : "idle"}
                                    onClick={() => void runWrite("approveBounty", [BigInt(bounty.id)], bounty.id, t("messages.approveSuccess"))}
                                    disabled={!canWrite || busy}
                                  />
                                  {!canClaimAbandoned ? (
                                    <GButton size="default" variant="outline" onClick={() => setRejectConfirmId(bounty.id)} disabled={!canWrite || busy}>
                                      {t("actions.reject")}
                                    </GButton>
                                  ) : null}
                                </div>
                                {rejectConfirmId === bounty.id ? (
                                  <div className="space-y-2 rounded-[12px] border border-[#FF8A91]/30 bg-[#1D0709]/60 p-3">
                                    <p className="text-xs leading-5 text-white/70">{t("confirm.reject")}</p>
                                    <div className="grid grid-cols-2 gap-2">
                                      <GButton size="sm" variant="outline" onClick={() => setRejectConfirmId(null)} disabled={busy}>
                                        {t("actions.cancel")}
                                      </GButton>
                                      <GTxButton
                                        size="sm"
                                        variant="destructive"
                                        idleLabel={t("actions.confirmReject")}
                                        state={activeId === bounty.id ? txState : "idle"}
                                        onClick={() => {
                                          const msg = deadlinePassed
                                            ? t("messages.rejectSuccessExpired")
                                            : hasSelectLeadTime
                                              ? t("messages.rejectSuccessReopened")
                                              : t("messages.rejectSuccessReopenedLate");
                                          setRejectConfirmId(null);
                                          void runWrite("rejectProof", [BigInt(bounty.id)], bounty.id, msg);
                                        }}
                                        disabled={!canWrite || busy}
                                      />
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            ) : bounty.status === 2 && isBuilder ? (
                              canClaimAbandoned ? (
                                <GTxButton
                                  className="w-full"
                                  idleLabel={t("actions.claimAbandoned")}
                                  state={activeId === bounty.id ? txState : "idle"}
                                  onClick={() => void runWrite("claimAbandonedSubmission", [BigInt(bounty.id)], bounty.id, t("messages.claimAbandonedSuccess"))}
                                  disabled={!canWrite || busy}
                                />
                              ) : (
                                <Hint Icon={Clock}>
                                  {t("states.reviewWindowOpen")} <Countdown targetTimeMs={claimableAtUnix * 1000} fallback="" />
                                </Hint>
                              )
                            ) : null}

                            {bounty.status === 3 && isBuilder ? (
                              bounty.nonPaymentReported ? (
                                <Hint Icon={CheckCircle2}>{t("states.alreadyReported")}</Hint>
                              ) : (
                                <GButton
                                  className="w-full"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void runWrite("reportNonPayment", [BigInt(bounty.id)], bounty.id, t("messages.reportSuccess"))}
                                  disabled={!canWrite || busy}
                                >
                                  {t("actions.report")}
                                </GButton>
                              )
                            ) : null}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
                {bountyLimit < bountyTotal ? (
                  <GButton className="w-full" size="sm" variant="outline" onClick={() => setBountyLimit((limit) => limit + PAGE_SIZE)}>
                    {t("actions.loadMore")}
                  </GButton>
                ) : null}
              </>
            ) : (
              <>
                <Hint Icon={Trophy}>{t("states.pointsUnverified")}</Hint>
                {buildersLoading && builders.length === 0 ? <SkeletonCards label={t("states.loading")} /> : null}
                {(() => {
                  const visible = builders.filter((addr) => {
                    const key = addr.toLowerCase();
                    if (reputations[key]?.blacklisted) return false;
                    if (openForWorkOnly && !builderProfiles[key]?.available) return false;
                    return true;
                  });
                  if (!buildersLoading && !loadError && visible.length === 0) return <EmptyState Icon={Users} text={t("states.noBuilders")} />;
                  return (
                    <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {visible.map((addr) => {
                        const key = addr.toLowerCase();
                        const prof = builderProfiles[key];
                        const isExpanded = expandedBuilderKey === key;
                        const skills = (prof?.skills ?? "")
                          .split(",")
                          .map((skill) => skill.trim())
                          .filter(Boolean)
                          .slice(0, 6);
                        return (
                          <article
                            key={addr}
                            className={cx(
                              "rounded-[16px] border bg-gradient-to-b from-[#130F2E] to-[#07061A] transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5",
                              isExpanded ? "border-[#FCD535]/40 shadow-[0_24px_60px_-36px_rgba(252,213,53,0.55)]" : "border-white/10 hover:border-white/25",
                            )}
                          >
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => setExpandedBuilderKey(isExpanded ? null : key)}
                              className="block w-full space-y-3 rounded-[16px] p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCD535]/45"
                            >
                              <span className="flex items-start gap-3">
                                <Avatar address={addr} className="h-10 w-10" />
                                <span className="block min-w-0 flex-1">
                                  <span className="flex items-center justify-between gap-2">
                                    <span className="truncate font-mono text-sm font-semibold text-white" title={addr}>
                                      {shortAddr(addr)}
                                    </span>
                                    {prof?.available ? (
                                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#FCD535]/40 bg-[#FCD535]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#FCD535]">
                                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FCD535]" />
                                        {t("labels.openForWork")}
                                      </span>
                                    ) : null}
                                  </span>
                                  {prof?.rate ? (
                                    <span className="mt-0.5 flex min-w-0 items-center gap-1 text-sm font-semibold text-[#FCD535]">
                                      <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                      <span className="truncate">{prof.rate}</span>
                                    </span>
                                  ) : null}
                                </span>
                                <ChevronDown
                                  className={cx("mt-1 h-4 w-4 shrink-0 transition-transform duration-200", isExpanded ? "rotate-180 text-[#FCD535]" : "text-white/40")}
                                  aria-hidden="true"
                                />
                              </span>
                              {skills.length > 0 ? (
                                <span className="flex flex-wrap gap-1.5">
                                  {skills.map((skill) => (
                                    <span key={skill} className="max-w-full truncate rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-white/75">
                                      {skill}
                                    </span>
                                  ))}
                                </span>
                              ) : null}
                              <ReputationChips rep={reputations[key]} t={t} />
                            </button>
                            {!isExpanded ? null : (
                              <div className="space-y-3 border-t border-white/10 px-4 pb-4 pt-3">
                                {prof?.skills ? (
                                  <div className="space-y-1">
                                    <div className={LABEL}>{t("labels.skills")}</div>
                                    <p className="break-words text-sm text-white/80">{prof.skills}</p>
                                  </div>
                                ) : null}
                                <ContactPills contact={contacts[key]} xLabel={t("labels.x")} tgLabel={t("labels.telegram")} note={t("safety.contactNote")} locale={locale} />
                                {prof?.github ? (
                                  <div className="space-y-1.5">
                                    <div className={LABEL}>{t("labels.github")}</div>
                                    <ExternalLink url={`https://github.com/${prof.github.replace(/^@/, "")}`} locale={locale} className={CONTACT_PILL}>
                                      {prof.github}
                                    </ExternalLink>
                                  </div>
                                ) : null}
                                <LinkOrText value={prof?.portfolio ?? ""} label={t("labels.portfolio")} locale={locale} />
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  );
                })()}
                {builderLimit < builderTotal ? (
                  <GButton className="w-full" size="sm" variant="outline" onClick={() => setBuilderLimit((limit) => limit + PAGE_SIZE)}>
                    {t("actions.loadMore")}
                  </GButton>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {tab === "post" ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="flex items-center gap-2 text-base font-bold uppercase tracking-wide text-white sm:text-lg">
                  <SquarePen className="h-4 w-4 text-[#FCD535]" aria-hidden="true" />
                  {t("post.title")}
                </h3>
                <p className="text-xs leading-5 text-white/55 sm:text-sm sm:leading-6">{t("post.subtitle")}</p>
              </div>
              {contactRequiredAlert}
              <div className={cx("space-y-5 p-4 sm:p-5", PANEL)}>
                <Field label={t("labels.title")}>
                  <Input value={postTitle} placeholder={t("placeholders.title")} onChange={(event) => setPostTitle(event.target.value)} />
                </Field>
                <Field label={t("labels.briefLink")} hint={t("states.briefLinkCanChange")}>
                  <Input value={postBrief} placeholder={t("placeholders.briefLink")} onChange={(event) => setPostBrief(event.target.value)} />
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label={t("labels.reward")} hint={t("states.rewardIsPromise")}>
                    <Input value={postReward} placeholder={t("placeholders.reward")} onChange={(event) => setPostReward(event.target.value)} />
                  </Field>
                  <Field label={t("labels.deadline")}>
                    <Input
                      type="date"
                      value={postDeadline}
                      min={isoDate(nowSec + 3 * 86400)}
                      max={isoDate(nowSec + 29 * 86400)}
                      onChange={(event) => setPostDeadline(event.target.value)}
                    />
                  </Field>
                </div>
                <div className="space-y-1.5">
                  <span className={FIELD_LABEL}>{t("labels.category")}</span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {CATEGORIES.map((category) => {
                      const CategoryIcon = CATEGORY_ICON[category];
                      const on = postCategory === category;
                      return (
                        <button
                          key={category}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setPostCategory(category)}
                          className={cx(
                            "flex h-11 min-w-0 items-center justify-center gap-2 rounded-[10px] border px-2 text-xs font-semibold uppercase tracking-wide transition-colors",
                            on ? "border-[#FCD535] bg-[#FCD535]/10 text-[#FCD535]" : "border-white/10 bg-black/40 text-white/60 hover:border-white/25 hover:text-white",
                          )}
                        >
                          <CategoryIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{t(CATEGORY_I18N_KEYS[category])}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
            <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
              <div className={cx("flex items-center gap-1.5", LABEL)}>
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FCD535]" />
                {t("post.preview")}
              </div>
              <div className="rounded-[16px] border border-dashed border-[#FCD535]/30 bg-gradient-to-b from-[#130F2E] to-[#07061A] p-4">
                <BountyFace
                  t={t}
                  category={postCategory}
                  status={0}
                  title={postTitle.trim()}
                  titlePlaceholder={t("placeholders.title")}
                  reward={postReward.trim() || "-"}
                  deadline={previewDeadline}
                  live
                />
              </div>
              <div className="flex items-start gap-2 rounded-[12px] border border-[#FF9F43]/25 bg-[#FF9F43]/5 p-3 text-xs leading-5 text-[#FF9F43]/90">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t("post.safety")}</span>
              </div>
              <GTxButton
                className="w-full"
                idleLabel={t("actions.post")}
                state={activeId === -1 ? txState : "idle"}
                onClick={() => void submitPost()}
                disabled={!canWrite}
              />
            </aside>
          </div>
        ) : null}

        {tab === "profile" ? (
          <div className="space-y-4">
            {!wallet.isConnected ? (
              <EmptyState
                Icon={UserRound}
                text={t("states.connectWallet")}
                action={
                  <GButton size="sm" onClick={() => wallet.connect()}>
                    {t("actions.connect")}
                  </GButton>
                }
              />
            ) : (
              <>
                <section className="relative overflow-hidden rounded-[20px] border border-white/10 bg-[#0E0B24]">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_120%_at_100%_0%,rgba(252,213,53,0.10),transparent_60%)]"
                  />
                  <div className="relative space-y-4 p-4 sm:p-5">
                    <div className="flex items-center gap-3">
                      <Avatar address={wallet.address ?? ZERO_ADDRESS} className="h-12 w-12" />
                      <div className="min-w-0 flex-1">
                        <div className={LABEL}>{t("tabs.profile")}</div>
                        <div className="mt-1 flex min-w-0 items-center gap-1">
                          <span className="min-w-0 truncate font-mono text-xs text-white sm:text-sm" title={wallet.address}>
                            {wallet.address}
                          </span>
                          <CopyButton value={wallet.address ?? ""} className="shrink-0" />
                        </div>
                      </div>
                      {profile ? (
                        <Chip Icon={profile.blacklisted ? AlertTriangle : ShieldCheck} tone={profile.blacklisted ? "red" : "lime"}>
                          {profile.blacklisted ? t("status.blacklisted") : t("status.ok")}
                        </Chip>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-3 gap-2 sm:gap-3">
                      <StatTile Icon={Trophy} label={t("labels.points")} value={String(profile?.points ?? 0n)} tone="lime" />
                      <StatTile Icon={CheckCircle2} label={t("labels.completedCount")} value={String(profile?.completed ?? 0n)} tone="cyan" />
                      <StatTile Icon={AlertTriangle} label={t("labels.strikes")} value={String(profile?.strikes ?? 0n)} tone={profile?.strikes ? "amber" : "white"} />
                    </div>
                  </div>
                </section>
                <Hint Icon={Trophy}>{t("states.pointsUnverified")}</Hint>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className={cx("space-y-5 p-4 sm:p-5", PANEL)}>
                    <SectionTitle Icon={Hammer}>{t("profile.workTitle")}</SectionTitle>
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-white/10 bg-black/40 px-3 py-3">
                      <span className="text-sm font-semibold text-white/85">{t("labels.openForWork")}</span>
                      <span className="relative inline-flex h-6 w-11 shrink-0">
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={profileAvailable}
                          onChange={(event) => setProfileAvailable(event.target.checked)}
                        />
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-white/15 transition-colors peer-checked:bg-[#FCD535] peer-focus-visible:ring-2 peer-focus-visible:ring-[#FCD535]/45"
                        />
                        <span
                          aria-hidden="true"
                          className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 peer-checked:bg-black"
                        />
                      </span>
                    </label>
                    <Field label={t("labels.rate")}>
                      <Input value={profileRate} placeholder={t("placeholders.rate")} onChange={(event) => setProfileRate(event.target.value)} />
                    </Field>
                    <Field label={t("labels.skills")}>
                      <Input value={profileSkills} placeholder={t("placeholders.skills")} onChange={(event) => setProfileSkills(event.target.value)} />
                    </Field>
                  </div>

                  <div className="space-y-5 rounded-[16px] border border-[#FF9F43]/25 bg-[#0E0B24] p-4 sm:p-5">
                    <SectionTitle Icon={ShieldAlert} tone="text-[#FF9F43]">
                      {t("profile.contactTitle")}
                    </SectionTitle>
                    <div className="space-y-1.5">
                      <p className="text-xs leading-5 text-[#FF9F43]/85">{t("profile.publicWarning")}</p>
                      <p className="text-xs leading-5 text-white/45">{t("states.handlesUnverified")}</p>
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field label={t("labels.x")}>
                        <Input value={profileX} placeholder={t("placeholders.x")} onChange={(event) => setProfileX(event.target.value)} />
                      </Field>
                      <Field label={t("labels.telegram")}>
                        <Input value={profileTg} placeholder={t("placeholders.telegram")} onChange={(event) => setProfileTg(event.target.value)} />
                      </Field>
                      <Field label={t("labels.github")}>
                        <Input value={profileGithub} placeholder={t("placeholders.github")} onChange={(event) => setProfileGithub(event.target.value)} />
                      </Field>
                      <Field label={t("labels.portfolio")}>
                        <Input value={profilePortfolio} placeholder={t("placeholders.portfolio")} onChange={(event) => setProfilePortfolio(event.target.value)} />
                      </Field>
                    </div>
                  </div>
                </div>
                <GTxButton
                  className="w-full"
                  idleLabel={t("actions.save")}
                  state={activeId === -2 ? txState : "idle"}
                  onClick={() => void saveProfile()}
                  disabled={!canWrite || profileLoadedFor !== (wallet.address?.toLowerCase() ?? null)}
                />
                {wallet.isConnected && profileLoadedFor !== (wallet.address?.toLowerCase() ?? null) ? (
                  <GButton className="w-full" size="sm" variant="outline" onClick={() => void loadProfile()}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("actions.retry")}
                  </GButton>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {tab === "guide" ? <GuideView t={t} /> : null}

        <section className="space-y-3 rounded-[16px] border border-white/10 bg-white/[0.02] p-4">
          <SectionTitle Icon={ShieldCheck}>{t("notices.title")}</SectionTitle>
          <ul className="grid gap-3 lg:grid-cols-3">
            {RULES.map((rule) => (
              <li key={rule.key} className="flex items-start gap-2.5 text-xs leading-5 text-white/60">
                <rule.Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/40" aria-hidden="true" />
                <span className="min-w-0">{t(rule.key)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
