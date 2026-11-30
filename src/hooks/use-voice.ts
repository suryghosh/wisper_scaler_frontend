import { useCallback, useEffect, useRef, useState } from "react";
import { isBackendSttReady, transcribeAudio } from "@/services/civicApi";

interface RecognitionEvent {
  results: {
    length: number;
    [index: number]: { isFinal: boolean; [index: number]: { transcript: string } };
  };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
const restWave = [
  4, 7, 4, 10, 15, 8, 19, 11, 23, 15, 9, 18, 12, 25, 16, 10, 20, 12, 7, 16, 8, 12, 5, 8, 4,
];

export function useVoice(onTranscript: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [permission, setPermission] = useState("Not requested");
  const [notice, setNotice] = useState("");
  const [wave, setWave] = useState(restWave);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const frame = useRef(0);
  const callback = useRef(onTranscript);
  const alive = useRef(true);
  callback.current = onTranscript;
  const cleanup = useCallback(() => {
    if (recognition.current) {
      recognition.current.onend = null;
      recognition.current.abort();
      recognition.current = null;
    }
    if (recorder.current?.state === "recording") recorder.current.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (audio.current) void audio.current.close();
    audio.current = null;
    cancelAnimationFrame(frame.current);
  }, []);
  const stop = useCallback(() => {
    cleanup();
    if (alive.current) {
      setListening(false);
      setWave(restWave);
    }
  }, [cleanup]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cleanup();
    };
  }, [cleanup]);
  const start = useCallback(async () => {
    setNotice("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermission("Unavailable");
      setNotice("Microphone is unavailable. Use a voice sample or type your message below.");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
      });
      if (!alive.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      setPermission("Granted");
      setListening(true);
      try {
        const context = new AudioContext();
        audio.current = context;
        const analyser = context.createAnalyser();
        analyser.fftSize = 128;
        context.createMediaStreamSource(media).connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const draw = () => {
          analyser.getByteFrequencyData(data);
          setWave(restWave.map((height, i) => Math.max(3, (data[i + 2] ?? 0) / 8 || height * 0.3)));
          frame.current = requestAnimationFrame(draw);
        };
        draw();
      } catch {
        setNotice("Audio visualization is simulated on this browser.");
      }

      const preferWhisperBackend = isBackendSttReady() && typeof MediaRecorder !== "undefined";
      const Constructor =
        (window as SpeechWindow).SpeechRecognition ??
        (window as SpeechWindow).webkitSpeechRecognition;

      if (preferWhisperBackend || !Constructor) {
        if (typeof MediaRecorder !== "undefined") {
          const chunks: Blob[] = [];
          const instance = new MediaRecorder(media);
          recorder.current = instance;
          instance.ondataavailable = (event) => {
            if (event.data.size) chunks.push(event.data);
          };
          instance.onstop = () => {
            if (!chunks.length) return;
            if (isBackendSttReady()) {
              setNotice("Transcribing with Whisper STT…");
            }
            const blob = new Blob(chunks, { type: instance.mimeType || "audio/webm" });
            void transcribeAudio(blob)
              .then((result) => {
                if (!alive.current) return;
                if (result.text) {
                  setNotice("");
                  callback.current(result.text);
                } else if (result.simulated) {
                  setNotice(
                    "Recording captured. Start the backend STT server or choose a demo sample / type your message.",
                  );
                } else {
                  setNotice("No speech detected in the recording. Please try speaking again.");
                }
              })
              .catch((err) => {
                if (!alive.current) return;
                setNotice(
                  err instanceof Error
                    ? err.message
                    : "Speech transcription failed. Try a demo sample or type below.",
                );
              });
          };
          instance.start();
          if (isBackendSttReady()) {
            setNotice("Recording for Whisper STT. Tap stop when finished speaking.");
          } else {
            setNotice(
              "Speech recognition is unavailable. Recording only; use a demo sample or text for the simulated conversation.",
            );
          }
        } else {
          setNotice("Live transcription is unavailable. Use a demo sample or type below.");
          stop();
        }
      } else {
        const instance = new Constructor();
        recognition.current = instance;
        instance.lang = navigator.language || "en-IN";
        instance.continuous = false;
        instance.interimResults = false;
        instance.onresult = (event) => {
          const text = Array.from(
            { length: event.results.length },
            (_, index) => event.results[index]?.[0]?.transcript ?? "",
          )
            .join(" ")
            .trim();
          if (text) callback.current(text);
          stop();
        };
        instance.onerror = () => {
          if (alive.current)
            setNotice("Speech could not be recognized. Try a demo voice sample or type below.");
          stop();
        };
        instance.onend = () => stop();
        instance.start();
      }
    } catch {
      if (alive.current) {
        setPermission("Denied");
        setNotice(
          "Microphone access was not granted. You can still use the demo samples or type below.",
        );
        stop();
      }
    }
  }, [stop]);
  return { listening, permission, notice, wave, start, stop };
}
