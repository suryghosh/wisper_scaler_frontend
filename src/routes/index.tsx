import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  UsersRound,
  Building2,
  LayoutDashboard,
  Mic,
  ClipboardList,
  CircleHelp,
  ChevronsLeft,
  ChevronsRight,
  ShieldCheck,
  Languages,
  Type,
  CalendarDays,
  LockKeyhole,
  HeartHandshake,
  Info,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  CitizenAuth,
  CitizenBar,
  VoiceHub,
  GrievanceTracker,
  citizenLabels,
  type UiLanguage,
} from "@/components/civic/citizen";
import { OfficialPortal } from "@/components/civic/official";
import { CivicArt } from "@/components/civic/common";
import { useBackendStatus, useCitizenAuth, useGrievances, useOfficerAuth } from "@/hooks/use-civic";
import {
  initialsFor,
  logoutCitizenAsync,
  refreshGrievancesFromBackend,
  stopSpeech,
} from "@/services/civicApi";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "JanVaani — Voice-First Civic Services" },
      {
        name: "description",
        content:
          "Your voice, a better neighbourhood. Report and track multilingual civic grievances with JanVaani’s citizen and department prototype portals.",
      },
      { property: "og:title", content: "JanVaani — Voice-First Civic Services" },
      {
        property: "og:description",
        content:
          "An accessible, multilingual civic grievance dashboard for citizens and department officials. Frontend prototype, not connected to live government services.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const [role, setRole] = useState<"citizen" | "official">("citizen");
  const [tab, setTab] = useState<"report" | "track">("report");
  const [collapsed, setCollapsed] = useState(false);
  const [senior, setSenior] = useState(false);
  const [uiLanguage, setUiLanguage] = useState<UiLanguage>("EN");
  const [help, setHelp] = useState(false);
  const [date, setDate] = useState("Sunday, 29 November 2026");
  const grievances = useGrievances();
  const citizen = useCitizenAuth();
  const officer = useOfficerAuth();
  const backend = useBackendStatus();
  const citizenGrievances = citizen ? grievances.filter((g) => g.citizenId === citizen.id) : [];
  const report = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const labels = citizenLabels[uiLanguage];
  useEffect(() => {
    setDate(
      new Date().toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    );
    const settings = window.localStorage.getItem("janvaani-settings");
    if (settings) {
      try {
        const parsed = JSON.parse(settings) as { senior?: boolean; language?: UiLanguage };
        setSenior(parsed.senior === true);
        if (parsed.language && parsed.language in citizenLabels) setUiLanguage(parsed.language);
      } catch {
        /* Use default accessible settings. */
      }
    }
  }, []);
  const updatePreferences = (large: boolean, language: UiLanguage) => {
    setSenior(large);
    setUiLanguage(language);
    window.localStorage.setItem("janvaani-settings", JSON.stringify({ senior: large, language }));
  };
  const changeRole = (value: "citizen" | "official") => {
    stopSpeech();
    setRole(value);
    void refreshGrievancesFromBackend(value);
  };
  const navigatePanel = (value: "report" | "track") => {
    setRole("citizen");
    setTab(value);
    requestAnimationFrame(() =>
      (value === "report" ? report.current : track.current)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      }),
    );
  };
  return (
    <div className={senior && role === "citizen" ? "app senior" : "app"}>
      <div className="prototype-bar">
        <Info size={12} />
        <span>
          <strong>Prototype Mode</strong> — Simulated Government Department Endpoints (Not connected
          to live CPGRAMS)
        </span>
      </div>
      <header className="app-header">
        <div className="brand">
          <div className="brand-symbol">
            <AudioLines strokeWidth={1.8} />
          </div>
          <div>
            <div className="brand-name">
              JanVaani<span className="text-voice">.</span>
            </div>
            <div className="brand-tagline">Voice-First Civic Services</div>
          </div>
        </div>
        <div className="role-tabs" role="tablist" aria-label="Portal">
          <Button
            variant="ghost"
            role="tab"
            aria-selected={role === "citizen"}
            data-active={role === "citizen"}
            onClick={() => changeRole("citizen")}
          >
            <UsersRound />
            Citizen Portal
          </Button>
          <Button
            variant="ghost"
            role="tab"
            aria-selected={role === "official"}
            data-active={role === "official"}
            onClick={() => changeRole("official")}
          >
            <Building2 />
            Department Portal
          </Button>
        </div>
        <div className="header-right">
          <span className="mock-badge">
            <span className="status-dot" />
            {backend.online
              ? `${backend.sttReady ? "Backend: FastAPI + Whisper STT" : "Backend: FastAPI Connected"}${backend.aiKeyConfigured ? "" : " · AI key not set (local mode)"}`
              : "Storage: Browser DB (IndexedDB)"}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Help and support"
            title="Help and support"
            onClick={() => setHelp(true)}
          >
            <CircleHelp />
          </Button>
          <div
            className="avatar"
            aria-label={role === "citizen" ? "Citizen profile" : "Department profile"}
          >
            {role === "citizen" ? (
              citizen ? (
                initialsFor(citizen.name)
              ) : (
                <UserRoundIcon />
              )
            ) : officer ? (
              initialsFor(officer.name)
            ) : (
              "DO"
            )}
          </div>
        </div>
      </header>
      <div className="app-layout">
        <aside
          className={`sidebar ${collapsed ? "collapsed" : ""}`}
          aria-label="Workspace navigation"
        >
          <div className="sidebar-label">
            {role === "citizen" ? "CITIZEN WORKSPACE" : "DEPARTMENT WORKSPACE"}
          </div>
          <nav>
            <Button
              variant="nav"
              data-active={role === "official" || tab === "report"}
              onClick={() => {
                if (role === "official") window.scrollTo({ top: 0, behavior: "smooth" });
                else navigatePanel("report");
              }}
              title="Dashboard"
            >
              <LayoutDashboard />
              {!collapsed && (
                <span className="nav-text">
                  {role === "citizen" ? "Citizen dashboard" : "Operations dashboard"}
                </span>
              )}
            </Button>
            {role === "citizen" && (
              <>
                <Button
                  variant="nav"
                  onClick={() => navigatePanel("report")}
                  title="Report by voice"
                >
                  <Mic />
                  {!collapsed && <span className="nav-text">{labels.report}</span>}
                </Button>
                <Button
                  variant="nav"
                  data-active={tab === "track"}
                  onClick={() => navigatePanel("track")}
                  title="My grievances"
                >
                  <ClipboardList />
                  {!collapsed && (
                    <>
                      <span className="nav-text">{labels.grievances}</span>
                      <span className="nav-count">{citizenGrievances.length}</span>
                    </>
                  )}
                </Button>
              </>
            )}
            <Button variant="nav" onClick={() => setHelp(true)} title="Help and support">
              <CircleHelp />
              {!collapsed && <span className="nav-text">Help & support</span>}
            </Button>
          </nav>
          <div className="sidebar-footer">
            {!collapsed && (
              <>
                <CivicArt />
                <div className="sidebar-note">
                  <h3>Small voices. Big change.</h3>
                  <p>A cleaner, safer neighbourhood starts with a conversation.</p>
                  <div className="mt-3 flex items-center gap-1 text-[9px] text-voice">
                    <HeartHandshake size={13} />
                    Built for every citizen
                  </div>
                </div>
                <div className="mt-6 flex items-center gap-2 px-2 text-[9px] text-muted-foreground">
                  <ShieldCheck size={12} />
                  Your voice matters. Always.
                </div>
              </>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="mt-5 self-end text-muted-foreground"
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
          </Button>
        </aside>
        <main className="workspace">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {role === "citizen"
                  ? "A VOICE FOR EVERY CITIZEN"
                  : "WORKING TOGETHER FOR BETTER CITIES"}
              </div>
              <h1>{role === "citizen" ? "Citizen dashboard" : "Department dashboard"}</h1>
              <p>
                {role === "citizen"
                  ? "Report a civic issue. Follow its progress. Make a difference."
                  : "Listen to your community. Take action. Close the loop."}
              </p>
            </div>
            <div className="date-label">
              <CalendarDays size={14} />
              {date}
            </div>
          </div>
          {role === "citizen" ? (
            citizen ? (
              <>
                <CitizenBar
                  citizen={citizen}
                  reportCount={citizenGrievances.length}
                  onLogout={() => {
                    stopSpeech();
                    void logoutCitizenAsync();
                  }}
                />
                <div className="citizen-settings">
                  <div className="language-toggle" aria-label="Citizen interface language">
                    <Languages />
                    {(["EN", "தமிழ்", "മലയാളം", "हिंदी"] as const).map((language) => (
                      <Button
                        variant="ghost"
                        key={language}
                        data-active={uiLanguage === language}
                        aria-pressed={uiLanguage === language}
                        onClick={() => updatePreferences(senior, language)}
                      >
                        {language}
                      </Button>
                    ))}
                  </div>
                  <label className="setting-toggle" htmlFor="senior-mode">
                    <Type />
                    Large Text / Senior Mode
                    <Switch
                      id="senior-mode"
                      checked={senior}
                      onCheckedChange={(value) => updatePreferences(value, uiLanguage)}
                    />
                  </label>
                </div>
                <div className="citizen-grid">
                  <div ref={report} className={tab === "track" ? "mobile-hidden" : ""}>
                    <VoiceHub uiLanguage={uiLanguage} citizen={citizen} />
                  </div>
                  <div ref={track} className={tab === "report" ? "mobile-hidden" : ""}>
                    <GrievanceTracker grievances={citizenGrievances} uiLanguage={uiLanguage} />
                  </div>
                </div>
              </>
            ) : (
              <CitizenAuth />
            )
          ) : (
            <OfficialPortal grievances={grievances} />
          )}
          <footer className="workspace-footer">
            <span>
              <LockKeyhole />
              Private by design. Your reports stay in this browser.
            </span>
            <span>
              JanVaani · Connecting voices to civic action
              <HeartHandshake />
            </span>
          </footer>
        </main>
      </div>
      {role === "citizen" && citizen && (
        <nav className="mobile-bottom" aria-label="Citizen mobile navigation">
          <Button
            variant="ghost"
            data-active={tab === "report"}
            onClick={() => navigatePanel("report")}
          >
            <Mic />
            {labels.report}
          </Button>
          <Button
            variant="ghost"
            data-active={tab === "track"}
            onClick={() => navigatePanel("track")}
          >
            <ClipboardList />
            {labels.track}
          </Button>
        </nav>
      )}
      <Sheet open={help} onOpenChange={setHelp}>
        <SheetContent className="review-drawer">
          <SheetHeader className="pr-8 text-left">
            <SheetTitle>Here for every citizen</SheetTitle>
            <SheetDescription>JanVaani help & support</SheetDescription>
          </SheetHeader>
          <div className="help-content">
            <section>
              <h2>Report a neighbourhood issue</h2>
              <p>
                Tell us about drainage, water supply, street lights, road damage, waste collection,
                or public health. Speak, choose a voice sample, or type your concern.
              </p>
              <p>
                Provide your street, area and how long the issue has been happening. Review every
                detail before confirming.
              </p>
              <Button
                variant="teal"
                onClick={() => {
                  setHelp(false);
                  navigatePanel("report");
                }}
              >
                Start a report
                <ArrowRight />
              </Button>
            </section>
            <section>
              <h2>Follow your report</h2>
              <p>
                Find your Tracking ID on your receipt. Search for it under My Grievances and read or
                listen to the latest department update.
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  setHelp(false);
                  navigatePanel("track");
                }}
              >
                Track Status
                <ArrowRight />
              </Button>
            </section>
            <section>
              <h2>About this prototype</h2>
              <p>
                Reports and department updates are saved only in this browser. No report is sent to
                CPGRAMS or a live government department. Mock sign-in is not a secure account.
              </p>
              <p>
                Speech recognition and language handling depend on your browser. Demo samples and
                typed input remain available without a microphone.
              </p>
              <p>
                For an emergency, contact the appropriate local emergency service directly. JanVaani
                is not an emergency response service.
              </p>
            </section>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
function UserRoundIcon() {
  return <UsersRound size={17} />;
}
