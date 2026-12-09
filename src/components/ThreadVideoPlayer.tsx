import { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { ExternalLink, Play, Volume2, VolumeX } from 'lucide-react';
import type { ThreadVideo } from '../types/thread';
import { formatDisplayDomain, safeHttpUrl } from '../utils/links';
import { deriveRedditAudioCandidates } from '../utils/threadParser';

interface ThreadVideoPlayerProps {
  video: ThreadVideo;
}

type PlayerMode = 'hls' | 'dual' | 'fallback';

export function ThreadVideoPlayer({ video }: ThreadVideoPlayerProps) {
  const safeVideoUrl = safeHttpUrl(video.url);
  const safePoster = safeHttpUrl(video.posterUrl);
  const safeEmbed = safeHttpUrl(video.embedUrl);
  const hlsCandidate =
    safeHttpUrl(video.hlsUrl) ?? (video.kind === 'hls' ? safeVideoUrl : null);
  const directCandidate = video.kind === 'direct' ? safeVideoUrl : null;

  const audioCandidates = useMemo(() => {
    if (!safeVideoUrl || video.isGif || video.hasAudio === false) return [];
    const verifiedAudio = safeHttpUrl(video.audioUrl);
    if (video.hasAudio === true && verifiedAudio) {
      return [verifiedAudio];
    }
    const rawList = [
      verifiedAudio,
      ...(video.sourceHost === 'v.redd.it' ? deriveRedditAudioCandidates(safeVideoUrl) : []),
    ];
    const unique: string[] = [];
    for (const item of rawList) {
      const safe = safeHttpUrl(item);
      if (safe && !unique.includes(safe)) {
        unique.push(safe);
      }
    }
    return unique;
  }, [safeVideoUrl, video.audioUrl, video.hasAudio, video.isGif, video.sourceHost]);

  const initialMode: PlayerMode =
    video.kind === 'embed' || video.kind === 'link'
      ? 'fallback'
      : hlsCandidate && !video.isGif
        ? 'hls'
        : directCandidate
          ? 'dual'
          : 'fallback';

  const [mode, setMode] = useState<PlayerMode>(initialMode);
  const [isEmbedActive, setIsEmbedActive] = useState(false);
  const [audioIndex, setAudioIndex] = useState(0);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [audioVolume, setAudioVolume] = useState(1);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setIsEmbedActive(false);
    setAudioIndex(0);
    setIsAudioMuted(false);
    setAudioVolume(1);
  }, [initialMode, video.url]);

  const activeAudioUrl =
    mode === 'dual' && audioIndex < audioCandidates.length
      ? audioCandidates[audioIndex]
      : null;

  // Initialize HLS.js (with native Safari HLS fallback) for muxed video+audio playback
  useEffect(() => {
    if (mode !== 'hls' || !hlsCandidate) return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
      });
      hls.loadSource(hlsCandidate);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          hls.destroy();
          setMode(directCandidate ? 'dual' : 'fallback');
        }
      });
      return () => {
        hls.destroy();
      };
    }

    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = hlsCandidate;
      return () => {
        videoEl.removeAttribute('src');
        videoEl.load();
      };
    }

    setMode(directCandidate ? 'dual' : 'fallback');
  }, [directCandidate, hlsCandidate, mode]);

  // Keep synced <audio> mute/volume state up to date
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    audioEl.muted = isAudioMuted;
    audioEl.volume = audioVolume;
  }, [activeAudioUrl, isAudioMuted, audioVolume]);

  if (!safeVideoUrl) return null;

  const hostLabel = video.sourceHost || formatDisplayDomain(safeVideoUrl);
  const formattedDuration =
    typeof video.durationSec === 'number' && video.durationSec > 0
      ? `${Math.floor(video.durationSec / 60)}:${String(video.durationSec % 60).padStart(2, '0')}`
      : null;

  const syncAudioAndPlay = () => {
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (!videoEl || !audioEl || !activeAudioUrl) return;
    if (Math.abs(audioEl.currentTime - videoEl.currentTime) > 0.2) {
      try {
        audioEl.currentTime = videoEl.currentTime;
      } catch {
        // Ignore seek before metadata load
      }
    }
    audioEl.playbackRate = videoEl.playbackRate;
    audioEl.muted = isAudioMuted;
    audioEl.volume = audioVolume;
    void audioEl.play().catch(() => {
      // Browser autoplay restriction will unlock when user clicks the sound toggle
    });
  };

  const handleVideoPlay = () => {
    syncAudioAndPlay();
  };

  const handleVideoPlaying = () => {
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (!videoEl || !audioEl || !activeAudioUrl || videoEl.paused) return;
    if (Math.abs(audioEl.currentTime - videoEl.currentTime) > 0.25) {
      try {
        audioEl.currentTime = videoEl.currentTime;
      } catch {
        // Ignore seek errors
      }
    }
    if (audioEl.paused) {
      void audioEl.play().catch(() => {});
    }
  };

  const handleVideoPause = () => {
    audioRef.current?.pause();
  };

  const handleVideoSeeked = () => {
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (!videoEl || !audioEl || !activeAudioUrl) return;
    try {
      audioEl.currentTime = videoEl.currentTime;
    } catch {
      // Ignore seek errors
    }
  };

  const handleVideoRateChange = () => {
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (!videoEl || !audioEl) return;
    audioEl.playbackRate = videoEl.playbackRate;
  };

  const handleVideoVolumeChange = () => {
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (!videoEl || !audioEl) return;
    setAudioVolume(videoEl.volume);
    setIsAudioMuted(videoEl.muted);
    audioEl.volume = videoEl.volume;
    audioEl.muted = videoEl.muted;
  };

  const handleToggleDualSound = () => {
    const nextMuted = !isAudioMuted;
    setIsAudioMuted(nextMuted);
    const audioEl = audioRef.current;
    const videoEl = videoRef.current;
    if (!audioEl) return;
    audioEl.muted = nextMuted;
    if (!nextMuted && videoEl && !videoEl.paused) {
      syncAudioAndPlay();
    }
  };

  const showDualSoundControl = mode === 'dual' && Boolean(activeAudioUrl);

  return (
    <article className="overflow-hidden rounded-2xl border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] flex flex-col">
      <div className="relative aspect-video bg-[#0B0B0D] overflow-hidden">
        {video.kind === 'embed' && safeEmbed ? (
          isEmbedActive ? (
            <iframe
              src={safeEmbed}
              title={video.title}
              loading="lazy"
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsEmbedActive(true)}
              aria-label={`Play ${video.title}`}
              className="group relative w-full h-full flex items-center justify-center text-white focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#5B5BF0]"
            >
              {safePoster && (
                <img
                  src={safePoster}
                  alt={video.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
              )}
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/20"
              />
              <span className="relative z-10 inline-flex items-center gap-2 rounded-full bg-black/75 border border-white/20 px-4 py-2 text-[13.5px] font-semibold text-white transition-transform duration-150 group-hover:scale-105">
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Play video</span>
              </span>
            </button>
          )
        ) : mode === 'hls' && hlsCandidate ? (
          <video
            key="hls"
            ref={videoRef}
            poster={safePoster ?? undefined}
            controls
            playsInline
            preload="metadata"
            loop={Boolean(video.isGif)}
            onError={() => setMode(directCandidate ? 'dual' : 'fallback')}
            className="w-full h-full object-contain"
          />
        ) : mode === 'dual' && directCandidate ? (
          <>
            <video
              key="dual"
              ref={videoRef}
              src={directCandidate}
              poster={safePoster ?? undefined}
              controls
              playsInline
              preload="metadata"
              loop={Boolean(video.isGif)}
              onPlay={handleVideoPlay}
              onPlaying={handleVideoPlaying}
              onPause={handleVideoPause}
              onEnded={handleVideoPause}
              onWaiting={handleVideoPause}
              onSeeked={handleVideoSeeked}
              onRateChange={handleVideoRateChange}
              onVolumeChange={handleVideoVolumeChange}
              onError={() => setMode('fallback')}
              className="w-full h-full object-contain"
            />
            {activeAudioUrl && (
              <audio
                ref={audioRef}
                src={activeAudioUrl}
                preload="metadata"
                loop={Boolean(video.isGif)}
                onError={() => setAudioIndex((prev) => prev + 1)}
              />
            )}
          </>
        ) : (
          <div className="relative w-full h-full flex items-center justify-center">
            {safePoster && (
              <img
                src={safePoster}
                alt={video.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-75"
              />
            )}
            <span
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/40 to-black/25"
            />
            <a
              href={safeVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="relative z-10 inline-flex items-center gap-2 rounded-full bg-black/75 border border-white/20 px-4 py-2 text-[13.5px] font-semibold text-white hover:bg-black transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Watch on {hostLabel}</span>
            </a>
          </div>
        )}
      </div>

      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-[#0F1419] dark:text-[#F2F2F3] truncate">
            {video.title}
          </p>
          <p className="text-[#4B5563] dark:text-[#8A8F98] truncate tabular-nums">
            {hostLabel}
            {video.isGif ? ' · GIF' : ''}
            {formattedDuration ? ` · ${formattedDuration}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {showDualSoundControl && (
            <button
              type="button"
              onClick={handleToggleDualSound}
              aria-pressed={!isAudioMuted}
              aria-label={isAudioMuted ? `Unmute ${video.title}` : `Mute ${video.title}`}
              className="min-h-[30px] px-2.5 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] text-[#0F1419] dark:text-[#F2F2F3] hover:bg-[#EEF2F5] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 font-medium"
            >
              {isAudioMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-[#4B5563] dark:text-[#8A8F98]" aria-hidden="true" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-[#5B5BF0] dark:text-[#9696FF]" aria-hidden="true" />
                  <span>Sound</span>
                </>
              )}
            </button>
          )}
          <a
            href={safeVideoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[30px] px-2.5 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] text-[#4646D8] dark:text-[#9696FF] hover:bg-[#EEF2F5] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 font-medium"
          >
            <span>Open</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
}
