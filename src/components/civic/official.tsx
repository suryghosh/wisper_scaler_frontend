import { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  Building2,
  ShieldCheck,
  LogIn,
  LogOut,
  FileText,
  CircleAlert,
  Clock3,
  CircleCheck,
  Search,
  ArrowUpRight,
  MapPin,
  Play,
  Pause,
  Save,
  CheckCheck,
  UserRound,
  AudioLines,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { CategoryIcon, Detail, play, StatusPill, UrgencyPill } from "./common";
import {
  departments,
  formatTime,
  getDepartmentDemoCredentials,
  initialsFor,
  loginDemoDepartmentOfficerAsync,
  loginDepartmentOfficerAsync,
  logoutDepartmentOfficerAsync,
  statuses,
  stopSpeech,
  updateGrievanceStatusAsync,
  type DepartmentUser,
  type Grievance,
  type GrievanceStatus,
} from "@/services/civicApi";
import { useOfficerAuth } from "@/hooks/use-civic";

export function OfficialPortal({ grievances }: { grievances: Grievance[] }) {
  const officer = useOfficerAuth();
  const [department, setDepartment] = useState(departments[0] ?? "All Departments - Admin");
  const [officerId, setOfficerId] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [urgency, setUrgency] = useState("");
  const [language, setLanguage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const demoCreds = getDepartmentDemoCredentials(department);
  const signIn = async (demo = false) => {
    try {
      if (demo) {
        await loginDemoDepartmentOfficerAsync(department);
      } else {
        await loginDepartmentOfficerAsync(department, officerId, password);
      }
      setLoginError("");
      setPassword("");
      toast.success("Signed in to the department portal");
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Unable to sign in.");
    }
  };
  const scoped = useMemo(
    () =>
      grievances.filter(
        (g) =>
          !officer || officer.department === departments[0] || g.department === officer.department,
      ),
    [grievances, officer],
  );
  const filtered = scoped.filter(
    (g) =>
      (!status || g.status === status) &&
      (!urgency || g.urgency === urgency) &&
      (!language || g.language === language) &&
      `${g.trackingId} ${g.location} ${g.category} ${g.description}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const selected = scoped.find((g) => g.trackingId === selectedId);
  const visibleDepartments =
    officer && officer.department !== departments[0]
      ? departments.slice(1).filter((name) => name === officer.department)
      : departments.slice(1);
  const barData = visibleDepartments.map((name) => ({
    name:
      name === "Municipal Sanitation"
        ? "Sanitation"
        : name === "Water Supply & Drainage"
          ? "Water"
          : name === "Electricity Board"
            ? "Electricity"
            : name === "Public Health"
              ? "Health"
              : "Roads",
    count: scoped.filter((g) => g.department === name).length,
  }));
  const pieData = ["Tamil + English", "Malayalam + English", "Hindi + English", "English"]
    .map((name) => ({ name, value: scoped.filter((g) => g.language === name).length }))
    .filter((item) => item.value > 0);
  const chartColors = ["var(--voice)", "var(--primary)", "var(--warning)", "var(--info)"];
  if (!officer)
    return (
      <div className="login-layout">
        <section className="panel login-panel">
          <div className="login-icon">
            <Building2 size={28} />
          </div>
          <span className="eyebrow">DEPARTMENT ACCESS</span>
          <h2>Welcome, official.</h2>
          <p>Review civic grievances and keep citizens informed.</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              signIn();
            }}
          >
            <label className="form-label" htmlFor="department">
              Department
            </label>
            <select
              id="department"
              className="field-input"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
            >
              {departments.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <label className="form-label" htmlFor="officer-id">
              Officer ID
            </label>
            <input
              id="officer-id"
              className="field-input"
              placeholder="Enter your officer ID"
              value={officerId}
              onChange={(event) => setOfficerId(event.target.value)}
              autoComplete="username"
            />
            <label className="form-label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              className="field-input"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
            />
            {loginError && (
              <div className="notice" role="alert">
                {loginError}
              </div>
            )}
            <Button type="submit">
              <LogIn />
              Sign in
            </Button>
          </form>
          <div className="my-4 text-center text-xs text-muted-foreground">
            {demoCreds
              ? `Demo admin for ${department}: ${demoCreds.officerId} / ${demoCreds.password} (${demoCreds.name})`
              : "or explore the prototype"}
          </div>
          <Button variant="outline" onClick={() => signIn(true)}>
            <ShieldCheck />
            Quick Demo Sign-In
          </Button>
          <div className="notice mt-5">
            <ShieldCheck className="mr-1 inline h-3 w-3" />
            Department admin credentials are validated against the browser IndexedDB database.
          </div>
        </section>
      </div>
    );
  const officerInitials = initialsFor(officer.name);
  return (
    <>
      <div className="officer-bar">
        <div className="avatar">{officerInitials || "DO"}</div>
        <div>
          <div className="officer-name">{officer.name}</div>
          <div className="detail-label">Department Admin · {officer.officerId}</div>
        </div>
        <span className="pill pill-info">
          <Building2 size={12} />
          {officer.department}
        </span>
        <Button
          className="logout"
          variant="ghost"
          onClick={() => {
            void logoutDepartmentOfficerAsync();
            setSelectedId(null);
            setSearch("");
            setStatus("");
            setUrgency("");
            setLanguage("");
          }}
        >
          <LogOut />
          Logout
        </Button>
      </div>
      <div className="kpi-grid">
        {[
          {
            label: "Total Grievances",
            value: scoped.length,
            icon: FileText,
            note: "Across your departments",
            tone: "info",
          },
          {
            label: "Urgent / High Priority",
            value: scoped.filter((g) => g.urgency !== "Normal").length,
            icon: CircleAlert,
            note: "Priority reports",
            tone: "danger",
          },
          {
            label: "Pending / In Progress",
            value: scoped.filter((g) => g.status !== "Resolved").length,
            icon: Clock3,
            note: "Awaiting resolution",
            tone: "warning",
          },
          {
            label: "Resolved",
            value: scoped.filter((g) => g.status === "Resolved").length,
            icon: CircleCheck,
            note: "Closed and verified",
            tone: "success",
          },
        ].map((kpi) => (
          <section className="panel kpi" key={kpi.label}>
            <div className="kpi-top">
              <span>{kpi.label}</span>
              <span className={`pill pill-${kpi.tone}`}>
                <kpi.icon />
              </span>
            </div>
            <div className="kpi-value">{kpi.value}</div>
            <div className="kpi-note">{kpi.note}</div>
          </section>
        ))}
      </div>
      <div className="analytics-grid">
        <section className="panel analytics-panel">
          <div className="section-label">
            <h3>Grievances by department</h3>
            <span className="pill">
              {officer.department === departments[0]
                ? "ALL DEPARTMENTS"
                : officer.department.toUpperCase()}
            </span>
          </div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 10, right: 5, left: -25, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                  cursor={{ fill: "var(--background)" }}
                />
                <Bar
                  dataKey="count"
                  name="Grievances"
                  fill="var(--voice)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel analytics-panel">
          <div className="section-label">
            <h3>Voices across languages</h3>
            <LanguagesIcon />
          </div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={49}
                  outerRadius={73}
                  paddingAngle={5}
                  stroke="none"
                >
                  {pieData.map((item, i) => (
                    <Cell key={item.name} fill={chartColors[i % chartColors.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-legend">
            {pieData.map((item, i) => (
              <span key={item.name}>
                <i
                  className="legend-dot"
                  style={{ background: chartColors[i % chartColors.length] }}
                />
                {item.name}
              </span>
            ))}
          </div>
        </section>
      </div>
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <FileText />
            Grievance queue<span className="pill">{filtered.length}</span>
          </div>
          <span className="pill pill-success">
            <span className="status-dot" />
            Live updates
          </span>
        </div>
        <div className="filters">
          <div className="search-wrap">
            <Search />
            <input
              className="field-input"
              aria-label="Search grievance queue"
              placeholder="Search ID, location or keyword…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <select
            className="field-input"
            aria-label="Filter status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select
            className="field-input"
            aria-label="Filter urgency"
            value={urgency}
            onChange={(event) => setUrgency(event.target.value)}
          >
            <option value="">All priorities</option>
            {["Urgent", "High", "Normal"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select
            className="field-input"
            aria-label="Filter language"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
          >
            <option value="">All languages</option>
            {["Tamil + English", "Malayalam + English", "Hindi + English", "English"].map(
              (item) => (
                <option key={item}>{item}</option>
              ),
            )}
          </select>
        </div>
        <div className="queue-table-wrap">
          <table className="queue-table">
            <thead>
              <tr>
                <th>TRACKING ID / GRIEVANCE</th>
                <th>LOCATION</th>
                <th>LANGUAGE</th>
                <th>PRIORITY / STATUS</th>
                <th>SUBMITTED</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((g) => (
                <tr key={g.trackingId}>
                  <td className="summary-cell">
                    <span className="id-label">{g.trackingId}</span>
                    <div className="grievance-category mt-2">
                      <CategoryIcon category={g.category} />
                      <div>
                        <strong>{g.category}</strong>
                        <p>{g.description}</p>
                      </div>
                    </div>
                  </td>
                  <td>{g.location}</td>
                  <td>
                    <span className="pill">{g.language}</span>
                  </td>
                  <td>
                    <div className="flex flex-col items-start gap-2">
                      <UrgencyPill urgency={g.urgency} />
                      <StatusPill status={g.status} />
                    </div>
                  </td>
                  <td>
                    <time>{formatTime(g.submittedAt)}</time>
                  </td>
                  <td>
                    <Button variant="outline" onClick={() => setSelectedId(g.trackingId)}>
                      Review & Update
                      <ArrowUpRight />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mobile-queue">
          {filtered.map((g) => (
            <article className="grievance-card" key={g.trackingId}>
              <div className="grievance-top">
                <span className="id-label">{g.trackingId}</span>
                <UrgencyPill urgency={g.urgency} />
              </div>
              <div className="grievance-category">
                <CategoryIcon category={g.category} />
                <div>
                  <h3>{g.category}</h3>
                  <p>{g.description}</p>
                </div>
              </div>
              <div className="location-line">
                <MapPin />
                {g.location}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <StatusPill status={g.status} />
                <span className="pill">{g.language}</span>
              </div>
              <div className="detail-label mt-3">{formatTime(g.submittedAt)}</div>
              <Button
                variant="outline"
                className="mt-3 w-full"
                onClick={() => setSelectedId(g.trackingId)}
              >
                Review & Update
                <ArrowUpRight />
              </Button>
            </article>
          ))}
        </div>
        {filtered.length === 0 && (
          <div className="empty-state">
            <Search />
            <p>
              {scoped.length === 0
                ? "No grievances filed yet."
                : "No grievances match these filters."}
            </p>
            {scoped.length > 0 && (
              <Button
                variant="ghost"
                onClick={() => {
                  setSearch("");
                  setStatus("");
                  setUrgency("");
                  setLanguage("");
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        )}
        <div className="tracker-footer">
          <ShieldCheck />
          {filtered.length} reports · Department actions are simulated
        </div>
      </section>
      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        {selected && (
          <ReviewDrawer key={selected.trackingId} grievance={selected} officer={officer} />
        )}
      </Sheet>
    </>
  );
}
function LanguagesIcon() {
  return (
    <span className="pill pill-voice">
      <AudioLines size={12} />
      CODE-MIXED
    </span>
  );
}

function ReviewDrawer({
  grievance: g,
  officer,
}: {
  grievance: Grievance;
  officer: DepartmentUser;
}) {
  const [status, setStatus] = useState<GrievanceStatus>(g.status);
  const [remark, setRemark] = useState("");
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const duration = Math.max(8, Math.ceil(g.transcript.length / 9));
  useEffect(() => {
    if (!playing) return;
    const interval = window.setInterval(
      () => setProgress((previous) => Math.min(100, previous + 100 / duration)),
      1000,
    );
    return () => window.clearInterval(interval);
  }, [playing, duration]);
  useEffect(() => () => stopSpeech(), []);
  const toggleAudio = () => {
    if (playing) {
      stopSpeech();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    setProgress(0);
    play(g.transcript, g.language, () => {
      setPlaying(false);
      setProgress(100);
    });
  };
  const save = async () => {
    try {
      await updateGrievanceStatusAsync(g.trackingId, {
        status,
        remark,
        officerName: officer.name,
        officerId: officer.officerId,
      });
      setRemark("");
      toast.success("Status saved. Citizen tracker updated.", {
        description: "Synced across backend & browser database.",
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save update.");
    }
  };
  return (
    <SheetContent className="review-drawer">
      <SheetHeader className="pr-10 text-left">
        <span className="eyebrow">GRIEVANCE REVIEW</span>
        <SheetTitle className="text-2xl">{g.trackingId}</SheetTitle>
        <SheetDescription>{g.department}</SheetDescription>
      </SheetHeader>
      <div className="mt-4 flex flex-wrap gap-2">
        <UrgencyPill urgency={g.urgency} />
        <span className="pill pill-voice">{g.confidence}% AI confidence · simulated</span>
        <StatusPill status={g.status} />
      </div>
      <section>
        <h3>Citizen transcript & audio</h3>
        <div className="review-transcript">
          <span className="pill pill-info">{g.language}</span>
          <p className="original">{g.transcript}</p>
          <div className="translation">
            <span className="detail-label">ENGLISH TRANSLATION</span>
            <p className="mt-1">{g.translation}</p>
          </div>
          <div className="audio-player">
            <Button
              variant="outline"
              size="icon"
              aria-label={playing ? "Pause citizen audio" : "Play citizen audio"}
              onClick={toggleAudio}
            >
              {playing ? <Pause /> : <Play />}
            </Button>
            <progress value={progress} max={100} aria-label="Audio playback progress" />
            <span>
              {Math.floor((progress / 100) * duration)} / {duration}s
            </span>
          </div>
          <div className="detail-label mt-2">
            Simulated recording · browser text-to-speech playback
          </div>
        </div>
      </section>
      <section>
        <h3>Extracted details</h3>
        <div className="metadata-grid">
          <Detail label="Category" value={g.category} />
          <Detail label="Location" value={g.location} />
          <Detail label="Duration" value={g.duration} />
          <Detail label="Submitted" value={formatTime(g.submittedAt)} />
          <Detail label="Citizen" value={g.citizenName ?? "Citizen"} />
          <Detail label="Last updated" value={formatTime(g.updatedAt ?? g.submittedAt)} />
          <Detail
            label="Verification"
            value={g.verified ? "Verified on site (simulated)" : "Pending verification"}
          />
          <Detail label="Detected language" value={g.language} />
        </div>
      </section>
      <section>
        <h3>Update status & notify citizen</h3>
        <label className="form-label" htmlFor="update-status">
          New status
        </label>
        <select
          id="update-status"
          className="field-input"
          value={status}
          onChange={(event) => setStatus(event.target.value as GrievanceStatus)}
        >
          {statuses.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <label className="form-label" htmlFor="official-remarks">
          Official remarks
        </label>
        <textarea
          id="official-remarks"
          className="field-input min-h-24"
          value={remark}
          onChange={(event) => setRemark(event.target.value)}
          placeholder="Share the action taken or next steps…"
        />
        <div className="quick-remarks">
          <Button
            variant="outline"
            onClick={() => setRemark("Field crew dispatched for inspection")}
          >
            <UserRound />
            Field crew dispatched for inspection
          </Button>
          <Button
            variant="outline"
            onClick={() => setRemark("Issue resolved and verified on site")}
          >
            <CheckCheck />
            Issue resolved and verified on site
          </Button>
        </div>
        <Button variant="teal" className="mt-4 w-full" disabled={!remark.trim()} onClick={save}>
          <Save />
          Save & Notify Citizen
        </Button>
      </section>
      <section>
        <h3>Audit trail</h3>
        {g.audit.map((entry, index) => (
          <div className="audit-entry" key={`${entry.timestamp}-${index}`}>
            <strong>{entry.status}</strong>
            <p>{entry.remark}</p>
            <p>{entry.officerName}</p>
            <time>{formatTime(entry.timestamp)}</time>
          </div>
        ))}
      </section>
    </SheetContent>
  );
}
