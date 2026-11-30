import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  Sparkles,
  ShieldCheck,
  Languages,
  ChevronDown,
  Check,
  Bot,
  UserRound,
  Keyboard,
  Send,
  Volume2,
  AudioLines,
  CircleCheck,
  RotateCcw,
  FileCheck2,
  X,
  Pencil,
  MapPin,
  Search,
  RefreshCw,
  ClipboardList,
  Info,
  LogIn,
  LogOut,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useVoice } from "@/hooks/use-voice";
import { AudioButton, CategoryIcon, Detail, play, StatusTrack, UrgencyPill } from "./common";
import {
  clearAgentSession,
  createGrievanceAsync,
  demoPresets,
  departments,
  emptyFields,
  formatTime,
  getDemoCitizenAccounts,
  initialsFor,
  loginCitizenAsync,
  loginDemoCitizenAsync,
  registerCitizenAsync,
  sendAgentTurn,
  stopSpeech,
  type CitizenUser,
  type DetectedLanguage,
  type ExtractedFields,
  type Grievance,
} from "@/services/civicApi";

export type UiLanguage = "EN" | "தமிழ்" | "മലയാളം" | "हिंदी";
export const citizenLabels = {
  EN: {
    speak: "Tap to Speak",
    confirm: "Confirm & Register",
    grievances: "My Grievances",
    track: "Track Status",
    report: "Report by Voice",
  },
  தமிழ்: {
    speak: "பேசத் தொடங்குங்கள்",
    confirm: "உறுதி செய்து பதிவு",
    grievances: "எனது புகார்கள்",
    track: "நிலையை அறிய",
    report: "குரலில் புகார்",
  },
  മലയാളം: {
    speak: "സംസാരിക്കാൻ അമർത്തുക",
    confirm: "സ്ഥിരീകരിച്ച് രജിസ്റ്റർ",
    grievances: "എന്റെ പരാതികൾ",
    track: "നില അറിയുക",
    report: "ശബ്ദത്തിൽ പരാതി",
  },
  हिंदी: {
    speak: "बोलने के लिए दबाएं",
    confirm: "पुष्टि और पंजीकरण",
    grievances: "मेरी शिकायतें",
    track: "स्थिति देखें",
    report: "आवाज़ से शिकायत",
  },
};
interface Message {
  role: "assistant" | "citizen";
  text: string;
  language: DetectedLanguage;
}
const greeting =
  "Welcome! Tell me about the civic problem you are facing. You can speak in your preferred language.";

export function CitizenAuth() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [ward, setWard] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const demoCitizens = getDemoCitizenAccounts();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      if (mode === "login") {
        const user = await loginCitizenAsync(identifier, password);
        toast.success(`Welcome back, ${user.name}`);
      } else {
        const user = await registerCitizenAsync({ name, identifier, password, ward });
        toast.success(`Account created for ${user.name}`);
      }
      setError("");
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to authenticate.");
    }
  };

  const quickLogin = async (citizenId: string) => {
    try {
      const user = await loginDemoCitizenAsync(citizenId);
      setError("");
      toast.success(`Signed in as ${user.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    }
  };

  return (
    <div className="login-layout">
      <section className="panel login-panel" aria-label="Citizen sign in">
        <div className="login-icon">
          {mode === "login" ? <UserRound size={28} /> : <UserPlus size={28} />}
        </div>
        <span className="eyebrow">CITIZEN ACCESS</span>
        <h2>{mode === "login" ? "Welcome, citizen." : "Create citizen account."}</h2>
        <p>
          {mode === "login"
            ? "Sign in to file new grievances and track updates on your reports."
            : "Register in the local browser database to manage your own grievances."}
        </p>
        <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
          <Button
            type="button"
            variant="ghost"
            role="tab"
            aria-selected={mode === "login"}
            data-active={mode === "login"}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            <LogIn />
            Sign in
          </Button>
          <Button
            type="button"
            variant="ghost"
            role="tab"
            aria-selected={mode === "register"}
            data-active={mode === "register"}
            onClick={() => {
              setMode("register");
              setError("");
            }}
          >
            <UserPlus />
            Create account
          </Button>
        </div>
        <form onSubmit={submit}>
          {mode === "register" && (
            <>
              <label className="form-label" htmlFor="citizen-name">
                Full name
              </label>
              <input
                id="citizen-name"
                className="field-input"
                placeholder="Enter your full name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
              />
            </>
          )}
          <label className="form-label" htmlFor="citizen-identifier">
            Email or phone number
          </label>
          <input
            id="citizen-identifier"
            className="field-input"
            placeholder="e.g. meera@citizen.demo"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
          />
          {mode === "register" && (
            <>
              <label className="form-label" htmlFor="citizen-ward">
                Neighbourhood / Ward (optional)
              </label>
              <input
                id="citizen-ward"
                className="field-input"
                placeholder="e.g. Anna Nagar, Chennai"
                value={ward}
                onChange={(event) => setWard(event.target.value)}
              />
            </>
          )}
          <label className="form-label" htmlFor="citizen-password">
            Password
          </label>
          <input
            id="citizen-password"
            className="field-input"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
          {error && (
            <div className="notice" role="alert">
              {error}
            </div>
          )}
          <Button type="submit">
            {mode === "login" ? <LogIn /> : <UserPlus />}
            {mode === "login" ? "Sign in" : "Create account & continue"}
          </Button>
        </form>
        <div className="my-4 text-center text-xs text-muted-foreground">
          or explore with a demo citizen account (password: citizen123)
        </div>
        <div className="demo-accounts">
          {demoCitizens.map((account) => (
            <Button
              key={account.id}
              type="button"
              variant="outline"
              onClick={() => quickLogin(account.id)}
            >
              <ShieldCheck />
              <span>
                {account.name} · {account.identifier}
              </span>
            </Button>
          ))}
        </div>
        <div className="notice mt-5">
          <ShieldCheck className="mr-1 inline h-3 w-3" />
          Accounts and reports are persisted in this browser’s IndexedDB database.
        </div>
      </section>
    </div>
  );
}

export function CitizenBar({
  citizen,
  reportCount,
  onLogout,
}: {
  citizen: CitizenUser;
  reportCount: number;
  onLogout: () => void;
}) {
  return (
    <div className="officer-bar citizen-bar">
      <div className="avatar">{initialsFor(citizen.name)}</div>
      <div>
        <div className="officer-name">{citizen.name}</div>
        <div className="detail-label">
          {citizen.identifier}
          {citizen.ward ? ` · ${citizen.ward}` : ""}
        </div>
      </div>
      <span className="pill pill-voice">
        <UserRound size={12} />
        Citizen · {reportCount} {reportCount === 1 ? "report" : "reports"}
      </span>
      <Button className="logout" variant="ghost" onClick={onLogout}>
        <LogOut />
        Logout
      </Button>
    </div>
  );
}

export function VoiceHub({
  uiLanguage,
  citizen,
}: {
  uiLanguage: UiLanguage;
  citizen: CitizenUser;
}) {
  const [step, setStep] = useState(1);
  const [fields, setFields] = useState<ExtractedFields>(emptyFields);
  const [language, setLanguage] = useState<DetectedLanguage>("English");
  const [confidence, setConfidence] = useState(96);
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", text: greeting, language: "English" },
  ]);
  const [text, setText] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [editing, setEditing] = useState(false);
  const [receipt, setReceipt] = useState<Grievance | null>(null);
  const [transcript, setTranscript] = useState("");
  const [initiated, setInitiated] = useState(false);
  const session = useRef("");
  const feed = useRef<HTMLDivElement>(null);
  const fallback = useRef<HTMLDetailsElement>(null);
  const labels = citizenLabels[uiLanguage];
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages]);
  useEffect(
    () => () => {
      if (session.current) clearAgentSession(session.current);
      stopSpeech();
    },
    [],
  );
  const announce = (message: string, detected: DetectedLanguage) => {
    if (autoSpeak) play(message, detected);
  };
  const reset = () => {
    if (session.current) clearAgentSession(session.current);
    session.current = "";
    setFields(emptyFields());
    setStep(1);
    setReceipt(null);
    setEditing(false);
    setTranscript("");
    setLanguage("English");
    setMessages([{ role: "assistant", text: greeting, language: "English" }]);
    setInitiated(false);
    voice.stop();
    stopSpeech();
  };
  const register = async (details = fields) => {
    try {
      const grievance = await createGrievanceAsync({
        fields: details,
        language,
        confidence,
        transcript,
        translation: `${details.description} Location: ${details.location}. Duration: ${details.duration}.`,
        confirmed: true,
        citizenId: citizen.id,
        citizenName: citizen.name,
      });
      setReceipt(grievance);
      setStep(5);
      setEditing(false);
      voice.stop();
      play(
        `Your grievance is registered. Your Tracking ID is ${grievance.trackingId.split("").join(" ")}.`,
        language,
      );
      toast.success("Grievance registered", { description: grievance.trackingId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to register grievance.");
    }
  };
  const send = (message: string, fresh = false) => {
    const value = message.trim();
    if (!value) return;
    if (receipt && !fresh) {
      toast.info("Start a new report to file another grievance.");
      return;
    }
    if (
      step === 4 &&
      !editing &&
      /^(yes|confirm|yes\/confirm|ஆம்|சரி|അതെ|हाँ|हां)[.!\s]*$/i.test(value) &&
      !fresh
    ) {
      register();
      return;
    }
    if (fresh && session.current) clearAgentSession(session.current);
    if (!session.current || fresh) session.current = crypto.randomUUID();
    const response = sendAgentTurn(session.current, value);
    if (response.action === "cancel") {
      reset();
      setMessages([{ role: "assistant", text: response.message, language: response.language }]);
      return;
    }
    if (response.action === "modify") setEditing(true);
    else setEditing(false);
    setFields(response.fields);
    setLanguage(response.language);
    setConfidence(response.confidence);
    setStep(response.step);
    setReceipt(null);
    setInitiated(true);
    setTranscript((previous) => (fresh ? value : `${previous}${previous ? "\n" : ""}${value}`));
    const additions: Message[] = [
      {
        role: "citizen",
        text: value === "[low-confidence]" ? "[Unclear voice recording]" : value,
        language: response.language,
      },
      { role: "assistant", text: response.message, language: response.language },
    ];
    setMessages((previous) => (fresh ? additions : [...previous, ...additions]));
    announce(response.message, response.language);
    setText("");
    if (fallback.current) fallback.current.open = true;
  };
  const voice = useVoice((value) => send(value));
  const mic = () => {
    if (voice.listening) {
      voice.stop();
      return;
    }
    if (!initiated) {
      play(greeting);
      setInitiated(true);
      setStep(2);
    } else stopSpeech();
    void voice.start();
  };
  const modify = () => {
    setEditing(true);
    setStep(3);
    setReceipt(null);
  };
  const saveDetails = () => {
    if (!fields.location.trim() || !fields.duration.trim() || !fields.description.trim()) {
      toast.error("Please complete the location, duration and summary.");
      return;
    }
    setEditing(false);
    setStep(4);
    const message = `You are reporting ${fields.category.toLowerCase()} at ${fields.location} for ${fields.duration}. This complaint will be forwarded to ${fields.department}. Shall I register it?`;
    setMessages((previous) => [...previous, { role: "assistant", text: message, language }]);
    announce(message, language);
  };
  return (
    <section className="panel voice-hub" aria-label="Voice Grievance Hub">
      <div className="panel-header">
        <div>
          <div className="panel-title">
            <AudioLines />
            Voice Grievance Hub
          </div>
          <p className="panel-subtitle">Speak naturally. We’re here to listen.</p>
        </div>
        <span className="pill pill-voice">
          <span className="status-dot" />
          Voice-first
        </span>
      </div>
      <div className="stepper" aria-label={`Step ${step} of 5`}>
        {["Initiate", "Understand", "Details", "Confirm", "Registered"].map((label, index) => (
          <div
            className={`step ${step === index + 1 ? "active" : step > index + 1 ? "done" : ""}`}
            key={label}
          >
            <span className="step-number">
              {step > index + 1 ? <Check size={13} /> : index + 1}
            </span>
            <span className="step-label">{label}</span>
          </div>
        ))}
      </div>
      <div className="telemetry">
        <span className="pill pill-voice">
          <ShieldCheck />
          Noise Suppression, Echo Cancel & VAD: {voice.listening ? "Active" : "Ready"}
        </span>
        <span className={`pill ${voice.permission === "Granted" ? "pill-success" : ""}`}>
          <Mic />
          Mic: {voice.permission}
        </span>
        <span className="pill">
          <Languages />
          {language === "English" && !transcript ? "Auto-Detect Language" : language}
        </span>
      </div>
      {receipt ? (
        <div className="receipt" aria-live="polite">
          <CircleCheck />
          <h3>Grievance registered</h3>
          <p>Your voice has been heard.</p>
          <div className="tracking-id">{receipt.trackingId}</div>
          <p>
            Routed to {receipt.department}
            <br />
            Saved in this browser · Prototype submission only
          </p>
          <Button variant="outline" className="mt-5" onClick={reset}>
            <RotateCcw />
            Report another issue
          </Button>
        </div>
      ) : (
        <div className="voice-stage">
          <h2>Your voice. A better neighbourhood.</h2>
          <p>Tell us what’s wrong, in the language you’re comfortable with.</p>
          <div className={`mic-surround ${voice.listening ? "recording" : ""}`}>
            <Button
              variant="mic"
              onClick={mic}
              aria-label={voice.listening ? "Listening... Tap to Stop" : labels.speak}
              aria-pressed={voice.listening}
            >
              {voice.listening ? <Square /> : <Mic strokeWidth={1.6} />}
            </Button>
          </div>
          <div className="mic-label">
            {voice.listening ? "Listening... Tap to Stop" : labels.speak}
          </div>
          <div className="waveform" aria-hidden="true">
            {voice.wave.map((height, index) => (
              <span key={index} style={{ height }} />
            ))}
          </div>
          <div className="voice-caption">
            <span className="status-dot" />
            {voice.listening ? "Recording Active" : "Tamil · Malayalam · Hindi · English"}
          </div>
          {voice.notice && (
            <div className="notice" role="status">
              {voice.notice}
            </div>
          )}
        </div>
      )}
      <details className="demo-section" open>
        <summary className="demo-summary">
          <Sparkles />
          Try a demo voice sample<span className="pill">DEMO</span>
          <ChevronDown className="chevron" />
        </summary>
        <div className="demo-grid">
          {demoPresets.map((preset, index) => (
            <Button
              variant="ghost"
              key={preset.language}
              onClick={() => {
                voice.stop();
                send(preset.text, true);
              }}
            >
              <span className="text-foreground">{preset.label}</span>
              <span>{["Drainage overflow", "Street light", "Water supply"][index]}</span>
            </Button>
          ))}
          <Button
            variant="ghost"
            className="low-confidence"
            onClick={() => {
              voice.stop();
              send("[low-confidence]", true);
            }}
          >
            <Info />
            Test Low-Confidence Audio
          </Button>
        </div>
      </details>
      <div className="conversation-section">
        <div className="section-label">
          <h3>Conversation</h3>
          <label className="setting-toggle" htmlFor="auto-speak">
            <Volume2 />
            Auto-Speak Guidance
            <Switch id="auto-speak" checked={autoSpeak} onCheckedChange={setAutoSpeak} />
          </label>
        </div>
        <div className="conversation-feed" ref={feed} role="log" aria-live="polite">
          {messages.map((message, index) => (
            <div className={`chat-row ${message.role}`} key={index}>
              <div className="chat-icon">
                {message.role === "assistant" ? <Bot /> : <UserRound />}
              </div>
              <div className="chat-bubble">
                <p>{message.text}</p>
                {message.role === "assistant" && (
                  <AudioButton text={message.text} language={message.language} />
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      <details className="text-fallback" ref={fallback}>
        <summary>
          <Keyboard />
          Voice not working? Type here instead
          <ChevronDown className="ml-auto" />
        </summary>
        <form
          className="text-form"
          onSubmit={(event) => {
            event.preventDefault();
            send(text);
          }}
        >
          <input
            className="field-input"
            aria-label="Your message"
            placeholder={
              step === 3
                ? "Street name and area, or missing details…"
                : "Describe your civic problem…"
            }
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button
            variant="teal"
            size="icon"
            type="submit"
            aria-label="Send message"
            disabled={!text.trim()}
          >
            <Send />
          </Button>
        </form>
      </details>
      <div className="extracted-section">
        <div className="extracted-title">
          <Sparkles />
          LIVE EXTRACTED DETAILS
          {transcript && (
            <span className={`pill ml-auto ${confidence < 70 ? "pill-warning" : "pill-voice"}`}>
              {confidence}% confidence · simulated
            </span>
          )}
        </div>
        <div className="extracted-grid">
          <Detail label="Category" value={fields.category} />
          <Detail label="Duration" value={fields.duration} />
          <Detail label="Location" value={fields.location} />
          <Detail label="Urgency" value={fields.category ? fields.urgency : ""} />
          <Detail label="Routed department" value={fields.department} />
          <Detail label="Description" value={fields.description} />
        </div>
      </div>
      {editing && (
        <section className="confirm-section">
          <h3>Modify details</h3>
          {(["location", "duration", "description"] as const).map((key) => (
            <label key={key} className="form-label">
              {key === "description"
                ? "Summary"
                : key === "location"
                  ? "Street and area"
                  : "Duration"}
              <input
                className="field-input mt-1"
                aria-label={`Edit ${key}`}
                value={fields[key]}
                onChange={(event) =>
                  setFields((previous) => ({ ...previous, [key]: event.target.value }))
                }
              />
            </label>
          ))}
          <label className="form-label">
            Urgency
            <select
              className="field-input mt-1"
              value={fields.urgency}
              onChange={(event) =>
                setFields((previous) => ({
                  ...previous,
                  urgency: event.target.value as ExtractedFields["urgency"],
                }))
              }
            >
              <option>Normal</option>
              <option>High</option>
              <option>Urgent</option>
            </select>
          </label>
          <label className="form-label">
            Routed department
            <select
              className="field-input mt-1"
              value={fields.department}
              onChange={(event) =>
                setFields((previous) => ({
                  ...previous,
                  department: event.target.value,
                }))
              }
            >
              {departments.slice(1).map((department) => (
                <option key={department}>{department}</option>
              ))}
            </select>
          </label>
          <div className="action-row">
            <Button variant="teal" onClick={saveDetails}>
              <Check />
              Review corrected details
            </Button>
            <Button variant="outline" onClick={reset}>
              <X />
              Cancel
            </Button>
          </div>
        </section>
      )}
      {step === 4 && !editing && (
        <section className="confirm-section" aria-label="Grievance confirmation">
          <div className="panel-title">
            <FileCheck2 />
            Review before we register
          </div>
          <p>
            {fields.description} This complaint will be forwarded to {fields.department}.
          </p>
          <div className="metadata-grid">
            <Detail label="Category" value={fields.category} />
            <Detail label="Department" value={fields.department} />
            <Detail label="Location" value={fields.location} />
            <Detail label="Duration" value={fields.duration} />
            <Detail label="Urgency" value={fields.urgency} />
            <Detail label="Summary" value={fields.description} />
          </div>
          <AudioButton
            text={`You are reporting ${fields.category.toLowerCase()} at ${fields.location} for ${fields.duration}. This complaint will be forwarded to ${fields.department}. Shall I register it?`}
            language={language}
            label="Read confirmation aloud"
          />
          <div className="action-row">
            <Button variant="teal" onClick={() => register()}>
              <Check />
              {labels.confirm}
            </Button>
            <Button variant="outline" onClick={modify}>
              <Pencil />
              Modify Details
            </Button>
            <Button variant="ghost" onClick={reset}>
              <X />
              Cancel
            </Button>
          </div>
          <p className="mb-0">
            Nothing is submitted until you explicitly confirm. You can also say “Yes”, “Modify”, or
            “Cancel”.
          </p>
        </section>
      )}
    </section>
  );
}

export function GrievanceTracker({
  grievances,
  uiLanguage,
}: {
  grievances: Grievance[];
  uiLanguage: UiLanguage;
}) {
  const [search, setSearch] = useState("");
  const [highlight, setHighlight] = useState("");
  const cards = useRef<HTMLDivElement>(null);
  const lookup = (text: string) => {
    const digits = text.replace(/[^\d]/g, "");
    const found = grievances.find(
      (g) =>
        g.trackingId.toLowerCase() === text.trim().toLowerCase() ||
        (digits.length >= 4 && g.trackingId.replace(/[^\d]/g, "").endsWith(digits)),
    );
    if (!found) {
      toast.info("No matching grievance found. Enter a Tracking ID from your receipt.");
      return;
    }
    setSearch(found.trackingId);
    setHighlight(found.trackingId);
    readStatus(found);
    requestAnimationFrame(() =>
      cards.current
        ?.querySelector(`[data-id="${found.trackingId}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
    );
  };
  const voice = useVoice(lookup);
  const readStatus = (g: Grievance) => {
    const latest = g.audit.at(-1);
    play(
      `Tracking ID ${g.trackingId}. ${g.category} at ${g.location}. Current status: ${g.status}. ${latest?.remark ?? ""}`,
    );
  };
  const visible = grievances.filter((g) =>
    `${g.trackingId} ${g.category} ${g.location}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <section className="panel" aria-label="My Grievances Tracker">
      <div className="panel-header">
        <div>
          <div className="panel-title">
            <ClipboardList />
            {citizenLabels[uiLanguage].grievances}
            <span className="pill">{grievances.length}</span>
          </div>
          <p className="panel-subtitle">Every report. Every update. In one place.</p>
        </div>
        <span className="pill pill-success">
          <span className="status-dot" />
          Live
        </span>
      </div>
      <div className="tracker-search">
        <div className="search-wrap">
          <Search />
          <input
            className="field-input"
            aria-label="Search Tracking ID"
            placeholder="Search by Tracking ID…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setHighlight(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && search.trim()) lookup(search);
            }}
          />
        </div>
        <Button
          variant="outline"
          onClick={() => (voice.listening ? voice.stop() : void voice.start())}
        >
          <Mic />
          {voice.listening ? "Listening... Tap to Stop" : "Ask Status by Voice"}
        </Button>
        {voice.notice && (
          <div className="notice" role="status">
            {voice.notice}
          </div>
        )}
      </div>
      <div className="tracker-list" ref={cards}>
        {visible.length ? (
          visible.map((g) => {
            const latest = g.audit.at(-1);
            return (
              <article
                className={`grievance-card ${highlight === g.trackingId ? "highlight" : ""}`}
                data-id={g.trackingId}
                key={g.trackingId}
              >
                <div className="grievance-top">
                  <span className="id-label">{g.trackingId}</span>
                  <UrgencyPill urgency={g.urgency} />
                </div>
                <div className="grievance-category">
                  <CategoryIcon category={g.category} />
                  <div>
                    <h3>{g.category}</h3>
                    <p>{g.department}</p>
                  </div>
                </div>
                <div className="location-line">
                  <MapPin />
                  {g.location}
                </div>
                <StatusTrack status={g.status} />
                {g.status === "Assigned to Field Team" || g.status === "Needs More Info" ? (
                  <span className="pill mt-2">{g.status}</span>
                ) : null}
                <div className="official-remark">
                  <div>Latest department update</div>
                  <p>{latest?.remark ?? "Awaiting department review."}</p>
                  <time>{formatTime(latest?.timestamp ?? g.submittedAt)}</time>
                </div>
                <Button className="read-status" variant="ghost" onClick={() => readStatus(g)}>
                  <Volume2 />
                  Read Status Aloud
                </Button>
              </article>
            );
          })
        ) : (
          <div className="empty-state">
            <Search />
            <p>{search ? `No grievances match “${search}”.` : "No grievances filed yet."}</p>
            {search && (
              <Button variant="ghost" onClick={() => setSearch("")}>
                <RefreshCw />
                Show all grievances
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="tracker-footer">
        <ShieldCheck />
        Updates sync automatically in this browser
      </div>
    </section>
  );
}
