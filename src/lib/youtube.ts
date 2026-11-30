/** Background lofi streams played through a hidden YouTube embed. */
const LOFI_VIDEOS = ["5qap5aO4i9A", "4xDzrJKXOOY", "7NOSDKb0HlU", "5yx6BWlEVcY"];

/** A single video, a playlist, or a playlist starting at a given video. */
export interface YouTubeTrack {
  videoId?: string;
  listId?: string;
}

const VIDEO_ID = /^[\w-]{11}$/;
const LIST_ID = /^[\w-]{10,}$/;
const YOUTUBE_HOSTS = [
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
];

/** Reads a video and/or playlist id from any common YouTube link; `null` if it isn't one. */
export function parseYouTubeUrl(input: string): YouTubeTrack | null {
  let url: URL;
  try {
    const text = input.trim();
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  let videoId: string | undefined;
  if (host === "youtu.be") videoId = segments[0];
  else if (YOUTUBE_HOSTS.includes(host)) {
    if (segments[0] === "watch") videoId = url.searchParams.get("v") ?? undefined;
    else if (["shorts", "live", "embed", "v"].includes(segments[0])) videoId = segments[1];
  } else return null;

  const list = url.searchParams.get("list") ?? undefined;
  const track: YouTubeTrack = {
    videoId: videoId && VIDEO_ID.test(videoId) ? videoId : undefined,
    // Auto-generated "mixes" (RD…) can't be loaded by the embed API, so play just the video.
    listId: list && LIST_ID.test(list) && !list.startsWith("RD") ? list : undefined,
  };
  return track.videoId || track.listId ? track : null;
}

/** The playlist's name for playlist links, otherwise the video's title; `null` if YouTube doesn't say. */
export async function fetchYouTubeTitle({ videoId, listId }: YouTubeTrack): Promise<string | null> {
  const url = listId ? `https://www.youtube.com/playlist?list=${listId}` : `https://www.youtube.com/watch?v=${videoId}`;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const { title } = (await res.json()) as { title?: unknown };
    return typeof title === "string" && title.trim() ? title.trim() : null;
  } catch {
    return null;
  }
}

export const LOFI_TRACKS: YouTubeTrack[] = LOFI_VIDEOS.map((videoId) => ({ videoId }));

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  setVolume(volume: number): void;
  loadVideoById(id: string): void;
  loadPlaylist(options: { list: string; listType: "playlist"; index?: number }): void;
  nextVideo(): void;
  getVideoData(): { title?: string } | undefined;
  getPlaylist(): string[] | null;
  getPlaylistIndex(): number;
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    options: {
      width: number;
      height: number;
      videoId?: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: () => void;
        onStateChange: (e: { data: number }) => void;
        onError: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_ENDED = 0;
const YT_PLAYING = 1;
const YT_PAUSED = 2;

let apiLoad: Promise<YTNamespace> | null = null;

function loadApi() {
  apiLoad ??= new Promise<YTNamespace>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT as YTNamespace);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      apiLoad = null;
      reject(new Error("Could not reach YouTube"));
    };
    document.head.appendChild(script);
  });
  return apiLoad;
}

export interface YouTubePlayer {
  pause(): void;
  resume(): void;
  skip(): void;
  setVolume(volume: number): void;
  destroy(): void;
}

interface PlayerOptions {
  /** Played in order, wrapping around; skip and errors move to the next track. */
  queue: YouTubeTrack[];
  startIndex: number;
  /** 0-100. */
  volume: number;
  /** If the first track fails before anything played, try the next one instead of reporting it. */
  retryFirst: boolean;
  onPlaying: (playing: boolean) => void;
  /** Fires with the current track and its video's title once that title is known. */
  onTrack: (index: number, title: string) => void;
  onError: (message: string) => void;
}

/** Starts playback immediately; controls issued before the embed is ready are applied once it is. */
export function startYouTube(host: HTMLElement, options: PlayerOptions): YouTubePlayer {
  const { queue, onPlaying, onTrack, onError, retryFirst } = options;
  let { volume } = options;
  let index = options.startIndex;
  let player: YTPlayer | null = null;
  let ready = false;
  let destroyed = false;
  let wantPlaying = true;
  let failures = 0;
  let played = false;
  // Set when a link names both a video and its playlist, so the playlist starts at that video.
  let startAtVideo: string | null = null;

  const mount = document.createElement("div");
  host.appendChild(mount);

  const load = () => {
    const { videoId, listId } = queue[index];
    if (!listId) return player?.loadVideoById(videoId as string);
    // Plays the playlist from the linked video when it's part of it, otherwise from the top.
    player?.loadPlaylist({ list: listId, listType: "playlist" });
    startAtVideo = videoId ?? null;
  };

  const advance = () => {
    index = (index + 1) % queue.length;
    load();
  };

  const inPlaylistBeforeLast = () => {
    if (!queue[index].listId || !player) return false;
    const length = player.getPlaylist()?.length ?? 0;
    return player.getPlaylistIndex() < length - 1;
  };

  loadApi()
    .then((YT) => {
      if (destroyed) return;
      const first = queue[index];
      if (first.listId) startAtVideo = first.videoId ?? null;
      player = new YT.Player(mount, {
        width: 320,
        height: 180,
        // The API rejects an explicit `videoId: undefined`, so playlist-only links omit it.
        ...(first.videoId ? { videoId: first.videoId } : {}),
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          controls: 0,
          origin: window.location.origin,
          ...(first.listId ? { listType: "playlist", list: first.listId } : {}),
        },
        events: {
          // The player's methods only exist once it reports ready.
          onReady: () => {
            if (destroyed) return;
            ready = true;
            player?.setVolume(volume);
            if (wantPlaying) player?.playVideo();
            else player?.pauseVideo();
          },
          onStateChange: ({ data }) => {
            // Metadata usually arrives before playback starts, so report the title on any change.
            const title = player?.getVideoData()?.title;
            if (title && !startAtVideo) onTrack(index, title);
            if (data === YT_PLAYING) {
              if (startAtVideo && player) {
                const at = player.getPlaylist()?.indexOf(startAtVideo) ?? -1;
                startAtVideo = null;
                if (at > 0 && at !== player.getPlaylistIndex()) {
                  player.loadPlaylist({ list: queue[index].listId as string, listType: "playlist", index: at });
                  return;
                }
              }
              failures = 0;
              played = true;
              onPlaying(true);
            } else if (data === YT_PAUSED) onPlaying(false);
            // Playlists move on by themselves until their last video ends.
            else if (data === YT_ENDED && wantPlaying && !inPlaylistBeforeLast()) advance();
          },
          onError: () => {
            // A video can be removed or block embedding; try the next one before giving up.
            if (!played && !retryFirst) {
              onPlaying(false);
              return onError("YouTube can't play this link here (it may be private or block embedding).");
            }
            if (++failures >= queue.length) {
              onPlaying(false);
              return onError("YouTube could not play any of these links.");
            }
            advance();
          },
        },
      });
    })
    .catch((e: Error) => onError(e.message));

  return {
    pause() {
      wantPlaying = false;
      if (ready) player?.pauseVideo();
    },
    resume() {
      wantPlaying = true;
      if (ready) player?.playVideo();
    },
    setVolume(next) {
      volume = next;
      if (ready) player?.setVolume(next);
    },
    skip() {
      wantPlaying = true;
      if (!ready) {
        index = (index + 1) % queue.length;
        return;
      }
      if (inPlaylistBeforeLast()) player?.nextVideo();
      else advance();
    },
    destroy() {
      destroyed = true;
      if (ready) player?.destroy();
      else host.replaceChildren();
    },
  };
}
