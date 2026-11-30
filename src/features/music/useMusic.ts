import { useCallback, useEffect, useRef, useState } from "react";
import { useLatest } from "../../hooks/useLatest";
import { useStoredState } from "../../hooks/useStoredState";
import * as spotify from "../../lib/spotify";
import { fetchYouTubeTitle, LOFI_TRACKS, startYouTube } from "../../lib/youtube";
import type { YouTubePlayer, YouTubeTrack } from "../../lib/youtube";

export type MusicSource = "spotify" | "youtube";

const SPOTIFY_POLL_MS = 5000;
const DEFAULT_LOFI_VOLUME = 60;
const DEFAULT_SPOTIFY_VOLUME = 50;
const MAX_RECENT_LINKS = 10;

/** A YouTube link the user pasted; the title is filled in once it has played. */
export interface RecentLink extends YouTubeTrack {
  url: string;
  title: string;
}

/** What the YouTube player is on: the lofi streams or a recent link's key. */
export const LOFI = "lofi";

export const linkKey = (t: YouTubeTrack) => `${t.videoId ?? ""}|${t.listId ?? ""}`;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Owns the music state: at most one source plays at a time. */
export function useMusic() {
  const [source, setSource] = useState<MusicSource | null>(null);
  const [playing, setPlaying] = useState(false);
  const [spotifyOpen, setSpotifyOpen] = useState(false);
  const [youtubeOpen, setYouTubeOpen] = useState(false);
  const [recentLinks, setRecentLinks] = useStoredState<RecentLink[]>("youtubeRecent", []);
  const latestRecent = useLatest(recentLinks);

  /** Fills in a recent link's title if it doesn't have one yet. */
  const nameLink = useCallback(
    (key: string, title: string) => {
      const links = latestRecent.current;
      if (links.some((l) => linkKey(l) === key && !l.title)) {
        setRecentLinks(links.map((l) => (linkKey(l) === key ? { ...l, title } : l)));
      }
    },
    [latestRecent, setRecentLinks],
  );
  const [youtubeNow, setYouTubeNow] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lofiVolume, setLofiVolume] = useStoredState("lofiVolume", DEFAULT_LOFI_VOLUME);
  // Spotify keeps its own volume; we only mirror the device's value.
  const [spotifyVolume, setSpotifyVolume] = useState(DEFAULT_SPOTIFY_VOLUME);

  // Hidden container the YouTube embed is mounted into.
  const hostRef = useRef<HTMLDivElement>(null);
  const lofi = useRef<YouTubePlayer | null>(null);

  const stopYouTube = useCallback(() => {
    lofi.current?.destroy();
    lofi.current = null;
    setYouTubeNow(null);
  }, []);

  useEffect(() => stopYouTube, [stopYouTube]);

  // Keep the play/pause button honest when Spotify is controlled elsewhere.
  useEffect(() => {
    if (source !== "spotify") return;
    const timer = setInterval(() => {
      spotify
        .isPlaying()
        .then((state) => state !== null && setPlaying(state))
        .catch(() => undefined);
    }, SPOTIFY_POLL_MS);
    return () => clearInterval(timer);
  }, [source]);

  const startQueue = useCallback(
    (queue: YouTubeTrack[], startIndex: number, isLofi: boolean) => {
      setError(null);
      stopYouTube();
      if (source === "spotify") spotify.pause().catch(() => undefined);

      setSpotifyOpen(false);
      setYouTubeOpen(false);
      setSource("youtube");
      setPlaying(true);
      setYouTubeNow(isLofi ? LOFI : linkKey(queue[startIndex]));
      if (!hostRef.current) return;
      lofi.current = startYouTube(hostRef.current, {
        queue,
        startIndex,
        volume: lofiVolume,
        retryFirst: isLofi,
        onPlaying: setPlaying,
        onTrack: (index, title) => {
          if (isLofi) return;
          const key = linkKey(queue[index]);
          setYouTubeNow(key);
          // A playlist's name comes from fetchYouTubeTitle; the player only knows the current video.
          if (!queue[index].listId) nameLink(key, title);
        },
        onError: (message) => {
          setPlaying(false);
          setError(message);
        },
      });
    },
    [source, stopYouTube, lofiVolume, nameLink],
  );

  const playLofi = useCallback(
    () => startQueue(LOFI_TRACKS, Math.floor(Math.random() * LOFI_TRACKS.length), true),
    [startQueue],
  );

  /** Plays a link and moves it to the top of the recent list; skip continues down that list. */
  const playLink = useCallback(
    (link: RecentLink) => {
      const key = linkKey(link);
      const existing = recentLinks.find((l) => linkKey(l) === key);
      const top = existing ? { ...existing, url: link.url } : link;
      const links = [top, ...recentLinks.filter((l) => linkKey(l) !== key)].slice(0, MAX_RECENT_LINKS);
      setRecentLinks(links);
      if (!top.title) {
        void fetchYouTubeTitle(top).then((title) => title && nameLink(key, title));
      }
      startQueue(
        links.map(({ videoId, listId }) => ({ videoId, listId })),
        0,
        false,
      );
    },
    [recentLinks, setRecentLinks, startQueue, nameLink],
  );

  const removeLink = useCallback(
    (key: string) => setRecentLinks(recentLinks.filter((l) => linkKey(l) !== key)),
    [recentLinks, setRecentLinks],
  );

  const stopYouTubePlayback = useCallback(() => {
    stopYouTube();
    setSource(null);
    setPlaying(false);
    setYouTubeOpen(false);
  }, [stopYouTube]);

  const openYouTube = useCallback(() => {
    setError(null);
    setSpotifyOpen(false);
    setYouTubeOpen(true);
  }, []);

  const closeYouTube = useCallback(() => setYouTubeOpen(false), []);

  const openSpotify = useCallback(() => {
    setError(null);
    if (source === "youtube") {
      stopYouTube();
      setSource(null);
      setPlaying(false);
    }
    setYouTubeOpen(false);
    setSpotifyOpen(true);
  }, [source, stopYouTube]);

  const closeSpotify = useCallback(() => setSpotifyOpen(false), []);

  const spotifyStarted = useCallback((deviceVolume: number | null) => {
    if (deviceVolume !== null) setSpotifyVolume(deviceVolume);
    setSource("spotify");
    setPlaying(true);
    setSpotifyOpen(false);
  }, []);

  const togglePlaying = useCallback(async () => {
    setError(null);
    try {
      if (source === "youtube") {
        if (playing) lofi.current?.pause();
        else lofi.current?.resume();
      } else if (source === "spotify") {
        await (playing ? spotify.pause() : spotify.resume());
      }
      setPlaying(!playing);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [source, playing]);

  const skip = useCallback(async () => {
    setError(null);
    try {
      if (source === "youtube") lofi.current?.skip();
      else if (source === "spotify") await spotify.skip();
      setPlaying(true);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [source]);

  const setVolume = useCallback(
    async (volume: number) => {
      setError(null);
      if (source === "youtube") {
        setLofiVolume(volume);
        lofi.current?.setVolume(volume);
      } else if (source === "spotify") {
        const previous = spotifyVolume;
        setSpotifyVolume(volume);
        try {
          await spotify.setVolume(volume);
        } catch (e) {
          setSpotifyVolume(previous);
          setError(messageOf(e));
        }
      }
    },
    [source, spotifyVolume, setLofiVolume],
  );

  return {
    source,
    volume: source === "spotify" ? spotifyVolume : lofiVolume,
    setVolume,
    playing,
    error,
    spotifyOpen,
    hostRef,
    youtubeOpen,
    youtubeNow,
    recentLinks,
    openYouTube,
    closeYouTube,
    playLofi,
    playLink,
    removeLink,
    stopYouTube: stopYouTubePlayback,
    openSpotify,
    closeSpotify,
    spotifyStarted,
    togglePlaying,
    skip,
  };
}

export type MusicController = ReturnType<typeof useMusic>;
