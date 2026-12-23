import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronRight,
  RotateCcw,
  Smartphone,
  SwitchCamera,
  X,
} from 'lucide-react';
import { CapturedPhoto, PhotoSlot } from '../types';
import { captureVideoFrame, formatBytes, processImageFile } from '../lib/image';

interface CameraDeviceOption {
  deviceId: string;
  label: string;
  isUltraWide: boolean;
}

interface CameraViewfinderProps {
  slot: PhotoSlot;
  nextSlot: PhotoSlot | null;
  onSavePhoto: (photo: CapturedPhoto, goToNext: boolean) => void;
  onClose: () => void;
}

const ULTRA_WIDE_REGEX = /ultra|0\.5|0\.6|wide.*back|back.*wide|fisheye|macro.*wide/i;
const FRONT_CAMERA_REGEX = /front|user|selfie|facetime|delantera/i;

export const CameraViewfinder: React.FC<CameraViewfinderProps> = ({
  slot,
  nextSlot,
  onSavePhoto,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStreamReady, setIsStreamReady] = useState(false);
  const [rearDevices, setRearDevices] = useState<CameraDeviceOption[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [flashActive, setFlashActive] = useState(false);

  const [previewPhoto, setPreviewPhoto] = useState<CapturedPhoto | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (preferredDeviceId?: string | null) => {
      stopStream();
      setIsStreamReady(false);
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Este navegador no permite abrir la cámara en vivo. Usa la cámara nativa.',
        );
        return;
      }

      try {
        const videoConstraints: MediaTrackConstraints = preferredDeviceId
          ? {
              deviceId: { exact: preferredDeviceId },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: videoConstraints,
        });

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const activeTrack = stream.getVideoTracks()[0];
        const currentSettings = activeTrack?.getSettings();
        const currentId = currentSettings?.deviceId || preferredDeviceId || null;
        if (currentId) {
          setActiveDeviceId(currentId);
        }

        setIsStreamReady(true);

        // Attempt to enumerate lenses once permission is granted
        if (!preferredDeviceId && navigator.mediaDevices.enumerateDevices) {
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter((d) => d.kind === 'videoinput');
            const backCandidates = videoInputs.filter(
              (d) => !FRONT_CAMERA_REGEX.test(d.label),
            );

            const parsed: CameraDeviceOption[] = backCandidates.map((d, idx) => ({
              deviceId: d.deviceId,
              label: d.label || `Cámara trasera ${idx + 1}`,
              isUltraWide: ULTRA_WIDE_REGEX.test(d.label),
            }));

            setRearDevices(parsed);

            // Auto-switch to ultra-wide if exposed and not already active
            const ultraWide = parsed.find((d) => d.isUltraWide);
            if (ultraWide && ultraWide.deviceId !== currentId) {
              try {
                const uwStream = await navigator.mediaDevices.getUserMedia({
                  audio: false,
                  video: {
                    deviceId: { exact: ultraWide.deviceId },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                  },
                });
                streamRef.current?.getTracks().forEach((t) => t.stop());
                streamRef.current = uwStream;
                if (videoRef.current) {
                  videoRef.current.srcObject = uwStream;
                  await videoRef.current.play().catch(() => {});
                }
                setActiveDeviceId(ultraWide.deviceId);
              } catch {
                // Keep default rear camera if switching fails
              }
            }
          } catch {
            // Ignore enumerateDevices failure
          }
        }
      } catch (err) {
        const message =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Permiso de cámara denegado. Usa la cámara nativa (0.5x) para tomar esta foto.'
            : 'No se pudo iniciar la cámara en vivo. Usa la cámara nativa (0.5x).';
        setCameraError(message);
      }
    },
    [stopStream],
  );

  // Start camera on mount & cleanup on unmount
  useEffect(() => {
    void startCamera(null);
    return () => {
      stopStream();
    };
  }, [startCamera, stopStream]);

  const handleCycleCamera = () => {
    if (rearDevices.length < 2) return;
    const idx = rearDevices.findIndex((d) => d.deviceId === activeDeviceId);
    const next = rearDevices[(idx + 1) % rearDevices.length];
    if (next) {
      void startCamera(next.deviceId);
    }
  };

  const handleShutter = useCallback(async () => {
    if (!videoRef.current || !isStreamReady || isProcessing) return;
    setIsProcessing(true);
    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 120);

    try {
      const captured = await captureVideoFrame(slot.id, videoRef.current);
      setPreviewPhoto(captured);
    } catch {
      setCameraError('No se pudo capturar el cuadro. Intenta con la cámara nativa.');
    } finally {
      setIsProcessing(false);
    }
  }, [isStreamReady, isProcessing, slot.id]);

  const handleNativeFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsProcessing(true);
    setCameraError(null);
    try {
      const processed = await processImageFile(slot.id, file);
      setPreviewPhoto(processed);
    } catch {
      setCameraError('No se pudo procesar la foto seleccionada.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTriggerNativeCamera = () => {
    nativeInputRef.current?.click();
  };

  const activeDevice = rearDevices.find((d) => d.deviceId === activeDeviceId);

  return (
    <div className="fixed inset-0 z-50 bg-black text-white flex flex-col select-none overflow-hidden">
      {/* Hidden native camera fallback input */}
      <input
        ref={nativeInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleNativeFileChange}
        className="sr-only"
      />

      {/* Preview Mode after manual capture */}
      {previewPhoto ? (
        <div className="flex-1 flex flex-col h-[100dvh] bg-black">
          <div className="pt-safe px-4 py-3 flex items-center justify-between border-b border-white/10 bg-[#0A192F]">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold text-white truncate">
                {slot.code}
              </p>
              <p className="text-[11px] text-white/65 tabular-nums">
                {previewPhoto.width}×{previewPhoto.height}px · {formatBytes(previewPhoto.sizeBytes)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/80 hover:bg-white/10 cursor-pointer"
              aria-label="Cerrar visor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center p-4 bg-black">
            <img
              src={previewPhoto.dataUrl}
              alt={`Vista previa ${slot.code}`}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain rounded-lg"
            />
          </div>

          <div className="px-4 pt-3 pb-safe bg-[#0A192F] border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              className="min-h-[48px] px-4 rounded-xl border border-white/25 text-white hover:bg-white/10 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Repetir</span>
            </button>

            <button
              type="button"
              onClick={() => onSavePhoto(previewPhoto, false)}
              className={`min-h-[48px] px-5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors flex-1 cursor-pointer ${
                nextSlot
                  ? 'border border-white/25 text-white hover:bg-white/10'
                  : 'bg-white text-[#0A192F] hover:bg-slate-100'
              }`}
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Usar foto</span>
            </button>

            {nextSlot ? (
              <button
                type="button"
                onClick={() => onSavePhoto(previewPhoto, true)}
                className="min-h-[48px] px-5 rounded-xl bg-white text-[#0A192F] hover:bg-slate-100 text-sm font-bold flex items-center justify-center gap-1.5 transition-colors flex-1 cursor-pointer"
              >
                <span>Guardar y siguiente</span>
                <ChevronRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {/* Clean Full-Bleed Live Camera Feed */}
          <div className="relative flex-1 min-h-0 overflow-hidden bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover"
            />

            {/* Brief neutral white shutter flash */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 bg-white transition-opacity duration-150 ${
                flashActive ? 'opacity-70' : 'opacity-0'
              }`}
            />

            {/* Minimal Top Controls Over Scrim */}
            <div className="relative z-10 pt-safe px-4 pt-4 pb-8 bg-gradient-to-b from-black/70 via-black/30 to-transparent flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] rounded-full bg-black/50 backdrop-blur-sm text-white flex items-center justify-center hover:bg-black/70 transition-colors cursor-pointer shrink-0"
                aria-label="Cerrar cámara"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="min-w-0 flex-1 text-center px-1">
                <p className="font-mono text-xs sm:text-sm font-semibold tracking-tight text-white truncate">
                  {slot.code}
                </p>
                <p className="text-[11px] sm:text-xs text-white/80 truncate">
                  {slot.tip}
                </p>
              </div>

              {rearDevices.length > 1 ? (
                <button
                  type="button"
                  onClick={handleCycleCamera}
                  className="min-h-[44px] px-3 rounded-full bg-black/50 backdrop-blur-sm text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-black/70 transition-colors shrink-0 cursor-pointer"
                  aria-label="Cambiar lente de cámara"
                >
                  <SwitchCamera className="w-4 h-4" />
                  <span>{activeDevice?.isUltraWide ? '0.5x' : '1x'}</span>
                </button>
              ) : (
                <div className="w-[44px] shrink-0" />
              )}
            </div>

            {/* Camera Error Fallback Overlay */}
            {cameraError ? (
              <div className="absolute inset-0 z-10 flex items-center justify-center p-6 bg-black/75">
                <div className="max-w-sm w-full bg-[#0A192F] border border-white/15 rounded-2xl p-6 text-center space-y-4">
                  <Camera className="w-9 h-9 text-white/75 mx-auto" />
                  <p className="text-sm text-white/90 leading-relaxed">
                    {cameraError}
                  </p>
                  <button
                    type="button"
                    onClick={handleTriggerNativeCamera}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-white text-[#0A192F] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Usar cámara nativa (0.5x)</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Minimal Manual Capture Bottom Controls */}
          <div className="bg-black px-5 pt-4 pb-safe flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={handleShutter}
              disabled={!isStreamReady || isProcessing}
              aria-label="Tomar foto"
              className="w-[74px] h-[74px] rounded-full p-1.5 border-[3px] border-white transition-transform active:scale-95 disabled:opacity-40 cursor-pointer"
            >
              <span className="block w-full h-full rounded-full bg-white" />
            </button>

            <button
              type="button"
              onClick={handleTriggerNativeCamera}
              disabled={isProcessing}
              className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/20 text-white/90 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>Usar cámara nativa (0.5x)</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
