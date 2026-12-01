// src/components/TermsOfServiceModal.tsx
/**
 * ============================================================================
 * RABBiT TV — MASTER LEGAL AGREEMENT, TERMS OF SERVICE, EULA, PRIVACY POLICY,
 * COMMUNITY & CHAT RULES, COPYRIGHT DISCLAIMER & DEVELOPER CONTRIBUTION TERMS
 * ============================================================================
 * Version 3.0.0 (Effective November 30, 2026)
 *
 * - Forces clickwrap re-acceptance on version bump (`TOS_VERSION`) with an
 *   auditable local acceptance record (version + UTC timestamp).
 * - Viewport-locked across phones (100dvh + safe-area insets), short landscape
 *   screens, tablets, PCs, Xbox/PlayStation browsers, Firestick, Android TV &
 *   projectors — zero clipping, full D-Pad/Gamepad/Keyboard/Touch support.
 * - Styled using official RABBiT TV Punk-Neon theme assets.
 */

import React, { useEffect, useRef, useState } from "react";
import type { AppTheme } from "@/lib/settings";

export const TOS_VERSION = "3.0.0-2026-11-30";
export const TOS_EFFECTIVE_DATE = "November 30, 2026";
export const TOS_OPEN_EVENT = "rabtv_open_tos";
export const TOS_ACCEPTED_VERSION_KEY = "rabtv_tos_accepted_version_v3";
export const TOS_ACCEPTED_META_KEY = "rabtv_tos_acceptance_record_v3";

const ASSETS = {
  cardFrame:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg",
  headerWall:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rootheaderrabbittv.jpg",
  logo:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/homelogo.png",
  actionBtn:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg",
};

const TOS_VIEWPORT_STYLES = `
  .rabtv-tos-backdrop {
    position: fixed;
    inset: 0;
    z-index: 180000;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(5, 4, 8, 0.90);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    padding: 0;
    box-sizing: border-box;
    overflow: hidden;
  }

  .rabtv-tos-shell {
    position: relative;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-width: 100vw;
    max-height: 100dvh;
    display: flex;
    flex-direction: column;
    background-color: #0b0a0e;
    overflow: hidden;
    box-sizing: border-box;
    padding-top: env(safe-area-inset-top, 0px);
    padding-bottom: env(safe-area-inset-bottom, 0px);
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }

  .rabtv-tos-frame-bg {
    position: absolute;
    inset: 0;
    background-image: url("${ASSETS.cardFrame}");
    background-size: 100% 100%;
    background-repeat: no-repeat;
    opacity: 0.22;
    filter: var(--rabtv-wrap-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-tos-header {
    position: relative;
    z-index: 10;
    flex: 0 0 auto;
    padding: clamp(10px, 1.4dvh, 16px) clamp(12px, 2.2vw, 24px);
    border-bottom: 1px solid rgba(255, 255, 255, 0.14);
    background-color: rgba(12, 10, 14, 0.95);
    overflow: hidden;
    box-sizing: border-box;
  }

  .rabtv-tos-header-wall {
    position: absolute;
    inset: 0;
    background-image: url("${ASSETS.headerWall}");
    background-size: cover;
    background-position: center center;
    opacity: 0.30;
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-tos-toc {
    position: relative;
    z-index: 10;
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-x: auto;
    overflow-y: hidden;
    padding: 8px clamp(10px, 2vw, 20px);
    border-bottom: 1px solid rgba(255, 255, 255, 0.10);
    background: rgba(10, 9, 13, 0.92);
    scrollbar-width: none;
    box-sizing: border-box;
  }
  .rabtv-tos-toc::-webkit-scrollbar {
    display: none;
  }

  .rabtv-tos-scroll {
    position: relative;
    z-index: 10;
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    padding: clamp(14px, 2.2vw, 28px);
    box-sizing: border-box;
  }

  .rabtv-tos-footer {
    position: relative;
    z-index: 10;
    flex: 0 0 auto;
    padding: clamp(10px, 1.4dvh, 16px) clamp(12px, 2.2vw, 24px);
    border-top: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(11, 10, 15, 0.98);
    box-sizing: border-box;
  }

  @media (min-width: 768px) {
    .rabtv-tos-backdrop {
      padding: clamp(12px, 2.5dvh, 28px) clamp(16px, 3vw, 36px);
    }

    .rabtv-tos-shell {
      width: min(96vw, 980px);
      height: min(92dvh, 860px);
      border-radius: 26px;
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 28px 90px rgba(0, 0, 0, 0.95), 0 0 40px var(--rabtv-neon-glow);
    }
  }

  @media (max-height: 520px) {
    .rabtv-tos-header {
      padding: 6px 12px;
    }
    .rabtv-tos-toc {
      padding: 5px 10px;
    }
    .rabtv-tos-footer {
      padding: 8px 12px;
    }
  }
`;

export function hasAcceptedTos(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(TOS_ACCEPTED_VERSION_KEY) === TOS_VERSION;
  } catch {
    return false;
  }
}

export function getTosAcceptanceRecord(): {
  version: string;
  acceptedAt: string;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(TOS_ACCEPTED_META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function recordTosAcceptance(): void {
  if (typeof window === "undefined") return;
  try {
    const record = {
      version: TOS_VERSION,
      effectiveDate: TOS_EFFECTIVE_DATE,
      acceptedAt: new Date().toISOString(),
    };
    localStorage.setItem(TOS_ACCEPTED_VERSION_KEY, TOS_VERSION);
    localStorage.setItem(TOS_ACCEPTED_META_KEY, JSON.stringify(record));
    // Maintain backward compatibility with legacy disclaimer flag
    localStorage.setItem("rabtv_disclaimer_accepted_v1", "true");
  } catch {
    // ignore storage restrictions
  }
}

export function triggerOpenTosModal(requireAcceptance = false): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ requireAcceptance?: boolean }>(TOS_OPEN_EVENT, {
      detail: { requireAcceptance },
    })
  );
}

interface LegalSectionDef {
  id: string;
  shortLabel: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const LEGAL_SECTIONS: LegalSectionDef[] = [
  {
    id: "sec-1",
    shortLabel: "1. Binding Agreement",
    title: "1. Binding Master User Agreement, Scope & Eligibility",
    paragraphs: [
      `This Master Legal Agreement ("Agreement") constitutes a legally binding contract between you ("User," "you," or "your") and the independent creator and operator of the RABBiT TV software application, web interface, and associated community tools ("RABBiT TV," "Developer," "we," "us," or "our"), effective ${TOS_EFFECTIVE_DATE} (Version ${TOS_VERSION}).`,
      "This Agreement incorporates and governs: (a) these Terms of Service; (b) the End User License Agreement (EULA); (c) the Educational & Third-Party Indexing Disclaimer; (d) the Voluntary Developer Contribution Notice; (e) the Comprehensive Privacy Policy; (f) the Community, Movie Club & User-to-User Chat Rules; and (g) the Law Enforcement, Moderation & Indemnification Terms.",
      "BY DOWNLOADING, INSTALLING, ACCESSING, LAUNCHING, BROWSING, REGISTERING FOR, OR USING THE RABBiT TV ANDROID APPLICATION (APK), GITHUB PAGES WEB APPLICATION, OR ANY CHAT OR COMMUNITY FEATURE (COLLECTIVELY, THE \"SOFTWARE\"), YOU ACKNOWLEDGE THAT YOU HAVE READ, UNDERSTOOD, AND UNCONDITIONALLY AGREED TO BE BOUND BY EVERY TERM OF THIS AGREEMENT. IF YOU DO NOT AGREE WITH ANY PROVISION HEREIN, YOU MUST IMMEDIATELY CEASE ALL USE OF THE SOFTWARE, CLOSE THIS APPLICATION, AND UNINSTALL IT FROM YOUR DEVICE.",
    ],
    bullets: [
      "You represent and warrant that you have the legal capacity to enter into a binding agreement in your jurisdiction, or that a parent or legal guardian has reviewed and consented to this Agreement on your behalf.",
      "Access to Community Chat and User-to-User messaging is strictly restricted to individuals aged sixteen (16) years or older, subject to additional automatic under-18 safety protections detailed in Section 7.",
      "Your use of the Software and every feature inside it—including third-party media lookups, live feeds, reviews, and chat—is strictly voluntary and entirely at your own sole discretion and risk.",
    ],
  },
  {
    id: "sec-2",
    shortLabel: "2. Educational Use",
    title: "2. Purely Educational, Research & Technical Demonstration Purpose",
    paragraphs: [
      "RABBiT TV is designed, coded, and distributed strictly as an independent educational software project and technical demonstration illustrating how modern web wrappers, cross-platform user interfaces (React, Vite, Capacitor, Android WebView), metadata APIs, public broadcast playlists, and streaming client architectures function across mobile devices, smart TVs, projectors, game console browsers, and low-memory hardware.",
      "The Software is intended solely for personal educational study, interface experimentation, accessibility testing (such as Senior Easy Mode, D-Pad spatial navigation, and low-RAM optimization), and learning how networked media catalogs and streaming players operate.",
      "Nothing in the Software or its documentation shall be construed as encouraging, authorizing, endorsing, or facilitating copyright infringement, unauthorized media distribution, circumvention of paid services, or violation of any applicable local, provincial, state, federal, or international law.",
    ],
  },
  {
    id: "sec-3",
    shortLabel: "3. Developer Donation",
    title: "3. Voluntary Developer Contribution (Coding Time — Not Media Payment)",
    paragraphs: [
      "Any optional one-time fee, activation contribution, or lifetime unlock payment (such as a one-time $20 contribution) is strictly a voluntary donation and compensation solely for the independent Developer's personal time, labor, software engineering, custom UI artwork, bug fixes, accessibility engineering, and ongoing code maintenance.",
      "YOU EXPRESSLY ACKNOWLEDGE AND AGREE THAT ANY CONTRIBUTION OR ACTIVATION PAYMENT:",
    ],
    bullets: [
      "Is NOT a subscription, purchase, rental, or license fee for any movies, television shows, live TV channels, sports broadcasts, audio streams, or copyrighted media of any kind;",
      "Does NOT grant you ownership or commercial rights over any third-party content, third-party streams, or third-party servers;",
      "Does NOT guarantee uninterrupted availability, quality, legality, or continued operation of any third-party external stream, embed, public IPTV feed, or metadata source (all of which are outside our control and may go offline or change at any time);",
      "Compensates strictly the Developer's programming time spent creating and maintaining the client interface software itself;",
      "Is non-refundable once an activation key has been issued or redeemed, except where a refund is strictly required by mandatory consumer protection legislation in your jurisdiction.",
    ],
  },
  {
    id: "sec-4",
    shortLabel: "4. Zero Hosting",
    title: "4. Zero Media Hosting, Third-Party Aggregation & No Content Control",
    paragraphs: [
      "RABBiT TV IS A CLIENT INTERFACE AND AUTOMATED PUBLIC METADATA/LINK AGGREGATOR ONLY. WE DO NOT HOST, UPLOAD, STORE, RECORD, TRANSCODE, BROADCAST, CACHE, MIRROR, OR DISTRIBUTE ANY VIDEO FILES, MOVIE FILES, TELEVISION EPISODES, LIVE TELEVISION STREAMS, SPORTS STREAMS, OR COPYRIGHTED AUDIO/VISUAL WORKS ON ANY SERVER OWNED OR CONTROLLED BY US.",
      "All movie/TV posters, synopses, cast listings, ratings, and trailer references are retrieved from third-party metadata providers such as The Movie Database (TMDB). This product uses the TMDB API but is not endorsed or certified by TMDB. All playable media streams, video embeds, radio stations, and public FAST/IPTV channel playlists are served directly from independent, unaffiliated third-party websites, public broadcast feeds, or external embed providers.",
    ],
    bullets: [
      "The Developer has zero control over the creation, upload, legality, accuracy, availability, subtitles, advertisements, or content of any third-party external source or embed.",
      "RABBiT TV acts purely as a specialized browser/client interface that automates searches and displays publicly accessible third-party pointers and metadata.",
      "The Developer expressly disclaims all responsibility and liability for any third-party streams, external websites, popups, redirects, or media accessed through the Software.",
      "Community stream health badges (such as Working/Down status tags) reflect automated availability pings or community feedback only and do not verify the legal licensing status of any external source.",
    ],
  },
  {
    id: "sec-5",
    shortLabel: "5. Local Laws & Supporting Creators",
    title: "5. User Duty to Check Local Laws & Support Official Media Creators",
    paragraphs: [
      "Laws governing digital streaming, copyright, public broadcast access, and online communications vary widely by country, province, state, and municipality. YOU ARE SOLELY AND EXCLUSIVELY RESPONSIBLE FOR CHECKING, UNDERSTANDING, AND COMPLYING WITH ALL LOCAL, PROVINCIAL, STATE, FEDERAL, AND INTERNATIONAL LAWS BEFORE USING RABBiT TV OR ACCESSING ANY THIRD-PARTY CONTENT.",
      "MANDATORY ETHICAL & FINANCIAL SUPPORT FOR CREATORS, STUDIOS, CAST & CREW: The entertainment industry depends on viewers financially supporting the artists, writers, directors, actors, stunt performers, technicians, studios, and production companies who create movies, television series, and live broadcasts. RABBiT TV strongly instructs and expects every user to legally support and pay toward the official rights holders of any media they watch or explore.",
      "For example, if you explore or watch a film or franchise such as Pirates of the Caribbean (or any other movie, TV show, documentary, or live sporting event), you should actively support and contribute financially to that title's official producers, studio, cast, and rights holders—such as by purchasing cinema tickets, buying official Blu-ray/DVD or digital copies, subscribing to authorized streaming services, or purchasing officially licensed merchandise.",
      "If accessing any third-party stream or broadcast is restricted or unlawful in your jurisdiction without an authorized license, you must NOT access it. The Developer assumes zero liability for your failure to verify local laws or your failure to obtain proper authorization from copyright owners.",
    ],
  },
  {
    id: "sec-6",
    shortLabel: "6. Copyright & Takedowns",
    title: "6. Intellectual Property, Copyright Respect & Takedown Policy",
    paragraphs: [
      "RABBiT TV respects the intellectual property rights of copyright owners, studios, broadcasters, and creators worldwide, and complies with applicable copyright notice frameworks including the Canadian Copyright Act (Notice-and-Notice regime) and the U.S. Digital Millennium Copyright Act (DMCA) where applicable.",
      "Because RABBiT TV does not host media files, takedown requests regarding hosted video or live broadcast files should be directed first to the actual third-party hosting provider or embed domain serving the media. However, if you are a copyright owner or authorized agent and believe that any static link, channel entry, brand artwork, or reference directly within the RABBiT TV repository or client configuration infringes your rights, contact us via the support channel listed in Section 18 with:",
    ],
    bullets: [
      "Identification of the copyrighted work claimed to have been infringed;",
      "The exact URL, channel name, or in-app reference you are requesting be removed or blocked;",
      "Your name, organization, contact details, and a good-faith statement that the disputed reference is not authorized by the copyright owner or law.",
      "Upon verification of a valid notice, we will promptly remove or block the specified reference from our client lists.",
    ],
  },
  {
    id: "sec-7",
    shortLabel: "7. Chat & Community Rules",
    title: "7. User-to-User Chat, Movie Club & Reviews — Strict Conduct & Safety Rules",
    paragraphs: [
      "RABBiT TV offers an optional, separate User-to-User Community Chat ('Rabbit Messenger'), Watch Buddy network, and title review/comment sections. Participation in any social or messaging feature is strictly voluntary and entirely at your own risk. TO PROTECT ALL MEMBERS—AND ESPECIALLY TO PROTECT MINORS WHO MAY ATTEMPT TO BYPASS PROFILE AGE FIELDS—THE FOLLOWING ZERO-TOLERANCE RULES APPLY AT ALL TIMES:",
    ],
    bullets: [
      "STRICT 16+ AGE REQUIREMENT & KIDS MODE LOCKOUT: Community Chat is completely disabled for anyone under 16 years old, anyone without a valid profile age, and any device with Kids Safe Mode locked ON.",
      "AUTOMATIC UNDER-18 SAFETY REMOVAL: If any user admits in chat or comments (using digits, spelled-out numbers, shorthand, or school grade statements) that they are under the age of 18, the message is immediately blocked, Community Chat access is automatically revoked, and the user's profile age is updated to the admitted age for their protection.",
      "ZERO SEXUALITY POLICY: Absolutely zero sexual content is permitted anywhere in RABBiT TV chat or reviews. This includes zero explicit anatomy references, zero sexual acts, zero sexual solicitation, zero slang or coded workarounds, and zero suggestive emojis or emoji combinations.",
      "ZERO PHONE NUMBERS: Posting, requesting, or hinting at phone numbers in ANY format—including standard digits, international codes, spaced numbers, emoji digits, lookalike letters, or spelled-out words—is strictly forbidden.",
      "ZERO WEB LINKS, SHORT LINKS & OFF-PLATFORM SOLICITATION: Posting URLs, web addresses, defanged domains, URL shorteners, social media handles, payment tags, or messages asking users to 'visit my profile' on another website or app is strictly prohibited.",
      "STRICTLY TEXT & SAFE EMOJIS ONLY: Audio uploads, video uploads, and image/photo uploads are permanently disabled inside User-to-User Chat.",
      "ZERO HATE SPEECH, PROFANITY OR HARASSMENT: Slurs, hate speech, threats, self-harm encouragement, bullying, stalking, doxxing, impersonation, and targeted verbal abuse are strictly forbidden and subject to automated filtering, cooldowns, and account bans.",
      "NO REVIEW SPAM: Movie and TV comment sections are strictly for media opinions and reviews. Users must not spam comment threads with personal back-and-forth conversations and should instead use the 'Take to Chat' button to move private discussions into Direct Messages.",
    ],
  },
  {
    id: "sec-8",
    shortLabel: "8. Abuse, Blocking & Enforcement",
    title: "8. User Discretion, Instant Blocking, Reporting to Authorities & Admin Action",
    paragraphs: [
      "YOU EXPRESSLY UNDERSTAND AND AGREE THAT INTERACTING WITH OTHER USERS IN CHAT, MOVIE CLUB, OR REVIEWS IS ENTIRELY AT YOUR OWN DISCRETION AND RISK. While we deploy automated filters and safety barriers, no automated system can guarantee 100% prevention of every inappropriate message or bad actor. We do not conduct criminal background checks or identity verification on community users.",
      "IF YOU ENCOUNTER HARASSMENT, ABUSE, THREATS, INAPPROPRIATE CONDUCT, SUSPECTED GROOMING, OR ANY ILLEGAL ACTIVITY:",
    ],
    bullets: [
      "BLOCK IMMEDIATELY: Use the 1-tap '🚫 Block' button located in every chat header and member profile to immediately cut off all contact and hide all messages from that user.",
      "REPORT TO AUTHORITIES FIRST FOR IMMEDIATE DANGER OR ILLEGAL CONDUCT: If you encounter threats of violence, child exploitation, stalking, extortion, or any potentially criminal behavior, immediately contact your local police department, emergency services, or national cyber-tip authority.",
      "REPORT TO AN ADMINISTRATOR: Use the built-in '🚩 Report' or '🚫 Report & Block Now' buttons to alert a RABBiT TV Administrator right away.",
      "ADMINISTRATIVE ENFORCEMENT: If an Administrator reviews a report or automated safety log and determines, in their sole discretion, that a user has violated or struck any part of this Agreement, the user will be dealt with accordingly—including immediate message deletion, chat mute, temporary suspension, device lockout, revocation of web or app access, or permanent account termination WITHOUT prior warning and WITHOUT refund of any developer contribution.",
    ],
  },
  {
    id: "sec-9",
    shortLabel: "9. Police & Court Orders",
    title: "9. Full Cooperation with Law Enforcement, Police & Court Orders",
    paragraphs: [
      "RABBiT TV operates in full respect of the rule of law and public safety. We reserve the right to report any suspected criminal activity—especially any threat to physical safety or any suspected exploitation or endangerment of a minor—directly to appropriate law enforcement agencies without prior notice to the user.",
      "IF WE ARE PRESENTED WITH A VALID COURT ORDER, JUDICIAL WARRANT, SUBPOENA, PRODUCTION ORDER, OR LAWFUL REQUEST FROM POLICE, LAW ENFORCEMENT, OR A COURT OF COMPETENT JURISDICTION, WE WILL COMPLY FULLY WITH THE LAW. This includes preserving and disclosing any available account records, moderation reports, timestamps, device binding metadata, or chat logs that exist within our systems to the extent required by law.",
      "By using the Software, you waive any claim against the Developer arising from our good-faith compliance with law enforcement inquiries, judicial orders, or mandatory legal reporting obligations.",
    ],
  },
  {
    id: "sec-10",
    shortLabel: "10. Devices & Anti-Bypass",
    title: "10. Account Access, Single-Device Web Lock & Prohibited Technical Conduct",
    paragraphs: [
      "Access to the interactive Web App is strictly bound to one (1) personal browser device per web login using cryptographic device keys, multi-layer device tokens, and hardware attestation (IP address changes are ignored so normal travel and Wi-Fi/cellular switches remain uninterrupted). Android APK installations operate on a separate native slot and are not automatically affected by web logins.",
    ],
    bullets: [
      "You agree NOT to share, sell, rent, publish, or distribute your activation key, web username, or password to other individuals.",
      "You agree NOT to attempt to bypass, tamper with, spoof, or disable the 1-device web lock, trial limits, age restrictions, Kids Safe Mode PIN lock, moderation filters, or enforcement bans.",
      "You agree NOT to scrape, flood, DDoS, reverse-engineer, inject malicious code into, or abuse any GitHub-backed registry, API endpoint, or community feature.",
      "Any attempt to exploit a software glitch, bug, or security loophole to gain unauthorized access or harm other users constitutes an immediate material breach of this Agreement and grounds for permanent ban.",
    ],
  },
  {
    id: "sec-11",
    shortLabel: "11. Privacy Policy",
    title: "11. Comprehensive Privacy Policy & Data Handling",
    paragraphs: [
      "We designed RABBiT TV with a local-first, zero-ad-tracker philosophy. We do NOT sell, rent, broker, or trade your personal information to third-party advertisers or data brokers, and we do not embed commercial ad SDKs or behavioral tracking pixels.",
    ],
    bullets: [
      "DATA STORED LOCALLY ON YOUR DEVICE: Your watch history, resume timestamps, My List, Custom Watchlist Shelves, chosen theme, accessibility settings, Kids Safe Mode PIN, and playback preferences are stored locally in your device's browser/WebView storage (`localStorage` / `IndexedDB`). You can export or wipe this data anytime from Settings.",
      "DATA STORED IN ENCRYPTED / PRIVATE PROJECT REGISTRIES: When you activate the app, create a Web Login, submit a bug report, chat with an Admin, report a broken stream, post a Movie Club review, or use Community Chat, only the operational data necessary for that feature is synced (such as your chosen display name/username, mascot badge, salted/hashed password inside AES-256-GCM encryption, cryptographic device binding hashes, DM privacy settings, blocked user IDs, chat messages, and abuse reports).",
      "THIRD-PARTY SERVICES: Metadata requests contact TMDB; external video/live streams contact independent third-party hosts directly from your device. Those third parties operate under their own privacy policies and may log standard network details such as your IP address.",
      "DATA RETENTION & USER CONTROLS: Chat threads are automatically pruned to recent message caps. You may disable Direct Messages ('DMs Off'), block any user immediately, sign out, clear local device storage, or contact an Admin to request deletion of your Web Login or Community Chat profile, subject to any legal preservation obligations under Section 9.",
      "SECURITY DISCLAIMER: While we implement strong modern cryptography (AES-256-GCM, PBKDF2-HMAC-SHA256, ECDSA P-256 device proofs, and HTTPS transport), no internet-connected software or third-party hosting platform (such as GitHub) can guarantee absolute, impenetrable security. You transmit information at your own risk.",
    ],
  },
  {
    id: "sec-12",
    shortLabel: "12. Parental Controls",
    title: "12. Parental Responsibility, Minors & Kids Safe Mode",
    paragraphs: [
      "Parents and legal guardians bear sole and complete responsibility for supervising minors' access to any smartphone, tablet, computer, game console, streaming stick, television, or projector running RABBiT TV.",
      "RABBiT TV provides optional Parental Controls, Age Filtering, and PIN-locked Kids Safe Mode—alongside our automatic 16+ chat lockout and under-18 chat removal safeguards—as helpful safety tools only. Parents and guardians acknowledge that determined minors can attempt to misstate their age on devices left unsupervised, and agree to set accurate profile ages and enable Kids Safe Mode on any device accessible by children.",
    ],
  },
  {
    id: "sec-13",
    shortLabel: "13. Third-Party Risk",
    title: "13. Third-Party Streams, External Content, Ad-Blocking & Compatibility",
    paragraphs: [
      "Third-party embed servers, public IPTV channels, sports feeds, and external websites are completely independent of RABBiT TV. Built-in popup and redirect blocking is provided strictly as a convenience to improve viewing comfort and cannot guarantee complete protection against every third-party script, broken stream, geo-restriction, or external content change.",
      "The Developer makes no representations regarding the suitability, legality, safety, accuracy, or quality of any external third-party content or third-party software.",
    ],
  },
  {
    id: "sec-14",
    shortLabel: "14. No Warranties",
    title: "14. Complete Disclaimer of Warranties ('AS IS' & 'AS AVAILABLE')",
    paragraphs: [
      "TO THE FULLEST EXTENT PERMITTED BY APPLICABLE LAW, THE SOFTWARE, WEB APPLICATION, CHAT NETWORK, MODERATION FILTERS, UPDATES, AND ALL RELATED MATERIALS ARE PROVIDED STRICTLY ON AN \"AS IS,\" \"AS AVAILABLE,\" AND \"WITH ALL FAULTS\" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, WHETHER EXPRESS, IMPLIED, STATUTORY, OR OTHERWISE.",
      "THE DEVELOPER EXPRESSLY DISCLAIMS ALL IMPLIED WARRANTIES AND CONDITIONS, INCLUDING BUT NOT LIMITED TO IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, QUIET ENJOYMENT, ACCURACY, NON-INFRINGEMENT, UNINTERRUPTED ACCESS, ERROR-FREE OPERATION, OR COMPLETE SECURITY AGAINST UNAUTHORIZED ACCESS OR DATA LOSS.",
    ],
  },
  {
    id: "sec-15",
    shortLabel: "15. Liability Cap",
    title: "15. Comprehensive Limitation of Liability & Assumption of Risk",
    paragraphs: [
      "TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT SHALL THE DEVELOPER, RABBiT PRODUCTIONS, CONTRIBUTORS, OR AFFILIATES BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES WHATSOEVER—INCLUDING WITHOUT LIMITATION LOSS OF DATA, DEVICE DAMAGE, NETWORK OR ISP NOTICES, LEGAL FINES, EMOTIONAL DISTRESS, THIRD-PARTY USER CONDUCT, SERVICE INTERRUPTIONS, OR LOSS OF PROFITS—ARISING OUT OF OR RELATING TO YOUR ACCESS TO OR USE OF (OR INABILITY TO USE) THE SOFTWARE OR COMMUNITY CHAT, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES.",
      "TO THE MAXIMUM EXTENT PERMITTED BY LAW, THE DEVELOPER'S TOTAL CUMULATIVE LIABILITY TO YOU FOR ANY AND ALL CLAIMS ARISING UNDER OR RELATED TO THIS AGREEMENT OR THE SOFTWARE—WHETHER IN CONTRACT, TORT (INCLUDING NEGLIGENCE), STRICT LIABILITY, OR OTHERWISE—SHALL NOT EXCEED THE TOTAL VOLUNTARY DEVELOPER CONTRIBUTION YOU ACTUALLY PAID DIRECTLY TO THE DEVELOPER IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM, OR TWENTY CANADIAN DOLLARS ($20.00 CAD), WHICHEVER IS LESS.",
      "Some jurisdictions do not allow the exclusion or limitation of certain statutory warranties or liabilities; in such jurisdictions, our liability shall be limited to the narrowest extent permitted by mandatory law.",
    ],
  },
  {
    id: "sec-16",
    shortLabel: "16. Indemnification",
    title: "16. User Indemnification & Hold Harmless Agreement",
    paragraphs: [
      "To the fullest extent permitted by applicable law, you agree to defend, indemnify, and hold harmless the Developer, RABBiT Productions, project maintainers, and affiliates from and against any and all third-party claims, demands, lawsuits, regulatory actions, damages, losses, liabilities, fines, penalties, costs, and reasonable legal fees arising out of or resulting from:",
    ],
    bullets: [
      "Your download, installation, or use of the Software or any third-party streams, embeds, or external sites accessed through it;",
      "Your violation of any local, provincial, state, federal, or international law, copyright statute, or third-party intellectual property right;",
      "Any messages, reviews, comments, profile text, or interactions you transmit through Community Chat, Movie Club, or bug/support tools;",
      "Your breach of any representation, warranty, age restriction, or rule contained in this Agreement.",
    ],
  },
  {
    id: "sec-17",
    shortLabel: "17. Termination",
    title: "17. Modification, Suspension, Termination & Survival",
    paragraphs: [
      "We reserve the right to modify, suspend, or discontinue any part of the Software, Web App, or Community Chat—or to update this Agreement—at any time. Material updates to this Agreement will increment the version identifier and prompt renewed acceptance before continued use.",
      "We may immediately suspend or permanently terminate your access to Community Chat, Web Login, or Software features if you violate this Agreement, attempt to bypass security or age safeguards, or engage in abusive or unlawful behavior. All provisions that by their nature should survive termination—including Disclaimers of Hosting & Warranties, Educational/Contribution Terms, Limitation of Liability, Indemnification, Law Enforcement Cooperation, and Governing Law—shall survive indefinitely.",
    ],
  },
  {
    id: "sec-18",
    shortLabel: "18. Governing Law & Contact",
    title: "18. Governing Law, Severability, Electronic Consent & Official Contact",
    paragraphs: [
      "GOVERNING LAW & JURISDICTION: Except where prohibited by mandatory consumer protection laws in your place of residence, this Agreement and any dispute arising out of or relating to the Software shall be governed by and construed in accordance with the laws of the Province of Ontario and the federal laws of Canada applicable therein, without regard to conflict-of-law principles.",
      "SEVERABILITY & NO WAIVER: If any provision of this Agreement is found by a court of competent jurisdiction to be invalid, illegal, or unenforceable, that provision shall be enforced to the maximum extent permissible and all remaining provisions shall remain in full force and effect. Any delay or failure by us to enforce a right does not constitute a waiver of that right.",
      "ENTIRE AGREEMENT & ELECTRONIC SIGNATURE: This Agreement constitutes the entire agreement between you and RABBiT TV regarding the Software and supersedes all prior verbal or written understandings. Clicking 'I Agree & Accept All Terms' constitutes your binding electronic signature and affirmative clickwrap consent.",
      "OFFICIAL SUPPORT, MODERATION & LEGAL NOTICE CONTACT: For abuse reports, account/device resets, privacy requests, or copyright/legal notices, contact RABBiT Productions via WhatsApp (RabbitProductions) or through the in-app Support / Moderation tools.",
    ],
  },
];

export function TermsOfServiceModal({
  isOpen,
  requireAcceptance = false,
  appTheme = "violet",
  onAccept,
  onClose,
  onOpenExternal,
}: {
  isOpen: boolean;
  requireAcceptance?: boolean;
  appTheme?: AppTheme;
  onAccept: () => void;
  onClose?: () => void;
  onOpenExternal?: (url: string, e?: React.MouseEvent) => void;
}) {
  const [chkDiscretion, setChkDiscretion] = useState(false);
  const [chkNoHostingCreators, setChkNoHostingCreators] = useState(false);
  const [chkDonationEdu, setChkDonationEdu] = useState(false);
  const [chkChatPrivacyLaw, setChkChatPrivacyLaw] = useState(false);
  const [hasReachedBottom, setHasReachedBottom] = useState(false);
  const [declineNotice, setDeclineNotice] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const acceptRecord = getTosAcceptanceRecord();

  // Reset acceptance checkboxes whenever mandatory modal opens freshly
  useEffect(() => {
    if (!isOpen) return;
    setDeclineNotice(false);
    if (requireAcceptance) {
      setChkDiscretion(false);
      setChkNoHostingCreators(false);
      setChkDonationEdu(false);
      setChkChatPrivacyLaw(false);
      setHasReachedBottom(false);
    }
  }, [isOpen, requireAcceptance]);

  // Allow Escape key to close ONLY when viewing voluntarily (never bypasses mandatory acceptance!)
  useEffect(() => {
    if (!isOpen || requireAcceptance) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, requireAcceptance, onClose]);

  if (!isOpen) return null;

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
      setHasReachedBottom(true);
    }
  };

  const jumpToSection = (id: string) => {
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      setHasReachedBottom(true);
    }
  };

  const allChecked =
    chkDiscretion &&
    chkNoHostingCreators &&
    chkDonationEdu &&
    chkChatPrivacyLaw;

  const handleConfirmAccept = () => {
    if (requireAcceptance && !allChecked) return;
    recordTosAcceptance();
    onAccept();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RABBiT TV Master Legal Agreement and Terms of Service"
      data-theme={appTheme}
      className="rabtv-tos-backdrop"
      onClick={(e) => {
        if (!requireAcceptance && e.target === e.currentTarget) {
          onClose?.();
        }
      }}
    >
      <style>{TOS_VIEWPORT_STYLES}</style>

      <div className="rabtv-tos-shell text-white">
        <div className="rabtv-tos-frame-bg" aria-hidden="true" />

        {/* TOP HEADER */}
        <div className="rabtv-tos-header">
          <div className="rabtv-tos-header-wall" aria-hidden="true" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={ASSETS.logo}
                alt="RABBiT TV"
                className="h-8 sm:h-10 w-auto object-contain shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-lg font-black uppercase tracking-wide text-white truncate">
                    Master Legal Agreement &amp; Terms of Service
                  </h2>
                  <span className="rounded-full border border-amber-400/55 bg-amber-950/75 px-2.5 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-amber-200 shrink-0">
                    v{TOS_VERSION}
                  </span>
                </div>
                <p className="text-[10.5px] sm:text-xs text-zinc-300 truncate">
                  Effective {TOS_EFFECTIVE_DATE} • EULA • Privacy Policy • Chat Safety • Copyright &amp; Liability Waiver
                </p>
              </div>
            </div>

            {!requireAcceptance && (
              <button
                type="button"
                onClick={() => onClose?.()}
                aria-label="Close Legal Agreement"
                className="h-9 sm:h-10 px-3 sm:px-4 rounded-xl border border-red-400/50 bg-red-950/80 hover:bg-red-600 text-xs font-black text-white cursor-pointer shrink-0 transition"
              >
                ✕ Close
              </button>
            )}
          </div>
        </div>

        {/* HORIZONTAL TABLE OF CONTENTS JUMP BAR */}
        <div className="rabtv-tos-toc" aria-label="Agreement Sections">
          {LEGAL_SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => jumpToSection(sec.id)}
              className="rounded-full border border-white/15 bg-black/70 hover:border-cyan-400/70 hover:text-cyan-200 px-3 py-1 text-[10.5px] font-extrabold text-zinc-300 whitespace-nowrap cursor-pointer shrink-0 transition"
            >
              {sec.shortLabel}
            </button>
          ))}
        </div>

        {/* FULL SCROLLABLE LEGAL DOCUMENT */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="rabtv-tos-scroll space-y-5"
        >
          {/* Executive Plain-Language Summary Box */}
          <div className="rounded-2xl border-2 border-amber-400/50 bg-amber-950/25 p-4 sm:p-5 space-y-2.5 text-xs sm:text-[13px] leading-relaxed">
            <p className="font-black uppercase tracking-wider text-amber-300 text-xs sm:text-sm">
              ⚖️ IMPORTANT LEGAL NOTICE — PLEASE READ CAREFULLY BEFORE PROCEEDING
            </p>
            <p className="text-zinc-100">
              <strong>1. Zero Hosting:</strong> RABBiT TV does <strong>not</strong> host, store, upload, or own any media files, movies, TV episodes, or live broadcasts. It is an educational client interface that indexes public metadata and third-party external pointers.
            </p>
            <p className="text-zinc-100">
              <strong>2. Voluntary Coding Contribution:</strong> Any one-time payment is strictly a voluntary donation toward the Developer&apos;s coding time and software maintenance—<strong>not</strong> a payment for copyrighted media or third-party streams.
            </p>
            <p className="text-zinc-100">
              <strong>3. Local Laws &amp; Supporting Creators:</strong> You are solely responsible for obeying your local laws and are strongly instructed to support and pay the official producers, studios, cast, and rights holders of any media you enjoy.
            </p>
            <p className="text-zinc-100">
              <strong>4. Strict Chat Safety &amp; Police Cooperation:</strong> Use of the app and 16+ text-only chat is strictly at your own discretion. Zero sexuality, zero phone numbers, zero links, zero harassment, and automatic under-18 chat removal apply. Report abuse to authorities or Admins immediately; we fully comply with valid police requests and court orders.
            </p>
            {acceptRecord && !requireAcceptance && (
              <p className="text-[11px] font-mono text-emerald-300 pt-1">
                ✓ Accepted Version {acceptRecord.version} on{" "}
                {new Date(acceptRecord.acceptedAt).toLocaleString()}
              </p>
            )}
          </div>

          {/* All 18 Detailed Legal Sections */}
          <div className="space-y-4">
            {LEGAL_SECTIONS.map((sec) => (
              <section
                key={sec.id}
                id={sec.id}
                className="rounded-2xl border border-white/12 bg-zinc-950/82 p-4 sm:p-5 space-y-2.5 scroll-mt-4"
              >
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wide text-cyan-300">
                  {sec.title}
                </h3>
                {sec.paragraphs.map((p, idx) => (
                  <p
                    key={idx}
                    className="text-xs sm:text-[13px] text-zinc-200 leading-relaxed"
                  >
                    {p}
                  </p>
                ))}
                {sec.bullets && sec.bullets.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-[13px] text-zinc-200 leading-relaxed">
                    {sec.bullets.map((b, bIdx) => (
                      <li key={bIdx}>{b}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {/* TMDB Attribution & External Reference */}
          <div className="rounded-2xl border border-white/12 bg-black/65 p-4 text-[11px] sm:text-xs text-zinc-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Metadata, posters, and cast details are provided by The Movie Database (TMDB). RABBiT TV is not endorsed or certified by TMDB.
            </span>
            <a
              href="https://www.themoviedb.org/terms-of-use"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) =>
                onOpenExternal?.("https://www.themoviedb.org/terms-of-use", e)
              }
              className="font-black text-cyan-300 hover:text-white underline shrink-0 cursor-pointer"
            >
              TMDB Terms ↗
            </a>
          </div>
        </div>

        {/* MANDATORY CLICKWRAP ACCEPTANCE FOOTER */}
        <div className="rabtv-tos-footer space-y-3">
          {requireAcceptance ? (
            <>
              {!hasReachedBottom && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-cyan-400/35 bg-cyan-950/35 px-3 py-1.5 text-[11px] text-cyan-200">
                  <span>Please review all 18 sections above before checking the boxes below.</span>
                  <button
                    type="button"
                    onClick={scrollToBottom}
                    className="rounded-lg bg-cyan-600/80 hover:bg-cyan-500 px-2.5 py-1 text-[10.5px] font-black text-white cursor-pointer shrink-0"
                  >
                    Jump to Bottom ↓
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] sm:text-xs">
                <label className="flex items-start gap-2.5 rounded-xl border border-white/12 bg-black/70 p-2.5 cursor-pointer hover:border-white/30">
                  <input
                    type="checkbox"
                    checked={chkDiscretion}
                    onChange={(e) => setChkDiscretion(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-red-500 shrink-0 cursor-pointer"
                  />
                  <span className="text-zinc-200 leading-snug">
                    I agree to the full <strong>Terms of Service, EULA, Liability Waiver &amp; Indemnification</strong> and use this software strictly at my own risk.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-white/12 bg-black/70 p-2.5 cursor-pointer hover:border-white/30">
                  <input
                    type="checkbox"
                    checked={chkNoHostingCreators}
                    onChange={(e) => setChkNoHostingCreators(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-red-500 shrink-0 cursor-pointer"
                  />
                  <span className="text-zinc-200 leading-snug">
                    I understand RABBiT TV <strong>hosts zero media files</strong>, and I am responsible for checking local laws and financially supporting official movie/show creators and studios.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-white/12 bg-black/70 p-2.5 cursor-pointer hover:border-white/30">
                  <input
                    type="checkbox"
                    checked={chkDonationEdu}
                    onChange={(e) => setChkDonationEdu(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-red-500 shrink-0 cursor-pointer"
                  />
                  <span className="text-zinc-200 leading-snug">
                    I understand the app is for <strong>educational study</strong> and any one-time payment is strictly a <strong>voluntary developer contribution</strong> for coding time.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-white/12 bg-black/70 p-2.5 cursor-pointer hover:border-white/30">
                  <input
                    type="checkbox"
                    checked={chkChatPrivacyLaw}
                    onChange={(e) => setChkChatPrivacyLaw(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-red-500 shrink-0 cursor-pointer"
                  />
                  <span className="text-zinc-200 leading-snug">
                    I agree to the <strong>Privacy Policy, 16+ Zero-Sexuality Chat Rules</strong>, Admin enforcement, reporting abuse to authorities/Admins, and full compliance with police/court orders.
                  </span>
                </label>
              </div>

              {declineNotice && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-400/70 bg-red-950/90 px-3.5 py-2.5 text-xs font-bold text-red-100"
                >
                  You have declined the Master Legal Agreement. You are not authorized to use RABBiT TV — please close this tab or uninstall the application from your device now.
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeclineNotice(true)}
                  className="h-11 px-4 rounded-xl border border-white/20 bg-white/5 hover:bg-white/15 text-xs font-bold text-zinc-300 cursor-pointer transition"
                >
                  I Do Not Agree (Exit)
                </button>
                <button
                  type="button"
                  disabled={!allChecked}
                  onClick={handleConfirmAccept}
                  className={`h-11 sm:h-12 px-6 rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider text-white shadow-xl transition ${
                    allChecked
                      ? "bg-gradient-to-r from-red-600 via-rose-600 to-amber-500 hover:brightness-110 cursor-pointer"
                      : "bg-zinc-800 text-zinc-500 cursor-not-allowed"
                  }`}
                >
                  {allChecked
                    ? "✓ I Agree & Accept All Terms"
                    : "Check All 4 Boxes to Continue"}
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <p className="text-[11px] text-zinc-400">
                RABBiT TV Master Legal Agreement • Version {TOS_VERSION} • Effective {TOS_EFFECTIVE_DATE}
              </p>
              <button
                type="button"
                onClick={() => onClose?.()}
                style={{
                  backgroundImage: `url(${ASSETS.actionBtn})`,
                  backgroundSize: "100% 100%",
                  filter: "var(--rabtv-wrap-filter)",
                }}
                className="relative overflow-hidden h-10 px-6 rounded-xl border border-white/20 text-xs font-black text-white cursor-pointer hover:brightness-110 transition"
              >
                <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                  Close Agreement
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}