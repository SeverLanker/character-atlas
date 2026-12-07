import { useEffect, useRef, useState } from "react";
import { UserRound } from "lucide-react";
import { imageUrl } from "../storage";
import { isVideoAsset } from "../portrait-media";
import { reducedMotion } from "../motion";

export function Portrait({
  image,
  className = "",
  onClick,
  label,
  paused = false,
}: {
  image: string;
  className?: string;
  onClick?: () => void;
  label?: string;
  paused?: boolean;
}) {
  const [loaded, setLoaded] = useState({ image: "", url: "", failed: false });
  const videoRef = useRef<HTMLVideoElement>(null);
  const url = loaded.image === image ? loaded.url : "";
  const failed = loaded.image === image && loaded.failed;
  const video = isVideoAsset(image);

  useEffect(() => {
    let alive = true;
    setLoaded({ image, url: "", failed: false });
    if (image && !image.startsWith("builtin:"))
      imageUrl(image)
        .then((nextUrl) => {
          if (alive) setLoaded({ image, url: nextUrl, failed: false });
        })
        .catch(() => {
          if (alive) setLoaded({ image, url: "", failed: true });
        });
    return () => {
      alive = false;
    };
  }, [image]);

  useEffect(() => {
    const el = videoRef.current;
    if (!video || !el || !url) return;
    if (paused || reducedMotion()) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  }, [video, url, paused]);

  const builtin = image.startsWith("builtin:");
  const index = builtin ? Number(image.split(":")[1]) : 0;
  const content = (
    <>
      {builtin ? (
        <div
          className="builtin-art"
          style={{
            backgroundImage: "url(/art/characters.png)",
            backgroundPosition: `${index * 50}% 28%`,
          }}
        />
      ) : url && !failed ? (
        video ? (
          <video
            ref={videoRef}
            className="portrait-video"
            src={url}
            autoPlay={!paused && !reducedMotion()}
            loop
            muted
            playsInline
            aria-label={label ?? "角色动态立绘"}
            onError={() =>
              setLoaded((current) =>
                current.image === image ? { ...current, failed: true } : current,
              )
            }
          />
        ) : (
          <img
            src={url}
            alt={label ?? "角色图片"}
            onError={() =>
              setLoaded((current) =>
                current.image === image ? { ...current, failed: true } : current,
              )
            }
          />
        )
      ) : (
        <div className="portrait-placeholder">
          <UserRound size={40} strokeWidth={1} />
          <span>
            {failed ? "图片暂不可用" : image ? "载入图片…" : "添加角色照片"}
          </span>
        </div>
      )}
    </>
  );
  return onClick ? (
    <button
      className={"portrait " + className}
      onClick={onClick}
      aria-label={label ?? "查看角色照片"}
    >
      {content}
    </button>
  ) : (
    <div className={"portrait " + className}>{content}</div>
  );
}
