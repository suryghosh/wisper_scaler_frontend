import { Droplets, Lightbulb, Route, Trash2, HeartPulse, Waves, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  speakText,
  statusStage,
  type GrievanceStatus,
  type Urgency,
  type DetectedLanguage,
} from "@/services/civicApi";

export function CategoryIcon({ category }: { category: string }) {
  const Icon = category.includes("Drainage")
    ? Waves
    : category.includes("light")
      ? Lightbulb
      : category.includes("Water")
        ? Droplets
        : category.includes("Road")
          ? Route
          : category.includes("Waste")
            ? Trash2
            : HeartPulse;
  return (
    <div className="category-icon">
      <Icon aria-hidden="true" />
    </div>
  );
}
export function StatusPill({ status }: { status: GrievanceStatus }) {
  return (
    <span
      className={`pill pill-${status === "Resolved" ? "success" : status === "In Progress" || status === "Assigned to Field Team" ? "info" : "warning"}`}
    >
      <span className="status-dot" />
      {status}
    </span>
  );
}
export function UrgencyPill({ urgency }: { urgency: Urgency }) {
  return (
    <span
      className={`pill pill-${urgency === "Urgent" ? "danger" : urgency === "High" ? "warning" : "info"}`}
    >
      {urgency === "Urgent" ? "● Urgent" : urgency === "High" ? "High priority" : "Normal"}
    </span>
  );
}
export function StatusTrack({ status }: { status: GrievanceStatus }) {
  return (
    <div className="status-track" aria-label={`Current status: ${status}`}>
      {["Registered", "Under Review", "In Progress", "Resolved"].map((label, i) => (
        <div className={i <= statusStage(status) ? "reached" : ""} key={label}>
          <div className="track-line" />
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
export function play(text: string, language: DetectedLanguage = "English", onEnd?: () => void) {
  if (!speakText(text, language, onEnd))
    toast.info(
      "Audio playback is unavailable in this browser. The full message is displayed on screen.",
    );
}
export function AudioButton({
  text,
  language = "English",
  label = "Play Audio (TTS)",
  className = "",
}: {
  text: string;
  language?: DetectedLanguage;
  label?: string;
  className?: string;
}) {
  return (
    <Button variant="ghost" className={className} onClick={() => play(text, language)}>
      <Volume2 />
      {label}
    </Button>
  );
}
export function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{value || "Not yet provided"}</div>
    </div>
  );
}
export function CivicArt() {
  return (
    <svg
      className="civic-art"
      viewBox="0 0 200 70"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <path d="M3 62h194M17 61V34h24v27M20 34l9-9 10 9M47 61V21h31v40M47 21l15-10 16 10M85 61V30h21v31M115 61V17h28v44M115 17l14-9 14 9M151 61V35h29v26M153 35l12-10 13 10M22 42h5v6h-5zM32 42h5v6h-5zM55 29h5v7h-5zM66 29h5v7h-5zM55 42h5v7h-5zM66 42h5v7h-5zM123 27h5v7h-5zM132 27h5v7h-5zM123 42h5v7h-5zM132 42h5v7h-5zM157 44h5v6h-5zM169 44h5v6h-5zM88 39h5v6h-5zM98 39h5v6h-5zM9 60V45m0 4c-10-10 11-12 0 0M190 60V43m0 6c-13-12 13-14 0 0" />
      <path d="M32 15c6-8 12-5 16-2M157 15c4-6 9-4 12-1" />
    </svg>
  );
}
