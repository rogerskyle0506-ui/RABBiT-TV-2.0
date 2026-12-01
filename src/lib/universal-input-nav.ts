// src/lib/universal-input-nav.ts
/**
 * ============================================================================
 * UNIVERSAL D-PAD, XBOX/PLAYSTATION GAMEPAD, MOUSE & KEYBOARD ENGINE
 * ============================================================================
 * Gives seamless navigation on:
 *  - Xbox One / Series X|S Edge (D-Pad, Left Stick, A=Click, B=Back, LB/RB=Scroll)
 *  - PlayStation Browser (D-Pad, Cross=Click, Circle=Back)
 *  - Fire TV Stick Silk & Android TV Remotes (Arrow keys, OK/Enter, Back)
 *  - iPhone / iPad Touch & Desktop Mouse + Keyboard
 *
 * Respects active text inputs so Left/Right arrows move the text cursor inside
 * an input box, while Up/Down smoothly jump to the next/previous field or button!
 */

const FOCUSABLE_SELECTOR = [
  'button:not([disabled]):not([aria-hidden="true"])',
  'a[href]:not([aria-hidden="true"])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(", ");

type Direction = "up" | "down" | "left" | "right";

function isVisibleElement(el: HTMLElement): boolean {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 2 && rect.height > 2;
}

function getFocusableElements(scopeRoot: ParentNode = document): HTMLElement[] {
  // If a modal dialog is open, confine D-Pad focus cleanly inside the topmost modal!
  const openDialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
  ).filter(isVisibleElement);
  const root: ParentNode = openDialogs.length > 0 ? openDialogs[openDialogs.length - 1] : scopeRoot;
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isVisibleElement
  );
}

function moveSpatialFocus(dir: Direction): boolean {
  const candidates = getFocusableElements();
  if (candidates.length === 0) return false;

  const active = document.activeElement as HTMLElement | null;
  if (!active || !candidates.includes(active)) {
    candidates[0].focus({ preventScroll: false });
    candidates[0].scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    return true;
  }

  const from = active.getBoundingClientRect();
  const fx = from.left + from.width / 2;
  const fy = from.top + from.height / 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - fx;
    const dy = cy - fy;

    if (dir === "up" && dy >= -4) continue;
    if (dir === "down" && dy <= 4) continue;
    if (dir === "left" && dx >= -4) continue;
    if (dir === "right" && dx <= 4) continue;

    // Weight primary axis distance normally and penalize off-axis drift so rows/columns feel crisp
    const primary = dir === "up" || dir === "down" ? Math.abs(dy) : Math.abs(dx);
    const secondary = dir === "up" || dir === "down" ? Math.abs(dx) : Math.abs(dy);
    const score = primary + secondary * 2.4;

    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (bestEl) {
    bestEl.focus({ preventScroll: false });
    bestEl.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    return true;
  }
  return false;
}

function setInputMode(mode: "dpad" | "pointer"): void {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.inputMode = mode;
  }
}

export function initUniversalInputNav(): () => void {
  if (typeof window === "undefined") return () => {};

  // Inject crisp D-Pad / Gamepad focus styling once
  const styleId = "rabtv-universal-dpad-styles";
  if (!document.getElementById(styleId)) {
    const st = document.createElement("style");
    st.id = styleId;
    st.textContent = `
      html[data-input-mode="dpad"] button:focus,
      html[data-input-mode="dpad"] a:focus,
      html[data-input-mode="dpad"] input:focus,
      html[data-input-mode="dpad"] select:focus,
      html[data-input-mode="dpad"] [tabindex]:focus {
        outline: 3px solid var(--rabtv-neon-accent, #22d3ee) !important;
        outline-offset: 2px !important;
        box-shadow: 0 0 0 5px rgba(34, 211, 238, 0.28) !important;
      }
    `;
    document.head.appendChild(st);
  }

  const onPointer = () => setInputMode("pointer");

  const onKeyDown = (e: KeyboardEvent) => {
    const key = e.key;
    if (
      key !== "ArrowUp" &&
      key !== "ArrowDown" &&
      key !== "ArrowLeft" &&
      key !== "ArrowRight" &&
      key !== "Tab"
    ) {
      return;
    }

    setInputMode("dpad");

    if (key === "Tab") return;

    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase() || "";
    const isTextField =
      tag === "textarea" ||
      (tag === "input" &&
        !["checkbox", "radio", "button", "submit", "range"].includes(
          (target as HTMLInputElement).type || ""
        ));

    // Inside text inputs, let Left/Right move the typing cursor; allow Up/Down to hop fields!
    if (isTextField && (key === "ArrowLeft" || key === "ArrowRight")) {
      return;
    }
    // Inside range sliders or selects, let browser adjust value on Left/Right or Up/Down
    if (tag === "select" || (tag === "input" && (target as HTMLInputElement).type === "range")) {
      return;
    }

    const dirMap: Record<string, Direction> = {
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
    };
    const moved = moveSpatialFocus(dirMap[key]);
    if (moved) {
      e.preventDefault();
    }
  };

  window.addEventListener("pointerdown", onPointer, { passive: true });
  window.addEventListener("mousemove", onPointer, { passive: true });
  window.addEventListener("keydown", onKeyDown, true);

  // ─── Xbox & PlayStation Gamepad API Polling Loop ──────────────────────────
  let rafId = 0;
  let pollingActive = false;
  let lastDirTs = 0;
  const prevBtnState: Record<number, boolean> = {};

  const pollGamepads = () => {
    if (!pollingActive) return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const now = performance.now();

    for (const pad of pads) {
      if (!pad || !pad.connected) continue;

      const pressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
      const justPressed = (idx: number) => {
        const cur = pressed(idx);
        const was = Boolean(prevBtnState[idx]);
        prevBtnState[idx] = cur;
        return cur && !was;
      };

      const axX = pad.axes[0] || 0;
      const axY = pad.axes[1] || 0;

      // D-Pad (12=Up, 13=Down, 14=Left, 15=Right) or Left Thumbstick
      let dir: Direction | null = null;
      if (pressed(12) || axY < -0.58) dir = "up";
      else if (pressed(13) || axY > 0.58) dir = "down";
      else if (pressed(14) || axX < -0.58) dir = "left";
      else if (pressed(15) || axX > 0.58) dir = "right";

      if (dir && now - lastDirTs >= 185) {
        lastDirTs = now;
        setInputMode("dpad");
        moveSpatialFocus(dir);
      }

      // A / Cross (button 0) -> Activate focused element
      if (justPressed(0)) {
        setInputMode("dpad");
        const active = document.activeElement as HTMLElement | null;
        if (active && active !== document.body) {
          active.click();
        } else {
          moveSpatialFocus("down");
        }
      }

      // B / Circle (button 1) -> Escape / Back
      if (justPressed(1)) {
        setInputMode("dpad");
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      }

      // LB (4) / RB (5) -> Page scroll up/down
      if (justPressed(4)) {
        window.scrollBy({ top: -320, behavior: "smooth" });
      }
      if (justPressed(5)) {
        window.scrollBy({ top: 320, behavior: "smooth" });
      }
    }

    rafId = window.requestAnimationFrame(pollGamepads);
  };

  const startGamepadLoop = () => {
    if (pollingActive) return;
    pollingActive = true;
    rafId = window.requestAnimationFrame(pollGamepads);
  };

  const onGamepadConnected = () => startGamepadLoop();
  window.addEventListener("gamepadconnected", onGamepadConnected);

  // If a controller was already connected before page load (Xbox Edge), start immediately
  try {
    const initialPads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    if (initialPads.some((p) => p && p.connected)) {
      startGamepadLoop();
    }
  } catch {
    // ignore restricted Gamepad API
  }

  return () => {
    pollingActive = false;
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener("pointerdown", onPointer);
    window.removeEventListener("mousemove", onPointer);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("gamepadconnected", onGamepadConnected);
  };
}
