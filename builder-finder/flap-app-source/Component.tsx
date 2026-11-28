"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Database,
  FileCheck2,
  Hammer,
  Handshake,
  LayoutGrid,
  Megaphone,
  Pause,
  Play,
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
import {
  AddressLink,
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CopyButton,
  Countdown,
  DataRow,
  ExternalLink,
  Input,
  Metric,
  StatusBadge,
  TxButton,
  type TxButtonState,
} from "@/src/ui";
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

const STATUS_I18N_KEYS = ["status.open", "status.claimed", "status.submitted", "status.approved", "status.expired", "status.cancelled"] as const;
const STATUS_TONE: Array<"neutral" | "success" | "warning" | "danger"> = ["warning", "neutral", "neutral", "success", "danger", "neutral"];
const CATEGORIES = ["Dev", "Design", "Content", "Community"] as const;
const CATEGORY_I18N_KEYS: Record<(typeof CATEGORIES)[number], string> = {
  Dev: "categories.dev",
  Design: "categories.design",
  Content: "categories.content",
  Community: "categories.community",
};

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

/** Brief/proof links can be any URL a user typed in, or just plain text — never a raw clickable
 *  anchor either way. A URL goes through Flap's own "leaving FLAP" warning gate; plain text is
 *  just shown as-is. */
function LinkOrText({ value, label }: { value: string; label: string }) {
  if (!value) return null;
  if (isHttpsUrl(value)) {
    return (
      <DataRow
        label={label}
        value={
          <ExternalLink url={value}>
            {label} ↗
          </ExternalLink>
        }
      />
    );
  }
  return <DataRow label={label} value={<span className="break-words">{value}</span>} />;
}

/** A compact track-record line for an applicant or an already-selected builder — reuses the same
 *  i18n labels the Profile tab uses for its own stats, so no new keys are needed. */
function ReputationLine({
  rep,
  pointsLabel,
  completedLabel,
  strikesLabel,
  blacklistedLabel,
}: {
  rep?: { points: bigint; completed: bigint; strikes: bigint; blacklisted: boolean };
  pointsLabel: string;
  completedLabel: string;
  strikesLabel: string;
  blacklistedLabel: string;
}) {
  if (!rep) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/55">
      <span>
        {pointsLabel} {rep.points.toString()}
      </span>
      <span>
        {completedLabel} {rep.completed.toString()}
      </span>
      {rep.strikes > 0n ? (
        <span className="text-amber-400">
          {strikesLabel} {rep.strikes.toString()}
        </span>
      ) : null}
      {rep.blacklisted ? <StatusBadge tone="danger">{blacklistedLabel}</StatusBadge> : null}
    </div>
  );
}

/** X/Telegram rows for a poster, builder, or applicant — omitted entirely for a field nobody set.
 *  Every handle is self-reported, so the rows always carry a short "verify first" note. */
function ContactLinks({
  contact,
  xLabel,
  tgLabel,
  note,
}: {
  contact?: { x: string; tg: string };
  xLabel: string;
  tgLabel: string;
  note?: string;
}) {
  if (!contact || (!contact.x && !contact.tg)) return null;
  return (
    <>
      {contact.x ? (
        <DataRow label={xLabel} value={<ExternalLink url={`https://x.com/${contact.x.replace(/^@/, "")}`}>{contact.x}</ExternalLink>} />
      ) : null}
      {contact.tg ? (
        <DataRow label={tgLabel} value={<ExternalLink url={`https://t.me/${contact.tg.replace(/^@/, "")}`}>{contact.tg}</ExternalLink>} />
      ) : null}
      {note ? <ContactNote text={note} /> : null}
    </>
  );
}

function ContactNote({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-1.5 text-[11px] leading-4 text-[#FFD166]/85">
      <ShieldAlert className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

type Translate = (key: string) => string;
type Tab = "browse" | "post" | "profile" | "guide";
type GuideRole = "poster" | "builder";

const TABS: Array<{ id: Tab; key: string; Icon: LucideIcon }> = [
  { id: "browse", key: "tabs.browse", Icon: LayoutGrid },
  { id: "post", key: "tabs.post", Icon: SquarePen },
  { id: "profile", key: "tabs.profile", Icon: UserRound },
  { id: "guide", key: "tabs.guide", Icon: BookOpen },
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
  { key: "guide.detour.reopen", Icon: RotateCcw, tone: "text-[#D0FF00]" },
  { key: "guide.detour.expired", Icon: AlertTriangle, tone: "text-[#FF8A91]" },
  { key: "guide.detour.timeout", Icon: Clock, tone: "text-[#2EDEDB]" },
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

function SectionTitle({ Icon, children, tone = "text-[#D0FF00]" }: { Icon: LucideIcon; children: string; tone?: string }) {
  return (
    <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/70">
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
          <line x1="0" y1="1.5" x2="100" y2="1.5" stroke="#3A3D42" strokeWidth="3" vectorEffect="non-scaling-stroke" />
          <g style={{ transform: `scaleX(${progress})`, transformOrigin: "0 0", transition: "transform 700ms ease-out" }}>
            <line x1="0" y1="1.5" x2="100" y2="1.5" stroke="#D0FF00" strokeOpacity="0.35" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            <line
              x1="0"
              y1="1.5"
              x2="100"
              y2="1.5"
              stroke="#D0FF00"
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
                        ? "border-[#FFD166] bg-[#1A1305] text-[#FFD166] shadow-[0_0_22px_-4px_rgba(255,209,102,0.7)]"
                        : "border-[#D0FF00] bg-[#101400] text-[#D0FF00] shadow-[0_0_22px_-4px_rgba(208,255,0,0.7)]"
                      : isDone
                        ? "border-[#D0FF00]/50 text-[#D0FF00]/80"
                        : amber
                          ? "border-[#FFD166]/45 text-[#FFD166]/60"
                          : "border-[#3A3D42] text-white/45",
                  )}
                >
                  {isActive && playing ? (
                    <span
                      aria-hidden="true"
                      className={cx(
                        "pointer-events-none absolute inset-0 animate-ping rounded-full border motion-reduce:animate-none",
                        amber ? "border-[#FFD166]/60" : "border-[#D0FF00]/60",
                      )}
                    />
                  ) : null}
                  <node.Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                </span>
                <span
                  className={cx(
                    "hidden break-words text-[11px] font-semibold uppercase leading-tight sm:block",
                    isActive ? (amber ? "text-[#FFD166]" : "text-white") : "text-white/50",
                  )}
                >
                  {t(node.key)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className={cx("text-center text-xs font-semibold uppercase sm:hidden", activeNode.offChain ? "text-[#FFD166]" : "text-[#D0FF00]")}>
        {active + 1} / {n} · {t(activeNode.key)}
      </p>
    </div>
  );
}

function TrustNode({ Icon, label, detail, primary }: { Icon: LucideIcon; label: string; detail?: string; primary?: boolean }) {
  return (
    <div
      className={cx(
        "relative z-10 flex h-full min-w-0 flex-col items-center justify-start gap-1.5 rounded-[10px] border px-1.5 py-2.5 text-center sm:p-3",
        primary ? "border-[#D0FF00]/60 bg-[#101400]" : "border-[#3A3D42] bg-[#0B0D0E]",
      )}
    >
      <span
        className={cx(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border",
          primary ? "border-[#D0FF00]/60 text-[#D0FF00]" : "border-white/15 text-white/70",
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
            stroke="#FFD166"
            strokeOpacity="0.9"
            strokeWidth="1.5"
            strokeDasharray="5 5"
            vectorEffect="non-scaling-stroke"
            style={flow(20)}
          />
        </svg>
        </div>
        <div className="absolute inset-x-0 top-0 flex justify-center px-6">
          <span className="rounded-full border border-[#FFD166]/45 bg-[#1A1305] px-2.5 py-1 text-center text-[10px] font-semibold leading-tight text-[#FFD166] sm:text-[11px]">
            {t("guide.trust.offchain")}
          </span>
        </div>
        <div className="relative grid grid-cols-3">
          <div aria-hidden="true" className="pointer-events-none absolute left-[16.667%] right-[16.667%] top-1/2 h-[3px] -translate-y-1/2">
          <svg className="block h-full w-full" viewBox="0 0 100 3" preserveAspectRatio="none">
            <line x1="0" y1="1.5" x2="100" y2="1.5" stroke="#D0FF00" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            <line
              x1="0"
              y1="1.5"
              x2="100"
              y2="1.5"
              stroke="#070808"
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
            <line x1="0" y1="2" x2="24" y2="2" stroke="#D0FF00" strokeWidth="2" />
          </svg>
          {t("guide.trust.legendOn")}
        </span>
        <span className="flex items-center gap-1.5">
          <svg aria-hidden="true" className="h-2 w-6" viewBox="0 0 24 4">
            <line x1="0" y1="2" x2="24" y2="2" stroke="#FFD166" strokeWidth="2" strokeDasharray="4 3" />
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
    <div className="space-y-3 rounded-[12px] border border-[#FFD166]/35 bg-gradient-to-b from-[#1A1305] to-black p-3 sm:p-4">
      <SectionTitle Icon={ShieldAlert} tone="text-[#FFD166]">
        {t("safety.title")}
      </SectionTitle>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-[10px] border border-white/10 bg-black/40 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Database className="h-4 w-4 shrink-0 text-[#D0FF00]" aria-hidden="true" />
            <span className="min-w-0">{t("safety.onchain.title")}</span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-white/65">{t("safety.onchain.body")}</p>
        </div>
        <div className="rounded-[10px] border border-white/10 bg-black/40 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <UserRound className="h-4 w-4 shrink-0 text-[#FFD166]" aria-hidden="true" />
            <span className="min-w-0">{t("safety.contact.title")}</span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-white/65">{t("safety.contact.body")}</p>
        </div>
      </div>
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-[#FFD166]">{t("safety.check.title")}</div>
        <ul className="space-y-2">
          {SAFETY_CHECKS.map((key) => (
            <li key={key} className="flex items-start gap-2 text-xs leading-5 text-white/75">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D0FF00]" aria-hidden="true" />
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
        <h3 className="text-base font-semibold uppercase text-white sm:text-lg">{t("guide.title")}</h3>
        <p className="text-sm leading-6 text-white/60">{t("guide.subtitle")}</p>
      </div>

      <div className="space-y-4 rounded-[12px] border border-white/10 bg-[#0B0D0E] p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="grid min-w-0 grid-cols-2 gap-1 rounded-[8px] border border-white/10 bg-black/50 p-1">
            <Button size="sm" variant={role === "poster" ? "default" : "ghost"} onClick={() => switchRole("poster")}>
              {t("guide.role.poster")}
            </Button>
            <Button size="sm" variant={role === "builder" ? "default" : "ghost"} onClick={() => switchRole("builder")}>
              {t("guide.role.builder")}
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            aria-label={playing ? t("actions.pause") : t("actions.play")}
            onClick={() => setPlaying((value) => !value)}
          >
            {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
            <span className="hidden sm:inline">{playing ? t("actions.pause") : t("actions.play")}</span>
          </Button>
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
                    "flex w-full items-start gap-3 rounded-[10px] border p-3 text-left transition-colors duration-300",
                    isActive ? "border-[#D0FF00]/55 bg-[#101400]" : "border-white/10 bg-black/30 hover:border-white/20",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                      isActive ? "bg-[#D0FF00] text-black" : "border border-white/15 text-white/60",
                    )}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx("block text-sm font-semibold", isActive ? "text-[#D0FF00]" : "text-white")}>{t(step.title)}</span>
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
            <div key={detour.key} className="flex items-start gap-2.5 rounded-[10px] border border-white/10 bg-black/30 p-3">
              <detour.Icon className={cx("mt-0.5 h-4 w-4 shrink-0", detour.tone)} aria-hidden="true" />
              <span className="min-w-0 text-xs leading-5 text-white/75">{t(detour.key)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 rounded-[12px] border border-white/10 bg-[#0B0D0E] p-3 sm:p-4">
        <SectionTitle Icon={Database}>{t("guide.trust.title")}</SectionTitle>
        <TrustDiagram t={t} tick={tick} playing={playing} />
      </div>

      <SafetyPanel t={t} />

      <div className="space-y-2">
        <SectionTitle Icon={Clock}>{t("guide.limits.title")}</SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {GUIDE_LIMITS.map((item) => (
            <div key={item.label} className="flex min-w-0 flex-col justify-between gap-2 rounded-[8px] border border-[#303236] bg-[#0B0D0E] p-3">
              <div className="break-words text-[11px] font-medium uppercase leading-4 text-[#84888C]">{t(item.label)}</div>
              <div className="break-words text-base font-semibold leading-snug text-[#D0FF00]">{t(item.value)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Component() {
  const sdk = useFlapSdk({ chainId: CHAIN_ID });
  const { wallet, i18n, context } = sdk;
  const t = i18n.t;

  const [tab, setTab] = useState<Tab>("browse");
  const [browseView, setBrowseView] = useState<"bounties" | "builders">("bounties");
  const [bounties, setBounties] = useState<Bounty[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const [reputations, setReputations] = useState<Record<string, { points: bigint; completed: bigint; strikes: bigint; blacklisted: boolean }>>({});
  const [categoryFilter, setCategoryFilter] = useState<"All" | (typeof CATEGORIES)[number]>("All");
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
  const [postCategory, setPostCategory] = useState<(typeof CATEGORIES)[number]>("Dev");
  const [postDeadline, setPostDeadline] = useState("");

  const [profile, setProfile] = useState<{
    points: bigint;
    completed: bigint;
    strikes: bigint;
    blacklisted: boolean;
  } | null>(null);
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
    } catch (nextError) {
      setError(handleTxError(nextError, txErrorMessages));
    } finally {
      setLoading(false);
    }
  }, [sdk, txErrorMessages, wallet.address, bountyLimit]);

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
    } catch (nextError) {
      setError(handleTxError(nextError, txErrorMessages));
    } finally {
      setBuildersLoading(false);
    }
  }, [sdk, txErrorMessages, builderLimit]);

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
    } catch (nextError) {
      setError(handleTxError(nextError, txErrorMessages));
    }
  }, [sdk, txErrorMessages, wallet.address]);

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

  const canWrite = IS_LIVE && wallet.isConnected && !wallet.isWrongNetwork;

  async function runWrite(functionName: string, args: readonly unknown[], id: number, successMessage: string): Promise<boolean> {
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
    } catch (nextError) {
      setError(handleTxError(nextError, txErrorMessages));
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

  return (
    <div className="min-h-screen w-full space-y-4 p-3 sm:p-6">
      <Card className="overflow-hidden">
        <CardHeader className="relative border-b border-white/10 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(208,255,0,0.10),transparent_55%)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[#D0FF00]/50 bg-[#101400] text-[#D0FF00] shadow-[0_0_28px_-10px_rgba(208,255,0,0.9)]">
                <Hammer className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <CardTitle className="tracking-wide">{t("app.title")}</CardTitle>
                <p className="mt-1.5 max-w-xl text-sm font-medium leading-6 text-white/60">{t("app.subtitle")}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D0FF00]/30 bg-[#101400]/70 px-2.5 py-1 text-[11px] font-semibold text-[#D0FF00]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t("hero.pointsOnly")}
                  </span>
                  <ExternalLink url={OFFICIAL_X_URL} className="text-xs text-white/45 underline">
                    {t("actions.followX")}
                  </ExternalLink>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {wallet.isConnected ? (
                <StatusBadge tone={wallet.isWrongNetwork ? "warning" : "success"}>
                  <AddressLink address={wallet.address} explorerBaseUrl={context.explorerBaseUrl} />
                </StatusBadge>
              ) : (
                <Button size="sm" onClick={() => wallet.connect()}>
                  {t("actions.connect")}
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-4 sm:pt-5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[10px] border border-[#FFD166]/35 bg-[#1A1305]/70 p-3">
            <ShieldAlert className="h-4 w-4 shrink-0 self-start text-[#FFD166] sm:self-center" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-[220px] text-xs leading-5 text-[#FFD166]">
              <span className="font-semibold">{t("safety.strip.title")}</span> <span className="text-[#FFD166]/85">{t("safety.strip.body")}</span>
            </div>
            {tab !== "guide" ? (
              <Button size="sm" variant="ghost" className="ml-auto shrink-0 text-[#FFD166] hover:text-[#FFD166]" onClick={() => setTab("guide")}>
                {t("actions.readGuide")}
              </Button>
            ) : null}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Metric label={t("stats.open")} value={String(openCount)} tone="primary" />
            <Metric label={t("stats.builders")} value={String(builderCount)} />
            <Metric label={t("stats.completed")} value={String(completedCount)} tone="success" />
          </div>

          <div className="grid grid-cols-4 gap-1 rounded-[10px] border border-white/10 bg-black/50 p-1">
            {TABS.map((item) => (
              <Button
                key={item.id}
                variant={tab === item.id ? "default" : "ghost"}
                size="sm"
                className="min-w-0 px-1.5 sm:px-3"
                onClick={() => setTab(item.id)}
              >
                <item.Icon className="hidden h-3.5 w-3.5 shrink-0 sm:block" aria-hidden="true" />
                <span className="truncate">{t(item.key)}</span>
              </Button>
            ))}
          </div>

          {!IS_LIVE ? <Alert tone="warning">{t("states.notLiveYet")}</Alert> : null}
          {wallet.isConnected && wallet.isWrongNetwork ? (
            <Alert tone="warning">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{t("errors.wrongNetwork")}</span>
                <Button size="sm" variant="outline" onClick={() => void wallet.switchChain()}>
                  {wallet.requiredChainLabel}
                </Button>
              </div>
            </Alert>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}

          {tab === "browse" ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-white/10 bg-black/40 p-1">
                <Button
                  variant={browseView === "bounties" ? "secondary" : "ghost"}
                  size="sm"
                  className={browseView === "bounties" ? "text-[#D0FF00]" : "text-white/55"}
                  onClick={() => setBrowseView("bounties")}
                >
                  <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {t("labels.bounties")}
                </Button>
                <Button
                  variant={browseView === "builders" ? "secondary" : "ghost"}
                  size="sm"
                  className={browseView === "builders" ? "text-[#D0FF00]" : "text-white/55"}
                  onClick={() => setBrowseView("builders")}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {t("tabs.builders")}
                </Button>
              </div>

              {browseView === "bounties" ? (
                <>
                  {wallet.isConnected && myHasContact === false ? (
                    <Alert tone="warning">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>{t("errors.contactRequired")}</span>
                        <Button size="sm" variant="outline" onClick={() => setTab("profile")}>
                          {t("tabs.profile")}
                        </Button>
                      </div>
                    </Alert>
                  ) : null}
                  <div className="flex flex-wrap gap-1.5">
                    {(["All", ...CATEGORIES] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={cx(
                          "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                          categoryFilter === cat
                            ? "border-[#D0FF00] bg-[#D0FF00] text-black"
                            : "border-white/15 bg-black/40 text-white/70 hover:border-[#D0FF00]/60 hover:text-[#D0FF00]",
                        )}
                      >
                        {cat === "All" ? t("categories.all") : t(CATEGORY_I18N_KEYS[cat])}
                      </button>
                    ))}
                  </div>
                  {loading ? <Alert>{t("states.loading")}</Alert> : null}
                  {!loading && filteredBounties.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-[12px] border border-dashed border-white/15 bg-black/20 px-4 py-8 text-center">
                      <Coins className="h-6 w-6 text-white/30" aria-hidden="true" />
                      <p className="text-sm text-white/60">{t("states.noBounties")}</p>
                      <Button size="sm" variant="outline" onClick={() => setTab("post")}>
                        {t("tabs.post")}
                      </Button>
                    </div>
                  ) : null}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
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
                return (
                  <div
                    key={bounty.id}
                    className={cx(
                      "group self-start rounded-[14px] border bg-gradient-to-b from-[#0E1011] to-black p-3 transition-colors duration-200 hover:border-[#D0FF00]/45",
                      isExpanded ? "border-[#D0FF00]/45" : "border-white/10",
                    )}
                  >
                    <div className="cursor-pointer" onClick={() => setExpandedBountyId(isExpanded ? null : bounty.id)}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-white">{bounty.title}</div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase text-white/60">
                              {t(CATEGORY_I18N_KEYS[bounty.category as (typeof CATEGORIES)[number]] ?? "categories.dev")}
                            </span>
                            <span className="text-[10px] font-semibold text-white/45">#{bounty.id}</span>
                          </div>
                        </div>
                        <StatusBadge tone={STATUS_TONE[bounty.status]}>{t(STATUS_I18N_KEYS[bounty.status])}</StatusBadge>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-[8px] border border-white/10 bg-black/40 px-2.5 py-2 text-xs">
                        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[#D0FF00]">
                          <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{bounty.rewardLabel}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1 text-white/55">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {bounty.status === 0 || bounty.status === 1 || bounty.status === 2 ? (
                            <Countdown targetTimeMs={bounty.deadline * 1000} fallback={formatDeadline(bounty.deadline)} />
                          ) : (
                            <span>{formatDeadline(bounty.deadline)}</span>
                          )}
                          <ChevronDown
                            className={cx("ml-0.5 h-3.5 w-3.5 text-white/45 transition-transform duration-200 group-hover:text-[#D0FF00]", isExpanded && "rotate-180")}
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </div>
                    {!isExpanded ? null : (
                    <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
                    <LinkOrText value={bounty.briefLink} label={t("labels.brief")} />
                    <DataRow label={t("labels.poster")} value={<AddressLink address={bounty.poster} explorerBaseUrl={context.explorerBaseUrl} />} />
                    <ContactLinks contact={contacts[bounty.poster.toLowerCase()]} xLabel={t("labels.x")} tgLabel={t("labels.telegram")} note={t("safety.contactNote")} />
                    {(posterReports[bounty.poster.toLowerCase()] ?? 0n) > 0n ? (
                      <DataRow
                        label={t("labels.nonPaymentReports")}
                        value={<StatusBadge tone="danger">{posterReports[bounty.poster.toLowerCase()]!.toString()}</StatusBadge>}
                      />
                    ) : null}
                    {posterHistory[bounty.poster.toLowerCase()] === "unavailable" ? (
                      <p className="text-xs text-white/45">{t("states.posterHistoryUnavailable")}</p>
                    ) : posterHistory[bounty.poster.toLowerCase()] ? (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/55">
                        <span>
                          {t("labels.approved")} {(posterHistory[bounty.poster.toLowerCase()] as { approved: number; rejected: number }).approved}
                        </span>
                        <span>
                          {t("labels.rejected")} {(posterHistory[bounty.poster.toLowerCase()] as { approved: number; rejected: number }).rejected}
                        </span>
                      </div>
                    ) : null}
                    {bounty.builder !== ZERO_ADDRESS ? (
                      <>
                        <DataRow label={t("labels.builder")} value={<AddressLink address={bounty.builder} explorerBaseUrl={context.explorerBaseUrl} />} />
                        <ReputationLine
                          rep={reputations[bounty.builder.toLowerCase()]}
                          pointsLabel={t("labels.points")}
                          completedLabel={t("labels.completedCount")}
                          strikesLabel={t("labels.strikes")}
                          blacklistedLabel={t("status.blacklisted")}
                        />
                        <ContactLinks contact={contacts[bounty.builder.toLowerCase()]} xLabel={t("labels.x")} tgLabel={t("labels.telegram")} note={t("safety.contactNote")} />
                      </>
                    ) : null}
                    {bounty.status >= 2 ? <LinkOrText value={bounty.proofLink} label={t("labels.proof")} /> : null}

                    {(bounty.status === 0 || bounty.status === 1) && deadlinePassed ? (
                      <TxButton
                        className="mt-2 w-full"
                        idleLabel={t("actions.markExpired")}
                        state={activeId === bounty.id ? txState : "idle"}
                        onClick={() => void runWrite("markExpired", [BigInt(bounty.id)], bounty.id, t("messages.markExpiredSuccess"))}
                        disabled={!canWrite || busy}
                      />
                    ) : null}
                    {bounty.status === 1 && deadlinePassed ? <p className="text-xs text-white/45">{t("states.markExpiredStrikes")}</p> : null}

                    {bounty.status === 0 && isPoster ? (
                      <div className="mt-2 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <Button size="sm" variant="outline" onClick={() => void toggleApplicants(bounty.id)}>
                            {t("actions.viewApplicants")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void runWrite("cancelBounty", [BigInt(bounty.id)], bounty.id, t("messages.cancelSuccess"))}
                            disabled={!canWrite || busy}
                          >
                            {t("actions.cancel")}
                          </Button>
                        </div>
                        {!hasSelectLeadTime && !deadlinePassed ? <p className="text-xs text-white/45">{t("states.tooCloseToSelect")}</p> : null}
                        {applicantsOpenId === bounty.id ? (
                          <div className="space-y-1.5 rounded-[10px] border border-white/10 bg-black/30 p-2">
                            {applicantsLoading ? <div className="text-xs text-white/55">{t("states.loading")}</div> : null}
                            {!applicantsLoading && applicantList.length === 0 ? <div className="text-xs text-white/45">{t("states.noApplicants")}</div> : null}
                            {applicantList.length > 0 ? <ContactNote text={t("safety.applicantNote")} /> : null}
                            {applicantList.map((applicant) => {
                              const c = contacts[applicant.toLowerCase()];
                              return (
                                <div key={applicant} className="space-y-1 border-b border-white/5 pb-1.5 last:border-0 last:pb-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <AddressLink address={applicant} explorerBaseUrl={context.explorerBaseUrl} />
                                    <div className="flex gap-1.5">
                                      <Button size="sm" variant="outline" onClick={() => void removeApplicant(bounty.id, applicant)} disabled={!canWrite || busy}>
                                        {t("actions.removeApplicant")}
                                      </Button>
                                      <Button size="sm" onClick={() => void selectApplicant(bounty.id, applicant)} disabled={!canWrite || busy || !hasSelectLeadTime}>
                                        {t("actions.select")}
                                      </Button>
                                    </div>
                                  </div>
                                  {c?.x ? (
                                    <div className="text-xs">
                                      <ExternalLink url={`https://x.com/${c.x.replace(/^@/, "")}`}>{c.x}</ExternalLink>
                                    </div>
                                  ) : null}
                                  {c?.tg ? (
                                    <div className="text-xs">
                                      <ExternalLink url={`https://t.me/${c.tg.replace(/^@/, "")}`}>{c.tg}</ExternalLink>
                                    </div>
                                  ) : null}
                                  <ReputationLine
                                    rep={reputations[applicant.toLowerCase()]}
                                    pointsLabel={t("labels.points")}
                                    completedLabel={t("labels.completedCount")}
                                    strikesLabel={t("labels.strikes")}
                                    blacklistedLabel={t("status.blacklisted")}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {bounty.status === 0 && !isPoster ? (
                      myApplied[bounty.id] ? (
                        <TxButton
                          className="mt-2 w-full"
                          idleLabel={t("actions.withdraw")}
                          state={activeId === bounty.id ? txState : "idle"}
                          onClick={() => void runWrite("withdrawApplication", [BigInt(bounty.id)], bounty.id, t("messages.withdrawSuccess"))}
                          disabled={!canWrite || busy}
                        />
                      ) : hasSelectLeadTime ? (
                        <TxButton
                          className="mt-2 w-full"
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
                        <p className="mt-2 text-xs text-white/45">{t("states.tooCloseToApply")}</p>
                      ) : null
                    ) : null}

                    {bounty.status === 1 && isBuilder ? (
                      <div className="mt-2 space-y-2">
                        {deadlinePassed ? (
                          <p className="text-xs text-white/45">{t("states.submitDeadlinePassed")}</p>
                        ) : proofDraftId === bounty.id ? (
                          <div className="space-y-2">
                            <Input value={proofDraft} placeholder={t("placeholders.proofLink")} onChange={(event) => setProofDraft(event.target.value)} />
                            <TxButton
                              className="w-full"
                              idleLabel={t("actions.submitProof")}
                              state={activeId === bounty.id ? txState : "idle"}
                              onClick={() => void confirmProof(bounty.id)}
                              disabled={!canWrite || busy}
                            />
                          </div>
                        ) : (
                          <Button className="w-full" size="sm" variant="outline" onClick={() => setProofDraftId(bounty.id)} disabled={!canWrite}>
                            {t("actions.submitProof")}
                          </Button>
                        )}
                        <Button
                          className="w-full"
                          size="sm"
                          variant="outline"
                          onClick={() => void runWrite("releaseBounty", [BigInt(bounty.id)], bounty.id, t("messages.releaseSuccess"))}
                          disabled={!canWrite || busy || !hasSelectLeadTime}
                        >
                          {t("actions.release")}
                        </Button>
                        {!hasSelectLeadTime && !deadlinePassed ? <p className="text-xs text-white/45">{t("states.tooCloseToRelease")}</p> : null}
                      </div>
                    ) : null}

                    {bounty.status === 2 && isPoster ? (
                      <div className="mt-2 space-y-2">
                        <p className="text-xs text-white/45">
                          {canClaimAbandoned ? (
                            t("states.reviewWindowClosed")
                          ) : (
                            <>
                              {t("states.posterReviewDue")} <Countdown targetTimeMs={claimableAtUnix * 1000} fallback="" />
                            </>
                          )}
                        </p>
                        <div className={canClaimAbandoned ? "" : "grid grid-cols-2 gap-2"}>
                          <TxButton
                            idleLabel={t("actions.approve")}
                            state={activeId === bounty.id ? txState : "idle"}
                            onClick={() => void runWrite("approveBounty", [BigInt(bounty.id)], bounty.id, t("messages.approveSuccess"))}
                            disabled={!canWrite || busy}
                          />
                          {!canClaimAbandoned ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setRejectConfirmId(bounty.id)}
                              disabled={!canWrite || busy}
                            >
                              {t("actions.reject")}
                            </Button>
                          ) : null}
                        </div>
                        {rejectConfirmId === bounty.id ? (
                          <div className="space-y-2 rounded-[10px] border border-white/10 bg-black/30 p-2">
                            <p className="text-xs text-white/55">{t("confirm.reject")}</p>
                            <div className="grid grid-cols-2 gap-2">
                              <Button size="sm" variant="outline" onClick={() => setRejectConfirmId(null)} disabled={busy}>
                                {t("actions.cancel")}
                              </Button>
                              <TxButton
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
                        <TxButton
                          className="mt-2 w-full"
                          idleLabel={t("actions.claimAbandoned")}
                          state={activeId === bounty.id ? txState : "idle"}
                          onClick={() => void runWrite("claimAbandonedSubmission", [BigInt(bounty.id)], bounty.id, t("messages.claimAbandonedSuccess"))}
                          disabled={!canWrite || busy}
                        />
                      ) : (
                        <p className="mt-2 text-xs text-white/45">
                          {t("states.reviewWindowOpen")} <Countdown targetTimeMs={claimableAtUnix * 1000} fallback="" />
                        </p>
                      )
                    ) : null}

                    {bounty.status === 3 && isBuilder ? (
                      bounty.nonPaymentReported ? (
                        <div className="mt-2 text-xs text-white/45">{t("states.alreadyReported")}</div>
                      ) : (
                        <Button
                          className="mt-2 w-full"
                          size="sm"
                          variant="outline"
                          onClick={() => void runWrite("reportNonPayment", [BigInt(bounty.id)], bounty.id, t("messages.reportSuccess"))}
                          disabled={!canWrite || busy}
                        >
                          {t("actions.report")}
                        </Button>
                      )
                    ) : null}
                    </div>
                    )}
                  </div>
                );
              })}
                  </div>
                  {bountyLimit < bountyTotal ? (
                    <Button className="w-full" size="sm" variant="outline" onClick={() => setBountyLimit((limit) => limit + PAGE_SIZE)}>
                      {t("actions.loadMore")}
                    </Button>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant={!openForWorkOnly ? "default" : "outline"} onClick={() => setOpenForWorkOnly(false)}>
                      {t("categories.all")}
                    </Button>
                    <Button size="sm" variant={openForWorkOnly ? "default" : "outline"} onClick={() => setOpenForWorkOnly(true)}>
                      {t("labels.openForWork")}
                    </Button>
                  </div>
                  <p className="flex items-start gap-1.5 text-xs leading-5 text-white/50">
                    <Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D0FF00]/70" aria-hidden="true" />
                    <span>{t("states.pointsUnverified")}</span>
                  </p>
                  {buildersLoading ? <Alert>{t("states.loading")}</Alert> : null}
                  {(() => {
                    const visible = builders.filter((addr) => {
                      const key = addr.toLowerCase();
                      if (reputations[key]?.blacklisted) return false;
                      if (openForWorkOnly && !builderProfiles[key]?.available) return false;
                      return true;
                    });
                    if (!buildersLoading && visible.length === 0)
                      return (
                        <div className="flex flex-col items-center gap-2 rounded-[12px] border border-dashed border-white/15 bg-black/20 px-4 py-8 text-center">
                          <Users className="h-6 w-6 text-white/30" aria-hidden="true" />
                          <p className="text-sm text-white/60">{t("states.noBuilders")}</p>
                        </div>
                      );
                    return (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {visible.map((addr) => {
                      const key = addr.toLowerCase();
                      const prof = builderProfiles[key];
                      const isExpanded = expandedBuilderKey === key;
                      return (
                        <div
                          key={addr}
                          className={cx(
                            "group self-start rounded-[14px] border bg-gradient-to-b from-[#0E1011] to-black p-3 transition-colors duration-200 hover:border-[#D0FF00]/45",
                            isExpanded ? "border-[#D0FF00]/45" : "border-white/10",
                          )}
                        >
                          <div className="cursor-pointer" onClick={() => setExpandedBuilderKey(isExpanded ? null : key)}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <AddressLink address={addr} explorerBaseUrl={context.explorerBaseUrl} />
                              {prof?.available ? <StatusBadge tone="success">{t("labels.openForWork")}</StatusBadge> : null}
                            </div>
                            <ReputationLine
                              rep={reputations[key]}
                              pointsLabel={t("labels.points")}
                              completedLabel={t("labels.completedCount")}
                              strikesLabel={t("labels.strikes")}
                              blacklistedLabel={t("status.blacklisted")}
                            />
                          </div>
                          {!isExpanded ? null : (
                          <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
                          {prof?.rate ? <DataRow label={t("labels.rate")} value={prof.rate} /> : null}
                          {prof?.skills ? <DataRow label={t("labels.skills")} value={prof.skills} /> : null}
                          <ContactLinks contact={contacts[key]} xLabel={t("labels.x")} tgLabel={t("labels.telegram")} note={t("safety.contactNote")} />
                          {prof?.github ? (
                            <DataRow label={t("labels.github")} value={<ExternalLink url={`https://github.com/${prof.github.replace(/^@/, "")}`}>{prof.github}</ExternalLink>} />
                          ) : null}
                          <LinkOrText value={prof?.portfolio ?? ""} label={t("labels.portfolio")} />
                          </div>
                          )}
                        </div>
                      );
                      })}
                      </div>
                    );
                  })()}
                  {builderLimit < builderTotal ? (
                    <Button className="w-full" size="sm" variant="outline" onClick={() => setBuilderLimit((limit) => limit + PAGE_SIZE)}>
                      {t("actions.loadMore")}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          {tab === "post" ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="flex items-center gap-2 text-base font-semibold uppercase text-white">
                  <SquarePen className="h-4 w-4 text-[#D0FF00]" aria-hidden="true" />
                  {t("post.title")}
                </h3>
                <p className="text-xs leading-5 text-white/55">{t("post.subtitle")}</p>
              </div>
              {wallet.isConnected && myHasContact === false ? (
                <Alert tone="warning">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>{t("errors.contactRequired")}</span>
                    <Button size="sm" variant="outline" onClick={() => setTab("profile")}>
                      {t("tabs.profile")}
                    </Button>
                  </div>
                </Alert>
              ) : null}
              <div className="space-y-4 rounded-[12px] border border-white/10 bg-[#0B0D0E] p-3 sm:p-4">
              <label className="block space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.title")}</span>
                <Input value={postTitle} placeholder={t("placeholders.title")} onChange={(event) => setPostTitle(event.target.value)} />
              </label>
              <label className="block space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.briefLink")}</span>
                <Input value={postBrief} placeholder={t("placeholders.briefLink")} onChange={(event) => setPostBrief(event.target.value)} />
                <p className="text-xs leading-5 text-white/45">{t("states.briefLinkCanChange")}</p>
              </label>
              <label className="block space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.reward")}</span>
                <Input value={postReward} placeholder={t("placeholders.reward")} onChange={(event) => setPostReward(event.target.value)} />
                <p className="text-xs leading-5 text-white/45">{t("states.rewardIsPromise")}</p>
              </label>
              <div className="space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.category")}</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CATEGORIES.map((category) => (
                    <Button key={category} size="sm" variant={postCategory === category ? "default" : "outline"} onClick={() => setPostCategory(category)}>
                      {t(CATEGORY_I18N_KEYS[category])}
                    </Button>
                  ))}
                </div>
              </div>
              <label className="block space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.deadline")}</span>
                <Input
                  type="date"
                  value={postDeadline}
                  min={isoDate(nowSec + 3 * 86400)}
                  max={isoDate(nowSec + 29 * 86400)}
                  onChange={(event) => setPostDeadline(event.target.value)}
                />
              </label>
              </div>
              <div className="flex items-start gap-2 rounded-[10px] border border-[#FFD166]/30 bg-[#1A1305]/60 p-3 text-xs leading-5 text-[#FFD166]/90">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t("post.safety")}</span>
              </div>
              <TxButton
                className="w-full"
                idleLabel={t("actions.post")}
                state={activeId === -1 ? txState : "idle"}
                onClick={() => void submitPost()}
                disabled={!canWrite}
              />
            </div>
          ) : null}

          {tab === "profile" ? (
            <div className="space-y-4">
              {!wallet.isConnected ? (
                <div className="flex flex-col items-center gap-3 rounded-[12px] border border-dashed border-white/15 bg-black/20 px-4 py-8 text-center">
                  <UserRound className="h-6 w-6 text-white/30" aria-hidden="true" />
                  <p className="text-sm text-white/60">{t("states.connectWallet")}</p>
                  <Button size="sm" onClick={() => wallet.connect()}>
                    {t("actions.connect")}
                  </Button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Metric label={t("labels.points")} value={String(profile?.points ?? 0n)} tone="primary" />
                    <Metric label={t("labels.completedCount")} value={String(profile?.completed ?? 0n)} tone="success" />
                    <Metric label={t("labels.strikes")} value={String(profile?.strikes ?? 0n)} tone={profile?.strikes ? "warning" : "default"} />
                    <Metric label={t("labels.status")} value={profile?.blacklisted ? t("status.blacklisted") : t("status.ok")} tone={profile?.blacklisted ? "warning" : "success"} />
                  </div>
                  <p className="flex items-start gap-1.5 text-xs leading-5 text-white/50">
                    <Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D0FF00]/70" aria-hidden="true" />
                    <span>{t("states.pointsUnverified")}</span>
                  </p>

                  <div className="flex min-w-0 items-center gap-2 rounded-[10px] border border-white/10 bg-black/40 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-xs text-white/60">{wallet.address}</span>
                    <CopyButton value={wallet.address ?? ""} />
                  </div>

                  <div className="space-y-4 rounded-[12px] border border-white/10 bg-[#0B0D0E] p-3 sm:p-4">
                  <SectionTitle Icon={Hammer}>{t("profile.workTitle")}</SectionTitle>
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[10px] border border-white/10 bg-black/40 px-3 py-2.5">
                    <span className="text-sm font-semibold text-white/80">{t("labels.openForWork")}</span>
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-[#D0FF00]"
                      checked={profileAvailable}
                      onChange={(event) => setProfileAvailable(event.target.checked)}
                    />
                  </label>
                  <label className="block space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.rate")}</span>
                    <Input value={profileRate} placeholder={t("placeholders.rate")} onChange={(event) => setProfileRate(event.target.value)} />
                  </label>
                  <label className="block space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.skills")}</span>
                    <Input value={profileSkills} placeholder={t("placeholders.skills")} onChange={(event) => setProfileSkills(event.target.value)} />
                  </label>
                  </div>

                  <div className="space-y-4 rounded-[12px] border border-[#FFD166]/30 bg-[#0B0D0E] p-3 sm:p-4">
                  <SectionTitle Icon={ShieldAlert} tone="text-[#FFD166]">
                    {t("profile.contactTitle")}
                  </SectionTitle>
                  <p className="text-xs leading-5 text-[#FFD166]/85">{t("profile.publicWarning")}</p>
                  <p className="text-xs leading-5 text-white/45">{t("states.handlesUnverified")}</p>
                  <label className="block space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.x")}</span>
                    <Input value={profileX} placeholder={t("placeholders.x")} onChange={(event) => setProfileX(event.target.value)} />
                  </label>
                  <label className="block space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.telegram")}</span>
                    <Input value={profileTg} placeholder={t("placeholders.telegram")} onChange={(event) => setProfileTg(event.target.value)} />
                  </label>
                  <label className="block space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.github")}</span>
                    <Input value={profileGithub} placeholder={t("placeholders.github")} onChange={(event) => setProfileGithub(event.target.value)} />
                  </label>
                  <label className="block space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-white/60">{t("labels.portfolio")}</span>
                    <Input value={profilePortfolio} placeholder={t("placeholders.portfolio")} onChange={(event) => setProfilePortfolio(event.target.value)} />
                  </label>
                  </div>
                  <TxButton
                    className="w-full"
                    idleLabel={t("actions.save")}
                    state={activeId === -2 ? txState : "idle"}
                    onClick={() => void saveProfile()}
                    disabled={!canWrite || profileLoadedFor !== (wallet.address?.toLowerCase() ?? null)}
                  />
                  {wallet.isConnected && profileLoadedFor !== (wallet.address?.toLowerCase() ?? null) ? (
                    <Button className="w-full" size="sm" variant="outline" onClick={() => void loadProfile()}>
                      {t("actions.retry")}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          {tab === "guide" ? <GuideView t={t} /> : null}

          <div className="space-y-2 border-t border-white/10 pt-4">
            <SectionTitle Icon={ShieldCheck}>{t("notices.title")}</SectionTitle>
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
              <Alert tone="info" className="text-xs leading-5">{t("notices.rules")}</Alert>
              <Alert tone="info" className="text-xs leading-5">{t("notices.reviewTimeout")}</Alert>
              <Alert tone="info" className="text-xs leading-5">{t("notices.moderation")}</Alert>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
