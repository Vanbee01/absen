import { Camera, MapPin, RefreshCw, RotateCcw, Send, VideoOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { submitClockAction } from '../lib/api';
import { evaluateGeofence } from '../shared/payroll';
import type {
  AttendanceRecord,
  CompanySettings,
  PhotoMode,
  RequiredPhotoMode,
} from '../shared/types';

interface CameraAttendanceCardProps {
  actionType: 'check-in' | 'check-out';
  requiredPhotoMode: RequiredPhotoMode;
  settings: CompanySettings;
  consentAccepted: boolean;
  onRequireConsent: () => void;
  onSuccess: (record: AttendanceRecord, message: string) => void;
}

export function CameraAttendanceCard({
  actionType,
  requiredPhotoMode,
  settings,
  consentAccepted,
  onRequireConsent,
  onSuccess,
}: CameraAttendanceCardProps) {
  const [selectedMode, setSelectedMode] = useState<PhotoMode>(
    requiredPhotoMode === 'location' ? 'location' : 'selfie',
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [capturedKb, setCapturedKb] = useState<number>(0);

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (requiredPhotoMode === 'selfie' || requiredPhotoMode === 'location') {
      setSelectedMode(requiredPhotoMode);
    }
  }, [requiredPhotoMode]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const fetchGpsLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError('Browser tidak mendukung akses GPS geolokasi.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Izin lokasi ditolak. Aktifkan akses lokasi browser untuk mengukur radius kantor.');
        } else {
          setGpsError('Gagal membaca koordinat GPS perangkat. Pastikan layanan lokasi aktif.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  }, []);

  useEffect(() => {
    fetchGpsLocation();
  }, [fetchGpsLocation]);

  async function startCamera(modeOverride?: PhotoMode) {
    if (!consentAccepted) {
      onRequireConsent();
      return;
    }
    const mode = modeOverride ?? selectedMode;
    setCameraError(null);
    setSubmitError(null);
    setCapturedDataUrl(null);
    stopCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Perangkat atau browser Anda tidak mendukung akses kamera langsung.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode === 'selfie' ? 'user' : 'environment',
          width: { ideal: 960 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
        }
      });
    } catch {
      setCameraError(
        'Kamera tidak tersedia atau izin kamera ditolak. Absensi wajib menggunakan kamera langsung.',
      );
    }
  }

  function handleTakeSnapshot() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setCameraError('Pratinjau video belum siap. Tunggu sebentar lalu coba lagi.');
      return;
    }
    const maxW = 960;
    const scale = Math.min(1, maxW / video.videoWidth);
    const w = Math.round(video.videoWidth * scale);
    const h = Math.round(video.videoHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (selectedMode === 'selfie') {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    setCapturedKb(Math.max(1, Math.round(approxBytes / 1024)));
    setCapturedDataUrl(dataUrl);
    stopCamera();
  }

  async function handleSubmit() {
    if (!consentAccepted) {
      onRequireConsent();
      return;
    }
    if (!capturedDataUrl) {
      setSubmitError('Ambil foto terlebih dahulu sebelum mengirim absensi.');
      return;
    }
    if (!coords) {
      setSubmitError('Koordinat GPS belum terbaca. Tekan "Perbarui GPS" terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const deviceInfo = navigator.userAgent.slice(0, 140);
      const res = await submitClockAction(actionType, {
        photoDataUrl: capturedDataUrl,
        photoMode: selectedMode,
        latitude: coords.lat,
        longitude: coords.lng,
        deviceInfo,
      });
      setCapturedDataUrl(null);
      const label = actionType === 'check-in' ? 'Absen Masuk' : 'Absen Pulang';
      const geoNote = res.geofence.withinRadius
        ? `Dalam radius kantor (${res.geofence.distanceMeters} m).`
        : `Di luar radius (${res.geofence.distanceMeters} m) — menunggu verifikasi HRD.`;
      onSuccess(res.record, `${label} tercatat pukul ${res.serverTimeHHMM} WIB. ${geoNote}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gagal mengirim data absensi.');
    } finally {
      setSubmitting(false);
    }
  }

  const geofenceInfo = coords
    ? evaluateGeofence(
        coords.lat,
        coords.lng,
        settings.officeLat,
        settings.officeLng,
        settings.geofenceRadiusMeters,
      )
    : null;

  const isModeLocked = requiredPhotoMode !== 'any';

  return (
    <section className="bg-[#141B24] border border-slate-800 rounded-xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            {actionType === 'check-in' ? 'Rekam Absen Masuk' : 'Rekam Absen Pulang'}
          </h2>
          <p className="text-sm text-slate-400 mt-0.5">
            {isModeLocked
              ? `Wajib Mode ${requiredPhotoMode === 'selfie' ? 'A: Foto Selfie (Kamera Depan)' : 'B: Foto Tempat Kerja (Kamera Belakang)'}`
              : 'Pilih mode kamera langsung sesuai lokasi kerja Anda'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0D1219] border border-slate-800 rounded-lg self-start">
          <button
            type="button"
            disabled={isModeLocked && requiredPhotoMode !== 'selfie'}
            onClick={() => {
              setSelectedMode('selfie');
              if (cameraActive) startCamera('selfie');
            }}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              selectedMode === 'selfie'
                ? 'bg-[#14B8A6] text-[#042F2E]'
                : 'text-slate-300 hover:text-white disabled:opacity-40'
            }`}
          >
            Mode A: Selfie
          </button>
          <button
            type="button"
            disabled={isModeLocked && requiredPhotoMode !== 'location'}
            onClick={() => {
              setSelectedMode('location');
              if (cameraActive) startCamera('location');
            }}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              selectedMode === 'location'
                ? 'bg-[#14B8A6] text-[#042F2E]'
                : 'text-slate-300 hover:text-white disabled:opacity-40'
            }`}
          >
            Mode B: Lokasi Kerja
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Viewport Kamera / Preview */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="relative aspect-[4/3] w-full bg-[#0D1219] border border-slate-800 rounded-xl overflow-hidden flex items-center justify-center">
            {capturedDataUrl ? (
              <img
                src={capturedDataUrl}
                alt="Pratinjau foto absensi sebelum dikirim"
                className="w-full h-full object-cover"
              />
            ) : cameraActive ? (
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${selectedMode === 'selfie' ? '-scale-x-100' : ''}`}
              />
            ) : (
              <div className="p-6 text-center space-y-3 max-w-sm">
                <div className="w-12 h-12 rounded-full bg-slate-800/80 text-slate-300 flex items-center justify-center mx-auto">
                  {cameraError ? (
                    <VideoOff className="w-6 h-6 text-rose-400" aria-hidden="true" />
                  ) : (
                    <Camera className="w-6 h-6 text-[#2DD4BF]" aria-hidden="true" />
                  )}
                </div>
                <p className="text-sm text-slate-300">
                  {cameraError
                    ? cameraError
                    : `Kamera siap diaktifkan (${selectedMode === 'selfie' ? 'Kamera Depan' : 'Kamera Belakang'}).`}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!cameraActive && !capturedDataUrl && (
              <button
                type="button"
                onClick={() => startCamera()}
                className="min-h-[44px] flex-1 px-4 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] transition-colors inline-flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Buka Kamera Langsung</span>
              </button>
            )}

            {cameraActive && (
              <button
                type="button"
                onClick={handleTakeSnapshot}
                className="min-h-[44px] flex-1 px-4 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] transition-colors inline-flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Ambil Foto Sekarang</span>
              </button>
            )}

            {capturedDataUrl && (
              <>
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-700 bg-[#1A2330] text-slate-200 font-medium text-sm hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Ulangi Foto</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || !coords}
                  onClick={handleSubmit}
                  className="min-h-[44px] flex-1 px-4 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {submitting
                      ? 'Mengirim...'
                      : actionType === 'check-in'
                        ? 'Kirim Absen Masuk'
                        : 'Kirim Absen Pulang'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Panel Geofencing & Info Pengiriman */}
        <div className="lg:col-span-5 flex flex-col justify-between bg-[#0D1219] border border-slate-800 rounded-xl p-4 space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
                <span>Validasi Lokasi &amp; Geofencing</span>
              </h3>
              <button
                type="button"
                onClick={fetchGpsLocation}
                disabled={gpsLoading}
                className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-slate-300 border border-slate-700 rounded-md hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{gpsLoading ? 'Mencari...' : 'Perbarui GPS'}</span>
              </button>
            </div>

            {gpsError ? (
              <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 space-y-2">
                <p>{gpsError}</p>
              </div>
            ) : coords && geofenceInfo ? (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center py-2 border-b border-slate-800">
                  <span className="text-slate-400">Koordinat Anda</span>
                  <span className="font-mono text-xs text-slate-200 tabular-nums">
                    {coords.lat}, {coords.lng}
                  </span>
                </div>
                <div className="flex justify-between items-center py-2 border-b border-slate-800">
                  <span className="text-slate-400">Jarak ke Kantor</span>
                  <span className="font-mono text-sm font-semibold text-slate-100 tabular-nums">
                    {geofenceInfo.distanceMeters} m
                  </span>
                </div>
                <div className="flex justify-between items-center py-2 border-b border-slate-800">
                  <span className="text-slate-400">Batas Radius</span>
                  <span className="font-mono text-xs text-slate-300 tabular-nums">
                    Maks. {settings.geofenceRadiusMeters} m
                  </span>
                </div>
                <div className="pt-1">
                  <p
                    className={`text-xs font-medium ${
                      geofenceInfo.withinRadius ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {geofenceInfo.withinRadius
                      ? 'Di dalam radius kantor — verifikasi otomatis disetujui.'
                      : 'Di luar radius kantor — absensi tetap tercatat dan akan ditinjau oleh Admin/HRD.'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Mengambil posisi GPS perangkat...</p>
            )}
          </div>

          <div className="border-t border-slate-800 pt-3 space-y-1.5 text-xs text-slate-400">
            <div className="flex justify-between">
              <span>Kompresi Foto</span>
              <span className="font-mono text-slate-300 tabular-nums">
                {capturedDataUrl ? `${capturedKb} KB (JPEG)` : 'Maks. 960px'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Jam Server</span>
              <span className="text-slate-300">WIB (Divalidasi Server)</span>
            </div>
          </div>
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/60 text-sm text-rose-300"
        >
          {submitError}
        </div>
      )}
    </section>
  );
}
