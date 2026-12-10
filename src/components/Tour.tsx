"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { TOUR_COOKIE } from "@/lib/tour";

/** Fired by "Take the tour" in the user menu. */
const TOUR_EVENT = "tfca:tour";

type Step = { target?: string; title: string; body: string };

const STEPS: Step[] = [
  {
    title: "Welcome to the Magazine Studio",
    body: "A quick look at where things are. It takes under a minute, and you can skip it at any time.",
  },
  {
    target: "nav",
    title: "Everything starts here",
    body: "Issues and the flatplan, resident submissions, the editorial desk, page templates, advertisers, members and print export. On a phone, tap ☰ to open this menu.",
  },
  {
    target: "issue",
    title: "Pick the issue",
    body: "Switch between issues here. The badge shows the page count; printing needs a multiple of 4.",
  },
  {
    target: "search",
    title: "Search everything",
    body: "Find a page, an entry, a member or an advertiser. On a computer, press / to jump here.",
  },
  {
    target: "preview",
    title: "See it as printed",
    body: "Read the whole issue as spreads, the way it will look on paper.",
  },
  {
    target: "export",
    title: "Check and send to press",
    body: "Run preflight checks (fonts, text that does not fit, image sharpness) and export the print PDF.",
  },
  {
    target: "user",
    title: "Your account",
    body: "Change your password, log out, or take this tour again.",
  },
  {
    title: "Tip for page images",
    body: "On a page, the ⓘ next to an image says what size and shape it needs. Open “Size & crop” under it to stretch or shrink the image on the page.",
  },
];

function visibleTarget(name: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** Steps whose element is on screen right now (the export button only shows for some roles, for example). */
function availableSteps() {
  return STEPS.filter((s) => !s.target || visibleTarget(s.target));
}

function readCookie() {
  return document.cookie.split("; ").some((c) => c === `${TOUR_COOKIE}=1`);
}

function clearCookie() {
  document.cookie = `${TOUR_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

/** Guided tour of the studio, shown after each login and from the user menu. Skippable at every step. */
export function Tour() {
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const start = useCallback(() => {
    setSteps(availableSteps());
    setIndex(0);
  }, []);

  useEffect(() => {
    // Opened by the login cookie, after the page has drawn so the targets can be measured.
    const id = window.setTimeout(() => {
      if (readCookie()) start();
    }, 300);
    window.addEventListener(TOUR_EVENT, start);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener(TOUR_EVENT, start);
    };
  }, [start]);

  const step = steps?.[index];

  useLayoutEffect(() => {
    if (!step) return;
    const measure = () => {
      const el = step.target ? visibleTarget(step.target) : null;
      setRect(el ? el.getBoundingClientRect() : null);
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step]);

  const close = useCallback(() => {
    clearCookie();
    setSteps(null);
  }, []);

  useEffect(() => {
    if (!steps) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, steps.length - 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps, close]);

  if (!steps || !step) return null;
  const last = index === steps.length - 1;

  // Card goes under the highlighted element, or above it near the bottom of the screen; centred when nothing is highlighted.
  const cardW = Math.min(340, window.innerWidth - 24);
  const pad = 8;
  let cardStyle: React.CSSProperties;
  if (rect) {
    const below = rect.bottom + 12 + 220 < window.innerHeight;
    const left = Math.max(12, Math.min(rect.left + rect.width / 2 - cardW / 2, window.innerWidth - cardW - 12));
    cardStyle = below ? { top: rect.bottom + 12, left, width: cardW } : { bottom: window.innerHeight - rect.top + 12, left, width: cardW };
  } else {
    cardStyle = { top: "50%", left: "50%", width: cardW, transform: "translate(-50%, -50%)" };
  }

  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-lg ring-2 ring-secondary-container transition-all duration-200"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: "0 0 0 9999px rgba(11, 28, 48, 0.55)",
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-[rgba(11,28,48,0.55)]" />
      )}
      <div className="fixed rounded-xl bg-white p-4 text-sm text-ink shadow-2xl" style={cardStyle}>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.6px] text-secondary">
          Tour · {index + 1} of {steps.length}
        </div>
        <h2 id="tour-title" className="text-base font-bold text-primary">
          {step.title}
        </h2>
        <p className="mt-1 leading-relaxed text-ink-muted">{step.body}</p>
        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={close} className="rounded px-2 py-1.5 font-semibold text-ink-muted hover:bg-surface-low" aria-label="Skip tour">
            Skip
          </button>
          <span className="ml-auto flex gap-2">
            {index > 0 && (
              <button type="button" onClick={() => setIndex(index - 1)} className="rounded bg-surface-high px-3 py-1.5 font-semibold hover:bg-surface-highest">
                Back
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => (last ? close() : setIndex(index + 1))}
              className="rounded bg-primary-container px-3 py-1.5 font-semibold text-white hover:bg-primary"
            >
              {last ? "Done" : "Next"}
            </button>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** "Take the tour" item for the user menu. */
export function TourButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={(e) => {
        e.currentTarget.closest("details")?.removeAttribute("open");
        window.dispatchEvent(new Event(TOUR_EVENT));
      }}>
      Take the tour
    </button>
  );
}
