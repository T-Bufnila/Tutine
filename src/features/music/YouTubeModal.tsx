import { useState } from "react";
import { TrashIcon } from "../../components/Icons";
import { Modal, ModalActions } from "../../components/Modal";
import { parseYouTubeUrl } from "../../lib/youtube";
import { LOFI, linkKey } from "./useMusic";
import type { MusicController } from "./useMusic";

export function YouTubeModal({ music }: { music: MusicController }) {
  const { recentLinks, youtubeNow, source, playLink, playLofi, removeLink, stopYouTube, closeYouTube } = music;
  const [url, setUrl] = useState("");
  const [invalid, setInvalid] = useState(false);
  const playingYouTube = source === "youtube";

  const submit = () => {
    const track = parseYouTubeUrl(url);
    if (!track) return setInvalid(true);
    playLink({ ...track, url: url.trim(), title: "" });
  };

  return (
    <Modal title="YouTube" onClose={closeYouTube}>
      <p className="muted small">Paste a YouTube video or playlist link to play its sound in the background.</p>
      <div className="row youtube-url">
        <input
          autoFocus
          placeholder="https://www.youtube.com/watch?v=…"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setInvalid(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          spellCheck={false}
        />
        <button className="btn primary" disabled={!url.trim()} onClick={submit}>
          Play
        </button>
      </div>
      {invalid ? <p className="error">That doesn't look like a YouTube link.</p> : null}

      <button className={`music-playlist ${youtubeNow === LOFI ? "current" : ""}`} onClick={playLofi}>
        Lofi radio
      </button>

      {recentLinks.length > 0 ? (
        <>
          <p className="muted small youtube-recent-label">Recent</p>
          <ul className="music-playlists youtube-recent">
            {recentLinks.map((link) => {
              const key = linkKey(link);
              return (
                <li key={key} className="youtube-recent-item">
                  <button
                    className={`music-playlist ${youtubeNow === key ? "current" : ""}`}
                    title={link.url}
                    onClick={() => playLink(link)}
                  >
                    {link.title || link.url}
                  </button>
                  <button className="icon del" title="Remove" aria-label="Remove" onClick={() => removeLink(key)}>
                    <TrashIcon />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <ModalActions>
        {playingYouTube ? (
          <button className="btn ghost" onClick={stopYouTube}>
            Stop
          </button>
        ) : null}
        <button className="btn ghost" onClick={closeYouTube}>
          Close
        </button>
      </ModalActions>
    </Modal>
  );
}
